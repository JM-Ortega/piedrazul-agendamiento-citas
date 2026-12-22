import {
  HttpClient,
  HttpContext,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG } from 'keycloak-angular';
import { environment } from '../../../environments/environment';
import { appConfig } from '../../app.config';
import { SAVE_ATTEMPT, SaveAttemptHandle } from '../save/saveAttempt';
import { AuthRecoveryService } from '../services/authRecovery.service';
import { SessionInactivityService } from '../services/sessionInactivity.service';
import { apiUrlCondition, createApiUrlCondition } from './apiBearerCondition';
import { authPolicyInterceptor } from './authPolicy.interceptor';

/** Destinos derivados de la base que deben quedar fuera de la política. */
function foreignUrls(base: string): string[] {
  const { protocol, hostname, host, port, origin } = new URL(base);
  const otherScheme = protocol === 'https:' ? 'http:' : 'https:';
  const portSuffix = port ? `:${port}` : '';
  return [
    'https://unrelated.example/api/patients/me',
    `${protocol}//${hostname}.evil.example${portSuffix}/api/patients/me`,
    `${protocol}//evil-${host}/api/patients/me`,
    `${protocol}//${host}@evil.example/api/patients/me`,
    `https://evil.example/${base}/patients/me`,
    `https://evil.example/collect?to=${base}`,
    `${otherScheme}//${host}/api/patients/me`,
    `${protocol}//${hostname}:9999/api/patients/me`,
    `${origin}/apievil/patients/me`,
    `${origin}/api-v2/patients/me`,
    `${origin}/other/api/patients/me`,
    '/api/patients/me',
    `//${host}/api/patients/me`,
  ];
}

function apiUrls(base: string): string[] {
  return [base, `${base}/`, `${base}/patients/me`, `${base.toUpperCase()}/X`];
}

function setup(condition: ReturnType<typeof createApiUrlCondition>) {
  const keycloak = {
    authenticated: true,
    token: 'synthetic-token',
    updateToken: vi.fn().mockResolvedValue(false),
    isTokenExpired: vi.fn().mockReturnValue(false),
  };
  const auth = {
    isLeaving: () => false,
    isKnownInvalid: () => false,
    currentSessionKey: () => 'u1:s1',
    tokenUsable: () => true,
    markSessionInvalid: vi.fn(),
  };
  const inactivity = { expired: vi.fn().mockReturnValue(false) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Keycloak, useValue: keycloak },
      { provide: AuthRecoveryService, useValue: auth },
      { provide: SessionInactivityService, useValue: inactivity },
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [condition],
      },
      provideHttpClient(withInterceptors([authPolicyInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const client = TestBed.inject(HttpClient);
  const controller = TestBed.inject(HttpTestingController);

  const handle: SaveAttemptHandle = {
    correlationId: 'synthetic-correlation',
    expectedStatuses: [200],
    isCurrent: () => true,
    markDispatching: vi.fn(),
  };

  /** Envía la petición y devuelve la que realmente salió. */
  async function dispatch(url: string, save = false) {
    const context = new HttpContext();
    if (save) context.set(SAVE_ATTEMPT, handle);
    client.put(url, null, { context }).subscribe();
    await new Promise((resolve) => setTimeout(resolve));
    const [sent] = controller.match(() => true);
    sent.flush(null, { status: 200, statusText: 'OK' });
    return sent.request;
  }

  return { dispatch, keycloak, inactivity, handle };
}

describe('condición de destino del API', () => {
  it('la aplicación registra exactamente la condición compartida', () => {
    const providers = appConfig.providers as {
      provide?: unknown;
      useValue?: unknown[];
    }[];
    const registered = providers.filter(
      (p) => p.provide === INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG
    );
    expect(registered).toHaveLength(1);
    expect(registered[0].useValue).toHaveLength(1);
    expect(registered[0].useValue?.[0]).toBe(apiUrlCondition);
  });

  // La configuración activa (desarrollo por omisión) y una base con la forma de
  // producción: solo un host con puntos detecta un punto sin escapar.
  describe.each([
    ['configuración activa', environment.apiUrl, apiUrlCondition, []],
    [
      'forma de producción',
      'https://api.piedrazul.org/api',
      createApiUrlCondition('https://api.piedrazul.org/api'),
      [
        'https://apiXpiedrazul.org/api/patients/me',
        'https://api.piedrazulXorg/api/patients/me',
        'https://auth.piedrazul.org/api/patients/me',
      ],
    ],
  ])('%s', (_name, base, condition, extraForeign) => {
    it.each(apiUrls(base))('adjunta el token a %s', async (url) => {
      const { dispatch } = setup(condition);
      const request = await dispatch(url);
      expect(request.headers.get('Authorization')).toBe(
        'Bearer synthetic-token'
      );
    });

    it('un guardado al API lleva token y correlación', async () => {
      const { dispatch, handle } = setup(condition);
      const request = await dispatch(`${base}/patients/me`, true);
      expect(request.headers.get('Authorization')).toBe(
        'Bearer synthetic-token'
      );
      expect(request.headers.get('X-Correlation-Id')).toBe(
        handle.correlationId
      );
      expect(handle.markDispatching).toHaveBeenCalledOnce();
    });

    it.each([...foreignUrls(base), ...extraForeign])(
      'no aplica la política de autenticación a %s',
      async (url) => {
        const { dispatch, keycloak, inactivity, handle } = setup(condition);
        for (const save of [false, true]) {
          const request = await dispatch(url, save);
          expect(request.headers.keys()).not.toContain('Authorization');
          expect(request.headers.keys()).not.toContain('X-Correlation-Id');
        }
        expect(keycloak.updateToken).not.toHaveBeenCalled();
        expect(keycloak.isTokenExpired).not.toHaveBeenCalled();
        expect(inactivity.expired).not.toHaveBeenCalled();
        expect(handle.markDispatching).not.toHaveBeenCalled();
      }
    );
  });
});
