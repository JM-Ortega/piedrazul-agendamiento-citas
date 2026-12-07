import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DoctorCardComponent } from './doctorCard.component';
import { Doctor } from '../../../../shared/models/interfaces/doctor.model';
import { TimeOffDto } from '../../models/dtos/timeOff.dto';

const DOCTOR: Doctor = {
  id: 'd1',
  name: 'Dra. Ana Ruiz',
  specialty: ['TERAPIA_NEURAL'],
  appointmentInterval: 30,
  bookingWindowWeeks: 4,
  workdays: [1, 3],
  startTime: '07:00',
  endTime: '12:00',
  laborStart: '2026-01-01',
  laborEnd: '2026-12-31',
  status: true,
  daySchedules: {},
};

const timeOff = (
  status: TimeOffDto['status'],
  startDate: string,
  endDate: string
): TimeOffDto => ({
  id: `${status}-${startDate}`,
  doctorId: 'd1',
  startDate,
  endDate,
  reason: 'Semanas de receso',
  status,
});

/** Pruebas de la tarjeta de resumen de un médico en el panel de administración. */
describe('DoctorCardComponent', () => {
  let fixture: ComponentFixture<DoctorCardComponent>;
  let component: DoctorCardComponent;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    ).find((b) => b.textContent?.includes(label));
  const render = (inputs: Record<string, unknown> = {}) => {
    fixture.componentRef.setInput('doctor', DOCTOR);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DoctorCardComponent] });
    fixture = TestBed.createComponent(DoctorCardComponent);
    component = fixture.componentInstance;
  });

  it('un médico inactivo se marca como tal y no permite programar recesos', () => {
    render({ doctor: { ...DOCTOR, status: false } });

    expect(text()).toContain('Inactivo');
    expect(button('Recesos')!.disabled).toBe(true);
    expect(button('Deshabilitado')).toBeDefined();

    render({ doctor: DOCTOR });
    expect(text()).not.toContain('Inactivo');
    expect(button('Recesos')!.disabled).toBe(false);
    expect(button('Habilitado')).toBeDefined();
  });

  it('las iniciales usan las dos últimas palabras del nombre, o la única si solo hay una', () => {
    const initials = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('div.rounded-full.w-9')!
        .textContent!.trim();

    render();
    expect(initials()).toBe('AR');

    render({ doctor: { ...DOCTOR, name: 'Ana' } });
    expect(initials()).toBe('A');
  });

  it('cada acción emite el médico de la tarjeta', () => {
    const emitted: Record<string, Doctor[]> = {
      edit: [],
      toggle: [],
      timeOff: [],
    };
    component.edit.subscribe((d) => emitted['edit'].push(d));
    component.toggleModal.subscribe((d) => emitted['toggle'].push(d));
    component.timeOff.subscribe((d) => emitted['timeOff'].push(d));
    render();

    button('Editar')!.click();
    button('Habilitado')!.click();
    button('Recesos')!.click();

    expect(emitted).toEqual({
      edit: [DOCTOR],
      toggle: [DOCTOR],
      timeOff: [DOCTOR],
    });
  });

  it('en edición oculta las acciones y el resumen; al guardar muestra la confirmación', () => {
    render({ isEditing: true, isSaved: true });

    expect(button('Editar')).toBeUndefined();
    expect(text()).not.toContain('Intervalo: 30 min');
    expect(text()).toContain('Guardado');
  });

  it('muestra el horario más frecuente y los días que se salen del general', () => {
    render({
      doctor: {
        ...DOCTOR,
        workdays: [1, 2, 3],
        daySchedules: {
          1: { startTime: '08:00', endTime: '11:00' },
          2: { startTime: '08:00', endTime: '11:00' },
          3: { startTime: '07:00', endTime: '12:00' },
        },
      },
    });

    expect(text()).toContain('08:00 – 11:00');
    expect(text()).toContain('Lun, Mar, Mié');
    expect(text()).toContain('Horarios personalizados');
    expect(text()).toContain('Lun: 08:00 – 11:00');
    expect(text()).toContain('Mar: 08:00 – 11:00');
    expect(text()).not.toContain('Mié: 07:00');

    render({
      doctor: { ...DOCTOR, startTime: '', endTime: '', workdays: [] },
    });
    expect(text()).toContain('Sin horario configurado');
  });

  it('destaca el receso en curso sobre los programados y cuenta los programados', () => {
    render({
      timeOffs: [
        timeOff('PROGRAMADO', '2027-03-01', '2027-03-05'),
        timeOff('EN_CURSO', '2027-01-04', '2027-01-15'),
        timeOff('PROGRAMADO', '2027-02-01', '2027-02-05'),
        timeOff('FINALIZADO', '2026-11-01', '2026-11-05'),
      ],
    });

    expect(text()).toContain('En receso hasta el 15 ene');
    expect(text()).toContain('+2');
  });

  it('el chip de un receso programado muestra la fecha o el rango según el caso', () => {
    expect(
      component.timeOffLabel(timeOff('PROGRAMADO', '2027-02-01', '2027-02-05'))
    ).toBe('Receso programado: 01 – 05 feb');
    expect(
      component.timeOffLabel(timeOff('PROGRAMADO', '2027-01-28', '2027-02-05'))
    ).toBe('Receso programado: 28 ene – 05 feb');
    expect(
      component.timeOffLabel(timeOff('PROGRAMADO', '2027-02-05', '2027-02-05'))
    ).toBe('Receso programado: 05 feb');
  });
});
