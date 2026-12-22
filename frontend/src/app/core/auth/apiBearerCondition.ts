import { createInterceptorCondition } from 'keycloak-angular';
import { environment } from '../../../environments/environment';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Destinos que reciben el token: el API base y sus subrutas. La usan la
 * aplicación y sus pruebas; no reconstruir el patrón en otro lugar.
 */
export function createApiUrlCondition(apiUrl: string) {
  return createInterceptorCondition({
    urlPattern: new RegExp(`^${escapeRegex(apiUrl)}(\\/.*)?$`, 'i'),
    bearerPrefix: 'Bearer',
  });
}

export const apiUrlCondition = createApiUrlCondition(environment.apiUrl);
