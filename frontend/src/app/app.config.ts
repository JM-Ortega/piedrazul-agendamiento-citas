import {
  provideHttpClient,
  withInterceptors,
  withXhr,
} from '@angular/common/http';
import {
  ApplicationConfig,
  provideEnvironmentInitializer,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import {
  LucideCircleCheck,
  LucideSearch,
  LucideStethoscope,
  LucideUser,
  LucideUserSearch,
  provideLucideIcons,
} from '@lucide/angular';
import {
  createInterceptorCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  provideKeycloak,
} from 'keycloak-angular';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { authPolicyInterceptor } from './core/auth/authPolicy.interceptor';
import {
  installRefreshDeadline,
  keycloakTokenEndpoint,
} from './core/auth/refreshDeadline';
import { errorInterceptor } from './core/interceptors/error.interceptor';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const apiBasePattern = escapeRegex(environment.apiUrl);
const apiUrlCondition = createInterceptorCondition({
  urlPattern: new RegExp(`^${apiBasePattern}(\\/.*)?$`, 'i'),
  bearerPrefix: 'Bearer',
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideLucideIcons(
      LucideSearch,
      LucideCircleCheck,
      LucideUser,
      LucideStethoscope,
      LucideUserSearch
    ),

    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),

    provideKeycloak({
      config: {
        url: environment.keycloak.url,
        realm: environment.keycloak.realm,
        clientId: environment.keycloak.clientId,
      },
      initOptions: {
        onLoad: 'check-sso',
        silentCheckSsoRedirectUri:
          window.location.origin + '/silent-check-sso.html',
        pkceMethod: 'S256',
        checkLoginIframe: false,
      },
    }),

    // Plazo acotado para la renovación del token (ver refreshDeadline.ts). Se
    // instala al crear el entorno, antes de la inicialización de Keycloak.
    provideEnvironmentInitializer(() => {
      const { refresh } = environment.reliability;
      installRefreshDeadline({
        enabled: refresh.deadlineEnabled,
        timeoutMs: refresh.deadlineMs,
        clientId: environment.keycloak.clientId,
        tokenEndpoint: () => keycloakTokenEndpoint(environment.keycloak),
      });
    }),

    {
      provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
      useValue: [apiUrlCondition],
    },

    provideHttpClient(
      withXhr(),
      withInterceptors([authPolicyInterceptor, errorInterceptor])
    ),
    provideNativeDateAdapter(),
  ],
};
