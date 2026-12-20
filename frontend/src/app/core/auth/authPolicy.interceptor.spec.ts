import {
  HttpRequest,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import {
  createInterceptorCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
} from 'keycloak-angular';
import { environment } from '../../../environments/environment';
import { errorInterceptor } from '../interceptors/error.interceptor';
import {
  SAVE_ATTEMPT,
  SaveAttemptRunner,
  SaveOutcome,
} from '../save/saveAttempt';
import { AppHealthService } from '../services/app-health.service';
import { AuthRecoveryService } from '../services/authRecovery.service';
import { DoctorService } from '../services/doctor.service';
import { SessionInactivityService } from '../services/sessionInactivity.service';
import { authPolicyInterceptor } from './authPolicy.interceptor';
import {
  installRefreshDeadline,
  keycloakTokenEndpoint,
} from './refreshDeadline';

const API = environment.apiUrl;
const TOKEN_URL = keycloakTokenEndpoint(environment.keycloak);
const HEALTH_URL = `${new URL(API).origin}/actuator/health`;
const { refresh, save } = environment.reliability;
const CANONICAL_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const b64 = (o: unknown): string => btoa(JSON.stringify(o)).replace(/=/g, '');
const nowS = (): number => Math.floor(Date.now() / 1000);
/** JWT sin firma de prueba (solo datos sintéticos). */
const jwt = (claims: Record<string, unknown>): string =>
  ['e30', b64(claims), 'sig'].join('.');
const claims = (expInS: number, sub = 'u1') => ({
  iat: nowS(),
  exp: nowS() + expInS,
  sub,
  sid: 's1',
});

const tokenResponse = (expInS: number, sub = 'u1') =>
  Response.json({
    access_token: jwt(claims(expInS, sub)),
    refresh_token: jwt(claims(3600, sub)),
  });

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

function abortableHang(init?: RequestInit): Promise<Response> {
  const signal = init?.signal as AbortSignal;
  return new Promise((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    })
  );
}

interface World {
  kc: Keycloak;
  http: HttpTestingController;
  doctors: DoctorService;
  health: AppHealthService;
  recovery: AuthRecoveryService;
  runner: SaveAttemptRunner;
  login: ReturnType<typeof vi.fn>;
  inactivity: { value: boolean };
  /** Respuesta del endpoint de token (reemplazable por prueba). */
  tokenFetch: { impl: FetchImpl };
  /** Respuesta de la sonda de salud (reemplazable por prueba). */
  healthProbe: { impl: FetchImpl };
  fetchCalls: string[];
}

async function setup(
  opts: { tokenExpiresInS?: number; deadline?: boolean } = {}
): Promise<World> {
  const fetchCalls: string[] = [];
  const tokenFetch = { impl: (async () => tokenResponse(300)) as FetchImpl };
  const healthProbe = {
    impl: (async () => Response.json({ status: 'UP' })) as FetchImpl,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      fetchCalls.push(String(url));
      if (url === TOKEN_URL) return tokenFetch.impl(url, init);
      if (url === HEALTH_URL) return healthProbe.impl(url, init);
      throw new Error(`fetch inesperado: ${url}`);
    })
  );
  const restoreFetch = installRefreshDeadline({
    enabled: opts.deadline ?? true,
    timeoutMs: refresh.deadlineMs,
    clientId: environment.keycloak.clientId,
    tokenEndpoint: () => TOKEN_URL,
  });

  const kc = new Keycloak(environment.keycloak);
  await kc.init({ checkLoginIframe: false });
  const expires = opts.tokenExpiresInS ?? 300;
  const c = claims(expires);
  kc.token = jwt(c);
  kc.tokenParsed = c;
  kc.refreshToken = jwt(claims(3600));
  kc.authenticated = true;
  kc.timeSkew = 0;
  const login = vi.fn().mockResolvedValue(undefined);
  kc.login = login as unknown as Keycloak['login'];

  const inactivity = { value: false };
  TestBed.configureTestingModule({
    providers: [
      { provide: Keycloak, useValue: kc },
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [
          createInterceptorCondition({
            urlPattern: new RegExp(
              `^${API.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\/.*)?$`,
              'i'
            ),
            bearerPrefix: 'Bearer',
          }),
        ],
      },
      {
        provide: SessionInactivityService,
        useValue: { expired: () => inactivity.value },
      },
      provideHttpClient(
        withInterceptors([authPolicyInterceptor, errorInterceptor])
      ),
      provideHttpClientTesting(),
    ],
  });
  const recovery = TestBed.inject(AuthRecoveryService);
  const runner = new SaveAttemptRunner();
  const world: World = {
    kc,
    http: TestBed.inject(HttpTestingController),
    doctors: TestBed.inject(DoctorService),
    health: TestBed.inject(AppHealthService),
    recovery,
    runner,
    login,
    inactivity,
    tokenFetch,
    healthProbe,
    fetchCalls,
  };
  (world as unknown as { restoreFetch: () => void }).restoreFetch =
    restoreFetch;
  return world;
}

/** El backend responde 200 con cuerpo vacío; `flush(null)` por omisión sería 204. */
const OK = { status: 200, statusText: 'OK' };
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const isPut = (r: HttpRequest<unknown>) =>
  r.method === 'PUT' && r.url.endsWith('/appointments/apt-1/mark-as-attended');

function saveScheduled(w: World, description: string | null = 'obs sintética') {
  w.runner.start({
    expectedStatuses: [200],
    send: (o) => w.doctors.updateAppointmentAsAttended('apt-1', description, o),
    onSaved: vi.fn(),
  });
}

function outcome(w: World): SaveOutcome {
  return w.runner.outcome();
}

describe('authPolicyInterceptor + guardado (Keycloak real, interceptores reales)', () => {
  let w: World;
  const start = async (opts?: Parameters<typeof setup>[0]) => {
    w = await setup(opts);
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    w.runner.ngOnDestroy();
    (w as unknown as { restoreFetch: () => void }).restoreFetch();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('camino normal', () => {
    it('token vigente: UN solo PUT con el token actual, correlación UUID y sin renovar', async () => {
      await start({ tokenExpiresInS: 300 });
      const current = w.kc.token;

      saveScheduled(w);
      await tick();

      const req = w.http.expectOne(isPut);
      expect(req.request.headers.get('Authorization')).toBe(
        `Bearer ${current}`
      );
      const cid = req.request.headers.get('X-Correlation-Id')!;
      expect(cid).toMatch(CANONICAL_UUID);
      expect(cid).toBe(w.runner.correlationId());
      expect(req.request.body).toEqual({ description: 'obs sintética' });
      expect(w.fetchCalls).toEqual([]); // sin renovación
      expect(outcome(w)).toBe('IN_FLIGHT');

      req.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
      w.http.verify();
    });

    it('con validez inferior al umbral (30 s) renueva UNA vez y envía con el token nuevo', async () => {
      await start({ tokenExpiresInS: 20 });
      w.tokenFetch.impl = async () => tokenResponse(300);

      saveScheduled(w);
      await tick();

      const req = w.http.expectOne(isPut);
      expect(w.fetchCalls.filter((u) => u === TOKEN_URL)).toHaveLength(1);
      expect(req.request.headers.get('Authorization')).toBe(
        `Bearer ${w.kc.token}`
      );
      expect(w.kc.token).not.toBeUndefined();
      req.flush(null, OK);
    });

    it('con validez superior al umbral usa el token vigente aunque falte poco para el estándar de la librería', async () => {
      await start({ tokenExpiresInS: 40 });

      saveScheduled(w);
      await tick();

      w.http.expectOne(isPut).flush(null, OK);
      expect(w.fetchCalls).toEqual([]);
    });
  });

  describe('renovación colgada o fallida → NOT_SENT', () => {
    it('renovación sin respuesta: a los 10 s no se envió nada, NOT_SENT, y la cola se recupera', async () => {
      await start({ tokenExpiresInS: -60 });
      w.tokenFetch.impl = async (_u, init) => abortableHang(init);

      saveScheduled(w);
      await tick(refresh.deadlineMs - 1);
      expect(outcome(w)).toBe('PREPARING');
      w.http.expectNone(isPut);

      await tick(1);
      expect(outcome(w)).toBe('NOT_SENT');
      w.http.expectNone(isPut);
      expect(w.runner.canSave()).toBe(true);

      // intento legítimo posterior, sin recargar
      w.tokenFetch.impl = async () => tokenResponse(300);
      saveScheduled(w);
      await tick();
      const req = w.http.expectOne(isPut);
      expect(req.request.headers.get('Authorization')).toBe(
        `Bearer ${w.kc.token}`
      );
      req.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });

    it('sin plazo de renovación, el límite previo al envío (15 s) descarta el intento y la respuesta tardía NO lo despacha', async () => {
      await start({ tokenExpiresInS: -60, deadline: false });
      let release!: (r: Response) => void;
      w.tokenFetch.impl = () =>
        new Promise<Response>((resolve) => (release = resolve));

      saveScheduled(w);
      await tick(save.preDispatchBackstopMs);
      expect(outcome(w)).toBe('NOT_SENT');

      release(tokenResponse(300)); // la renovación termina tarde
      await tick(1000);

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      w.http.verify();
    });

    it('renovación con error de red: NOT_SENT; el token anterior NO se usa en silencio', async () => {
      await start({ tokenExpiresInS: -60 });
      w.tokenFetch.impl = async () => {
        throw new TypeError('Failed to fetch');
      };

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.message).toContain('No se registró nada');
    });

    it('renovación exigida (quedan 20 s < 30 s) que falla: NOT_SENT aunque el token anterior aún no haya vencido', async () => {
      await start({ tokenExpiresInS: 20 });
      w.tokenFetch.impl = async () => {
        throw new TypeError('Failed to fetch');
      };

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut); // el token viejo seguía siendo válido, pero no se usa
      expect(outcome(w)).toBe('NOT_SENT');
    });

    it('renovación exigida (quedan 20 s) que no responde: a los 10 s NOT_SENT sin enviar el token viejo', async () => {
      await start({ tokenExpiresInS: 20 });
      w.tokenFetch.impl = async (_u, init) => abortableHang(init);

      saveScheduled(w);
      await tick(refresh.deadlineMs);

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
    });

    it('renovación rechazada (400 invalid_grant): NOT_SENT y la sesión queda invalidada por la librería', async () => {
      await start({ tokenExpiresInS: -60 });
      w.tokenFetch.impl = async () =>
        new Response('{"error":"invalid_grant"}', { status: 400 });

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.kc.authenticated).toBe(false);
    });

    it('renovación que devuelve un token ya vencido: NOT_SENT (token no válido)', async () => {
      await start({ tokenExpiresInS: -60 });
      w.tokenFetch.impl = async () => tokenResponse(-120);

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
    });

    it('esperas concurrentes: con una renovación tardía hay exactamente un PUT y una lectura, una sola renovación', async () => {
      await start({ tokenExpiresInS: -60 });
      let release!: (r: Response) => void;
      w.tokenFetch.impl = () =>
        new Promise<Response>((resolve) => (release = resolve));

      saveScheduled(w);
      w.doctors.getMe(true).subscribe();
      await tick(5000);
      w.http.expectNone(() => true);

      release(tokenResponse(300));
      await tick();

      w.http.expectOne(isPut).flush(null, OK);
      w.http.expectOne((r) => r.url.endsWith('/doctor/me')).flush({});
      expect(w.fetchCalls.filter((u) => u === TOKEN_URL)).toHaveLength(1);
      w.http.verify();
    });

    it('con la renovación colgada, el resto de consumidores sigue como antes (token anterior) y el guardado no se envía', async () => {
      await start({ tokenExpiresInS: -60 });
      const stale = w.kc.token;
      w.tokenFetch.impl = async (_u, init) => abortableHang(init);

      saveScheduled(w);
      w.doctors.getMe(true).subscribe({ error: () => undefined });
      await tick(refresh.deadlineMs);

      w.http.expectNone(isPut);
      const read = w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
      expect(read.request.headers.get('Authorization')).toBe(`Bearer ${stale}`);
      expect(read.request.headers.has('X-Correlation-Id')).toBe(false);
      read.flush({});
    });
  });

  describe('sesión y políticas obligatorias', () => {
    it('cambio de sesión durante la renovación: NOT_SENT y no se envía con otra identidad', async () => {
      await start({ tokenExpiresInS: -60 });
      w.tokenFetch.impl = async () => tokenResponse(300, 'otro-usuario');

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.message).toContain('sesión cambió');
    });

    it('inactividad vencida ANTES de iniciar: no se envía nada', async () => {
      await start();
      w.inactivity.value = true;

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT'); // el interceptor lo impide, no el ejecutor
      expect(w.runner.failure()?.needsLogin).toBe(true);
    });

    it('inactividad vencida DURANTE la preparación: NOT_SENT y no se envía', async () => {
      await start({ tokenExpiresInS: -60 });
      let release!: (r: Response) => void;
      w.tokenFetch.impl = () =>
        new Promise<Response>((resolve) => (release = resolve));

      saveScheduled(w);
      await tick(1000);
      w.inactivity.value = true; // vence mientras se renueva
      release(tokenResponse(300));
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.needsLogin).toBe(true);
    });

    it('cierre de sesión iniciado ANTES de iniciar: no se envía nada y el motivo es preciso', async () => {
      await start();
      w.recovery.beginLeaving(); // AppService.logout()

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.message).toContain('cerrando la sesión');
      expect(w.runner.failure()?.message).not.toContain('intentarlo de nuevo');
      expect(w.runner.failure()?.needsLogin).toBe(false);
    });

    it('cierre de sesión iniciado DURANTE una renovación pendiente: la renovación que llega después NO despacha', async () => {
      await start({ tokenExpiresInS: -60 });
      let release!: (r: Response) => void;
      w.tokenFetch.impl = () =>
        new Promise<Response>((resolve) => (release = resolve));

      saveScheduled(w);
      await tick(1000);
      expect(outcome(w)).toBe('PREPARING');
      w.recovery.beginLeaving(); // AppService.logout() mientras se renueva
      release(tokenResponse(300));
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.message).toContain('cerrando la sesión');
    });

    it('login iniciado durante la renovación pendiente tampoco despacha', async () => {
      await start({ tokenExpiresInS: -60 });
      let release!: (r: Response) => void;
      w.tokenFetch.impl = () =>
        new Promise<Response>((resolve) => (release = resolve));

      saveScheduled(w);
      await tick(1000);
      w.recovery.login();
      release(tokenResponse(300));
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
    });

    it('si el cierre de sesión no pudo iniciarse (endLeaving), el guardado vuelve a poder enviarse', async () => {
      await start();
      w.recovery.beginLeaving();
      saveScheduled(w);
      await tick();
      expect(outcome(w)).toBe('NOT_SENT');
      expect(w.runner.failure()?.canRetry).toBe(true);

      w.recovery.endLeaving();
      saveScheduled(w);
      await tick();
      w.http.expectOne(isPut).flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });

    it('un guardado YA despachado antes del cierre de sesión no se cancela ni se reinterpreta', async () => {
      await start();
      saveScheduled(w);
      await tick();
      const req = w.http.expectOne(isPut);
      expect(outcome(w)).toBe('IN_FLIGHT');

      w.recovery.beginLeaving(); // logout después del despacho
      await tick();
      expect(outcome(w)).toBe('IN_FLIGHT');

      req.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });

    it('sesión cerrada (no autenticado): no se envía nada', async () => {
      await start();
      w.kc.authenticated = false;

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
    });

    it('sin conexión (navigator.onLine=false): no se despacha', async () => {
      await start();
      const online = vi
        .spyOn(navigator, 'onLine', 'get')
        .mockReturnValue(false);

      saveScheduled(w);
      await tick();

      w.http.expectNone(isPut);
      expect(outcome(w)).toBe('NOT_SENT');
      online.mockRestore();
    });
  });

  describe('después del despacho', () => {
    it('pérdida de la respuesta: UNCERTAIN, sin repetir; verifica conectividad con la sonda y no destruye nada', async () => {
      await start();
      saveScheduled(w);
      await tick();
      const req = w.http.expectOne(isPut);

      req.error(new ProgressEvent('error'));
      await tick();

      expect(outcome(w)).toBe('UNCERTAIN');
      expect(w.runner.canSave()).toBe(false);
      expect(w.fetchCalls).toContain(HEALTH_URL); // verificación inmediata
      expect(w.health.backendUnreachable()).toBe(false); // la sonda dijo UP
      await tick(300_000);
      w.http.expectNone(isPut); // ningún reintento automático
      expect(w.login).not.toHaveBeenCalled();
    });

    it('500 INTERNAL_ERROR (p. ej. cita ya atendida): UNCERTAIN, sin redirección ni aviso global', async () => {
      await start();
      saveScheduled(w);
      await tick();

      w.http
        .expectOne(isPut)
        .flush(
          { status: 500, errorCode: 'INTERNAL_ERROR', detail: 'detalle crudo' },
          { status: 500, statusText: 'Server Error' }
        );
      await tick();

      expect(outcome(w)).toBe('UNCERTAIN');
      expect(w.runner.failure()?.message).not.toContain('detalle crudo');
      expect(w.health.backendUnreachable()).toBe(false);
      expect(w.login).not.toHaveBeenCalled();
    });

    it('400 VALIDATION_ERROR: REJECTED y el reintento es un envío nuevo con otra correlación', async () => {
      await start();
      saveScheduled(w);
      await tick();
      const first = w.http.expectOne(isPut);
      const firstCid = first.request.headers.get('X-Correlation-Id');
      first.flush(
        { status: 400, errorCode: 'VALIDATION_ERROR', detail: 'x' },
        { status: 400, statusText: 'Bad Request' }
      );
      await tick();
      expect(outcome(w)).toBe('REJECTED');

      saveScheduled(w);
      await tick();
      const second = w.http.expectOne(isPut);
      expect(second.request.headers.get('X-Correlation-Id')).not.toBe(firstCid);
      second.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });

    it('401 en el guardado: REJECTED, NO redirige al login y conserva el texto (la sesión se marca inválida)', async () => {
      await start();
      saveScheduled(w);
      await tick();

      w.http
        .expectOne(isPut)
        .flush({}, { status: 401, statusText: 'Unauthorized' });
      await tick();

      expect(outcome(w)).toBe('REJECTED');
      expect(w.runner.failure()?.needsLogin).toBe(true);
      expect(w.login).not.toHaveBeenCalled();
      expect(w.recovery.sessionInvalid()).toBe(true);
    });

    it('un 200 de una página intermedia o un estado distinto del contrato no es un guardado confirmado', async () => {
      await start();
      saveScheduled(w);
      await tick();

      w.http
        .expectOne(isPut)
        .flush(null, { status: 204, statusText: 'No Content' });

      expect(outcome(w)).toBe('UNCERTAIN'); // el contrato exige 200
    });

    it('un cuerpo 200 que no es JSON (HTML de un intermediario) es UNCERTAIN', async () => {
      await start();
      saveScheduled(w);
      await tick();

      // Con XHR real, un 200 con cuerpo no JSON llega como HttpErrorResponse(200).
      w.http.expectOne(isPut).error(new ProgressEvent('error'), OK);
      await tick();

      expect(outcome(w)).toBe('UNCERTAIN');
    });

    it('la confirmación tardía (30 s) no corta la petición y un éxito posterior se acepta', async () => {
      await start();
      saveScheduled(w);
      await tick();
      const req = w.http.expectOne(isPut);

      await tick(save.pendingOutcomeNoticeMs);
      expect(w.runner.pendingNotice()).toBe(true);
      expect(outcome(w)).toBe('IN_FLIGHT');

      req.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });

    it('destruir el formulario antes de la respuesta cancela la petición y la respuesta tardía no cambia nada', async () => {
      await start();
      const saved = vi.fn();
      w.runner.start({
        expectedStatuses: [200],
        send: (o) => w.doctors.updateAppointmentAsAttended('apt-1', 'x', o),
        onSaved: saved,
      });
      await tick();
      const req = w.http.expectOne(isPut);

      w.runner.ngOnDestroy();

      expect(req.cancelled).toBe(true);
      expect(saved).not.toHaveBeenCalled();
    });
  });

  describe('contratos de los otros dos guardados (mismo ciclo de vida)', () => {
    it('sin cita: POST /appointments/unscheduled se confirma solo con 201', async () => {
      await start();
      const call = (status: number) => {
        const runner = new SaveAttemptRunner();
        runner.start({
          expectedStatuses: [201],
          send: (o) =>
            w.doctors.registerUnscheduledAttention(
              { medicalCheckup: 'x' } as never,
              o
            ),
          onSaved: vi.fn(),
        });
        return { runner, status };
      };
      const ok = call(201);
      await tick();
      w.http
        .expectOne(
          (r) =>
            r.method === 'POST' && r.url.endsWith('/appointments/unscheduled')
        )
        .flush(null, { status: 201, statusText: 'Created' });
      expect(ok.runner.outcome()).toBe('SAVED');

      const odd = call(200);
      await tick();
      w.http
        .expectOne((r) => r.url.endsWith('/appointments/unscheduled'))
        .flush(null, { status: 200, statusText: 'OK' });
      expect(odd.runner.outcome()).toBe('UNCERTAIN');
    });

    it('edición: POST updateCheckup se confirma con 200 y el mismo control de correlación', async () => {
      await start();
      w.runner.start({
        expectedStatuses: [200],
        send: (o) => w.doctors.updateCheckup('c-1', 'texto', o),
        onSaved: vi.fn(),
      });
      await tick();

      const req = w.http.expectOne(
        (r) =>
          r.method === 'POST' &&
          r.url.endsWith('/medical-check-up/updateCheckup/c-1')
      );
      expect(req.request.headers.get('X-Correlation-Id')).toMatch(
        CANONICAL_UUID
      );
      req.flush({ idClinicalHistory: 'c-1' });
      expect(outcome(w)).toBe('SAVED');
    });
  });

  describe('consumidores no afectados', () => {
    it('lectura autenticada: renueva con el criterio de la librería y adjunta el token (sin correlación)', async () => {
      await start({ tokenExpiresInS: 300 });

      w.doctors.getMe(true).subscribe();
      await tick();

      const req = w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
      expect(req.request.headers.get('Authorization')).toBe(
        `Bearer ${w.kc.token}`
      );
      expect(req.request.headers.has('X-Correlation-Id')).toBe(false);
      req.flush({});
    });

    it('sesión anónima: la petición sale sin Authorization', async () => {
      await start();
      w.kc.authenticated = false;

      w.doctors.getMe(true).subscribe();
      await tick();

      const req = w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });

    it('URL fuera del API: no se toca (sin token, sin renovación)', async () => {
      await start({ tokenExpiresInS: -60 });
      const { HttpClient } = await import('@angular/common/http');
      TestBed.inject(HttpClient).get('https://tercero.test/x').subscribe();
      await tick();

      const req = w.http.expectOne('https://tercero.test/x');
      expect(req.request.headers.has('Authorization')).toBe(false);
      expect(w.fetchCalls).toEqual([]);
      req.flush({});
    });
  });

  describe('manejo de errores por petición', () => {
    it('un 401 ajeno con texto protegido en pantalla NO redirige: avisa y conserva el formulario', async () => {
      await start();
      const release = w.recovery.protectInput();

      w.doctors.getMe(true).subscribe({ error: () => undefined });
      await tick();
      w.http
        .expectOne((r) => r.url.endsWith('/doctor/me'))
        .flush({}, { status: 401, statusText: 'Unauthorized' });
      await tick();

      expect(w.login).not.toHaveBeenCalled();
      expect(w.recovery.sessionInvalid()).toBe(true);

      release(); // al cerrar el formulario se retoma la redirección histórica
      await tick();
      expect(w.login).toHaveBeenCalledTimes(1);
    });

    it('un 401 ajeno SIN texto protegido conserva el comportamiento histórico: redirige al login', async () => {
      await start();

      w.doctors.getMe(true).subscribe({ error: () => undefined });
      await tick();
      w.http
        .expectOne((r) => r.url.endsWith('/doctor/me'))
        .flush({}, { status: 401, statusText: 'Unauthorized' });
      await tick();

      expect(w.login).toHaveBeenCalledTimes(1);
    });

    it('un fallo de red AJENO durante un guardado, con la sonda también fallida, activa el aviso global pero no cancela ni altera el guardado', async () => {
      await start();
      w.healthProbe.impl = async () => {
        throw new TypeError('network');
      };
      saveScheduled(w);
      await tick();
      const put = w.http.expectOne(isPut);

      w.doctors.getMe(true).subscribe({ error: () => undefined });
      await tick();
      w.http
        .expectOne((r) => r.url.endsWith('/doctor/me'))
        .error(new ProgressEvent('error'));
      await tick();

      expect(w.health.backendUnreachable()).toBe(true);
      expect(outcome(w)).toBe('IN_FLIGHT');
      expect(put.cancelled).toBe(false);
      put.flush(null, OK);
      expect(outcome(w)).toBe('SAVED'); // el guardado en vuelo se confirma igual
    });

    it('el evento Sent o una respuesta cualquiera NO limpian el aviso de conexión', async () => {
      await start();
      w.healthProbe.impl = async () => {
        throw new TypeError('network');
      };
      w.health.reportFailure();
      await tick();
      expect(w.health.backendUnreachable()).toBe(true);
      w.fetchCalls.length = 0;

      w.doctors.getMe(true).subscribe();
      await tick();
      w.http.expectOne((r) => r.url.endsWith('/doctor/me')).flush({});

      expect(w.health.backendUnreachable()).toBe(true);
    });
  });

  it('la sonda de salud no espera a la renovación de Keycloak', async () => {
    await start({ tokenExpiresInS: -60 });
    w.tokenFetch.impl = async (_u, init) => abortableHang(init);
    saveScheduled(w); // deja la renovación colgada
    await tick(1000);
    expect(outcome(w)).toBe('PREPARING');

    w.health.reportFailure();
    await tick(refresh.deadlineMs - 2000); // antes de que venza la renovación

    expect(w.fetchCalls).toContain(HEALTH_URL);
    expect(w.health.backendUnreachable()).toBe(false);
    expect(outcome(w)).toBe('PREPARING'); // la renovación seguía pendiente
  });
});

// La marca de contexto es la que activa la política estricta.
describe('SAVE_ATTEMPT', () => {
  it('por omisión no hay intento asociado a una petición', () => {
    expect(SAVE_ATTEMPT.defaultValue()).toBeNull();
  });
});
