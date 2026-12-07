import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  DoctorEditFormComponent,
  DoctorSaveEvent,
} from './doctorEditForm.component';
import { Doctor } from '../../../../shared/models/interfaces/doctor.model';

/** Fecha local `yyyy-mm-dd` desplazada `days` días respecto a hoy. */
function isoFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Médico válido: el lunes usa el horario general y el miércoles uno propio. */
const DOCTOR: Doctor = {
  id: 'd1',
  name: 'Dra. Ana Ruiz',
  specialty: ['TERAPIA_NEURAL'],
  appointmentInterval: 30,
  bookingWindowWeeks: 2,
  workdays: [1, 3],
  startTime: '07:00',
  endTime: '12:00',
  laborStart: isoFromToday(-30),
  laborEnd: isoFromToday(365),
  status: true,
  daySchedules: {
    1: { startTime: '07:00', endTime: '12:00' },
    3: { startTime: '08:00', endTime: '10:00' },
  },
};

/** Pruebas del formulario de edición de un médico existente. */
describe('DoctorEditFormComponent', () => {
  let fixture: ComponentFixture<DoctorEditFormComponent>;
  let component: DoctorEditFormComponent;
  let saved: DoctorSaveEvent[];
  let cancelled: number;

  const button = (label: string) =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    ).find((b) => b.textContent?.includes(label))!;
  const form = () => component.editForm()!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DoctorEditFormComponent] });
    fixture = TestBed.createComponent(DoctorEditFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('doctor', DOCTOR);
    saved = [];
    cancelled = 0;
    component.saved.subscribe((e) => saved.push(e));
    component.cancelled.subscribe(() => cancelled++);
    fixture.detectChanges();
  });

  it('solo permite guardar mientras haya cambios respecto al médico original', () => {
    expect(component.canSave()).toBe(false);
    expect(button('Guardar').disabled).toBe(true);

    component.updateField('appointmentInterval', 20);
    fixture.detectChanges();
    expect(component.canSave()).toBe(true);
    expect(button('Guardar').disabled).toBe(false);

    component.updateField('appointmentInterval', 30);
    expect(component.hasChanges()).toBe(false);
    expect(component.canSave()).toBe(false);
  });

  it('el horario general arrastra los días que lo usaban, no los personalizados ni los que se están editando', () => {
    component.startCustomizeDay(1);
    component.updateField('startTime', '06:30');
    expect(form().daySchedules![1].startTime).toBe('07:00');

    component.collapseCustomizeDay(1);
    component.updateDaySchedule(1, 'startTime', '07:00');
    component.updateField('endTime', '11:00');

    expect(form().daySchedules![1]).toEqual({
      startTime: '07:00',
      endTime: '12:00',
    });
    expect(form().daySchedules![3]).toEqual({
      startTime: '08:00',
      endTime: '10:00',
    });
    expect(DOCTOR.daySchedules![1].startTime).toBe('07:00');
  });

  it('quitar un día borra su horario y al guardar informa los días removidos', () => {
    component.toggleDay(3);
    expect(form().workdays).toEqual([1]);
    expect(form().daySchedules![3]).toBeUndefined();

    fixture.detectChanges();
    button('Guardar').click();

    expect(saved.length).toBe(1);
    expect(saved[0].removedWorkdays).toEqual([3]);
    expect(saved[0].originalWorkdays).toEqual([1, 3]);
    expect(saved[0].originalDoctor.workdays).toEqual([1, 3]);
    expect(saved[0].form.workdays).toEqual([1]);
  });

  it('no guarda con errores ni mientras se está guardando; Cancelar avisa al padre', () => {
    component.updateField('appointmentInterval', 0);
    component.onSave();
    expect(saved).toEqual([]);

    component.updateField('appointmentInterval', 20);
    fixture.componentRef.setInput('isSaving', true);
    fixture.detectChanges();
    component.onSave();
    expect(saved).toEqual([]);
    expect(button('Cancelar').disabled).toBe(true);

    fixture.componentRef.setInput('isSaving', false);
    fixture.detectChanges();
    button('Cancelar').click();
    expect(cancelled).toBe(1);
  });

  it('personalizar un día parte del horario general y "Usar por defecto" lo descarta', () => {
    component.toggleDay(5);
    component.updateDaySchedule(5, 'endTime', '11:00');

    expect(form().daySchedules![5]).toEqual({
      startTime: '07:00',
      endTime: '11:00',
    });
    expect(component.isCustomizingDay(5)).toBe(true);
    expect(component.getEditFormDayScheduleCount()).toBe(2);

    component.collapseCustomizeDay(5);

    expect(form().daySchedules![5]).toBeUndefined();
    expect(component.isCustomizingDay(5)).toBe(false);
    expect(component.getEditFormDayScheduleCount()).toBe(1);
  });
});
