import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { AppHealthService } from './app-health.service';

const HEALTH_URL = `${new URL(environment.apiUrl).origin}/actuator/health`;
const { probeTimeoutMs, retryBaseMs, retryCapMs } =
  environment.reliability.health;

const json = (
  body: unknown,
  init: ResponseInit = {},
  type = 'application/json'
) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': type },
    ...init,
  });

type Responder = (init: RequestInit) => Promise<Response>;

describe('AppHealthService (la sonda es la única autoridad del aviso)', () => {
  let service: AppHealthService;
  let responder: Responder;
  let fetchMock: ReturnType<typeof vi.fn>;
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1); // sin jitter: el techo exacto
    responder = async () => json({ status: 'UP' });
    fetchMock = vi.fn((_url: string, init: RequestInit) => responder(init));
    vi.stubGlobal('fetch', fetchMock);
    service = TestBed.inject(AppHealthService);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Tiempo hasta la siguiente sonda programada (techo del retardo, con random=1). */
  const delayFor = (failures: number) =>
    Math.min(retryCapMs, retryBaseMs * 2 ** failures);

  const down: Responder = async () => json({ status: 'DOWN' }, { status: 503 });
  const up: Responder = async () => json({ status: 'UP' });
  /** Deja el aviso activo mediante un fallo y una sonda fallida. */
  const raiseOverlay = async () => {
    responder = down;
    service.reportFailure();
    await tick();
    expect(service.backendUnreachable()).toBe(true);
  };

  it('un fallo pide una sonda inmediata: GET anónima, sin caché, sin cookies ni redirecciones, al origen del API', async () => {
    service.reportFailure();
    await tick();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(HEALTH_URL);
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(init.redirect).toBe('error');
    expect(JSON.stringify(init.headers)).not.toMatch(/authorization/i);
  });

  it('si la sonda dice UP, un fallo aislado no cubre la aplicación', async () => {
    service.reportFailure();
    await tick();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.backendUnreachable()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si la sonda falla se muestra el aviso y se inicia el sondeo', async () => {
    responder = async () => {
      throw new TypeError('Failed to fetch');
    };
    service.reportFailure();
    await tick();

    expect(service.backendUnreachable()).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
  });

  describe('qué cuenta como disponible (contrato estricto)', () => {
    it('HTTP 200 JSON con status UP limpia el aviso, sin recargar y con claves adicionales', async () => {
      await raiseOverlay();
      responder = async () =>
        json({ status: 'UP', groups: ['liveness', 'readiness'], extra: 1 });

      service.probeNow();
      await tick();

      expect(service.backendUnreachable()).toBe(false);
      expect(vi.getTimerCount()).toBe(0); // no queda sondeo activo
    });

    it('acepta el tipo de contenido propio de Actuator (+json)', async () => {
      await raiseOverlay();
      responder = async () =>
        json(
          { status: 'UP' },
          {},
          'application/vnd.spring-boot.actuator.v3+json'
        );
      service.probeNow();
      await tick();
      expect(service.backendUnreachable()).toBe(false);
    });

    it.each([
      ['status DOWN con 200', async () => json({ status: 'DOWN' })],
      [
        '503 con DOWN (base de datos caída)',
        async () => json({ status: 'DOWN' }, { status: 503 }),
      ],
      [
        '502 HTML del borde',
        async () =>
          new Response('<html>Bad gateway</html>', {
            status: 502,
            headers: { 'content-type': 'text/html' },
          }),
      ],
      [
        '200 HTML (login intermedio)',
        async () =>
          new Response('<html>login</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      ],
      [
        '200 con JSON mal formado',
        async () =>
          new Response('{"status":', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ],
      ['200 JSON con status en minúsculas', async () => json({ status: 'up' })],
      ['200 JSON sin status', async () => json({ ok: true })],
      ['200 JSON que no es objeto', async () => json('UP')],
      ['204 sin cuerpo', async () => new Response(null, { status: 204 })],
      [
        'redirección rechazada (fetch redirect:error)',
        async () => {
          throw new TypeError('Failed to fetch');
        },
      ],
      [
        'respuesta marcada como redirigida',
        async () =>
          Object.defineProperty(json({ status: 'UP' }), 'redirected', {
            value: true,
          }),
      ],
      [
        'error de red',
        async () => {
          throw new TypeError('Failed to fetch');
        },
      ],
    ] as [string, Responder][])(
      'no cuenta como disponible: %s (el fallo cubre la aplicación)',
      async (_name, r) => {
        responder = r;
        service.reportFailure();
        await tick();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(service.backendUnreachable()).toBe(true);
      }
    );

    it('una sonda sin respuesta vence a los 5 s y cuenta como fallida', async () => {
      responder = (init) =>
        new Promise((_, reject) =>
          init.signal!.addEventListener('abort', () =>
            reject(new Error('timeout'))
          )
        );
      service.reportFailure();
      await tick();
      expect(service.backendUnreachable()).toBe(false); // aún verificando

      await tick(probeTimeoutMs);

      expect(service.backendUnreachable()).toBe(true);
      expect(vi.getTimerCount()).toBe(1); // y se vuelve a programar
    });

    it('un cuerpo que se queda a medias también vence', async () => {
      responder = async (init) =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new TextEncoder().encode('{"stat'));
              init.signal!.addEventListener('abort', () =>
                c.error(new Error('timeout'))
              );
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      service.reportFailure();
      await tick();

      await tick(probeTimeoutMs);

      expect(service.backendUnreachable()).toBe(true);
    });
  });

  describe('una sola sonda a la vez', () => {
    it('muchos fallos, «Reintentar» y eventos de conexión con una sonda en curso no abren otra', async () => {
      let release!: () => void;
      responder = () =>
        new Promise<Response>(
          (resolve) => (release = () => resolve(json({ status: 'UP' })))
        );
      service.reportFailure();
      await tick();

      service.reportFailure();
      service.reportFailure();
      service.probeNow();
      window.dispatchEvent(new Event('online'));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      release();
      await tick();
      expect(service.backendUnreachable()).toBe(false);
    });

    it('una caída real durante la sonda no queda oculta: se verifica otra vez', async () => {
      let release!: () => void;
      responder = () =>
        new Promise<Response>(
          (resolve) => (release = () => resolve(json({ status: 'UP' })))
        );
      service.reportFailure(); // sonda 1 (colgada)
      await tick();
      service.reportFailure(); // llega otro fallo con la sonda 1 en vuelo
      release(); // la sonda 1, anterior a ese fallo, responde UP
      await tick();
      expect(service.backendUnreachable()).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      responder = down; // el backend sí había caído
      await tick(retryBaseMs);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(service.backendUnreachable()).toBe(true);
    });

    it('con el aviso activo, los fallos nuevos no abren sondas aparte', async () => {
      await raiseOverlay();
      const calls = fetchMock.mock.calls.length;

      for (let i = 0; i < 5; i++) service.reportFailure();
      await tick();

      expect(fetchMock.mock.calls.length).toBe(calls);
    });
  });

  describe('sondeo acotado con el aviso activo', () => {
    it('el espaciado crece de forma exponencial, con tope, sin sondeo continuo', async () => {
      await raiseOverlay();

      const startedAt: number[] = [];
      for (let i = 0; i < 8; i++) {
        const before = fetchMock.mock.calls.length;
        const t0 = Date.now();
        await tick(delayFor(i) - 1);
        expect(fetchMock.mock.calls.length).toBe(before); // aún no
        await tick(1);
        expect(fetchMock.mock.calls.length).toBe(before + 1);
        startedAt.push(Date.now() - t0);
      }

      expect(startedAt[0]).toBe(retryBaseMs);
      expect(Math.max(...startedAt)).toBeLessThanOrEqual(retryCapMs);
      expect(startedAt.at(-1)).toBe(retryCapMs);
    });

    it('con jitter, el retardo cae en [50 %, 100 %] del techo', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await raiseOverlay();
      const calls = fetchMock.mock.calls.length;

      await tick(retryBaseMs / 2 - 1);
      expect(fetchMock.mock.calls.length).toBe(calls);
      await tick(1);
      expect(fetchMock.mock.calls.length).toBe(calls + 1);
    });

    it('«Reintentar» y el regreso de la conexión o de la pestaña sondean de inmediato, sin recargar', async () => {
      await raiseOverlay();
      const calls = fetchMock.mock.calls.length;

      responder = up;
      service.probeNow();
      await tick();

      expect(fetchMock.mock.calls.length).toBe(calls + 1);
      expect(service.backendUnreachable()).toBe(false);

      // vuelve a caer y la conexión regresa
      await raiseOverlay();
      responder = up;
      window.dispatchEvent(new Event('online'));
      await tick();
      expect(service.backendUnreachable()).toBe(false);
    });

    it('sin aviso activo, los eventos de conexión no sondean', async () => {
      window.dispatchEvent(new Event('online'));
      await tick(60_000);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('fallos tardíos y fallos nuevos', () => {
    it('un fallo tardío tras una recuperación solo provoca una sonda: con el backend activo no reactiva el aviso', async () => {
      await raiseOverlay();
      responder = up;
      service.probeNow();
      await tick();
      expect(service.backendUnreachable()).toBe(false);
      const calls = fetchMock.mock.calls.length;

      service.reportFailure(); // la petición despachada durante la caída falla tarde
      await tick();

      expect(fetchMock.mock.calls.length).toBe(calls + 1);
      expect(service.backendUnreachable()).toBe(false);
    });

    it('un fallo tras una recuperación con el backend caído de nuevo vuelve a mostrar el aviso', async () => {
      await raiseOverlay();
      responder = up;
      service.probeNow();
      await tick();
      expect(service.backendUnreachable()).toBe(false);

      responder = down;
      service.reportFailure();
      await tick();

      expect(service.backendUnreachable()).toBe(true);
    });
  });
});
