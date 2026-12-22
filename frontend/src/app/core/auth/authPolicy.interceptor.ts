import {
  HttpEvent,
  HttpEventType,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import Keycloak from 'keycloak-js';
import {
  addAuthorizationHeader,
  conditionallyUpdateToken,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
} from 'keycloak-angular';
import {
  defer,
  from,
  mergeMap,
  Observable,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  NotSentReason,
  SAVE_ATTEMPT,
  SaveAttemptHandle,
  SaveNotSentError,
  SaveUnconfirmedError,
} from '../save/saveAttempt';
import { AuthRecoveryService } from '../services/authRecovery.service';
import { SessionInactivityService } from '../services/sessionInactivity.service';

const CORRELATION_HEADER = 'X-Correlation-Id';

interface BearerCondition {
  urlPattern: RegExp;
  httpMethods?: string[];
  bearerPrefix?: string;
  authorizationHeaderName?: string;
  shouldUpdateToken?: (req: HttpRequest<unknown>) => boolean;
}

/** Mismo criterio de coincidencia que `includeBearerTokenInterceptor`. */
function matches(req: HttpRequest<unknown>, c: BearerCondition): boolean {
  const methods = c.httpMethods ?? [];
  const methodOk =
    methods.length === 0 ||
    methods.join().indexOf(req.method.toUpperCase()) > -1;
  return methodOk && c.urlPattern.test(req.url);
}

/**
 * Antes de despachar un guardado: ¿alguna condición lo impide por completo?
 * Devuelve el motivo, o `null` si todo está en orden. Solo lee estado; no cambia nada.
 */
function blockingReason(
  keycloak: Keycloak,
  inactivity: SessionInactivityService,
  auth: AuthRecoveryService,
  handle: SaveAttemptHandle
): NotSentReason | null {
  if (!handle.isCurrent()) return 'ABANDONED';
  // Cierre de sesión o login ya iniciado: un guardado aún no despachado no sale.
  // (Uno ya despachado no pasa por aquí y no se reinterpreta.)
  if (auth.isLeaving()) return 'SESSION_EXITING';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'OFFLINE';
  }
  if (inactivity.expired()) return 'SESSION_EXPIRED';
  if (!keycloak.authenticated || !keycloak.token) return 'NOT_AUTHENTICATED';
  // Una sesión ya rechazada (401) o perdida no despacha ninguna mutación hasta que
  // se recupere de verdad (otro token vigente de la misma sesión autenticada).
  if (auth.isKnownInvalid()) return 'TOKEN_INVALID';
  return null;
}

/**
 * Decisión ÚNICA de renovación de un guardado:
 *  - token con validez suficiente → se usa el vigente, sin red;
 *  - si hace falta renovar → se espera la renovación acotada
 *    (`refreshDeadline`); si falla, aborta o vence → `TOKEN_RENEWAL_FAILED`.
 * Nunca se continúa en silencio con el token anterior tras un fallo.
 */
async function renewIfRequired(
  keycloak: Keycloak
): Promise<NotSentReason | null> {
  const minValidity = environment.reliability.refresh.minValiditySeconds;
  let needsRenewal: boolean;
  try {
    needsRenewal = keycloak.isTokenExpired(minValidity);
  } catch {
    return 'NOT_AUTHENTICATED';
  }
  if (!needsRenewal) return null;
  try {
    await keycloak.updateToken(minValidity);
    return null;
  } catch {
    // Si Keycloak rechazó la renovación (400) borró la sesión: reintentar no sirve,
    // hace falta iniciar sesión de nuevo. Si solo falló/venció la red, la sesión
    // sigue en pie y se puede reintentar.
    if (!keycloak.authenticated || !keycloak.token) return 'SESSION_ENDED';
    return 'TOKEN_RENEWAL_FAILED';
  }
}

function strictSave(
  req: HttpRequest<unknown>,
  next: (r: HttpRequest<unknown>) => Observable<HttpEvent<unknown>>,
  keycloak: Keycloak,
  inactivity: SessionInactivityService,
  auth: AuthRecoveryService,
  handle: SaveAttemptHandle,
  condition: BearerCondition
): Observable<HttpEvent<unknown>> {
  const fail = (reason: NotSentReason): Observable<never> => {
    // Una sesión que solo se recupera iniciando sesión de nuevo queda marcada:
    // el formulario no vuelve a habilitar el guardado hasta que se recupere.
    if (
      reason === 'NOT_AUTHENTICATED' ||
      reason === 'TOKEN_INVALID' ||
      reason === 'SESSION_ENDED'
    ) {
      auth.markSessionInvalid();
    }
    return throwError(() => new SaveNotSentError(reason));
  };

  return defer(() => {
    const blocked = blockingReason(keycloak, inactivity, auth, handle);
    if (blocked) return fail(blocked);
    // Identidad (`sub:sid`) con la que empieza el intento: un guardado jamás sale con
    // otra distinta a través de la espera asíncrona de la renovación.
    const startedWith = auth.currentSessionKey();

    return from(renewIfRequired(keycloak)).pipe(
      switchMap((renewalFailure) => {
        // Tramo síncrono: verificar y despachar sin ningún `await` entre medias.
        if (renewalFailure) return fail(renewalFailure);
        const stillBlocked = blockingReason(keycloak, inactivity, auth, handle);
        if (stillBlocked) return fail(stillBlocked);
        if (auth.currentSessionKey() !== startedWith) {
          return fail('SESSION_CHANGED');
        }
        if (!auth.tokenUsable()) return fail('TOKEN_INVALID');

        const prefix = condition.bearerPrefix ?? 'Bearer';
        const headerName = condition.authorizationHeaderName ?? 'Authorization';
        const request = req.clone({
          setHeaders: {
            [headerName]: `${prefix} ${keycloak.token}`,
            [CORRELATION_HEADER]: handle.correlationId,
          },
        });

        handle.markDispatching();
        return next(request).pipe(
          tap((event) => {
            if (event.type === HttpEventType.Response) {
              const status = (event as HttpResponse<unknown>).status;
              if (!handle.expectedStatuses.includes(status)) {
                throw new SaveUnconfirmedError();
              }
            }
          })
        );
      })
    );
  });
}

/**
 * Política de autenticación de las peticiones al API (reemplaza a
 * `includeBearerTokenInterceptor`).
 *
 * - Peticiones de guardado marcadas con `SAVE_ATTEMPT`: ruta ESTRICTA
 *   (decisión única de renovación acotada, verificación de intento vigente,
 *   sesión, inactividad y validez del token inmediatamente antes de despachar;
 *   si no se puede, el intento termina como NOT_SENT y NO se envía nada).
 * - Resto de peticiones: comportamiento compatible con la librería (renovar con
 *   `updateToken()`, tolerar su fallo y adjuntar el token si hay sesión).
 * - URLs fuera del API y sesiones anónimas: sin cambios.
 */
export const authPolicyInterceptor: HttpInterceptorFn = (req, next) => {
  const conditions = (inject(INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG, {
    optional: true,
  }) ?? []) as BearerCondition[];
  const condition = conditions.find((c) => matches(req, c));
  if (!condition) return next(req);

  const keycloak = inject(Keycloak);
  const handle = req.context.get(SAVE_ATTEMPT);
  if (handle) {
    return strictSave(
      req,
      next,
      keycloak,
      inject(SessionInactivityService),
      inject(AuthRecoveryService),
      handle,
      condition
    );
  }

  return from(conditionallyUpdateToken(req, keycloak, condition)).pipe(
    mergeMap(() =>
      keycloak.authenticated
        ? addAuthorizationHeader(req, next, keycloak, condition)
        : next(req)
    )
  );
};
