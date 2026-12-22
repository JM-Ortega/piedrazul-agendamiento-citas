import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { BookingConfirmComponent } from './bookingConfirm.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { NewAppointment } from '../../models/dtos/newAppointment.dto';
import { RescheduleAppointment } from '../../models/dtos/rescheduleAppointment.dto';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

class FakeNuevaCitaService {
  response$: Observable<void> = of(undefined);
  added: NewAppointment[] = [];
  rescheduled: { id: string; body: RescheduleAppointment }[] = [];

  addAppointment(body: NewAppointment) {
    this.added.push(body);
    return this.response$;
  }
  rescheduleAppointment(id: string, body: RescheduleAppointment) {
    this.rescheduled.push({ id, body });
    return this.response$;
  }
}

/** Pruebas del paso de confirmación: qué se envía al backend y cómo reacciona. */
describe('BookingConfirmComponent', () => {
  let fixture: ComponentFixture<BookingConfirmComponent>;
  let component: BookingConfirmComponent;
  let state: BookingStateService;
  let cita: FakeNuevaCitaService;

  beforeEach(() => {
    window.scrollTo = (() => undefined) as typeof window.scrollTo;
    cita = new FakeNuevaCitaService();

    TestBed.configureTestingModule({
      imports: [BookingConfirmComponent],
      providers: [
        BookingStateService,
        { provide: NuevaCitaService, useValue: cita },
      ],
    });
    TestBed.overrideComponent(BookingConfirmComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(BookingConfirmComponent);
    component = fixture.componentInstance;
    state = TestBed.inject(BookingStateService);
    fixture.detectChanges();
  });

  /** Deja el estado listo para confirmar (médico, fecha y hora elegidos). */
  function fillSchedule() {
    state.selectedDoctorId.set('d1');
    state.selectedSpecialty.set('TERAPIA_NEURAL');
    state.selectedDate.set(new Date(2026, 11, 10));
    state.selectedTime.set('08:00');
  }

  it('no envía nada si falta fecha, hora o médico', () => {
    component.confirm();
    expect(cita.added.length).toBe(0);
    expect(cita.rescheduled.length).toBe(0);
  });

  it('no envía dos veces si ya hay una petición en curso', () => {
    fillSchedule();
    state.isLoading.set(true);

    component.confirm();

    expect(cita.added.length).toBe(0);
  });

  it('contexto patient: registra la cita con los datos del paciente en sesión', () => {
    state.initContext('patient');
    state.patientSnapshot.set({
      id: 'p1',
      email: 'a@b.com',
      firstName: 'Mafe',
    });
    fillSchedule();

    component.confirm();

    expect(cita.added.length).toBe(1);
    const body = cita.added[0];
    expect(body.patientId).toBe('p1');
    expect(body.email).toBe('a@b.com');
    expect(body.firstName).toBe('Mafe');
    expect(body.date).toBe('2026-12-10');
    expect(body.startTime).toBe('08:00');
    expect(body.schedulingOrigin).toBe('AUTONOMO');
  });

  it('agendador con paciente existente: envía solo su patientId (sin email del formulario)', () => {
    state.initContext('scheduler');
    state.patientId.set('p9');
    fillSchedule();

    component.confirm();

    const body = cita.added[0];
    expect(body.patientId).toBe('p9');
    expect(body.email).toBeUndefined();
    expect(body.schedulingOrigin).toBe('MANUAL');
  });

  it('agendador con paciente nuevo: envía email y teléfono de acudiente del formulario', () => {
    state.initContext('scheduler');
    state.patientForm.update((f) => ({
      ...f,
      email: 'nuevo@mail.com',
      guardianPhone: '3110000000',
    }));
    fillSchedule();

    component.confirm();

    const body = cita.added[0];
    expect(body.patientId).toBeUndefined();
    expect(body.email).toBe('nuevo@mail.com');
    expect(body.guardianPhone).toBe('3110000000');
  });

  it('en modo reagendamiento llama a reschedule en vez de crear cita', () => {
    state.initContext('scheduler');
    state.rescheduleAppointmentId.set('cita-1');
    fillSchedule();

    component.confirm();

    expect(cita.added.length).toBe(0);
    expect(cita.rescheduled.length).toBe(1);
    expect(cita.rescheduled[0].id).toBe('cita-1');
    expect(cita.rescheduled[0].body.startTime).toBe('08:00');
  });

  it('si el backend responde bien, marca éxito y emite confirmed', () => {
    let emitted = false;
    component.confirmed.subscribe(() => (emitted = true));
    fillSchedule();

    component.confirm();

    expect(state.success()).toBe(true);
    expect(state.isLoading()).toBe(false);
    expect(emitted).toBe(true);
  });

  it('si el backend falla, muestra el mensaje y no marca éxito', () => {
    cita.response$ = throwError(
      () => ({ message: 'Horario ocupado' }) as AppError
    );
    fillSchedule();

    component.confirm();

    expect(state.errorMessage()).toBe('Horario ocupado');
    expect(state.success()).toBe(false);
    expect(state.isLoading()).toBe(false);
  });

  it('goBack limpia el error y emite back', () => {
    let back = false;
    component.back.subscribe(() => (back = true));
    state.errorMessage.set('algo');

    component.goBack();

    expect(state.errorMessage()).toBe('');
    expect(back).toBe(true);
  });
});
