import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { BookingPatientSearchComponent } from './bookingPatientSearch.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { PatientAppointmentService } from '../../../../core/services/patient.service';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

class FakePatientAppointmentService {
  scheduled$: Observable<unknown> = of({
    content: [{ idAppointment: 'c1' }],
    totalElements: 7,
  });
  calls: { id: string; limit: number }[] = [];
  getScheduledAppointments(id: string, limit: number) {
    this.calls.push({ id, limit });
    return this.scheduled$;
  }
}

const PATIENT = {
  id: 'p1',
  identification: '123456',
  firstName: 'Carlos',
} as Patient;

/** Pruebas de la búsqueda de paciente por documento (agendador). */
describe('BookingPatientSearchComponent', () => {
  let fixture: ComponentFixture<BookingPatientSearchComponent>;
  let component: BookingPatientSearchComponent;
  let state: BookingStateService;
  let appointments: FakePatientAppointmentService;

  beforeEach(() => {
    window.scrollTo = (() => undefined) as typeof window.scrollTo;
    appointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [BookingPatientSearchComponent],
      providers: [
        BookingStateService,
        { provide: NuevaCitaService, useValue: {} },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    TestBed.overrideComponent(BookingPatientSearchComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(BookingPatientSearchComponent);
    component = fixture.componentInstance;
    state = TestBed.inject(BookingStateService);
    fixture.detectChanges();
  });

  it('onFound guarda el paciente y carga hasta 5 citas agendadas', () => {
    component.onFound(PATIENT);

    expect(state.foundPatient()).toEqual(PATIENT);
    expect(state.patientId()).toBe('p1');
    expect(state.notFound()).toBe(false);
    expect(state.lastSearchedDocument()).toBe('123456');
    expect(appointments.calls).toEqual([{ id: 'p1', limit: 5 }]);
    expect(state.foundPatientAppointments().length).toBe(1);
    expect(state.foundPatientAppointmentsTotal()).toBe(7);
    expect(state.foundPatientAppointmentsLoading()).toBe(false);
  });

  it('si fallan las citas del paciente, muestra el error', () => {
    appointments.scheduled$ = throwError(
      () => ({ message: 'timeout' }) as AppError
    );
    component.onFound(PATIENT);

    expect(state.foundPatientAppointmentsError()).toContain('timeout');
    expect(state.foundPatientAppointmentsLoading()).toBe(false);
  });

  it('ignora una respuesta tardía si el usuario ya cambió de paciente', () => {
    const late$ = new Subject<unknown>();
    appointments.scheduled$ = late$;
    component.onFound(PATIENT);

    component.onQueryChanged(); // el usuario vuelve a escribir
    late$.next({ content: [{ idAppointment: 'vieja' }], totalElements: 1 });

    expect(state.foundPatientAppointments()).toEqual([]);
  });

  it('onNotFound limpia el paciente, precarga el documento y emite patientMissing', () => {
    let missing = false;
    component.patientMissing.subscribe(() => (missing = true));
    state.foundPatient.set(PATIENT);

    component.onNotFound('999999');

    expect(state.foundPatient()).toBeNull();
    expect(state.notFound()).toBe(true);
    expect(state.patientForm().identification).toBe('999999');
    expect(state.lastSearchedDocument()).toBe('999999');
    expect(missing).toBe(true);
  });

  it('onQueryChanged oculta la tarjeta del paciente encontrado', () => {
    state.foundPatient.set(PATIENT);
    state.patientId.set('p1');

    component.onQueryChanged();

    expect(state.foundPatient()).toBeNull();
    expect(state.patientId()).toBeNull();
  });

  it('isNotFoundError solo reconoce PATIENT_NOT_FOUND', () => {
    expect(component.isNotFoundError({ errorCode: 'PATIENT_NOT_FOUND' })).toBe(
      true
    );
    expect(component.isNotFoundError({ errorCode: 'OTRO' })).toBe(false);
  });

  it('confirmPatient emite patientConfirmed', () => {
    let ok = false;
    component.patientConfirmed.subscribe(() => (ok = true));
    component.confirmPatient();
    expect(ok).toBe(true);
  });
});
