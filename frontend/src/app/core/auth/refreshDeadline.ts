/**
 * Plazo acotado para la renovación del token de Keycloak.
 *
 * ## Problema
 * `keycloak-js` renueva el token con un `fetch` sin plazo y una cola compartida
 * (`#refreshQueue`): mientras ese `fetch` no se resuelva, ninguna otra llamada a
 * `updateToken()` avanza, y el interceptor de `keycloak-angular` espera por ellas
 * antes de despachar cada petición autenticada. Una renovación colgada deja a la
 * pestaña entera sin enviar nada.
 *
 * ## Mecanismo
 * Se envuelve `fetch` global y se acota SOLO la petición que cumple TODO esto:
 *  - URL exactamente igual al endpoint de token configurado;
 *  - método POST;
 *  - cuerpo `URLSearchParams` con `grant_type=refresh_token` y el `client_id`
 *    esperado (se consultan solo esos dos campos; el cuerpo no se lee, no se copia
 *    ni se registra, y nunca se toca `refresh_token`).
 * Cualquier otra petición (en particular el intercambio del código de autorización,
 * `grant_type=authorization_code`) pasa SIN CAMBIOS.
 *
 * El plazo cubre la espera de la red Y la lectura del cuerpo de la respuesta: la
 * respuesta se entrega sin modificar y el temporizador sigue armado, de modo que
 * un cuerpo que se queda a medias también se corta por la misma señal (semántica
 * nativa de `fetch`, que además cierra la conexión). Verificado en un navegador
 * real (Chromium) con la `Keycloak` real: espera previa a las cabeceras y durante el
 * cuerpo, cancelación efectiva de la conexión, cola liberada, nueva renovación
 * correcta y respeto de la cancelación del llamador. Al vencer antes de las
 * cabeceras el `fetch` rechaza con {@link RefreshDeadlineError}; durante el cuerpo,
 * con el error de aborto del navegador. `keycloak-js` trata ambos como cualquier
 * fallo de renovación: vacía la cola rechazando a todos los que esperan, conserva
 * el token actual (no es un 400) y permite un nuevo intento sin recargar la página.
 * Las señales de cancelación del llamador se respetan y se componen con la propia.
 *
 * ## Acoplamiento con la rotación del refresh token (REQUISITO DE DESPLIEGUE)
 * Abortar en el navegador NO cancela la renovación en el servidor. Si el realm
 * rotara los refresh tokens (`revokeRefreshToken=true`, `refreshTokenMaxReuse=0`),
 * una renovación que el servidor atendió pero cuya respuesta se descartó por
 * plazo dejaría al cliente con un refresh token ya consumido: el siguiente intento
 * recibiría `invalid_grant` (400) y `keycloak-js` borraría la sesión. Por eso este
 * plazo SOLO es seguro mientras la rotación esté desactivada (estado verificado el
 * 2026-12-18: `revoke_refresh_token=false`, `refresh_token_max_reuse=0`).
 * Verificar de nuevo antes de activar en producción; si se activa la rotación,
 * desactivar este mecanismo con `environment.reliability.refresh.deadlineEnabled`.
 *
 * ## Verificación de compatibilidad (tripwire)
 * `refreshDeadline.spec.ts` ejecuta la `Keycloak` real de la versión instalada y
 * comprueba que su petición de renovación sigue teniendo la forma que este módulo
 * reconoce. En tiempo de ejecución, un POST al endpoint de token con un cuerpo de
 * forma desconocida se deja pasar sin plazo y se avisa una sola vez (sin datos).
 */

/**
 * Endpoint de token de `keycloak-js` para una configuración `{url, realm}` sin
 * `oidcProvider` (el caso de esta aplicación). `refreshDeadline.spec.ts` comprueba
 * que coincide con `Keycloak.endpoints.token()` de la versión instalada.
 */
export function keycloakTokenEndpoint(config: {
  url: string;
  realm: string;
}): string {
  return `${config.url.replace(/\/+$/, '')}/realms/${encodeURIComponent(config.realm)}/protocol/openid-connect/token`;
}

/** Se rechaza con este error cuando vence el plazo de la renovación. */
export class RefreshDeadlineError extends Error {
  constructor() {
    super('La renovación de la sesión superó el plazo permitido.');
    this.name = 'RefreshDeadlineError';
  }
}

export interface RefreshDeadlineConfig {
  /** Si es `false`, {@link installRefreshDeadline} no instala nada. */
  enabled: boolean;
  /** Plazo total de la petición, incluida la lectura del cuerpo. */
  timeoutMs: number;
  /** Endpoint de token configurado, resuelto en cada llamada. */
  tokenEndpoint: () => string | null | undefined;
  /** `client_id` esperado en la petición de renovación. */
  clientId: string;
}

type FetchFn = typeof fetch;

const MARK = Symbol.for('piedrazul.refreshDeadline');

function normalizeUrl(value: string): string | null {
  try {
    return new URL(value, globalThis.location?.href).href;
  } catch {
    return null;
  }
}

function inputUrl(input: RequestInfo | URL): string | null {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return null; // `Request`: nunca se inspecciona ni se consume
}

type Classification = 'refresh' | 'unrecognised-shape' | 'other';

function classify(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  config: RefreshDeadlineConfig
): Classification {
  const raw = inputUrl(input);
  const endpoint = config.tokenEndpoint();
  if (!raw || !endpoint) return 'other';
  const url = normalizeUrl(raw);
  if (!url || url !== normalizeUrl(endpoint)) return 'other';
  if ((init?.method ?? '').toUpperCase() !== 'POST') return 'other';

  const body = init?.body;
  if (!(body instanceof URLSearchParams)) return 'unrecognised-shape';
  const grant = body.get('grant_type');
  if (grant !== 'refresh_token') {
    // `authorization_code` (intercambio inicial) y cualquier otro: sin cambios.
    return grant === null ? 'unrecognised-shape' : 'other';
  }
  return body.get('client_id') === config.clientId
    ? 'refresh'
    : 'unrecognised-shape';
}

/**
 * Crea el `fetch` con plazo. Exportada para pruebas; la aplicación usa
 * {@link installRefreshDeadline}.
 */
export function createRefreshDeadlineFetch(
  base: FetchFn,
  config: RefreshDeadlineConfig
): FetchFn {
  let warned = false;

  const wrapped = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const kind = classify(input, init, config);
    if (kind === 'unrecognised-shape' && !warned) {
      warned = true;
      console.warn(
        '[refresh-deadline] Petición al endpoint de token con forma no reconocida: se envía sin plazo.'
      );
    }
    if (kind !== 'refresh') return base(input, init);

    const controller = new AbortController();
    const caller = init?.signal ?? null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onCallerAbort: (() => void) | undefined;

    // Rechaza en cuanto la señal propia se aborta (plazo o cancelación del
    // llamador), aunque el `fetch` subyacente no la respete.
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        'abort',
        () => reject(controller.signal.reason),
        { once: true }
      );
    });
    aborted.catch(() => undefined); // evita "unhandled rejection" si nadie espera

    const cleanup = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      if (caller && onCallerAbort) {
        caller.removeEventListener('abort', onCallerAbort);
      }
    };

    if (caller) {
      if (caller.aborted) {
        controller.abort(caller.reason);
      } else {
        onCallerAbort = () => controller.abort(caller.reason);
        caller.addEventListener('abort', onCallerAbort, { once: true });
      }
    }
    timer = setTimeout(() => {
      controller.abort(new RefreshDeadlineError());
      cleanup();
    }, config.timeoutMs);

    let response: Response;
    try {
      response = await Promise.race([
        base(input, { ...init, signal: controller.signal }),
        aborted,
      ]);
    } catch (error) {
      cleanup();
      throw error;
    }

    // Respuesta de error (p. ej. 400): `keycloak-js` no lee su cuerpo.
    if (!response.ok || !response.body) {
      cleanup();
      return response;
    }

    // Respuesta correcta: se entrega tal cual. El temporizador sigue armado: si el
    // cuerpo se queda a medias, la misma señal aborta su lectura y cierra la
    // conexión (semántica nativa de `fetch`); si ya se leyó, abortar no tiene efecto.
    return response;
  }) as FetchFn;

  (wrapped as unknown as Record<symbol, boolean>)[MARK] = true;
  return wrapped;
}

/**
 * Instala el plazo sobre `target.fetch` (por defecto `globalThis`). Es idempotente
 * y devuelve la función que restituye el `fetch` original.
 */
export function installRefreshDeadline(
  config: RefreshDeadlineConfig,
  target: { fetch: FetchFn } = globalThis
): () => void {
  if (!config.enabled) return () => undefined;
  const current = target.fetch;
  if ((current as unknown as Record<symbol, boolean>)[MARK]) {
    return () => undefined;
  }
  target.fetch = createRefreshDeadlineFetch(current.bind(globalThis), config);
  const installed = target.fetch;
  return () => {
    if (target.fetch === installed) target.fetch = current;
  };
}
