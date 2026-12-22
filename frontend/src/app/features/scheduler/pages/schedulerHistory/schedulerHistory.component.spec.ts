import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { SchedulerHistoryComponent } from './schedulerHistory.component';
import { SchedulerService } from '../../../../core/services/scheduler.service';
import { PatientAppointmentService } from '../../../../core/services/patient.service';
import { DoctorService } from '../../../../core/services/doctor.service';
import { dtoDoctor } from '../../../../shared/models/dtos/doctor.dto';
import { PatientQuickResult } from '../../../../shared/models/dtos/patientQuickResult.dto';
import { AppointmentsPatient } from '../../../../shared/models/dtos/appointments.dto';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

const DOCTORS = [
  { id: 'd1', name: 'Dra. Ana Ruiz', specialties: ['TERAPIA_NEURAL'] },
] as dtoDoctor[];

const QUICK: PatientQuickResult = {
  id: 'p1',
  identification: '123456',
  firstName: 'Carlos',
  lastName: 'Pérez',
};

class FakeSchedulerService {
  appointments = signal<unknown[]>([]);
  pagination = signal<unknown>(null);
  load$: Observable<unknown> = of(null);
  loadCalls: Record<string, unknown>[] = [];
  getDoctors() {
    return of(DOCTORS);
  }
  getStates() {
    return of(['AGENDADA']);
  }
  loadAllAppointments(params: Record<string, unknown>) {
    this.loadCalls.push(params);
    return this.load$;
  }
}

class FakeDoctorService {
  patient$: Observable<Patient> = of({
    id: 'p1',
    firstName: 'Carlos',
  } as Patient);
  getPatientById() {
    return this.patient$;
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

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Pruebas del historial de citas del agendador. */
describe('SchedulerHistoryComponent', () => {
  let fixture: ComponentFixture<SchedulerHistoryComponent>;
  let component: SchedulerHistoryComponent;
  let scheduler: FakeSchedulerService;
  let doctorService: FakeDoctorService;
  let appointments: FakePatientAppointmentService;
  let navigations: { commands: unknown[]; extras: unknown }[];

  const lastLoad = () => scheduler.loadCalls[scheduler.loadCalls.length - 1];

  beforeEach(() => {
    scheduler = new FakeSchedulerService();
    doctorService = new FakeDoctorService();
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [SchedulerHistoryComponent],
      providers: [
        provideRouter([]),
        { provide: SchedulerService, useValue: scheduler },
        { provide: DoctorService, useValue: doctorService },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    TestBed.overrideComponent(SchedulerHistoryComponent, {
      set: { template: '', imports: [] },
    });

    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(SchedulerHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('listado general', () => {
    it('sin filtros trae las citas hasta hoy, de la más reciente a la más vieja', () => {
      const first = scheduler.loadCalls[0];
      expect(first['dateTo']).toBe(todayIso());
      expect(first['sortDirection']).toBe('desc');
      expect(first['pageSize']).toBe(5);
      expect(first['idPatient']).toBeUndefined();
      expect(component.historyDescription()).toBe(
        'Mostrando todas las citas de todos los médicos'
      );
    });

    it('con algún filtro ya no limita hasta hoy (incluye citas futuras)', () => {
      component.onApplyFilters({ doctor: '', date: '', status: 'AGENDADA' });

      expect(lastLoad()['dateTo']).toBeUndefined();
      expect(lastLoad()['state']).toBe('AGENDADA');
      expect(lastLoad()['pageNumber']).toBe(0);
    });

    it('historyDescription resume los filtros aplicados', () => {
      component.onApplyFilters({ doctor: 'd1', date: '', status: 'AGENDADA' });

      expect(component.historyDescription()).toContain('Dra. Ana Ruiz');
      expect(component.historyDescription()).toContain(' — ');
    });

    it('cambiar de página conserva los filtros', () => {
      component.onApplyFilters({
        doctor: 'd1',
        date: '2026-12-10',
        status: '',
      });
      component.onPageChange(2);

      expect(lastLoad()['pageNumber']).toBe(2);
      expect(lastLoad()['idDoctor']).toBe('d1');
      expect(lastLoad()['date']).toBe('2026-12-10');
    });

    it('si fallan las citas muestra el error', () => {
      scheduler.load$ = throwError(() => ({ message: 'timeout' }) as AppError);
      component.onPageChange(1);

      expect(component.errorMessage()).toBe(
        'No se pudieron cargar las citas: timeout'
      );
    });

    it('filterFields incluye médico, fecha y estado', () => {
      expect(component.filterFields().map((f) => f.id)).toEqual([
        'doctor',
        'date',
        'status',
      ]);
    });
  });

  describe('búsqueda por paciente', () => {
    it('al elegir paciente carga sus datos y sus citas sin límite de fecha', () => {
      component.onPatientSelected(QUICK);

      expect(component.selectedPatient()).toEqual(QUICK);
      expect(component.patient()?.id).toBe('p1');
      expect(lastLoad()['idPatient']).toBe('p1');
      expect(lastLoad()['dateTo']).toBeUndefined();
      expect(component.loadingPatientAppointments()).toBe(false);
    });

    it('los filtros se aplican dentro de las citas del paciente', () => {
      component.onPatientSelected(QUICK);
      component.onApplyFilters({ doctor: 'd1', date: '', status: '' });

      expect(lastLoad()['idPatient']).toBe('p1');
      expect(lastLoad()['idDoctor']).toBe('d1');
    });

    it('descarta los datos si el usuario ya cambió de paciente', () => {
      const late$ = new Subject<Patient>();
      doctorService.patient$ = late$;
      component.onPatientSelected(QUICK);

      component.onClearPatientFilter();
      late$.next({ id: 'p1' } as Patient);

      expect(component.patient()).toBeNull();
    });

    it('si falla la carga del paciente muestra toast de error', () => {
      doctorService.patient$ = throwError(
        () => ({ message: '404' }) as AppError
      );
      component.onPatientSelected(QUICK);

      expect(component.toastType()).toBe('error');
      expect(component.toastMessage()).toContain('404');
    });

    it('quitar el paciente vuelve al listado general', () => {
      component.onPatientSelected(QUICK);
      component.onClearPatientFilter();

      expect(component.selectedPatient()).toBeNull();
      expect(lastLoad()['idPatient']).toBeUndefined();
      expect(lastLoad()['dateTo']).toBe(todayIso());
    });

    it('no deja quitar el paciente mientras se edita su tarjeta', () => {
      // Con la plantilla vacía no hay tarjeta: se simula una en modo edición.
      (component as unknown as { infoCard: () => unknown }).infoCard = () => ({
        isEditingPatient: () => true,
      });
      component.onPatientSelected(QUICK);

      component.onClearPatientFilter();

      expect(component.selectedPatient()).toEqual(QUICK);
    });

    it('al guardar el paciente actualiza tarjeta y chip, y recarga la tabla', () => {
      component.onPatientSelected(QUICK);
      const callsBefore = scheduler.loadCalls.length;
      const updated = {
        id: 'p1',
        identification: '123456',
        firstName: 'Carlos Andrés',
        lastName: 'Pérez',
      } as Patient;

      component.onPatientSaved(updated);

      expect(component.patient()?.firstName).toBe('Carlos Andrés');
      expect(component.selectedPatient()?.firstName).toBe('Carlos Andrés');
      expect(component.toastType()).toBe('success');
      expect(scheduler.loadCalls.length).toBe(callsBefore + 1);
    });
  });

  describe('acciones sobre citas', () => {
    it('cancelar con confirmación recarga la página actual', () => {
      component.onPageChange(1);
      component.requestCancelAppointment('c1');
      component.confirmCancelAppointment();

      expect(appointments.cancelCalls).toEqual(['c1']);
      expect(component.showCancelModal()).toBe(false);
      expect(lastLoad()['pageNumber']).toBe(1);
    });

    it('confirmar sin cita pendiente no hace nada', () => {
      component.confirmCancelAppointment();
      expect(appointments.cancelCalls.length).toBe(0);
    });

    it('reagendar vuelve al historial al terminar', () => {
      component.requestRescheduleAppointment({
        idAppointment: 'c1',
        documentNumber: '123456',
        patientFirstName: 'Carlos',
        patientLastName: 'Pérez',
        doctorName: 'Dra. Ana Ruiz',
        specialty: 'TERAPIA_NEURAL',
      } as AppointmentsPatient);

      const extras = navigations[0].extras as {
        state: { reschedule: { returnTo: string } };
      };
      expect(navigations[0].commands).toEqual(['/agendador/nueva']);
      expect(extras.state.reschedule.returnTo).toBe(
        '/agendador/historial-citas'
      );
    });
  });
});
