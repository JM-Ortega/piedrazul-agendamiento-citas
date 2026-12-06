import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { SchedulerDashboardComponent } from './schedulerDashboard.component';
import { SchedulerService } from '../../../../core/services/scheduler.service';
import { PatientAppointmentService } from '../../../../core/services/patient.service';
import { dtoDoctor } from '../../../../shared/models/dtos/doctor.dto';
import { AppointmentsPatient } from '../../../../shared/models/dtos/appointments.dto';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

const DOCTORS: dtoDoctor[] = [
  {
    id: 'd1',
    name: 'Dra. Ana Ruiz',
    specialties: ['TERAPIA_NEURAL'],
  } as dtoDoctor,
];

class FakeSchedulerService {
  appointments = signal<unknown[]>([]);
  pagination = signal<unknown>(null);
  load$: Observable<unknown> = of(null);
  loadCalls: Record<string, unknown>[] = [];
  getDoctors() {
    return of(DOCTORS);
  }
  getStates() {
    return of(['AGENDADA', 'CANCELADA']);
  }
  loadAllAppointments(params: Record<string, unknown>) {
    this.loadCalls.push(params);
    return this.load$;
  }
}

class FakePatientAppointmentService {
  cancel$: Observable<void> = of(undefined);
  cancelCalls: string[] = [];
  cancelAppointment(id: string) {
    this.cancelCalls.push(id);
    return this.cancel$;
  }
}

/** Fecha local de hoy en formato YYYY-MM-DD, igual que la calcula el componente. */
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Pruebas del dashboard del agendador: citas del día, filtros y acciones. */
describe('SchedulerDashboardComponent', () => {
  let fixture: ComponentFixture<SchedulerDashboardComponent>;
  let component: SchedulerDashboardComponent;
  let scheduler: FakeSchedulerService;
  let appointments: FakePatientAppointmentService;
  let navigations: { commands: unknown[]; extras: unknown }[];

  const lastLoad = () => scheduler.loadCalls[scheduler.loadCalls.length - 1];

  beforeEach(() => {
    scheduler = new FakeSchedulerService();
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [SchedulerDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: SchedulerService, useValue: scheduler },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    TestBed.overrideComponent(SchedulerDashboardComponent, {
      set: { template: '', imports: [] },
    });

    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(SchedulerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('al iniciar carga médicos, estados y las citas de hoy (página 0, 6 por página)', () => {
    expect(component.doctors().length).toBe(1);
    expect(component.states()).toEqual(['AGENDADA', 'CANCELADA']);
    expect(scheduler.loadCalls[0]['date']).toBe(todayIso());
    expect(scheduler.loadCalls[0]['pageNumber']).toBe(0);
    expect(scheduler.loadCalls[0]['pageSize']).toBe(6);
    expect(scheduler.loadCalls[0]['idDoctor']).toBeUndefined();
    expect(scheduler.loadCalls[0]['state']).toBeUndefined();
  });

  it('filterFields arma las opciones de médico y estado', () => {
    const [doctorField, statusField] = component.filterFields();

    expect(doctorField.options?.[0].value).toBe('d1');
    expect(doctorField.options?.[0].label).toContain('Dra. Ana Ruiz');
    expect(doctorField.formatValue?.('d1')).toBe('Dra. Ana Ruiz');
    expect(doctorField.formatValue?.('no-existe')).toBe('no-existe');
    expect(statusField.options?.length).toBe(2);
  });

  it('aplicar filtros recarga desde la página 0 con médico y estado', () => {
    component.onApplyFilters({ doctor: 'd1', status: 'AGENDADA' });

    expect(component.appliedFilterValues()).toEqual({
      doctor: 'd1',
      status: 'AGENDADA',
    });
    expect(component.selectedDoctor()?.name).toBe('Dra. Ana Ruiz');
    expect(lastLoad()['idDoctor']).toBe('d1');
    expect(lastLoad()['state']).toBe('AGENDADA');
    expect(lastLoad()['pageNumber']).toBe(0);
  });

  it('cambiar de página conserva los filtros', () => {
    component.onApplyFilters({ doctor: 'd1', status: '' });
    component.onPageChange(2);

    expect(lastLoad()['pageNumber']).toBe(2);
    expect(lastLoad()['idDoctor']).toBe('d1');
  });

  it('si fallan las citas muestra el error', () => {
    scheduler.load$ = throwError(() => ({ message: 'timeout' }) as AppError);
    component.onPageChange(1);

    expect(component.errorMessage()).toBe(
      'No se pudieron cargar las citas: timeout'
    );
  });

  describe('cancelar cita', () => {
    it('pide confirmación antes de cancelar', () => {
      component.requestCancelAppointment('c1');

      expect(component.showCancelModal()).toBe(true);
      expect(appointments.cancelCalls.length).toBe(0);
    });

    it('al confirmar cancela, avisa y recarga la misma página', () => {
      component.onPageChange(3);
      component.requestCancelAppointment('c1');

      component.confirmCancelAppointment();

      expect(appointments.cancelCalls).toEqual(['c1']);
      expect(component.toastType()).toBe('success');
      expect(lastLoad()['pageNumber']).toBe(3);
    });

    it('si falla muestra toast de error', () => {
      appointments.cancel$ = throwError(
        () => ({ message: 'ya atendida' }) as AppError
      );
      component.requestCancelAppointment('c1');

      component.confirmCancelAppointment();

      expect(component.toastType()).toBe('error');
      expect(component.toastMessage()).toContain('ya atendida');
    });

    it('dismissCancelModal cierra sin cancelar', () => {
      component.requestCancelAppointment('c1');
      component.dismissCancelModal();

      expect(component.showCancelModal()).toBe(false);
      expect(component.pendingCancelId()).toBeNull();
    });
  });

  it('reagendar navega a /agendador/nueva?reagendar=<id> y vuelve al dashboard', () => {
    const apt = {
      idAppointment: 'c1',
      documentNumber: '123456',
      patientFirstName: 'Carlos',
      patientLastName: 'Pérez',
      doctorName: 'Dra. Ana Ruiz',
      specialty: 'TERAPIA_NEURAL',
    } as AppointmentsPatient;

    component.requestRescheduleAppointment(apt);

    expect(navigations[0].commands).toEqual(['/agendador/nueva']);
    const extras = navigations[0].extras as {
      queryParams: Record<string, string>;
      state: { reschedule: { returnTo: string; patientName: string } };
    };
    expect(extras.queryParams['reagendar']).toBe('c1');
    expect(extras.state.reschedule.returnTo).toBe('/agendador');
    expect(extras.state.reschedule.patientName).toBe('Carlos Pérez');
  });
});
