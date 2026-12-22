import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  KEYCLOAK_EVENT_SIGNAL,
  KeycloakEventType,
  ReadyArgs,
} from 'keycloak-angular';
import Keycloak from 'keycloak-js';
import { filter, map } from 'rxjs';
import { DoctorService } from './doctor.service';
import { PatientService } from './register.service';
import { PatientAppointmentService } from './patient.service';
import { SchedulerService } from './scheduler.service';
import { AuditService } from '../../features/audit/service/audit.service';
import { AuthRecoveryService } from './authRecovery.service';

/** Pantalla principal de cada rol. */
const ROLE_HOME_ROUTES: Record<string, string> = {
  ADMIN: '/admin',
  SCHEDULER: '/agendador',
  DOCTOR: '/medico',
  PATIENT: '/paciente',
  AUDITOR: '/auditor/auditoria',
};

@Injectable({ providedIn: 'root' })
export class AppService {
  private keycloak = inject(Keycloak);
  private keycloakEvent = inject(KEYCLOAK_EVENT_SIGNAL);
  private router = inject(Router);
  private doctorService = inject(DoctorService);
  private patientService = inject(PatientService);
  private patientAppointmentService = inject(PatientAppointmentService);
  private schedulerService = inject(SchedulerService);
  private AuditService = inject(AuditService);
  private authRecovery = inject(AuthRecoveryService);

  private currentUrl = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => (e as NavigationEnd).urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  // ── Rol activo seleccionado manualmente ───────────────────────────────────
  private _activeRole = signal<string | null>(null);

  readonly isAuthenticated = computed(() => {
    const event = this.keycloakEvent();
    return event.type === KeycloakEventType.Ready
      ? ((event.args as ReadyArgs) ?? false)
      : (this.keycloak.authenticated ?? false);
  });

  // Todos los roles del usuario (solo los del negocio)
  readonly allRoles = computed<string[]>(() => {
    this.keycloakEvent();
    if (!this.keycloak.authenticated) return [];
    const roles = this.keycloak.realmAccess?.roles ?? [];
    return roles.filter((r) =>
      ['ADMIN', 'SCHEDULER', 'DOCTOR', 'PATIENT', 'AUDITOR'].includes(r)
    );
  });

  readonly hasMultipleRoles = computed(() => this.allRoles().length > 1);

  // Rol activo: el seleccionado manualmente o el primero disponible
  readonly currentRole = computed<string | null>(() => {
    this.keycloakEvent();
    if (!this.keycloak.authenticated) return null;
    const roles = this.allRoles();
    if (roles.length === 0) return null;
    const active = this._activeRole();
    if (active && roles.includes(active)) return active;
    // Si no hay selección manual, inferir por URL
    const url = this.currentUrl();
    if (url.startsWith('/admin') && roles.includes('ADMIN')) return 'ADMIN';
    if (url.startsWith('/agendador') && roles.includes('SCHEDULER'))
      return 'SCHEDULER';
    if (url.startsWith('/medico') && roles.includes('DOCTOR')) return 'DOCTOR';
    if (url.startsWith('/paciente') && roles.includes('PATIENT'))
      return 'PATIENT';
    if (url.startsWith('/auditor') && roles.includes('AUDITOR'))
      return 'AUDITOR';
    return roles[0];
  });

  /** Pantalla principal del rol activo; la página de inicio si no hay sesión. */
  readonly homeRoute = computed(
    () => ROLE_HOME_ROUTES[this.currentRole() ?? ''] ?? '/'
  );

  readonly firstName = computed<string>(() => {
    this.keycloakEvent();
    return this.keycloak.tokenParsed?.['given_name'] ?? '';
  });

  readonly lastName = computed<string>(() => {
    this.keycloakEvent();
    return this.keycloak.tokenParsed?.['family_name'] ?? '';
  });

  readonly fullName = computed<string>(() => {
    this.keycloakEvent();
    return this.keycloak.tokenParsed?.['name'] ?? '';
  });

  readonly keycloakId = computed<string | null>(() => {
    this.keycloakEvent();
    return this.keycloak.tokenParsed?.['sub'] ?? null;
  });

  /**
   * Indica si el rol activo es el indicado.
   *
   * @param role rol a comparar (ej. 'SCHEDULER')
   * @returns `true` si coincide con el rol activo
   */
  hasRole(role: string): boolean {
    return this.currentRole() === role;
  }

  /**
   * Cambia el rol activo y navega a su pantalla principal. No hace nada si el
   * usuario no tiene ese rol.
   *
   * @param role rol que se quiere activar
   */
  switchRole(role: string): void {
    if (!this.allRoles().includes(role)) return;
    this._activeRole.set(role);
    this.router.navigate([ROLE_HOME_ROUTES[role] ?? '/']);
  }

  readonly activeRoleLabel = computed<string>(() => {
    this.keycloakEvent();
    const url = this.currentUrl();
    if (url.startsWith('/admin')) return 'Administrador';
    if (url.startsWith('/agendador')) return 'Agendador';
    if (url.startsWith('/paciente')) return 'Paciente';
    if (url.startsWith('/medico')) return 'Médico';
    if (url.startsWith('/auditor')) return 'Auditor';
    return this.roleLabelFor(this.currentRole() ?? '');
  });

  /**
   * Obtiene el nombre legible de un rol.
   *
   * @param role rol en el formato del sistema (ej. 'SCHEDULER')
   * @returns Nombre del rol en español, o '' si no se reconoce
   */
  roleLabelFor(role: string): string {
    const map: Record<string, string> = {
      ADMIN: 'Administrador',
      SCHEDULER: 'Agendador',
      DOCTOR: 'Médico',
      PATIENT: 'Paciente',
      AUDITOR: 'Auditor',
    };
    return map[role] ?? '';
  }

  /**
   * Realiza el cierre de sesión seguro del usuario.
   *
   * Limpia el estado en memoria de los servicios Singleton (Signals y cachés),
   * elimina cualquier dato persistido en el almacenamiento local del navegador
   * y redirige al flujo de cierre de sesión unificado con Keycloak.
   */
  logout(): void {
    // 0. El cierre de sesión es prioritario: ningún aviso de «salir de la página» ni
    //    redirección de recuperación de sesión debe retrasarlo o competir con él.
    this.authRecovery.beginLeaving();
    // 1. Purga de datos sensibles y estado en memoria de los servicios Singleton
    this.doctorService.clearAllData();
    this.patientService.clearAllData();
    this.patientAppointmentService.clearAllData();
    this.schedulerService.clearAllData();
    this.AuditService.clearAllData();
    // 2. Limpieza de storages del navegador (tokens locales, flags de sesión, etc.)
    localStorage.clear();
    sessionStorage.clear();
    // 3. Redirección y destrucción de la sesión en el servidor de identidad (Keycloak)
    Promise.resolve(
      this.keycloak.logout({ redirectUri: window.location.origin })
    ).catch(() => this.authRecovery.endLeaving());
  }

  /**
   * Renueva el token de Keycloak para actualizar los roles del usuario. Si
   * falla, conserva la sesión actual.
   *
   * @returns Promesa que se resuelve al terminar el intento
   */
  async refreshRoles(): Promise<void> {
    try {
      await this.keycloak.updateToken(-1);
    } catch {
      // silencioso
    }
  }
}
