import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { PatientScheduledAppointmentsComponent } from './patientScheduledAppointments.component';
import { PatientAppointmentService } from '../../../core/services/patient.service';

const APPOINTMENT = {
  idAppointment: 'c1',
  date: '2026-07-20',
  startTime: '08:30:00',
  doctorName: 'Ana Ruiz',
};

class FakePatientAppointmentService {
  scheduled$: Observable<unknown> = of({
    content: [APPOINTMENT],
    totalElements: 1,
  });
  calls: { id: string; limit: number }[] = [];
  getScheduledAppointments(id: string, limit: number) {
    this.calls.push({ id, limit });
    return this.scheduled$;
  }
}

/** Pruebas del listado de citas agendadas de un paciente. */
describe('PatientScheduledAppointmentsComponent', () => {
  let fixture: ComponentFixture<PatientScheduledAppointmentsComponent>;
  let appointments: FakePatientAppointmentService;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const show = (patientId: string) => {
    fixture.componentRef.setInput('patientId', patientId);
    fixture.detectChanges();
    fixture.detectChanges();
  };

  beforeEach(() => {
    appointments = new FakePatientAppointmentService();
    TestBed.configureTestingModule({
      imports: [PatientScheduledAppointmentsComponent],
      providers: [
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    fixture = TestBed.createComponent(PatientScheduledAppointmentsComponent);
  });

  it('pide hasta 5 citas y muestra fecha, hora y médico', () => {
    show('p1');

    expect(appointments.calls).toEqual([{ id: 'p1', limit: 5 }]);
    expect(text()).toContain('Lunes 20 de julio de 2026');
    expect(text()).toContain('08:30');
    expect(text()).toContain('Ana Ruiz');
    expect(text()).not.toContain('Mostrando las');
  });

  it('si hay más citas de las mostradas, indica el total', () => {
    appointments.scheduled$ = of({ content: [APPOINTMENT], totalElements: 7 });
    show('p1');

    expect(text()).toContain('Mostrando las 1 próximas de 7 citas agendadas');
  });

  it('avisa cuando el paciente no tiene citas agendadas', () => {
    appointments.scheduled$ = of({ content: [], totalElements: 0 });
    show('p1');

    expect(text()).toContain('Este paciente no tiene citas agendadas');
  });

  it('si falla la consulta, muestra el error', () => {
    appointments.scheduled$ = throwError(() => ({ message: 'timeout' }));
    show('p1');

    expect(text()).toContain('No se pudieron cargar las citas');
    expect(text()).toContain('timeout');
  });

  it('al cambiar de paciente ignora la respuesta tardía del anterior', () => {
    const late$ = new Subject<unknown>();
    appointments.scheduled$ = late$;
    show('p1');
    expect(text()).toContain('Cargando citas');

    appointments.scheduled$ = of({ content: [], totalElements: 0 });
    show('p2');
    late$.next({ content: [APPOINTMENT], totalElements: 1 });
    fixture.detectChanges();

    expect(text()).not.toContain('Ana Ruiz');
    expect(text()).toContain('Este paciente no tiene citas agendadas');
  });

  it('avisa con loaded al terminar la consulta, con resultado o con error', () => {
    let loaded = 0;
    fixture.componentInstance.loaded.subscribe(() => loaded++);
    const pending$ = new Subject<unknown>();
    appointments.scheduled$ = pending$;
    show('p1');
    expect(loaded).toBe(0);

    pending$.next({ content: [], totalElements: 0 });
    expect(loaded).toBe(1);

    appointments.scheduled$ = throwError(() => ({ message: 'timeout' }));
    show('p2');
    expect(loaded).toBe(2);
  });

  it('al destruirse cancela la petición en curso', () => {
    const pending$ = new Subject<unknown>();
    appointments.scheduled$ = pending$;
    show('p1');
    expect(pending$.observed).toBe(true);

    fixture.destroy();

    expect(pending$.observed).toBe(false);
  });
});
