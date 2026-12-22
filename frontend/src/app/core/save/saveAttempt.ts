import { HttpContext, HttpContextToken } from '@angular/common/http';
import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppError } from '../../shared/models/interfaces/apiError.model';

/**
 * Ciclo de vida de un intento de guardado clínico.
 *
 * Distingue, sin ambigüedad, cuatro resultados:
 *  - `NOT_SENT`: se demostró que la petición NO salió (nunca se despachó).
 *  - `REJECTED`: el servidor la rechazó y el contrato verificado garantiza que
 *    no hubo efectos (ver {@link classifySaveError}).
 *  - `SAVED`: respuesta de éxito confirmada según el contrato del endpoint.
 *  - `UNCERTAIN`: cualquier otro caso en que la petición pudo haber salido.
 *
 * `UNCERTAIN` jamás se reintenta de forma automática ni se ofrece repetir el
 * guardado: la mutación pudo haberse confirmado en el servidor.
 */
export type SaveOutcome =
  | 'IDLE'
  | 'PREPARING'
  | 'IN_FLIGHT'
  | 'SAVED'
  | 'NOT_SENT'
  | 'REJECTED'
  | 'UNCERTAIN';

/** Motivo (no sensible) por el que un intento no llegó a despacharse. */
export type NotSentReason =
  | 'ABANDONED' // intento superado, cancelado o componente destruido
  | 'PRE_DISPATCH_TIMEOUT' // venció el plazo previo al envío
  | 'NOT_AUTHENTICATED'
  | 'SESSION_CHANGED'
  | 'SESSION_EXITING' // ya empezó el cierre de sesión o la redirección al login
  | 'SESSION_EXPIRED' // inactividad obligatoria
  | 'TOKEN_RENEWAL_FAILED' // la renovación falló pero la sesión sigue en pie
  | 'SESSION_ENDED' // la renovación fue rechazada y Keycloak borró la sesión
  | 'TOKEN_INVALID'
  | 'OFFLINE';

/** Error que el interceptor lanza cuando se probó que NO se despachó. */
export class SaveNotSentError extends Error {
  constructor(readonly reason: NotSentReason) {
    super(`Guardado no enviado: ${reason}`);
    this.name = 'SaveNotSentError';
  }
}

/**
 * Error que el interceptor lanza cuando llegó una respuesta 2xx que NO cumple el
 * contrato del endpoint (p. ej. un 200 de una página intermedia): no se puede
 * afirmar que se guardó.
 */
export class SaveUnconfirmedError extends Error {
  constructor() {
    super('Respuesta de éxito que no cumple el contrato del guardado.');
    this.name = 'SaveUnconfirmedError';
  }
}

/** Lo que el interceptor necesita saber de un intento y le reporta de vuelta. */
export interface SaveAttemptHandle {
  /** UUID canónico enviado en `X-Correlation-Id` (solo diagnóstico). */
  readonly correlationId: string;
  /** Códigos HTTP 2xx que confirman el guardado según el contrato. */
  readonly expectedStatuses: readonly number[];
  /** ¿Sigue vigente? (no cancelado, no superado, componente vivo). */
  isCurrent(): boolean;
  /** Justo antes de entregar la petición al transporte HTTP. */
  markDispatching(): void;
}

/** Marca de contexto que activa la política estricta en las peticiones de guardado. */
export const SAVE_ATTEMPT = new HttpContextToken<SaveAttemptHandle | null>(
  () => null
);

/** Opciones que los servicios aceptan para participar en un intento de guardado. */
export interface TrackedRequestOptions {
  context?: HttpContext;
}

/** UUID v4 canónico en minúsculas (el backend solo conserva ese formato). */
export function newCorrelationId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export type FailureKind = 'NOT_SENT' | 'REJECTED' | 'UNCERTAIN';

export interface SaveFailure {
  kind: FailureKind;
  /** Mensaje fijo para el operador (nunca texto crudo del backend). */
  message: string;
  /** Para `REJECTED`/`NOT_SENT` de sesión: hace falta volver a iniciar sesión. */
  needsLogin: boolean;
  /**
   * ¿Se puede volver a intentar desde este formulario? `false` es terminal para
   * esta instancia (autorización denegada, resultado incierto o identidad distinta
   * a la del intento). Si además `needsLogin`, el formulario lo habilita el estado
   * de la sesión (`AuthRecoveryService.usable`), no el ejecutor.
   */
  canRetry: boolean;
}

const NOT_SENT_MESSAGES: Record<NotSentReason, string> = {
  ABANDONED:
    'El intento se canceló antes de enviarse. No se registró nada; puede intentarlo de nuevo.',
  PRE_DISPATCH_TIMEOUT:
    'No se pudo preparar el envío a tiempo. No se registró nada; puede intentarlo de nuevo.',
  NOT_AUTHENTICATED:
    'No hay una sesión activa. No se registró nada. Inicie sesión de nuevo.',
  SESSION_CHANGED:
    'La sesión cambió respecto a la de esta pantalla, así que no se envió el guardado. No se registró nada. Por seguridad no se puede guardar desde aquí: salga y abra la atención de nuevo.',
  SESSION_EXITING:
    'Se está cerrando la sesión o abriendo el inicio de sesión, así que no se envió el guardado. No se registró nada.',
  SESSION_EXPIRED:
    'La sesión expiró por inactividad. No se registró nada. Inicie sesión de nuevo.',
  TOKEN_RENEWAL_FAILED:
    'No se pudo renovar la sesión, así que no se envió el guardado. No se registró nada; puede intentarlo de nuevo.',
  SESSION_ENDED:
    'La sesión terminó y no se pudo renovar, así que no se envió el guardado. No se registró nada. Inicie sesión de nuevo.',
  TOKEN_INVALID:
    'La sesión no es válida para enviar el guardado. No se registró nada. Inicie sesión de nuevo.',
  OFFLINE:
    'No hay conexión a internet. No se envió el guardado ni se registró nada; puede intentarlo cuando vuelva la conexión.',
};

const LOGIN_REASONS: ReadonlySet<NotSentReason> = new Set([
  'NOT_AUTHENTICATED',
  'SESSION_EXPIRED',
  'SESSION_ENDED',
  'TOKEN_INVALID',
]);

/** Identidad distinta a la del intento: terminal para el formulario. */
function canRetryAfter(reason: NotSentReason): boolean {
  return reason !== 'SESSION_CHANGED';
}

// Mensajes neutros respecto al flujo: no afirman que se guardó ni que no. Cómo
// conciliar el estado real depende del flujo y lo indica el formulario.
const UNCERTAIN_MESSAGE =
  'No pudimos confirmar si la atención quedó registrada. NO vuelva a guardar desde esta pantalla. ' +
  'Su texto se conserva aquí: cópielo antes de salir. Si la duda continúa, avise a soporte con la referencia indicada.';

const FORBIDDEN_UNATTRIBUTED_MESSAGE =
  'Se respondió «sin permiso» a esta solicitud, pero no podemos confirmar qué parte del sistema respondió ni si la atención quedó registrada. ' +
  'NO vuelva a guardar desde esta pantalla. Su texto se conserva aquí (puede copiarlo). ' +
  'Si debería tener permiso, avise a un administrador o a soporte con la referencia indicada.';

function isAppError(value: unknown): value is AppError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AppError).status === 'number' &&
    typeof (value as AppError).errorCode === 'string'
  );
}

/**
 * Clasifica un fallo según el contrato REAL del backend (verificado en el código
 * fuente de develop `1f41eb40` y contra el backend aislado):
 *
 * - `400 VALIDATION_ERROR`: la validación del cuerpo ocurre antes del controlador.
 *   Reintento permitido tras corregir.
 * - `401`: la cadena de seguridad rechaza antes del controlador. No se vuelve a
 *   despachar hasta que la autenticación se recupere de verdad.
 * - `403`: el control de acceso del backend rechaza antes de ejecutar el método (los
 *   tres guardados exigen `hasRole('DOCTOR')`). Verificado contra el backend
 *   aislado con tokens sin rol de médico (agendador, auditor, paciente): 403 de
 *   cuerpo VACÍO y `WWW-Authenticate: insufficient_scope`, sin cambios en BD y con
 *   un registro de auditoría `DENEGADO`. Es terminal para el formulario.
 *   PERO el cliente no puede atribuir ese 403 al backend: el JS solo lee
 *   `status` y el cuerpo (CORS no expone `WWW-Authenticate`), así que un 403 de
 *   cuerpo vacío (normalizado como `FORBIDDEN`) es indistinguible del de un
 *   intermediario que sí permita CORS. Por eso:
 *     · `ACCESS_DENIED` (JSON de la aplicación, atribuible al backend): REJECTED.
 *     · 403 sin atribución (`FORBIDDEN`): UNCERTAIN con mensaje propio; no se
 *       afirma que no se registró nada. El reintento sigue siendo terminal.
 *   (Un 403 de un intermediario SIN cabeceras CORS ni siquiera es legible: llega
 *   como estado 0 y ya es UNCERTAIN.) Otros 403 con código propio (p. ej.
 *   `APPOINTMENT_ACCESS_DENIED`) no se asumen sin efectos.
 *
 * Todo lo demás es `UNCERTAIN`, incluidos los 500 (el conflicto de estado de una
 * cita ya atendida responde 500 `INTERNAL_ERROR`, indistinguible de un fallo tras
 * efectos parciales), 400 con otro código (p. ej. `INVALID_ARGUMENT`), los 4xx/5xx
 * de intermediarios, la pérdida de respuesta, la cancelación tras el despacho y
 * las respuestas 2xx que no cumplen el contrato.
 */
export function classifySaveError(error: unknown): SaveFailure {
  if (error instanceof SaveNotSentError) {
    return {
      kind: 'NOT_SENT',
      message: NOT_SENT_MESSAGES[error.reason],
      needsLogin: LOGIN_REASONS.has(error.reason),
      canRetry: canRetryAfter(error.reason),
    };
  }
  if (isAppError(error)) {
    if (error.status === 400 && error.errorCode === 'VALIDATION_ERROR') {
      return {
        kind: 'REJECTED',
        message:
          'El servidor rechazó los datos de la atención y no registró nada. Revise la observación e intente de nuevo.',
        needsLogin: false,
        canRetry: true,
      };
    }
    if (error.status === 401) {
      return {
        kind: 'REJECTED',
        message:
          'El servidor no aceptó su sesión y no registró nada. Lo que escribió sigue en pantalla hasta que inicie sesión de nuevo (al hacerlo se perderá: cópielo antes si lo necesita).',
        needsLogin: true,
        canRetry: true,
      };
    }
    if (error.status === 403 && error.errorCode === 'ACCESS_DENIED') {
      return {
        kind: 'REJECTED',
        message:
          'El servidor denegó el permiso para registrar esta atención (por diseño, un rechazo de permiso no registra datos). Esta pantalla no puede volver a intentarlo: salga y avise a un administrador si debería tener acceso. Lo que escribió sigue en pantalla (puede copiarlo).',
        needsLogin: false,
        canRetry: false,
      };
    }
    if (error.status === 403 && error.errorCode === 'FORBIDDEN') {
      return {
        kind: 'UNCERTAIN',
        message: FORBIDDEN_UNATTRIBUTED_MESSAGE,
        needsLogin: false,
        canRetry: false,
      };
    }
  }
  return {
    kind: 'UNCERTAIN',
    message: UNCERTAIN_MESSAGE,
    needsLogin: false,
    canRetry: false,
  };
}

/** Qué envía un intento y cómo se confirma. */
export interface SaveAttemptSpec<T> {
  /** Códigos 2xx que el contrato define como éxito. */
  expectedStatuses: readonly number[];
  /** Crea la petición; DEBE pasar el contexto recibido a `HttpClient`. */
  send: (options: TrackedRequestOptions) => Observable<T>;
  /** Se invoca una sola vez, con el intento aún vigente, al confirmarse. */
  onSaved: (result: T) => void;
}

/**
 * Ejecuta intentos de guardado de forma segura. Una instancia por formulario
 * (se provee en el componente y se destruye con él).
 *
 * Garantías:
 *  - Protección síncrona contra doble acción (clic doble, Enter repetido).
 *  - Cada intento tiene identidad; un intento abandonado nunca despacha después
 *    y sus continuaciones asíncronas tardías no escriben estado.
 *  - Un guardado confirmado es terminal: no se vuelve a habilitar la acción.
 *  - Tras `UNCERTAIN` no se ofrece repetir (la acción queda bloqueada).
 *  - Un éxito tardío confirmado actualiza un intento activo.
 */
@Injectable()
export class SaveAttemptRunner implements OnDestroy {
  readonly outcome = signal<SaveOutcome>('IDLE');
  readonly failure = signal<SaveFailure | null>(null);
  /** La confirmación tarda más de lo normal (la petición sigue activa). */
  readonly pendingNotice = signal(false);
  /** Referencia de diagnóstico del último intento (UUID, sin datos clínicos). */
  readonly correlationId = signal<string | null>(null);

  readonly busy = computed(
    () => this.outcome() === 'PREPARING' || this.outcome() === 'IN_FLIGHT'
  );
  readonly saved = computed(() => this.outcome() === 'SAVED');
  /**
   * ¿Se puede despachar un guardado AHORA? Es la ÚNICA puerta del ejecutor: la usan
   * tanto el botón como {@link start}, de modo que la política no depende de la
   * interfaz. No conoce la autenticación: que la sesión sea utilizable lo exige el
   * interceptor en el camino de ejecución (autoritativo) y el formulario en la UI.
   *
   *  - `IDLE`: siempre.
   *  - `NOT_SENT`/`REJECTED`: solo si `failure.canRetry`.
   *  - `UNCERTAIN`, `SAVED`, en curso: nunca.
   */
  readonly canSave = computed(() => {
    const o = this.outcome();
    if (o !== 'IDLE' && o !== 'NOT_SENT' && o !== 'REJECTED') return false;
    return o === 'IDLE' || this.failure()?.canRetry === true;
  });

  /** ¿Se muestra la acción de guardar? (oculta si es terminal para este formulario). */
  readonly showSaveAction = computed(() => {
    const o = this.outcome();
    if (o === 'UNCERTAIN' || o === 'SAVED') return false;
    return this.failure()?.canRetry !== false;
  });

  private seq = 0;
  private activeId = 0;
  /** Cerrojo síncrono: protege entre la acción y la actualización de señales. */
  private running = false;
  private destroyed = false;
  private dispatching = false;
  private subscription: Subscription | null = null;
  private backstopTimer: ReturnType<typeof setTimeout> | undefined;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly cfg = environment.reliability.save;

  /**
   * Inicia un intento. Devuelve `false` (sin efectos) si ya hay uno en curso, ya se
   * guardó, o la política de reintento no lo permite.
   */
  start<T>(spec: SaveAttemptSpec<T>): boolean {
    if (this.destroyed || this.running || !this.canSave()) return false;
    this.running = true;
    this.dispatching = false;

    const id = ++this.seq;
    this.activeId = id;
    const correlationId = newCorrelationId();
    this.correlationId.set(correlationId);
    this.failure.set(null);
    this.pendingNotice.set(false);
    this.outcome.set('PREPARING');

    const isCurrent = (): boolean =>
      !this.destroyed && this.activeId === id && this.running;

    const handle: SaveAttemptHandle = {
      correlationId,
      expectedStatuses: spec.expectedStatuses,
      isCurrent,
      markDispatching: () => {
        if (!isCurrent() || this.dispatching) return;
        this.dispatching = true;
        this.clearBackstop();
        this.outcome.set('IN_FLIGHT');
        this.noticeTimer = setTimeout(() => {
          if (isCurrent()) this.pendingNotice.set(true);
        }, this.cfg.pendingOutcomeNoticeMs);
      },
    };

    this.backstopTimer = setTimeout(() => {
      if (isCurrent() && !this.dispatching) {
        this.finishFailure(id, new SaveNotSentError('PRE_DISPATCH_TIMEOUT'));
      }
    }, this.cfg.preDispatchBackstopMs);

    const context = new HttpContext().set(SAVE_ATTEMPT, handle);
    let source: Observable<T>;
    try {
      source = spec.send({ context });
    } catch (error) {
      this.finishFailure(id, error);
      return true;
    }

    let got = false;
    const subscription = source.subscribe({
      next: (result) => {
        if (!isCurrent()) return;
        got = true;
        this.finishSaved(id, result, spec);
      },
      error: (error: unknown) => {
        if (!isCurrent()) return;
        this.finishFailure(id, error);
      },
      complete: () => {
        if (!isCurrent() || got) return;
        // Terminó sin confirmación: no se puede afirmar que se guardó.
        this.finishFailure(id, new SaveUnconfirmedError());
      },
    });
    // Un `of(...)` síncrono ya pudo cerrar el intento antes de llegar aquí.
    if (this.activeId === id && this.running) this.subscription = subscription;
    else subscription.unsubscribe();
    return true;
  }

  private finishSaved<T>(
    id: number,
    result: T,
    spec: SaveAttemptSpec<T>
  ): void {
    if (this.activeId !== id) return;
    this.release();
    this.outcome.set('SAVED');
    this.failure.set(null);
    this.pendingNotice.set(false);
    spec.onSaved(result);
  }

  private finishFailure(id: number, error: unknown): void {
    if (this.activeId !== id) return;
    const wasDispatched = this.dispatching;
    this.release();
    this.pendingNotice.set(false);
    const failure = classifySaveError(error);
    // Si el intento llegó a despacharse, un fallo "no enviado" no puede afirmarse.
    const safe =
      failure.kind === 'NOT_SENT' && wasDispatched
        ? classifySaveError(new Error('dispatched'))
        : failure;
    this.failure.set(safe);
    this.outcome.set(safe.kind);
  }

  /** Cierra el intento activo liberando temporizadores y la suscripción. */
  private release(): void {
    this.running = false;
    this.clearBackstop();
    if (this.noticeTimer !== undefined) clearTimeout(this.noticeTimer);
    this.noticeTimer = undefined;
    const subscription = this.subscription;
    this.subscription = null;
    subscription?.unsubscribe();
  }

  private clearBackstop(): void {
    if (this.backstopTimer !== undefined) clearTimeout(this.backstopTimer);
    this.backstopTimer = undefined;
  }

  /**
   * ¿Salir ahora deja un resultado desconocido? Es el caso de una petición ya
   * despachada y sin respuesta, o de un guardado incierto.
   */
  hasUnknownOutcome(): boolean {
    const o = this.outcome();
    return o === 'IN_FLIGHT' || o === 'UNCERTAIN';
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.activeId = -1;
    this.release();
  }
}
