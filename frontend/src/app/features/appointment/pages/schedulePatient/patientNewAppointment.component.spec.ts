import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { PatientNewAppointmentComponent } from './patientNewAppointment.component';
import { AppService } from '../../../../core/services/app.service';
import { PatientService } from '../../../../core/services/register.service';
import { PatientAppointmentService } from '../../../../core/services/patient.service';
import { Patient } from '../../../../shared/models/interfaces/patient.model';

class FakeAppService {
  keycloakId = signal<string | null>('kc-1');
  firstName = signal('Token');
  lastName = signal('Apellido');
}

class FakePatientService {
  me$: Observable<Patient | null> = of({
    id: 'p1',
    firstName: 'Laura',
    lastName: 'Gómez',
    identification: '123456',
  } as Patient);
  getMe() {
    return this.me$;
  }
}

class FakePatientAppointmentService {
  status$: Observable<boolean> = of(true);
  hasAppointments$: Observable<boolean> = of(true);
  hasAppointmentsCalls: string[] = [];
  getAutonomousSchedulingStatus() {
    return this.status$;
  }
  hasAppointments(id: string) {
    this.hasAppointmentsCalls.push(id);
    return this.hasAppointments$;
  }
}

/** Pruebas de la página de agendamiento autónomo del paciente. */
describe('PatientNewAppointmentComponent', () => {
  let fixture: ComponentFixture<PatientNewAppointmentComponent>;
  let component: PatientNewAppointmentComponent;
  let patients: FakePatientService;
  let appointments: FakePatientAppointmentService;
  let navigations: unknown[][];

  beforeEach(() => {
    patients = new FakePatientService();
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [PatientNewAppointmentComponent],
      providers: [
        provideRouter([]),
        { provide: AppService, useValue: new FakeAppService() },
        { provide: PatientService, useValue: patients },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    TestBed.overrideComponent(PatientNewAppointmentComponent, {
      set: { template: '', imports: [] },
    });

    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(PatientNewAppointmentComponent);
    component = fixture.componentInstance;
  });

  it('con paciente registrado usa sus datos y consulta si es nuevo', () => {
    fixture.detectChanges();

    expect(component.patientSnapshot().id).toBe('p1');
    expect(component.patientSnapshot().firstName).toBe('Laura');
    expect(appointments.hasAppointmentsCalls).toEqual(['p1']);
    expect(component['isNewPatient']()).toBe(true);
  });

  it('si el paciente aún no existe en BD usa los datos del token', () => {
    patients.me$ = of(null);
    fixture.detectChanges();

    expect(component.patientSnapshot().id).toBe('kc-1');
    expect(component.patientSnapshot().firstName).toBe('Token');
    expect(appointments.hasAppointmentsCalls.length).toBe(0);
  });

  it('respeta la configuración de agendamiento autónomo deshabilitado', () => {
    appointments.status$ = of(false);
    fixture.detectChanges();

    expect(component['autonomousSchedulingEnabled']()).toBe(false);
    expect(component['isLoadingConfig']()).toBe(false);
  });

  it('si falla la configuración, deja el agendamiento habilitado', () => {
    appointments.status$ = throwError(() => new Error('500'));
    fixture.detectChanges();

    expect(component['autonomousSchedulingEnabled']()).toBe(true);
    expect(component['isLoadingConfig']()).toBe(false);
  });

  it('si falla hasAppointments, no lo marca como paciente nuevo', () => {
    appointments.hasAppointments$ = throwError(() => new Error('500'));
    fixture.detectChanges();

    expect(component['isNewPatient']()).toBe(false);
  });

  it('goBack navega al dashboard del paciente', () => {
    component.goBack();
    expect(navigations).toEqual([['/paciente']]);
  });
});
