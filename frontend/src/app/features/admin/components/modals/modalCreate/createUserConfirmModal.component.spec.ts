import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreateUserConfirmModalComponent } from './createUserConfirmModal.component';
import { UserForm } from '../../../models/interfaces/UserForm';

const USER_FORM: UserForm = {
  documentId: '1061234567',
  identificationType: 'CEDULA',
  password: 'secreto1',
  firstName: 'Ana',
  lastName: 'Ruiz',
  email: 'ana.ruiz@correo.com',
  phone: '3001234567',
  specialty: ['TERAPIA_NEURAL'],
  laborStart: '2027-01-01',
  laborEnd: '2027-12-31',
  interval: 30,
  workDays: [1, 3],
  startTime: '07:00',
  endTime: '12:00',
  bookingWindowWeeks: 4,
};

const NO_SCHEDULE: Partial<UserForm> = {
  interval: null,
  workDays: [],
  startTime: '',
  endTime: '',
  bookingWindowWeeks: null,
};

/** Pruebas del modal que resume el usuario antes de crearlo. */
describe('CreateUserConfirmModalComponent', () => {
  let fixture: ComponentFixture<CreateUserConfirmModalComponent>;
  let events: string[];

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    ).find((b) => b.textContent?.includes(label))!;
  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CreateUserConfirmModalComponent],
    });
    fixture = TestBed.createComponent(CreateUserConfirmModalComponent);
    events = [];
    fixture.componentInstance.confirmed.subscribe(() =>
      events.push('confirmar')
    );
    fixture.componentInstance.cancelled.subscribe(() =>
      events.push('cancelar')
    );
  });

  it('para un médico con horario muestra roles, especialidades, período y días', () => {
    render({
      userForm: USER_FORM,
      hasDoctorRole: true,
      hasSchedulerRole: true,
      dayLabels: { 1: 'Lunes', 3: 'Miércoles' },
    });

    expect(text()).toContain('Médico');
    expect(text()).toContain('Agendador');
    expect(text()).toContain('Terapia Neural');
    expect(text()).toContain('2027-01-01 → 2027-12-31');
    expect(text()).toContain('07:00 – 12:00');
    expect(text()).toContain('Lunes');
    expect(text()).toContain('Miércoles');
  });

  it('avisa si el médico no tiene horario y oculta los datos médicos a quien no es médico', () => {
    render({ userForm: { ...USER_FORM, ...NO_SCHEDULE }, hasDoctorRole: true });
    expect(text()).toContain('No se asignó horario de atención');
    expect(text()).not.toContain('Intervalo entre citas');

    render({ hasDoctorRole: false, hasSchedulerRole: true });
    expect(text()).not.toContain('Especialidades');
    expect(text()).not.toContain('Período laboral');
  });

  it('confirma con su botón y cancela con "Revisar", la X o un clic en el fondo', () => {
    render({ userForm: USER_FORM });
    const backdrop = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="dialog"]'
    ) as HTMLElement;
    const panel = backdrop.firstElementChild as HTMLElement;

    button('Confirmar y Crear').click();
    button('Revisar').click();
    backdrop
      .querySelector<HTMLButtonElement>(
        'app-button[aria-label="Cerrar modal"] button'
      )!
      .click();
    panel.click();
    backdrop.click();

    expect(events).toEqual(['confirmar', 'cancelar', 'cancelar', 'cancelar']);
  });
});
