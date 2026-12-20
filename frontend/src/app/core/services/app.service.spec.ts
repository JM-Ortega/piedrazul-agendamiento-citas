import { Component, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { KEYCLOAK_EVENT_SIGNAL, KeycloakEventType } from 'keycloak-angular';
import Keycloak from 'keycloak-js';
import { AppService } from './app.service';
import { AuthRecoveryService } from './authRecovery.service';

@Component({ template: '' })
class EmptyPageComponent {}

/** Crea el servicio con una sesión que tiene los roles indicados. */
function setup(
  roles: string[],
  authenticated = true,
  logout: () => Promise<void> = () => Promise.resolve()
) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', component: EmptyPageComponent }]),
      {
        provide: Keycloak,
        useValue: { authenticated, realmAccess: { roles }, logout },
      },
      {
        provide: KEYCLOAK_EVENT_SIGNAL,
        useValue: signal({ type: KeycloakEventType.Ready, args: true }),
      },
    ],
  });
  return {
    service: TestBed.inject(AppService),
    router: TestBed.inject(Router),
  };
}

/** Pruebas de la pantalla principal según el rol activo. */
describe('AppService: homeRoute', () => {
  const ROLES = ['DOCTOR', 'SCHEDULER', 'ADMIN'];

  it.each([
    ['/agendador/nueva', '/agendador'],
    ['/admin/usuarios', '/admin'],
    ['/medico/citas', '/medico'],
  ])('con varios roles, desde %s lleva a %s', async (url, home) => {
    const { service, router } = setup(ROLES);
    await router.navigateByUrl(url);

    expect(service.homeRoute()).toBe(home);
  });

  it('al cambiar de rol usa la pantalla del rol elegido', async () => {
    const { service, router } = setup(ROLES);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    service.switchRole('ADMIN');

    expect(navigate).toHaveBeenCalledWith(['/admin']);
    expect(service.homeRoute()).toBe('/admin');
  });

  it('sin sesión lleva a la página de inicio', () => {
    const { service } = setup([], false);

    expect(service.homeRoute()).toBe('/');
  });
});

describe('AppService: logout', () => {
  it('marca la salida de la página ANTES de cerrar la sesión (ningún aviso ni redirección de recuperación compite con el cierre)', () => {
    const order: string[] = [];
    const { service } = setup([], true, () => {
      order.push(`keycloak.logout leaving=${recovery['leaving']}`);
      return Promise.resolve();
    });
    const recovery = TestBed.inject(AuthRecoveryService);
    vi.spyOn(recovery, 'beginLeaving').mockImplementation(() => {
      order.push('beginLeaving');
      recovery['leaving'] = true;
    });

    service.logout();

    expect(order).toEqual(['beginLeaving', 'keycloak.logout leaving=true']);
  });

  it('si el cierre de sesión no puede iniciarse, se puede volver a recuperar la sesión', async () => {
    const { service } = setup([], true, () => Promise.reject(new Error('x')));
    const recovery = TestBed.inject(AuthRecoveryService);

    service.logout();
    await Promise.resolve();
    await Promise.resolve();

    expect(recovery['leaving']).toBe(false);
  });
});
