import Keycloak from 'keycloak-js';
import {
  createRefreshDeadlineFetch,
  installRefreshDeadline,
  keycloakTokenEndpoint,
  RefreshDeadlineError,
} from './refreshDeadline';

const KC = { url: 'https://kc.test', realm: 'piedrazul', clientId: 'cli' };
const TOKEN_URL = keycloakTokenEndpoint(KC);
const DEADLINE = 10_000;

const config = {
  enabled: true,
  timeoutMs: DEADLINE,
  clientId: KC.clientId,
  tokenEndpoint: () => TOKEN_URL,
};

const jwt = (exp: number): string =>
  ['e30', btoa(JSON.stringify({ exp })).replace(/=/g, ''), 'sig'].join('.');
const nowS = (): number => Math.floor(Date.now() / 1000);

function refreshBody(clientId = KC.clientId): URLSearchParams {
  return new URLSearchParams([
    ['grant_type', 'refresh_token'],
    ['refresh_token', 'SECRET-REFRESH-TOKEN'],
    ['client_id', clientId],
  ]);
}

const refreshInit = (extra: RequestInit = {}): RequestInit => ({
  method: 'POST',
  credentials: 'include',
  body: refreshBody(),
  ...extra,
});

/** `fetch` que respeta la señal de aborto, como el del navegador. */
function abortable(
  respond: (signal: AbortSignal) => Promise<Response>
): ReturnType<typeof vi.fn> {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
    respond(init!.signal as AbortSignal)
  );
}

function neverSettles(signal: AbortSignal): Promise<Response> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });
}

describe('refreshDeadline', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  describe('plazo de la renovación', () => {
    it('una renovación sin respuesta vence a los 10 s con RefreshDeadlineError', async () => {
      const base = abortable(neverSettles);
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);

      const result = f(TOKEN_URL, refreshInit());
      const caught = result.catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(DEADLINE - 1);
      expect(base).toHaveBeenCalledTimes(1);
      let settled = false;
      void result.then(
        () => (settled = true),
        () => (settled = true)
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(await caught).toBeInstanceOf(RefreshDeadlineError);
    });

    it('vence aunque el fetch subyacente ignore la señal de aborto', async () => {
      const base = vi.fn(() => new Promise<Response>(() => undefined));
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );

      const caught = f(TOKEN_URL, refreshInit()).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(DEADLINE);
      expect(await caught).toBeInstanceOf(RefreshDeadlineError);
    });

    it('con las cabeceras recibidas pero el cuerpo sin terminar también vence', async () => {
      const base = abortable(async (signal) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"access_to'));
            // nunca cierra: el cuerpo queda a medias
            signal.addEventListener('abort', () =>
              controller.error(signal.reason)
            );
          },
        });
        return new Response(body, { status: 200 });
      });
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);

      const response = await f(TOKEN_URL, refreshInit());
      expect(response.status).toBe(200); // las cabeceras sí llegaron
      const bodyRead = response.json().catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(DEADLINE);

      expect(await bodyRead).toBeInstanceOf(RefreshDeadlineError);
    });

    it('una respuesta completa dentro del plazo se entrega íntegra; el plazo vencido después no la afecta', async () => {
      const payload = { access_token: 'a', refresh_token: 'r' };
      const base = abortable(async () =>
        Response.json(payload, { status: 200, headers: { 'x-test': '1' } })
      );
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);

      const response = await f(TOKEN_URL, refreshInit());

      expect(response.ok).toBe(true);
      expect(response.headers.get('x-test')).toBe('1');
      expect(await response.json()).toEqual(payload);
      // el plazo sigue armado hasta vencer (cubre también la lectura del cuerpo);
      // abortar un cuerpo ya leído no tiene efecto
      await vi.advanceTimersByTimeAsync(DEADLINE);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('una respuesta de error (400) se devuelve sin tocar y sin dejar temporizadores', async () => {
      const original = new Response('{"error":"invalid_grant"}', {
        status: 400,
      });
      const base = abortable(async () => original);
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);

      expect(await f(TOKEN_URL, refreshInit())).toBe(original);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('un rechazo de red se propaga igual y limpia el temporizador', async () => {
      const base = vi.fn(() =>
        Promise.reject(new TypeError('Failed to fetch'))
      );
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );

      await expect(f(TOKEN_URL, refreshInit())).rejects.toThrow(
        'Failed to fetch'
      );
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('cancelación del llamador', () => {
    it('conserva y compone la señal del llamador', async () => {
      const base = abortable(neverSettles);
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);
      const caller = new AbortController();

      const caught = f(TOKEN_URL, refreshInit({ signal: caller.signal })).catch(
        (e: unknown) => e
      );
      const reason = new Error('cancelado por el llamador');
      caller.abort(reason);

      expect(await caught).toBe(reason);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('una señal ya abortada rechaza de inmediato con su motivo', async () => {
      const base = abortable(neverSettles);
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);
      const caller = new AbortController();
      const reason = new Error('ya cancelado');
      caller.abort(reason);

      await expect(
        f(TOKEN_URL, refreshInit({ signal: caller.signal }))
      ).rejects.toBe(reason);
    });
  });

  describe('alcance: solo la renovación del token', () => {
    it('el intercambio del código de autorización pasa sin cambios', async () => {
      const base = vi.fn(async () => new Response('{}'));
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );
      const init: RequestInit = {
        method: 'POST',
        body: new URLSearchParams([
          ['grant_type', 'authorization_code'],
          ['code', 'c'],
          ['client_id', KC.clientId],
        ]),
      };

      await f(TOKEN_URL, init);

      expect(base).toHaveBeenCalledTimes(1);
      expect(base.mock.calls[0]).toEqual([TOKEN_URL, init]);
      expect((base.mock.calls[0] as unknown[])[1]).toBe(init);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each([
      [
        'otro endpoint',
        'https://kc.test/realms/otro/protocol/openid-connect/token',
        refreshInit(),
      ],
      ['GET al endpoint de token', TOKEN_URL, { method: 'GET' }],
      ['otro client_id', TOKEN_URL, refreshInit({ body: refreshBody('otro') })],
      [
        'una URL cualquiera',
        'https://api.test/api/doctor/me',
        { method: 'GET' },
      ],
    ])('%s: pasa sin cambios', async (_name, url, init) => {
      const base = vi.fn(async () => new Response('{}'));
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );

      await f(url, init as RequestInit);

      expect((base.mock.calls[0] as unknown[])[1]).toBe(init);
    });

    it('un objeto Request nunca se inspecciona ni se consume', async () => {
      const base = vi.fn(async () => new Response('{}'));
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );
      const request = new Request(TOKEN_URL, { method: 'POST', body: 'x' });

      await f(request);

      expect(request.bodyUsed).toBe(false);
      expect((base.mock.calls[0] as unknown[])[0]).toBe(request);
    });

    it('el cuerpo con credenciales solo se consulta por grant_type y client_id', async () => {
      const body = refreshBody();
      const get = vi.spyOn(body, 'get');
      const toString = vi.spyOn(body, 'toString');
      const entries = vi.spyOn(body, 'entries');
      const base = abortable(async () => new Response('{}'));
      const f = createRefreshDeadlineFetch(base as typeof fetch, config);

      await f(TOKEN_URL, refreshInit({ body }));

      const keys = get.mock.calls.map((c) => c[0]);
      expect(new Set(keys)).toEqual(new Set(['grant_type', 'client_id']));
      expect(toString).not.toHaveBeenCalled();
      expect(entries).not.toHaveBeenCalled();
    });

    it('un POST al endpoint de token con forma desconocida pasa sin plazo y avisa una vez, sin datos', async () => {
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      const base = vi.fn(async () => new Response('{}'));
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );
      const init: RequestInit = {
        method: 'POST',
        body: 'grant_type=refresh_token&refresh_token=SECRET-REFRESH-TOKEN',
      };

      await f(TOKEN_URL, init);
      await f(TOKEN_URL, init);

      expect((base.mock.calls[0] as unknown[])[1]).toBe(init);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET');
      warn.mockRestore();
    });
  });

  describe('instalación', () => {
    it('desactivado por configuración no instala nada', () => {
      const target = { fetch: vi.fn() as unknown as typeof fetch };
      const original = target.fetch;

      installRefreshDeadline({ ...config, enabled: false }, target);

      expect(target.fetch).toBe(original);
    });

    it('es idempotente y se puede revertir', () => {
      const target = { fetch: vi.fn() as unknown as typeof fetch };
      const original = target.fetch;

      const restore = installRefreshDeadline(config, target);
      const installed = target.fetch;
      installRefreshDeadline(config, target);

      expect(installed).not.toBe(original);
      expect(target.fetch).toBe(installed);
      restore();
      expect(target.fetch).toBe(original);
    });
  });

  /**
   * TRIPWIRE de compatibilidad: ejecuta la `Keycloak` REAL instalada y verifica
   * que su petición de renovación mantiene la forma que el mecanismo reconoce.
   * Si una actualización de `keycloak-js` la cambia, estas pruebas fallan.
   */
  describe('compatibilidad con keycloak-js instalada', () => {
    /** `endpoints` solo existe tras `init()`; sin `onLoad` no hay red ni redirección. */
    async function realKeycloak(): Promise<Keycloak> {
      const kc = new Keycloak(KC);
      await kc.init({ checkLoginIframe: false });
      const exp = nowS() - 60;
      kc.token = jwt(exp);
      kc.tokenParsed = { exp };
      kc.refreshToken = 'SECRET-REFRESH-TOKEN';
      kc.authenticated = true;
      kc.timeSkew = 0;
      return kc;
    }

    afterEach(() => vi.unstubAllGlobals());

    it('el endpoint de token calculado coincide con el de la librería', async () => {
      const kc = (await realKeycloak()) as unknown as {
        endpoints: { token: () => string };
      };
      expect(kc.endpoints.token()).toBe(TOKEN_URL);
    });

    it('la renovación real cumple la forma esperada y recibe el plazo', async () => {
      const seen: { url: unknown; init?: RequestInit }[] = [];
      const base = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        seen.push({ url, init });
        return Response.json({
          access_token: jwt(nowS() + 300),
          refresh_token: jwt(nowS() + 3600),
        });
      });
      vi.stubGlobal(
        'fetch',
        createRefreshDeadlineFetch(base as unknown as typeof fetch, config)
      );

      await expect((await realKeycloak()).updateToken(-1)).resolves.toBe(true);

      expect(seen).toHaveLength(1);
      expect(seen[0].url).toBe(TOKEN_URL);
      expect(seen[0].init?.method).toBe('POST');
      expect(seen[0].init?.credentials).toBe('include');
      // el plazo se aplicó: la petición salió con una señal propia
      expect(seen[0].init?.signal).toBeInstanceOf(AbortSignal);
    });

    it('con la renovación colgada la cola se libera y un intento posterior funciona sin recargar', async () => {
      let calls = 0;
      const base = vi.fn((_u: RequestInfo | URL, init?: RequestInit) => {
        calls++;
        if (calls === 1) return neverSettles(init!.signal as AbortSignal);
        return Promise.resolve(
          Response.json({
            access_token: jwt(nowS() + 300),
            refresh_token: jwt(nowS() + 3600),
          })
        );
      });
      vi.stubGlobal(
        'fetch',
        createRefreshDeadlineFetch(base as unknown as typeof fetch, config)
      );
      const kc = await realKeycloak();

      // dos esperas en cola detrás de la misma renovación colgada
      const first = kc.updateToken(-1).catch((e: unknown) => e);
      const second = kc.updateToken(-1).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(DEADLINE);

      expect(await first).toBeInstanceOf(RefreshDeadlineError);
      expect(await second).toBeInstanceOf(RefreshDeadlineError);
      expect(kc.authenticated).toBe(true); // el fallo no es un 400: no borra la sesión
      expect(kc.refreshToken).toBe('SECRET-REFRESH-TOKEN');

      await expect(kc.updateToken(-1)).resolves.toBe(true);
      expect(calls).toBe(2);
    });

    it('el intercambio inicial real (código) no recibe plazo', async () => {
      const seen: RequestInit[] = [];
      const base = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
        seen.push(init!);
        return Response.json({ access_token: jwt(nowS() + 300) });
      });
      const f = createRefreshDeadlineFetch(
        base as unknown as typeof fetch,
        config
      );

      await f(TOKEN_URL, {
        method: 'POST',
        body: new URLSearchParams([
          ['code', 'c'],
          ['grant_type', 'authorization_code'],
          ['client_id', KC.clientId],
          ['redirect_uri', 'x'],
          ['code_verifier', 'v'],
        ]),
      });

      expect(seen[0].signal).toBeUndefined();
    });
  });
});
