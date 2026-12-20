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
import { SaveAttemptRunner, SaveOutcome } from '../save/saveAttempt';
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
const { refresh } = environment.reliability;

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

let jtiSeq = 0;
const tokenResponse = (expInS: number, sub = 'u1') =>
  Response.json({
    access_token: jwt({ ...claims(expInS, sub), jti: `r${++jtiSeq}` }),
    refresh_token: jwt(claims(3600, sub)),
  });

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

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
  fetchCalls: string[];
}

async function setup(
  opts: { tokenExpiresInS?: number; deadline?: boolean } = {}
): Promise<World> {
  const fetchCalls: string[] = [];
  const tokenFetch = { impl: (async () => tokenResponse(300)) as FetchImpl };
  const health = {
    impl: (async () => Response.json({ status: 'UP' })) as FetchImpl,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      fetchCalls.push(String(url));
      if (url === TOKEN_URL) return tokenFetch.impl(url, init);
      if (url === HEALTH_URL) return health.impl(url, init);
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

describe('Ciclo de vida de autenticación, política de reintento y conectividad (regresión)', () => {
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

  it('403 un 403 ACCESS_DENIED es terminal: no se vuelve a habilitar el guardado', async () => {
    await start();
    saveScheduled(w);
    await tick();
    w.http
      .expectOne(isPut)
      .flush(
        { status: 403, errorCode: 'ACCESS_DENIED' },
        { status: 403, statusText: 'Forbidden' }
      );
    await tick();
    expect(outcome(w)).toBe('REJECTED');
    expect(w.runner.canSave()).toBe(false);
  });

  it('401 tras un 401 del guardado no se despacha otro hasta recuperar la autenticación', async () => {
    await start();
    saveScheduled(w);
    await tick();
    w.http
      .expectOne(isPut)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut);
  });

  it('con la sesión ya marcada inválida por un 401 ajeno no se despacha ninguna mutación', async () => {
    await start();
    w.recovery.protectInput(); // el formulario tiene texto sin guardar
    w.doctors.getMe(true).subscribe({ error: () => undefined });
    await tick();
    w.http
      .expectOne((r) => r.url.endsWith('/doctor/me'))
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut);
  });

  it('renovación rechazada (400) que borra el token: el primer estado pide iniciar sesión, no «reintente»', async () => {
    await start({ tokenExpiresInS: -60 });
    w.tokenFetch.impl = async () =>
      new Response('{"error":"invalid_grant"}', { status: 400 });
    saveScheduled(w);
    await tick();
    expect(outcome(w)).toBe('NOT_SENT');
    expect(w.runner.failure()?.needsLogin).toBe(true);
    expect(w.runner.failure()?.message).not.toContain(
      'puede intentarlo de nuevo'
    );
  });

  it('un 401 OBSOLETO (de un token ya reemplazado por uno válido) no invalida la sesión recuperada', async () => {
    await start({ tokenExpiresInS: 300 });
    w.doctors.getMe(true).subscribe({ error: () => undefined });
    await tick();
    const stale = w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
    // mientras tanto, la sesión se renovó legítimamente
    const fresh = claims(300);
    w.kc.token = jwt({ ...fresh, jti: 'nuevo' });
    w.kc.tokenParsed = fresh;
    stale.flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
    expect(w.recovery.sessionInvalid()).toBe(false);
    expect(w.login).not.toHaveBeenCalled(); // ni redirección innecesaria al login
  });

  it('soltar la protección con la sesión caducada por inactividad NO redirige al login', async () => {
    await start();
    const release = w.recovery.protectInput();
    w.doctors.getMe(true).subscribe({ error: () => undefined });
    await tick();
    w.http
      .expectOne((r) => r.url.endsWith('/doctor/me'))
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
    w.inactivity.value = true; // la inactividad obligatoria vence después
    release();
    await tick();
    expect(w.login).not.toHaveBeenCalled();
  });

  /** La sonda de salud falla / vuelve a la normalidad (la real usa `fetch`). */
  const probeDown = () => {
    (w.health as unknown as { check: () => Promise<boolean> }).check =
      async () => false;
  };
  const probeUp = () => {
    delete (w.health as unknown as { check?: () => Promise<boolean> }).check;
  };

  const get401 = async (tokenAtDispatch?: () => void) => {
    w.doctors.getMe(true).subscribe({ error: () => undefined });
    await tick();
    const req = w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
    tokenAtDispatch?.();
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
  };
  const renewTokenTo = (jti: string) => {
    const c = claims(300);
    w.kc.token = jwt({ ...c, jti });
    w.kc.tokenParsed = c;
  };

  it('sin texto protegido, un 401 ajeno redirige (histórico) y mientras tanto no se despacha ningún guardado', async () => {
    await start();
    await get401();
    expect(w.login).toHaveBeenCalledTimes(1);

    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut);
  });

  it('camino de ejecución: el interceptor es autoritativo — una sesión invalidada no despacha la mutación aunque el ejecutor no conozca la autenticación', async () => {
    await start();
    w.recovery.protectInput();
    await get401();
    expect(w.recovery.sessionInvalid()).toBe(true);

    const bare = new SaveAttemptRunner(); // el ejecutor no conoce la autenticación
    bare.start({
      expectedStatuses: [200],
      send: (o) => w.doctors.updateAppointmentAsAttended('apt-1', 'x', o),
      onSaved: vi.fn(),
    });
    await tick();

    w.http.expectNone(isPut);
    expect(bare.outcome()).toBe('NOT_SENT');
    expect(bare.failure()?.needsLogin).toBe(true);
    bare.ngOnDestroy();
  });

  it('recuperación genuina: otra petición renueva la sesión y el guardado vuelve a despacharse con el token NUEVO', async () => {
    await start();
    saveScheduled(w);
    await tick();
    w.http
      .expectOne(isPut)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();
    expect(w.recovery.usable()).toBe(false);
    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut); // el mismo token rechazado NO es una recuperación

    renewTokenTo('renovado'); // la sesión se renovó de verdad
    expect(w.recovery.isKnownInvalid()).toBe(false);
    expect(w.recovery.sessionInvalid()).toBe(false);
    expect(w.recovery.usable()).toBe(true);

    saveScheduled(w);
    await tick();
    const req = w.http.expectOne(isPut);
    expect(req.request.headers.get('Authorization')).toBe(
      `Bearer ${w.kc.token}`
    );
    req.flush(null, OK);
    expect(outcome(w)).toBe('SAVED');
  });

  it('recuperación por una renovación real de un consumidor legado (token vencido → updateToken)', async () => {
    await start({ tokenExpiresInS: 300 });
    w.recovery.protectInput();
    await get401();
    expect(w.recovery.sessionInvalid()).toBe(true);

    // el token caduca y un GET legado lo renueva con éxito
    const expired = claims(-60);
    w.kc.token = jwt(expired);
    w.kc.tokenParsed = expired;
    w.tokenFetch.impl = async () => tokenResponse(300);
    w.doctors.getMe(true).subscribe({ error: () => undefined });
    await tick();
    w.http.expectOne((r) => r.url.endsWith('/doctor/me')).flush({});
    await tick();

    expect(w.recovery.isKnownInvalid()).toBe(false);
  });

  it('un 401 obsoleto de un guardado (token ya reemplazado por uno vigente) no marca la sesión', async () => {
    await start();
    saveScheduled(w);
    await tick();
    const put = w.http.expectOne(isPut);
    renewTokenTo('nuevo'); // mientras vuela, otra petición renovó la sesión
    put.flush({}, { status: 401, statusText: 'Unauthorized' });
    await tick();

    expect(outcome(w)).toBe('REJECTED'); // el resultado de ESE intento sigue siendo el 401
    expect(w.recovery.sessionInvalid()).toBe(false); // pero la sesión recuperada no se invalida
    expect(w.recovery.usable()).toBe(true);
    expect(w.runner.canSave()).toBe(true);
  });

  it('un 401 con el token vigente SÍ invalida la sesión (no es obsoleto)', async () => {
    await start();
    w.recovery.protectInput();
    await get401();
    expect(w.recovery.sessionInvalid()).toBe(true);
  });

  it('una invalidez de la sesión A no se da por recuperada con un token vigente de OTRA identidad', async () => {
    await start();
    w.recovery.protectInput();
    await get401();
    expect(w.recovery.sessionInvalid()).toBe(true);

    const other = {
      ...claims(300),
      sub: 'otro-usuario',
      jti: 'otra-identidad',
    };
    w.kc.token = jwt(other);
    w.kc.tokenParsed = other;

    expect(w.recovery.isKnownInvalid()).toBe(true);
    expect(w.recovery.usable()).toBe(false);
    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut);
  });

  it('la renovación de la MISMA sesión (mismo sub y sid, otro token) sí recupera la invalidez', async () => {
    await start();
    w.recovery.protectInput();
    await get401();
    renewTokenTo('misma-sesion-renovada');
    expect(w.recovery.isKnownInvalid()).toBe(false);
  });

  it('un refresco normal de la MISMA sesión (otro token, misma identidad) no cuenta como cambio', async () => {
    await start();
    renewTokenTo('otro-token-misma-sesion');
    saveScheduled(w);
    await tick();
    w.http.expectOne(isPut).flush(null, OK);
    expect(outcome(w)).toBe('SAVED');
  });

  it('renovación rechazada (400) que borra la sesión: el primer estado pide iniciar sesión y bloquea el guardado', async () => {
    await start({ tokenExpiresInS: -60 });
    w.tokenFetch.impl = async () =>
      new Response('{"error":"invalid_grant"}', { status: 400 });
    saveScheduled(w);
    await tick();

    expect(w.runner.failure()?.needsLogin).toBe(true);
    expect(w.recovery.sessionInvalid()).toBe(true);
    expect(w.recovery.usable()).toBe(false);
    saveScheduled(w);
    await tick();
    w.http.expectNone(isPut);
    expect(w.login).not.toHaveBeenCalled(); // la acción de login es explícita
  });

  it('renovación que solo falla por red (la sesión sigue en pie): se puede reintentar', async () => {
    await start({ tokenExpiresInS: -60 });
    w.tokenFetch.impl = async () => {
      throw new TypeError('Failed to fetch');
    };
    saveScheduled(w);
    await tick();

    expect(w.runner.failure()?.canRetry).toBe(true);
    expect(w.runner.failure()?.needsLogin).toBe(false);
    expect(w.recovery.usable()).toBe(true);
    expect(w.runner.canSave()).toBe(true);
  });

  describe('redirecciones de login al destruir el formulario', () => {
    const invalidWithProtectedInput = async () => {
      const release = w.recovery.protectInput();
      await get401();
      expect(w.recovery.sessionInvalid()).toBe(true);
      return release;
    };

    it('cierre de sesión en curso: soltar la protección NO redirige y el aviso de salida no se muestra', async () => {
      await start();
      const release = await invalidWithProtectedInput();
      w.recovery.beginLeaving(); // AppService.logout()
      release();
      await tick();

      expect(w.login).not.toHaveBeenCalled();
      expect(w.recovery['leaving']).toBe(true);
    });

    it('navegación normal con la sesión inválida: una sola redirección diferida', async () => {
      await start();
      const release = await invalidWithProtectedInput();
      release();
      release(); // idempotente
      expect(w.login).not.toHaveBeenCalled(); // diferida al siguiente turno
      await tick();
      expect(w.login).toHaveBeenCalledTimes(1);
    });

    it('si otro formulario sigue protegido, no se redirige', async () => {
      await start();
      const release = await invalidWithProtectedInput();
      w.recovery.protectInput();
      release();
      await tick();
      expect(w.login).not.toHaveBeenCalled();
    });

    it('si la sesión se recupera antes del turno diferido, no se redirige', async () => {
      await start();
      const release = await invalidWithProtectedInput();
      release();
      renewTokenTo('recuperado'); // se recupera antes de que corra la redirección
      await tick();
      expect(w.login).not.toHaveBeenCalled();
    });

    it('login() es de un solo uso (doble clic en «Iniciar sesión de nuevo»)', async () => {
      await start();
      w.recovery.login();
      w.recovery.login();
      expect(w.login).toHaveBeenCalledTimes(1);
    });

    it('si el login falla se puede volver a intentar', async () => {
      await start();
      w.login.mockRejectedValueOnce(new Error('x'));
      w.recovery.login();
      await tick();
      w.recovery.login();
      expect(w.login).toHaveBeenCalledTimes(2);
    });

    it('con la inactividad vencida un 401 ajeno tampoco redirige ni marca nada', async () => {
      await start();
      w.inactivity.value = true;
      await get401();
      expect(w.login).not.toHaveBeenCalled();
    });
  });

  describe('conectividad: los fallos solo piden una verificación; decide la sonda', () => {
    const failingGet = async () => {
      w.doctors.getMe(true).subscribe({ error: () => undefined });
      await tick();
      return w.http.expectOne((r) => r.url.endsWith('/doctor/me'));
    };

    it('un fallo TARDÍO (de antes de la recuperación) con el backend activo no reactiva el aviso', async () => {
      await start();
      const old = await failingGet(); // despachada durante la caída
      probeDown();
      w.health.reportFailure(); // la caída
      await tick();
      expect(w.health.backendUnreachable()).toBe(true);
      probeUp();
      await tick(30_000); // una sonda confirma la recuperación
      expect(w.health.backendUnreachable()).toBe(false);

      old.error(new ProgressEvent('error')); // el fallo llega tarde
      await tick();
      expect(w.health.backendUnreachable()).toBe(false);
    });

    it('un fallo tardío cuando el backend en realidad volvió a caer se descubre con la sonda', async () => {
      await start();
      const old = await failingGet();
      probeDown();
      w.health.reportFailure();
      await tick();
      probeUp();
      await tick(30_000);
      expect(w.health.backendUnreachable()).toBe(false);

      probeDown(); // cayó otra vez justo después
      old.error(new ProgressEvent('error'));
      await tick();
      expect(w.health.backendUnreachable()).toBe(true);
    });

    it('el fallo sigue llegando a quien lo hizo aunque la sonda diga que el backend está activo', async () => {
      await start();
      const seen: unknown[] = [];
      w.doctors.getMe(true).subscribe({ error: (e) => seen.push(e) });
      await tick();
      w.http
        .expectOne((r) => r.url.endsWith('/doctor/me'))
        .error(new ProgressEvent('error'));
      await tick();

      expect(w.fetchCalls).toContain(HEALTH_URL); // se verificó
      expect(w.health.backendUnreachable()).toBe(false); // sin aviso global
      expect(seen).toHaveLength(1); // pero el error no se perdió
    });

    it('un guardado en vuelo no se altera por el aviso global ni por su recuperación', async () => {
      await start();
      saveScheduled(w);
      await tick();
      const put = w.http.expectOne(isPut);
      probeDown();
      w.health.reportFailure();
      await tick();
      expect(w.health.backendUnreachable()).toBe(true);
      probeUp();
      await tick(30_000);
      expect(w.health.backendUnreachable()).toBe(false);
      expect(outcome(w)).toBe('IN_FLIGHT');
      put.flush(null, OK);
      expect(outcome(w)).toBe('SAVED');
    });
  });
});
