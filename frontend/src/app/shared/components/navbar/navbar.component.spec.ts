import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import Keycloak from 'keycloak-js';
import { NavbarComponent } from './navbar.component';
import { AppService } from '../../../core/services/app.service';

@Component({ template: '' })
class EmptyPageComponent {}

const ROUTES: Routes = [
  { path: 'medico', component: EmptyPageComponent },
  { path: 'medico/pacientes', component: EmptyPageComponent },
  {
    path: 'medico/control-medico/:idAppointment',
    component: EmptyPageComponent,
    data: { confirmExitLocally: true },
  },
];

class FakeAppService {
  currentRole = signal<string | null>(null);
  allRoles = signal<string[]>([]);
  firstName = signal('');
  activeRoleLabel = signal('');
  homeRoute = signal('/');
  hasMultipleRoles = computed(() => this.allRoles().length > 1);
  switchRoleCalls: string[] = [];
  logoutCalls = 0;

  hasRole(role: string): boolean {
    return this.currentRole() === role;
  }
  switchRole(role: string): void {
    this.switchRoleCalls.push(role);
  }
  logout(): void {
    this.logoutCalls++;
  }

  /** Simula una sesión iniciada con el rol activo y los roles disponibles indicados. */
  signIn(role: string, label: string, roles: string[] = [role]): void {
    this.currentRole.set(role);
    this.allRoles.set(roles);
    this.firstName.set('Ana');
    this.activeRoleLabel.set(label);
  }
}

class FakeKeycloak {
  loginCalls: unknown[] = [];
  login(options: unknown) {
    this.loginCalls.push(options);
    return Promise.resolve();
  }
}

/** ResizeObserver de jsdom no existe: se reemplaza por uno controlable desde la prueba. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;

  constructor(private callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(element: Element): void {
    this.observed.push(element);
  }
  disconnect(): void {
    this.disconnected = true;
  }
  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

/** Pruebas del navbar: enlaces por rol, cambio de rol, inicio y cierre de sesión. */
describe('NavbarComponent', () => {
  let fixture: ComponentFixture<NavbarComponent>;
  let component: NavbarComponent;
  let app: FakeAppService;
  let keycloak: FakeKeycloak;

  const el = (): HTMLElement => fixture.nativeElement;
  const desktopNav = (): HTMLElement => el().querySelector('nav')!;
  const navLinks = (): string[] =>
    Array.from(desktopNav().querySelectorAll('a')).map(
      (a) => a.getAttribute('href') ?? ''
    );
  const buttonWithText = (text: string): HTMLButtonElement | undefined =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(text)
    );
  const render = () => {
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    FakeResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);

    app = new FakeAppService();
    keycloak = new FakeKeycloak();

    TestBed.configureTestingModule({
      imports: [NavbarComponent],
      providers: [
        provideRouter(ROUTES),
        provideLocationMocks(),
        { provide: AppService, useValue: app },
        { provide: Keycloak, useValue: keycloak },
      ],
    });

    fixture = TestBed.createComponent(NavbarComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty('--navbar-height');
  });

  describe('sin sesión iniciada', () => {
    beforeEach(() => render());

    it('muestra el nombre del centro médico como título', () => {
      expect(component.panelTitle()).toBe('Piedra Azul Salud');
      expect(component.panelSubtitle()).toBe('Centro Médico');
      expect(el().textContent).toContain('Centro Médico');
    });

    it('no muestra enlaces de ningún rol ni el botón de salir', () => {
      expect(navLinks()).toEqual([]);
      expect(buttonWithText('Salir')).toBeUndefined();
    });

    it('"Otros usuarios" inicia sesión en Keycloak volviendo al inicio', () => {
      buttonWithText('Otros usuarios')!.click();

      expect(keycloak.loginCalls).toEqual([
        { redirectUri: window.location.origin + '/' },
      ]);
    });
  });

  describe('enlaces según el rol activo', () => {
    it('agendador: citas de hoy, todas las citas, nueva cita y pacientes', () => {
      app.signIn('SCHEDULER', 'Agendador');
      render();

      expect(navLinks()).toEqual([
        '/agendador',
        '/agendador/historial-citas',
        '/agendador/nueva',
        '/agendador/pacientes',
      ]);
      expect(component.panelTitle()).toBe('Panel de Agendador');
      expect(component.panelSubtitle()).toBe('Piedra Azul Salud');
    });

    it('agendador: el menú móvil también incluye pacientes', () => {
      app.signIn('SCHEDULER', 'Agendador');
      component.menuOpen.set(true);
      render();

      expect(
        el().querySelectorAll('a[href="/agendador/pacientes"]').length
      ).toBe(2);
    });

    it('médico: mis citas, todas las citas y pacientes', () => {
      app.signIn('DOCTOR', 'Médico');
      render();

      expect(navLinks()).toEqual([
        '/medico',
        '/medico/citas',
        '/medico/pacientes',
      ]);
      expect(el().textContent).toContain('Panel de Médico');
    });

    it('administrador: config, usuarios, médicos y pacientes', () => {
      app.signIn('ADMIN', 'Administrador');
      render();

      expect(navLinks()).toEqual([
        '/admin',
        '/admin/usuarios',
        '/admin/medicos',
        '/admin/pacientes',
      ]);
    });

    it('paciente: citas pendientes, todas las citas y editar perfil', () => {
      app.signIn('PATIENT', 'Paciente');
      render();

      expect(navLinks()).toEqual([
        '/paciente',
        '/paciente/historial-citas',
        '/paciente/editar-perfil',
      ]);
    });

    it('el logo lleva a la pantalla principal del rol activo', () => {
      app.signIn('SCHEDULER', 'Agendador', ['DOCTOR', 'SCHEDULER']);
      app.homeRoute.set('/agendador');
      render();

      const logo = el().querySelector('header a')!;
      expect(logo.getAttribute('href')).toBe('/agendador');
    });

    it('solo muestra los enlaces del rol activo aunque tenga varios roles', () => {
      app.signIn('DOCTOR', 'Médico', ['ADMIN', 'DOCTOR']);
      render();

      expect(navLinks()).not.toContain('/admin');
      expect(navLinks()).toContain('/medico');
    });
  });

  describe('usuario con sesión iniciada', () => {
    it('con un solo rol muestra nombre y rol, sin selector de roles', () => {
      app.signIn('PATIENT', 'Paciente');
      render();

      expect(el().textContent).toContain('Ana');
      expect(el().textContent).toContain('Paciente');
      expect(el().textContent).not.toContain('Cambiar rol');
      expect(buttonWithText('Otros usuarios')).toBeUndefined();
    });

    it('con varios roles despliega la lista de roles y marca el activo', () => {
      app.signIn('ADMIN', 'Administrador', ['ADMIN', 'DOCTOR']);
      render();

      buttonWithText('Ana')!.click();
      render();

      expect(component.showRoleDropdown()).toBe(true);
      const menu = el().querySelector('[role="menu"]')!;
      const options = Array.from(menu.querySelectorAll('button'));
      expect(options.map((b) => b.textContent?.trim())).toEqual([
        'Administrador',
        'Médico',
      ]);
      expect(options[0].className).toContain('bg-blue-50');
      expect(options[1].className).not.toContain('bg-blue-50');
    });

    it('elegir un rol lo cambia en AppService y cierra los menús', () => {
      app.signIn('ADMIN', 'Administrador', ['ADMIN', 'DOCTOR']);
      render();
      component.menuOpen.set(true);
      buttonWithText('Ana')!.click();
      render();

      const menu = el().querySelector('[role="menu"]')!;
      const doctorOption = Array.from(menu.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Médico')
      )!;
      doctorOption.click();
      render();

      expect(app.switchRoleCalls).toEqual(['DOCTOR']);
      expect(component.showRoleDropdown()).toBe(false);
      expect(component.menuOpen()).toBe(false);
      expect(el().querySelector('[role="menu"]')).toBeNull();
    });

    it('hacer clic fuera del selector de roles lo cierra sin cambiar de rol', () => {
      app.signIn('ADMIN', 'Administrador', ['ADMIN', 'DOCTOR']);
      render();
      buttonWithText('Ana')!.click();
      render();

      const overlay = el().querySelector<HTMLElement>(
        'div.fixed.inset-0.z-40'
      )!;
      overlay.click();
      render();

      expect(component.showRoleDropdown()).toBe(false);
      expect(app.switchRoleCalls).toEqual([]);
    });
  });

  describe('cierre de sesión', () => {
    beforeEach(() => {
      app.signIn('SCHEDULER', 'Agendador', ['SCHEDULER', 'DOCTOR']);
      render();
    });

    it('"Salir" abre la confirmación y cierra los menús abiertos', () => {
      component.menuOpen.set(true);
      component.showRoleDropdown.set(true);

      component.openLogoutModal();
      render();

      expect(el().textContent).toContain('¿Cerrar Sesión?');
      expect(component.menuOpen()).toBe(false);
      expect(component.showRoleDropdown()).toBe(false);
    });

    it('el botón "Salir" del menú de escritorio muestra la confirmación', () => {
      buttonWithText('Salir')!.click();
      render();

      expect(el().querySelector('[role="dialog"]')).not.toBeNull();
    });

    it('"Cancelar" cierra la confirmación sin cerrar la sesión', () => {
      component.openLogoutModal();
      render();

      buttonWithText('Cancelar')!.click();
      render();

      expect(el().querySelector('[role="dialog"]')).toBeNull();
      expect(app.logoutCalls).toBe(0);
    });

    it('hacer clic en el fondo cancela; hacer clic dentro del diálogo no', () => {
      component.openLogoutModal();
      render();

      (el().querySelector('[role="dialog"]') as HTMLElement).click();
      render();
      expect(component.showLogoutModal()).toBe(true);

      (
        el().querySelector('[role="dialog"]')!.parentElement as HTMLElement
      ).click();
      render();
      expect(component.showLogoutModal()).toBe(false);
      expect(app.logoutCalls).toBe(0);
    });

    it('"Sí, Salir" cierra la confirmación y cierra la sesión', () => {
      component.openLogoutModal();
      render();

      buttonWithText('Sí, Salir')!.click();
      render();

      expect(app.logoutCalls).toBe(1);
      expect(el().querySelector('[role="dialog"]')).toBeNull();
    });
  });

  describe('menú móvil', () => {
    const mobileMenu = () =>
      el().querySelector<HTMLElement>('header > div.lg\\:hidden');
    const toggle = () =>
      el().querySelector<HTMLButtonElement>('button.lg\\:hidden')!;

    it('el botón de menú lo abre y lo cierra', () => {
      app.signIn('DOCTOR', 'Médico');
      render();
      expect(mobileMenu()).toBeNull();

      toggle().click();
      render();
      expect(mobileMenu()).not.toBeNull();

      toggle().click();
      render();
      expect(mobileMenu()).toBeNull();
    });

    it('muestra los enlaces del rol y se cierra al elegir uno', () => {
      app.signIn('DOCTOR', 'Médico');
      render();
      toggle().click();
      render();

      const links = Array.from(mobileMenu()!.querySelectorAll('a'));
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        '/medico',
        '/medico/citas',
        '/medico/pacientes',
      ]);

      links[2].click();
      render();
      expect(component.menuOpen()).toBe(false);
    });

    it('con varios roles incluye la sección "Cambiar rol"', () => {
      app.signIn('DOCTOR', 'Médico', ['DOCTOR', 'PATIENT']);
      render();
      toggle().click();
      render();

      const menu = mobileMenu()!;
      expect(menu.textContent).toContain('Cambiar rol');
      const patientOption = Array.from(menu.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Paciente')
      )!;
      patientOption.click();

      expect(app.switchRoleCalls).toEqual(['PATIENT']);
      expect(component.menuOpen()).toBe(false);
    });

    it('"Cerrar Sesión" cierra el menú y abre la confirmación', () => {
      app.signIn('PATIENT', 'Paciente');
      render();
      toggle().click();
      render();

      buttonWithText('Cerrar Sesión')!.click();
      render();

      expect(component.menuOpen()).toBe(false);
      expect(component.showLogoutModal()).toBe(true);
    });

    it('sin sesión, "Otros usuarios" cierra el menú e inicia sesión en Keycloak', () => {
      render();
      toggle().click();
      render();

      const menu = mobileMenu()!;
      expect(menu.querySelector('a[href="/acceso"]')).toBeNull();
      const otherUsers = Array.from(menu.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Otros usuarios')
      )!;
      otherUsers.click();
      render();

      expect(keycloak.loginCalls).toEqual([
        { redirectUri: window.location.origin + '/' },
      ]);
      expect(component.menuOpen()).toBe(false);
    });
  });

  describe('altura del navbar', () => {
    it('publica la altura en --navbar-height y la actualiza al redimensionar', () => {
      const height = vi
        .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
        .mockReturnValue(72);
      render();

      const style = document.documentElement.style;
      expect(style.getPropertyValue('--navbar-height')).toBe('72px');

      const observer = FakeResizeObserver.instances[0];
      expect(observer.observed.length).toBe(1);

      height.mockReturnValue(120);
      observer.trigger();
      expect(style.getPropertyValue('--navbar-height')).toBe('120px');
    });

    it('al destruirse deja de observar el tamaño', () => {
      render();
      const observer = FakeResizeObserver.instances[0];

      fixture.destroy();

      expect(observer.disconnected).toBe(true);
    });
  });

  describe('botón "atrás" del navegador', () => {
    let router: Router;
    let location: Location;
    const spyOnPushState = () => vi.spyOn(history, 'pushState');
    let pushState: ReturnType<typeof spyOnPushState>;

    /** Navega a las rutas indicadas y luego crea el navbar, como al entrar a la app. */
    const startAt = async (...urls: string[]) => {
      router = TestBed.inject(Router);
      location = TestBed.inject(Location);
      router.initialNavigation();
      for (const url of urls) await router.navigateByUrl(url);
      pushState = spyOnPushState();
      render();
    };
    const goBack = async () => {
      location.back();
      // El router atiende el popstate en un setTimeout: se espera a que corra.
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      render();
    };

    afterEach(() => history.replaceState(null, ''));

    it('al iniciar marca la entrada actual del historial como protegida', async () => {
      await startAt('/medico');

      expect(pushState).toHaveBeenCalledWith(
        { appGuard: true },
        '',
        window.location.href
      );
    });

    it('con sesión iniciada pide confirmar el cierre de sesión', async () => {
      app.signIn('DOCTOR', 'Médico');
      await startAt('/medico', '/medico/pacientes');

      await goBack();

      expect(component.showLogoutModal()).toBe(true);
      expect(el().textContent).toContain('¿Cerrar Sesión?');
      expect(pushState).toHaveBeenCalledTimes(2);
    });

    it('sin sesión iniciada no pide confirmación', async () => {
      await startAt('/medico', '/medico/pacientes');

      await goBack();

      expect(component.showLogoutModal()).toBe(false);
    });

    it('no interviene si la ruta actual maneja su propia confirmación de salida', async () => {
      app.signIn('DOCTOR', 'Médico');
      await startAt('/medico', '/medico/control-medico/c1');

      await goBack();

      expect(component.showLogoutModal()).toBe(false);
      expect(pushState).toHaveBeenCalledTimes(1);
    });

    it('no interviene si la entrada del historial no es la protegida', async () => {
      app.signIn('DOCTOR', 'Médico');
      await startAt('/medico', '/medico/pacientes');
      history.replaceState(null, '');

      await goBack();

      expect(component.showLogoutModal()).toBe(false);
    });
  });
});
