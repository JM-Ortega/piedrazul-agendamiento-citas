import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { BookingSchedulingComponent } from './bookingScheduling.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { SpecialtyDoctor } from '../../models/dtos/specialtyDoctor.dto';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

const DOCTORS: SpecialtyDoctor[] = [
  {
    id: 'd1',
    name: 'Dra. Ana Ruiz',
    specialty: ['FISIOTERAPIA', 'TERAPIA_NEURAL'],
    availableDates: ['2099-03-15', '2099-03-02', '2099-03-20'],
  },
];

class FakeNuevaCitaService {
  slots$: Observable<string[]> = of(['08:00', '08:30']);
  calls: { doctorId: string; date: string }[] = [];
  getAvailableSlots(doctorId: string, date: string) {
    this.calls.push({ doctorId, date });
    return this.slots$;
  }
}

/** Pruebas de la pantalla de selección de médico, fecha y hora. */
describe('BookingSchedulingComponent', () => {
  let fixture: ComponentFixture<BookingSchedulingComponent>;
  let component: BookingSchedulingComponent;
  let state: BookingStateService;
  let cita: FakeNuevaCitaService;

  beforeEach(() => {
    window.scrollTo = (() => undefined) as typeof window.scrollTo;
    cita = new FakeNuevaCitaService();

    TestBed.configureTestingModule({
      imports: [BookingSchedulingComponent],
      providers: [
        BookingStateService,
        { provide: NuevaCitaService, useValue: cita },
      ],
    });
    TestBed.overrideComponent(BookingSchedulingComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(BookingSchedulingComponent);
    component = fixture.componentInstance;
    state = TestBed.inject(BookingStateService);
    state.doctors.set(DOCTORS);
    fixture.detectChanges();
  });

  it('doctorOptions convierte los médicos en opciones del select', () => {
    expect(component.doctorOptions()).toEqual([
      { value: 'd1', label: 'Dra. Ana Ruiz' },
    ]);
  });

  it('al elegir médico preselecciona su primera especialidad', () => {
    state.initContext('scheduler');
    component.onDoctorChange('d1');

    expect(state.selectedDoctorId()).toBe('d1');
    expect(state.selectedSpecialty()).toBe('FISIOTERAPIA');
    expect(component.specialtyOptions().length).toBe(2);
  });

  it('minDate y maxDate salen de las fechas disponibles ordenadas', () => {
    component.onDoctorChange('d1');

    expect(state.formatLocalDate(component.minDate())).toBe('2099-03-02');
    expect(state.formatLocalDate(component.maxDate())).toBe('2099-03-20');
  });

  it('dateFilter solo habilita las fechas disponibles del médico', () => {
    component.onDoctorChange('d1');
    const filter = component.dateFilter();

    expect(filter(new Date(2099, 2, 15))).toBe(true);
    expect(filter(new Date(2099, 2, 16))).toBe(false);
    expect(filter(null)).toBe(false);
  });

  it('al elegir fecha pide los horarios de ese día', () => {
    component.onDoctorChange('d1');
    component.onDateSelected(new Date(2099, 2, 15));

    expect(cita.calls).toEqual([{ doctorId: 'd1', date: '2099-03-15' }]);
    expect(state.availableSlots()).toEqual(['08:00', '08:30']);
    expect(component.loadingSlots()).toBe(false);
    expect(component.noSlotsAvailable).toBe(false);
  });

  it('sin horarios muestra el aviso "No hay horarios disponibles"', () => {
    cita.slots$ = of([]);
    component.onDoctorChange('d1');
    component.onDateSelected(new Date(2099, 2, 15));

    expect(component.noSlotsAvailable).toBe(true);
    expect(component.errorMessageSlots).toContain(
      'No hay horarios disponibles'
    );
  });

  it('si fallan los horarios deja la lista vacía y muestra el error', () => {
    cita.slots$ = throwError(
      () => ({ message: 'Error al cargar' }) as AppError
    );
    component.onDoctorChange('d1');
    component.onDateSelected(new Date(2099, 2, 15));

    expect(state.availableSlots()).toEqual([]);
    expect(component.globalErrorMessageSlots()).toBe('Error al cargar');
  });

  it('agendador, día de hoy: oculta horarios que empiezan en menos de 10 minutos', () => {
    state.initContext('scheduler');
    cita.slots$ = of(['00:00', '23:59']);
    component.onDoctorChange('d1');

    component.onDateSelected(new Date());

    // '00:00' siempre queda antes de "ahora + 10 min", así que se filtra.
    expect(state.availableSlots()).not.toContain('00:00');
  });

  it('quitar la fecha no consulta horarios', () => {
    component.onDateSelected(null);
    expect(cita.calls.length).toBe(0);
  });

  it('goToConfirm y goBack emiten sus eventos', () => {
    let advance = false;
    let back = false;
    component.advance.subscribe(() => (advance = true));
    component.back.subscribe(() => (back = true));

    component.goToConfirm();
    component.goBack();

    expect(advance).toBe(true);
    expect(back).toBe(true);
  });
});
