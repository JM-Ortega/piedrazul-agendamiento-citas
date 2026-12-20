import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SAVE_ATTEMPT } from '../save/saveAttempt';
import { AppHealthService } from '../services/app-health.service';
import { AuthRecoveryService } from '../services/authRecovery.service';
import { normalizeHttpError, parseBlobErrorBody } from './normalizeHttpError';

/**
 * Interceptor HTTP global de manejo de errores.
 *
 * Captura cualquier error de respuesta, lo normaliza a `AppError` vía
 * `normalizeHttpError`, y lo relanza para que cada componente decida cómo
 * reaccionar (mostrar mensaje, navegar, limpiar campos, etc.).
 *
 * Dos casos se resuelven de forma global, sin intervención de componentes:
 * - Sesión expirada (`UNAUTHORIZED`): redirige a login, salvo que haya texto
 *   clínico protegido en pantalla (ver `AuthRecoveryService`), en cuyo caso se
 *   avisa en el formulario y la redirección se pospone.
 * - Backend inalcanzable (`NETWORK_ERROR`/`OFFLINE`): pide una verificación a
 *   `AppHealthService`; solo si la sonda de salud falla se cubre la UI con un aviso
 *   (que no destruye la UI enrutada y se retira cuando la sonda lo confirma). El
 *   error de la petición llega siempre a quien la hizo.
 *
 * Las peticiones de guardado (marcadas con `SAVE_ATTEMPT`) tienen manejo propio:
 * el error se relanza sin efectos globales de redirección ni de bloqueo; quien
 * guarda decide qué mostrar.
 *
 * Una respuesta o un evento `Sent` NO se toman como prueba de conectividad. Un 401
 * de una petición enviada con un token ya reemplazado por uno vigente es obsoleto
 * y no invalida la sesión recuperada.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const appHealth = inject(AppHealthService);
  const authRecovery = inject(AuthRecoveryService);
  const isSave = req.context.get(SAVE_ATTEMPT) !== null;
  // Token con el que salió la petición: permite reconocer un 401 OBSOLETO (de un
  // token ya reemplazado por uno vigente) y no tratarlo como una sesión rechazada.
  const bearer =
    (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '') || null;

  return next(req).pipe(
    catchError((rawError: HttpErrorResponse) =>
      // Las descargas (`responseType: 'blob'`) traen el error como Blob: se
      // decodifica antes de normalizar para no perder el `errorCode`/`detail`.
      from(parseBlobErrorBody(rawError)).pipe(
        switchMap((error) => {
          const appError = normalizeHttpError(error);
          const unreachable =
            appError.errorCode === 'NETWORK_ERROR' ||
            appError.errorCode === 'OFFLINE';

          if (appError.errorCode === 'UNAUTHORIZED') {
            // Un guardado nunca redirige: el formulario informa y conserva el texto.
            if (isSave) authRecovery.markSessionInvalid(bearer);
            else authRecovery.handleUnauthorized(bearer);
          }
          // El aviso global lo decide la sonda; el error sigue llegando a quien llamó.
          if (unreachable) appHealth.reportFailure();

          return throwError(() => appError);
        })
      )
    )
  );
};
