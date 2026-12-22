import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { PatientDashboardComponent } from './patientDashboard.component';
import { AppService } from '../../../core/services/app.service';
import { PatientService } from '../../../core/services/register.service';
import { PatientAppointmentService } from '../../../core/services/patient.service';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { AppError } from '../../../shared/models/interfaces/apiError.model';

class FakePatientService {
  me$: Observable<Patient> = of({ id: 'p1' } as Patient);
  getMe() {
    return this.me$;
  }
}

class FakePatientAppointmentService {
  appointments = signal<unknown[]>([]);
  pagination = signal<{ pageNumber: number } | null>(null);
  load$: Observable<unknown> = of(null);
  cancel$: Observable<void> = of(undefined);
  loadCalls: Record<string, unknown>[] = [];
  cancelCalls: string[] = [];

  loadAppointments(params: Record<string, unknown>) {
    this.loadCalls.push(params);
    return this.load$;
  }
  cancelAppointment(id: string) {
    this.cancelCalls.push(id);
    return this.cancel$;
  }
}

/** Pruebas del dashboard del paciente: carga de próximas citas y cancelación. */
describe('PatientDashboardComponent', () => {
  let fixture: ComponentFixture<PatientDashboardComponent>;
  let component: PatientDashboardComponent;
  let patients: FakePatientService;
  let appointments: FakePatientAppointmentService;

  beforeEach(() => {
    patients = new FakePatientService();
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [PatientDashboardComponent],
      providers: [
        { provide: PatientService, useValue: patients },
        { provide: PatientAppointmentService, useValue: appointments },
        { provide: AppService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(PatientDashboardComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(PatientDashboardComponent);
    component = fixture.componentInstance;
  });

  it('al iniciar carga la página 0 de citas AGENDADA del paciente', () => {
    fixture.detectChanges();

    expect(appointments.loadCalls).toEqual([
      { idPatient: 'p1', state: 'AGENDADA', pageNumber: 0, pageSize: 5 },
    ]);
    expect(component.isLoading()).toBe(false);
  });

  it('muestra las citas que expone el servicio', () => {
    appointments.appointments.set([
      { idAppointment: 'c1' },
      { idAppointment: 'c2' },
    ]);
    fixture.detectChanges();

    expect(component.upcomingAppointments().length).toBe(2);
  });

  it('si no se obtiene el paciente muestra error y no pide citas', () => {
    patients.me$ = throwError(() => ({ message: '401' }) as AppError);
    fixture.detectChanges();

    expect(component.errorMessage()).toContain(
      'No se pudo obtener la información del paciente'
    );
    expect(appointments.loadCalls.length).toBe(0);
    expect(component.isLoading()).toBe(false);
  });

  it('si fallan las citas muestra un mensaje genérico', () => {
    appointments.load$ = throwError(() => new Error('500'));
    fixture.detectChanges();

    expect(component.errorMessage()).toBe(
      'No se pudieron cargar las citas. Intente más tarde.'
    );
  });

  describe('cancelar cita', () => {
    beforeEach(() => fixture.detectChanges());

    it('requestCancelAppointment abre el modal con la cita pendiente', () => {
      component.requestCancelAppointment('c1');

      expect(component.showCancelModal()).toBe(true);
      expect(component.pendingCancelId()).toBe('c1');
    });

    it('dismissCancelModal cierra el modal sin cancelar', () => {
      component.requestCancelAppointment('c1');
      component.dismissCancelModal();

      expect(component.showCancelModal()).toBe(false);
      expect(appointments.cancelCalls.length).toBe(0);
    });

    it('confirmar cancela, muestra toast de éxito y recarga la página actual', () => {
      appointments.pagination.set({ pageNumber: 2 });
      component.requestCancelAppointment('c1');

      component.confirmCancelAppointment();

      expect(appointments.cancelCalls).toEqual(['c1']);
      expect(component.showCancelModal()).toBe(false);
      expect(component.toastType()).toBe('success');
      expect(
        appointments.loadCalls[appointments.loadCalls.length - 1]['pageNumber']
      ).toBe(2);
    });

    it('si la cancelación falla muestra toast de error con el mensaje', () => {
      appointments.cancel$ = throwError(
        () => ({ message: 'Ya fue atendida' }) as AppError
      );
      component.requestCancelAppointment('c1');

      component.confirmCancelAppointment();

      expect(component.toastType()).toBe('error');
      expect(component.toastMessage()).toContain('Ya fue atendida');
    });

    it('confirmar sin cita pendiente no hace nada', () => {
      component.confirmCancelAppointment();
      expect(appointments.cancelCalls.length).toBe(0);
    });
  });

  it('getMonthShort devuelve el mes abreviado', () => {
    expect(component.getMonthShort('2026-12-10')).toBe('dic');
  });
});
