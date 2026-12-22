import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LucideStethoscope } from '@lucide/angular';
import { CreateUserDoctorFormComponent } from './createUserDoctorForm.component';
import { DoctorFormData } from '../../models/interfaces/DoctorFormData';

const EMPTY_DATA: DoctorFormData = {
  specialty: [],
  laborStart: '',
  laborEnd: '',
  interval: null,
  workDays: [],
  startTime: '',
  endTime: '',
  bookingWindowWeeks: null,
};

const SPECIALTIES = [
  { name: 'TERAPIA_NEURAL', icon: LucideStethoscope, colorClass: 'text-x' },
  { name: 'QUIROPRAXIA', icon: LucideStethoscope, colorClass: 'text-y' },
];

const DAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
];

/** Pruebas del sub-formulario de datos del médico al crear un usuario. */
describe('CreateUserDoctorFormComponent', () => {
  let fixture: ComponentFixture<CreateUserDoctorFormComponent>;
  let component: CreateUserDoctorFormComponent;
  let changes: Partial<DoctorFormData>[];
  let blurred: string[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;
  const scheduleOpen = () => !!el().querySelector('label[for="startTime"]');
  const render = (inputs: Record<string, unknown> = {}) => {
    fixture.componentRef.setInput('data', EMPTY_DATA);
    fixture.componentRef.setInput('specialtyOptions', SPECIALTIES);
    fixture.componentRef.setInput('daysOfWeek', DAYS);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CreateUserDoctorFormComponent],
    });
    fixture = TestBed.createComponent(CreateUserDoctorFormComponent);
    component = fixture.componentInstance;
    changes = [];
    blurred = [];
    component.dataChange.subscribe((c) => changes.push(c));
    component.fieldBlurred.subscribe((f) => blurred.push(f));
  });

  it('marca las especialidades elegidas y al hacer clic emite la lista alternada', () => {
    render({ data: { ...EMPTY_DATA, specialty: ['QUIROPRAXIA'] } });

    expect(button('Quiropraxia').getAttribute('aria-pressed')).toBe('true');
    expect(button('Terapia Neural').getAttribute('aria-pressed')).toBe('false');

    button('Terapia Neural').click();
    button('Quiropraxia').click();

    expect(changes).toEqual([
      { specialty: ['QUIROPRAXIA', 'TERAPIA_NEURAL'] },
      { specialty: [] },
    ]);
  });

  it('muestra la carga, el error de carga y el error de validación de especialidades', () => {
    render({
      loadingSpecialties: true,
      loadError: 'No se pudieron cargar las especialidades.',
      errors: { specialty: 'Debe seleccionar al menos una especialidad.' },
    });

    expect(text()).toContain('Cargando especialidades...');
    expect(text()).toContain('No se pudieron cargar las especialidades.');
    expect(text()).toContain('Debe seleccionar al menos una especialidad.');
  });

  it('el horario empieza cerrado, se abre con su botón e indica si ya está configurado', () => {
    render({ data: { ...EMPTY_DATA, interval: 30 } });

    expect(scheduleOpen()).toBe(false);
    expect(text()).toContain('Configurado');

    button('Horario de Atención').click();
    fixture.detectChanges();
    expect(scheduleOpen()).toBe(true);
  });

  it('si hay errores en el horario lo abre y pide revisarlo', () => {
    render({ errors: { workDays: 'Debe seleccionar al menos un día.' } });

    expect(scheduleOpen()).toBe(true);
    expect(text()).toContain('Revisar campos');
    expect(text()).not.toContain('Configurado');
    expect(text()).toContain('Debe seleccionar al menos un día.');
  });

  it('al elegir un día de atención emite los días alternados', () => {
    render({ data: { ...EMPTY_DATA, workDays: [2] } });
    button('Horario de Atención').click();
    fixture.detectChanges();

    button('Lun').click();

    expect(changes).toEqual([{ workDays: [2, 1] }]);
  });

  it('convierte fechas y números antes de emitirlos y pide revalidar los campos ligados', () => {
    render();

    component.onDateChange('laborStart', new Date(2027, 0, 5));
    component.onDateChange('laborEnd', null);
    component.onIntervalChange('');
    component.onBookingWindowWeeksChange('4');

    expect(changes).toEqual([
      { laborStart: '2027-01-05' },
      { laborEnd: '' },
      { interval: null },
      { bookingWindowWeeks: 4 },
    ]);
    expect(blurred).toEqual([
      'laborStart',
      'laborEnd',
      'laborEnd',
      'laborStart',
      'interval',
      'bookingWindowWeeks',
    ]);
  });
});
