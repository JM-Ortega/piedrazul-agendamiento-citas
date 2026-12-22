import {
  computed,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import Keycloak from 'keycloak-js';
import { KEYCLOAK_EVENT_SIGNAL } from 'keycloak-angular';
import { SessionInactivityService } from './sessionInactivity.service';

/**
 * Coordina qué hacer cuando la sesión deja de ser utilizable (401 del servidor,
 * renovación rechazada) sin destruir texto clínico escrito pero aún no guardado,
 * y es la ÚNICA fuente de verdad de «la sesión está invalidada» para los guardados.
 *
 * ## Invalidez y recuperación
 * Un 401 (o una renovación rechazada que borra la sesión) marca la sesión como
 * inválida y recuerda QUÉ token se rechazó. La marca se retira solo cuando hay una
 * recuperación genuina: Keycloak tiene un token DISTINTO, vigente, de una sesión
 * autenticada (p. ej. otra petición renovó la sesión). Mientras tanto, ningún
 * guardado se despacha (ver `authPolicyInterceptor`) ni se habilita el botón.
 * Un 401 OBSOLETO (de una petición enviada con un token que ya fue reemplazado por
 * uno vigente) se ignora: no invalida una sesión ya recuperada.
 *
 * ## Texto protegido
 * Comportamiento histórico (sin entradas protegidas): un 401 redirige de inmediato
 * al login de Keycloak. Mientras haya un formulario con entrada protegida (texto
 * sin guardar, o un guardado sin resultado), esa redirección se pospone: se marca
 * `sessionInvalid` para que el formulario avise y deje decidir al operador. Si el
 * formulario se cierra con la sesión inválida, se redirige después (en el
 * siguiente turno del navegador), salvo que el usuario ya esté cerrando sesión, la
 * sesión haya caducado por inactividad (su modal tiene precedencia) o ya haya una
 * redirección en curso.
 *
 * Cerrar sesión y la expiración por inactividad NO se debilitan: esos flujos no pasan
 * por la protección. `leaving` marca que el cierre de sesión (o el login) está en
 * curso, de modo que ninguna redirección de recuperación compita con él.
 */
@Injectable({ providedIn: 'root' })
export class AuthRecoveryService {
  private readonly keycloak = inject(Keycloak);
  private readonly injector = inject(Injector);
  private readonly keycloakEvents = inject(KEYCLOAK_EVENT_SIGNAL, {
    optional: true,
  });

  /** El servidor rechazó la sesión (o se perdió) y aún no se recuperó. */
  readonly sessionInvalid = signal(false);

  /**
   * ¿Se puede usar la sesión para guardar? Falso con una invalidez conocida sin
   * recuperar o con la sesión caducada por inactividad.
   */
  readonly usable = computed(
    () => !this.sessionInvalid() && !this.inactivity().expired()
  );

  /**
   * Qué originó la marca: el token rechazado (null: no había) y la identidad
   * (`sub:sid`) a la que pertenecía (null: sesión ya perdida).
   */
  private marker: { token: string | null; session: string | null } | null =
    null;
  private protectedInputs = 0;
  private leaving = false;
  private loginScheduled = false;

  constructor() {
    // Los eventos de Keycloak (renovación correcta, etc.) pueden recuperar la sesión.
    if (this.keycloakEvents) {
      effect(() => {
        this.keycloakEvents?.();
        untracked(() => this.recheck());
      });
    }
  }

  // ── Identidad y estado de la sesión ──────────────────────────────────────
  /** Identidad de la sesión actual (`sub:sid`), o `null` sin sesión. */
  currentSessionKey(): string | null {
    const t = this.keycloak.tokenParsed;
    if (!this.keycloak.authenticated || !t?.sub) return null;
    const sid =
      (t as Record<string, unknown>)['sid'] ?? t['session_state'] ?? '';
    return `${t.sub}:${String(sid)}`;
  }

  /** ¿Hay un token presente y no vencido? */
  tokenUsable(): boolean {
    try {
      return !!this.keycloak.token && !this.keycloak.isTokenExpired();
    } catch {
      return false;
    }
  }

  /**
   * ¿La sesión está marcada como inválida y sin recuperar? Reevalúa primero, de
   * modo que una recuperación ocurrida desde la última marca se reconoce al
   * momento de despachar (camino de ejecución, no solo de interfaz).
   */
  isKnownInvalid(): boolean {
    this.recheck();
    return this.sessionInvalid();
  }

  /** Retira la marca si Keycloak tiene un token distinto, vigente y autenticado. */
  private recheck(): void {
    const marker = this.marker;
    if (!marker) return;
    // Un token vigente de OTRA identidad no es una recuperación de esta sesión.
    if (
      marker.session !== null &&
      this.currentSessionKey() !== marker.session
    ) {
      return;
    }
    if (
      this.keycloak.authenticated &&
      this.tokenUsable() &&
      this.keycloak.token !== marker.token
    ) {
      this.marker = null;
      this.sessionInvalid.set(false);
    }
  }

  private mark(): void {
    this.marker = {
      token: this.keycloak.token ?? null,
      session: this.currentSessionKey(),
    };
    this.sessionInvalid.set(true);
  }

  /** ¿El token con el que salió una petición fue reemplazado por uno vigente? */
  private isStale(bearer: string | null): boolean {
    return (
      bearer !== null &&
      !!this.keycloak.token &&
      bearer !== this.keycloak.token &&
      !!this.keycloak.authenticated &&
      this.tokenUsable()
    );
  }

  // ── Fallos de autenticación ──────────────────────────────────────────────
  /**
   * 401 de una petición cualquiera (no de un guardado). `bearer` es el token con
   * el que salió. Sin entrada protegida redirige (comportamiento histórico).
   */
  handleUnauthorized(bearer: string | null = null): void {
    if (this.isStale(bearer)) return;
    if (this.inactivity().expired() || this.leaving) return;
    if (this.protectedInputs > 0) {
      this.mark();
      return;
    }
    // Se sale hacia el login: mientras tanto ningún guardado debe despacharse.
    this.mark();
    this.login();
  }

  /**
   * La sesión no es utilizable para guardar: 401 de un guardado (nunca redirige; el
   * formulario informa y conserva el texto) o sesión perdida sin forma de renovarla
   * sin iniciar sesión de nuevo (sin sesión, token inválido, renovación rechazada).
   */
  markSessionInvalid(bearer: string | null = null): void {
    if (this.isStale(bearer)) return;
    if (!this.inactivity().expired()) this.mark();
  }

  // ── Texto protegido ──────────────────────────────────────────────────────
  /** Declara que hay texto en memoria que no debe perderse por un 401 ajeno. */
  protectInput(): () => void {
    this.protectedInputs++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.protectedInputs--;
      if (this.protectedInputs === 0 && this.sessionInvalid()) {
        this.scheduleLogin();
      }
    };
  }

  /** Redirección pendiente por una invalidez ocurrida mientras había texto protegido. */
  private scheduleLogin(): void {
    if (this.loginScheduled) return;
    this.loginScheduled = true;
    setTimeout(() => {
      this.loginScheduled = false;
      this.recheck();
      if (
        !this.sessionInvalid() ||
        this.protectedInputs > 0 ||
        this.leaving ||
        this.inactivity().expired()
      ) {
        return;
      }
      this.login();
    }, 0);
  }

  // ── Salida de la página ──────────────────────────────────────────────────
  /** Marca que el cierre de sesión está en curso (no debe retrasarse ni duplicarse). */
  beginLeaving(): void {
    this.leaving = true;
  }

  /** El cierre de sesión no pudo iniciarse: se vuelve a permitir recuperar la sesión. */
  endLeaving(): void {
    this.leaving = false;
  }

  /** ¿Ya empezó el cierre de sesión o la redirección al login? (no despachar guardados nuevos). */
  isLeaving(): boolean {
    return this.leaving;
  }

  /** Redirige al login de Keycloak volviendo a la dirección actual (una sola vez). */
  login(): void {
    if (this.leaving) return;
    this.leaving = true;
    Promise.resolve(
      this.keycloak.login({ redirectUri: window.location.href })
    ).catch(() => (this.leaving = false));
  }

  private inactivity(): SessionInactivityService {
    return this.injector.get(SessionInactivityService);
  }
}
