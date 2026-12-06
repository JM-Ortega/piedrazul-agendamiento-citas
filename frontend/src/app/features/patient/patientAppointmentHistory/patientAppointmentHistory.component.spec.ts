import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { PatientAppointmentHistoryComponent } from './patientAppointmentHistory.component';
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
  pagination = signal<unknown>(null);
  load$: Observable<unknown> = of(null);
  loadCalls: Record<string, unknown>[] = [];
  loadAppointments(params: Record<string, unknown>) {
    this.loadCalls.push(params);
    return this.load$;
  }
}

/** Pruebas del historial de citas del paciente (paginado y ordenable). */
describe('PatientAppointmentHistoryComponent', () => {
  let fixture: ComponentFixture<PatientAppointmentHistoryComponent>;
  let component: PatientAppointmentHistoryComponent;
  let patients: FakePatientService;
  let appointments: FakePatientAppointmentService;

  beforeEach(() => {
    patients = new FakePatientService();
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [PatientAppointmentHistoryComponent],
      providers: [
        { provide: PatientService, useValue: patients },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    TestBed.overrideComponent(PatientAppointmentHistoryComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(PatientAppointmentHistoryComponent);
    component = fixture.componentInstance;
  });

  it('al iniciar pide la página 0 en orden ascendente y sin filtrar por estado', () => {
    fixture.detectChanges();

    expect(appointments.loadCalls).toEqual([
      { idPatient: 'p1', pageNumber: 0, pageSize: 5, sortDirection: 'asc' },
    ]);
    expect(component.isLoading()).toBe(false);
  });

  it('cambiar el orden vuelve a la página 0 con la nueva dirección', () => {
    fixture.detectChanges();

    component.onSortDirectionChange('desc');

    expect(component.sortDirection()).toBe('desc');
    const last = appointments.loadCalls[appointments.loadCalls.length - 1];
    expect(last['sortDirection']).toBe('desc');
    expect(last['pageNumber']).toBe(0);
  });

  it('loadPage pide la página indicada', () => {
    fixture.detectChanges();
    component.loadPage(3);
    expect(appointments.loadCalls[1]['pageNumber']).toBe(3);
  });

  it('loadPage no hace nada si todavía no se conoce el paciente', () => {
    patients.me$ = throwError(() => ({ message: 'x' }) as AppError);
    fixture.detectChanges();

    component.loadPage(1);

    expect(appointments.loadCalls.length).toBe(0);
  });

  it('si falla obtener el paciente muestra el error', () => {
    patients.me$ = throwError(() => ({ message: 'token vencido' }) as AppError);
    fixture.detectChanges();

    expect(component.errorMessage()).toContain('token vencido');
    expect(component.isLoading()).toBe(false);
  });

  it('si fallan las citas muestra un mensaje genérico', () => {
    appointments.load$ = throwError(() => new Error('500'));
    fixture.detectChanges();

    expect(component.errorMessage()).toBe(
      'No se pudieron cargar las citas. Intente más tarde.'
    );
    expect(component.isLoading()).toBe(false);
  });
});
