import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Estado global de conectividad con el backend.
 *
 * La sonda al endpoint público de salud es la ÚNICA autoridad: un fallo de petición
 * sin respuesta (`NETWORK_ERROR`/`OFFLINE`) solo pide una verificación
 * ({@link reportFailure}); `backendUnreachable` se activa cuando la sonda falla y SOLO
 * se desactiva cuando una sonda confirma que el backend está activo. Una respuesta
 * cualquiera, o el evento `Sent` de una petición, NO prueban que el backend esté
 * disponible. La petición que falló sigue entregando su error a quien la hizo: la
 * sonda decide únicamente si además se cubre la aplicación con el aviso global.
 *
 * ## Sonda
 * `GET {origen del API}/actuator/health`, anónima, sin caché, sin cookies ni
 * redirecciones, e independiente de la cadena autenticada (no usa `HttpClient`,
 * así que no espera la renovación del token de Keycloak). Se da por buena solo si:
 * HTTP 200, `Content-Type` JSON, cuerpo JSON con `status` exactamente `"UP"`.
 * Claves adicionales se ignoran. Plazo total: `probeTimeoutMs` (red + cuerpo).
 *
 * ## Una sola sonda a la vez
 * Los fallos que llegan con una sonda en curso (o con el aviso ya activo) no abren
 * otra: se anotan y, si la sonda sale bien, se verifica una vez más tras
 * `retryBaseMs`, de modo que una caída real que ocurra durante la sonda no queda
 * oculta. Un fallo tardío tras una recuperación solo provoca una sonda; si el
 * backend está activo no se muestra nada. Con el aviso activo se sondea con
 * espaciado exponencial con jitter y tope, y de inmediato al volver la conexión o
 * la pestaña a primer plano, o al pulsar «Reintentar».
 */
@Injectable({ providedIn: 'root' })
export class AppHealthService {
  /** True mientras la sonda no haya confirmado que el backend responde. */
  readonly backendUnreachable = signal(false);

  private readonly cfg = environment.reliability.health;
  private readonly url = `${new URL(environment.apiUrl).origin}/actuator/health`;

  private probing = false;
  /** Llegó un fallo mientras había una sonda en curso. */
  private failedWhileProbing = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    if (typeof window === 'undefined') return;
    const onOnline = (): void => this.probeNow();
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') this.probeNow();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      this.cancelTimer();
    });
  }

  /**
   * Una petición falló sin respuesta: se verifica la conectividad con una sonda. El
   * aviso global solo aparece si la sonda falla.
   */
  reportFailure(): void {
    if (this.backendUnreachable()) return; // ya se está sondeando con espaciado
    if (this.probing) {
      this.failedWhileProbing = true;
      return;
    }
    void this.runProbe();
  }

  /** Sondea ya (botón «Reintentar», vuelta de la conexión o de la pestaña). */
  probeNow(): void {
    if (!this.backendUnreachable() || this.probing) return;
    this.cancelTimer();
    void this.runProbe();
  }

  /** Próxima sonda tras `delay` ms (por defecto, el espaciado exponencial con jitter). */
  private schedule(delay?: number): void {
    this.cancelTimer();
    const ceiling = Math.min(
      this.cfg.retryCapMs,
      this.cfg.retryBaseMs * 2 ** this.failures
    );
    const wait = delay ?? Math.round(ceiling * (0.5 + Math.random() * 0.5));
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runProbe();
    }, wait);
  }

  private cancelTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async runProbe(): Promise<void> {
    if (this.probing) return;
    this.probing = true;
    this.failedWhileProbing = false;
    let up = false;
    try {
      up = await this.check();
    } finally {
      this.probing = false;
    }

    if (up) {
      if (this.backendUnreachable()) {
        this.backendUnreachable.set(false);
        this.failures = 0;
        this.cancelTimer();
      }
      // Un fallo llegó durante la sonda: puede ser posterior a su respuesta.
      if (this.failedWhileProbing) this.schedule(this.cfg.retryBaseMs);
      return;
    }

    this.backendUnreachable.set(true);
    this.schedule();
    this.failures++;
  }

  private async check(): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.cfg.probeTimeoutMs);
    try {
      const response = await globalThis.fetch(this.url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.status !== 200 || response.redirected) return false;
      const type = response.headers.get('content-type') ?? '';
      if (!/^application\/(json|[\w.+-]+\+json)\s*(;|$)/i.test(type)) {
        return false;
      }
      const body: unknown = await response.json();
      return (
        typeof body === 'object' &&
        body !== null &&
        (body as { status?: unknown }).status === 'UP'
      );
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
