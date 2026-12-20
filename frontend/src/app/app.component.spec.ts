import { Component, Input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { KEYCLOAK_EVENT_SIGNAL, KeycloakEventType } from 'keycloak-angular';
import { RouterOutlet } from '@angular/router';
import { AppComponent } from './app.component';
import { AppHealthService } from './core/services/app-health.service';
import { AppService } from './core/services/app.service';
import { SessionInactivityService } from './core/services/sessionInactivity.service';
import { ConfirmModalComponent } from './designSystem/organisms/confirmModal/confirmModal.component';
import { HelpWidgetComponent } from './designSystem/organisms/helpWidget/helpWidget.component';
import { NavbarComponent } from './shared/components/navbar/navbar.component';

@Component({ selector: 'app-navbar', standalone: true, template: 'nav' })
class NavbarStub {}
@Component({ selector: 'app-help-widget', standalone: true, template: '' })
class HelpStub {}
@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  template: '<div data-testid="session-modal">sesión expirada</div>',
})
class ModalStub {
  @Input() visible = false;
  @Input() title = '';
  @Input() message = '';
  @Input() confirmLabel = '';
  @Input() confirmVariant = '';
  @Input() iconBg = '';
  @Input() showCancel = true;
}

/** Formulario enrutado con texto aún no guardado. */
@Component({
  standalone: true,
  template: '<textarea id="obs"></textarea>',
})
class FormPage {}

describe('AppComponent — aviso de backend no disponible', () => {
  let fixture: ComponentFixture<AppComponent>;
  let health: AppHealthService;
  let healthResponse: () => Promise<Response>;
  let sessionExpired: ReturnType<typeof signal<boolean>>;
  const logout = vi.fn();

  const el = (): HTMLElement => fixture.nativeElement;
  const textarea = () => el().querySelector('textarea')!;
  const overlay = () => el().querySelector('[role="alertdialog"]');
  const container = () => el().querySelector('div.contents')!;
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    sessionExpired = signal(false);
    healthResponse = async () => Response.json({ status: 'UP' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => healthResponse())
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: FormPage }]),
        {
          provide: KEYCLOAK_EVENT_SIGNAL,
          useValue: signal({ type: KeycloakEventType.Ready, args: true }),
        },
        { provide: AppService, useValue: { logout } },
        {
          provide: SessionInactivityService,
          useValue: { expired: sessionExpired },
        },
      ],
    });
    TestBed.overrideComponent(AppComponent, {
      remove: {
        imports: [NavbarComponent, HelpWidgetComponent, ConfirmModalComponent],
      },
      add: { imports: [NavbarStub, HelpStub, ModalStub, RouterOutlet] },
    });
    health = TestBed.inject(AppHealthService);
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/');
    await settle();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    logout.mockReset();
  });

  it('con el backend caído el formulario NO se destruye: mismo nodo, mismo texto, inerte bajo el aviso', async () => {
    const field = textarea();
    field.value = 'texto clínico sin guardar';
    healthResponse = async () =>
      Response.json({ status: 'DOWN' }, { status: 503 });

    health.reportFailure();
    await settle();

    expect(overlay()).not.toBeNull();
    expect(textarea()).toBe(field); // el mismo elemento, no uno nuevo
    expect(textarea().value).toBe('texto clínico sin guardar');
    expect(container().hasAttribute('inert')).toBe(true);
  });

  it('al confirmarse el backend el aviso se retira sin recargar y el texto sigue ahí', async () => {
    const field = textarea();
    field.value = 'texto clínico sin guardar';
    healthResponse = async () =>
      Response.json({ status: 'DOWN' }, { status: 503 });
    health.reportFailure();
    await settle();
    expect(overlay()).not.toBeNull();

    healthResponse = async () => Response.json({ status: 'UP' });
    (overlay()!.querySelector('button') as HTMLButtonElement).click(); // «Reintentar»
    await settle();

    expect(overlay()).toBeNull();
    expect(textarea()).toBe(field);
    expect(textarea().value).toBe('texto clínico sin guardar');
    expect(container().hasAttribute('inert')).toBe(false);
  });

  it('el aviso se retira solo, cuando el sondeo periódico confirma el backend', async () => {
    healthResponse = async () =>
      Response.json({ status: 'DOWN' }, { status: 503 });
    health.reportFailure();
    await settle();

    healthResponse = async () => Response.json({ status: 'UP' });
    await vi.advanceTimersByTimeAsync(30_000);
    fixture.detectChanges();

    expect(overlay()).toBeNull();
  });

  it('el cierre de sesión voluntario sigue disponible bajo el aviso', async () => {
    healthResponse = async () =>
      Response.json({ status: 'DOWN' }, { status: 503 });
    health.reportFailure();
    await settle();

    const buttons = Array.from(overlay()!.querySelectorAll('button'));
    buttons.find((b) => b.textContent?.includes('Cerrar sesión'))!.click();

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('la expiración obligatoria por inactividad se muestra sobre el aviso y no queda bloqueada', async () => {
    healthResponse = async () =>
      Response.json({ status: 'DOWN' }, { status: 503 });
    health.reportFailure();
    sessionExpired.set(true);
    await settle();

    expect(el().querySelector('[data-testid="session-modal"]')).not.toBeNull();
    expect(container().hasAttribute('inert')).toBe(true);
  });
});
