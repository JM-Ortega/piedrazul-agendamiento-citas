import { TestBed } from '@angular/core/testing';
import { DoctorFormValidationService } from './doctorFormValidation.service';
import { Doctor } from '../../../shared/models/interfaces/doctor.model';

/** Fecha local `yyyy-mm-dd` desplazada `days` días respecto a hoy. */
function isoFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const VALID_DOCTOR: Doctor = {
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
  daySchedules: { 3: { startTime: '08:00', endTime: '10:00' } },
};

/** Pruebas de las validaciones del formulario de edición de un médico. */
describe('DoctorFormValidationService', () => {
  let service: DoctorFormValidationService;

  beforeEach(() => {
    service = TestBed.inject(DoctorFormValidationService);
  });

  describe('validateFranjaVsIntervalo', () => {
    it('rechaza una franja más corta que el intervalo y acepta una igual', () => {
      expect(service.validateFranjaVsIntervalo('07:00', '07:20', 30)).toBe(
        'La franja horaria (20 min) no puede ser menor al intervalo (30 min).'
      );
      expect(service.validateFranjaVsIntervalo('07:00', '07:30', 30)).toBe('');
    });

    it('no opina sobre franjas incompletas o invertidas (las valida otra regla)', () => {
      expect(service.validateFranjaVsIntervalo('', '07:20', 30)).toBe('');
      expect(service.validateFranjaVsIntervalo('09:00', '08:00', 30)).toBe('');
    });
  });

  describe('validateBookingWindow', () => {
    it('exige una ventana entre 1 y 10 semanas aunque no haya fecha de fin laboral', () => {
      expect(service.validateBookingWindow(0, '')).toBe(
        'La ventana de agendamiento debe ser mayor a 0.'
      );
      expect(service.validateBookingWindow(11, '')).toBe(
        'La ventana de agendamiento no puede superar 10 semanas.'
      );
      expect(service.validateBookingWindow(10, '')).toBe('');
    });

    it('rechaza una ventana que termina después del fin del período laboral', () => {
      const laborEnd = isoFromToday(10);

      expect(service.validateBookingWindow(2, laborEnd)).toBe(
        `Con 2 semanas, se podrían agendar citas después del ${laborEnd}, cuando el médico ya no estará activo. Reduzca la ventana o extienda el período laboral.`
      );
      expect(service.validateBookingWindow(1, laborEnd)).toBe('');
    });

    it('acepta una ventana que termina justo el último día laboral', () => {
      expect(service.validateBookingWindow(2, isoFromToday(14))).toBe('');
    });
  });

  describe('validateForm', () => {
    it('un formulario correcto no tiene errores', () => {
      expect(service.validateForm(VALID_DOCTOR)).toEqual({
        horarioGlobal: '',
        fechas: '',
        fechaInicio: '',
        fechaFin: '',
        intervalo: '',
        dias: '',
        bookingWindowWeeks: '',
        horariosDia: {},
      });
    });

    it('marca los campos obligatorios vacíos', () => {
      const errors = service.validateForm({
        ...VALID_DOCTOR,
        startTime: '',
        appointmentInterval: 0,
        laborStart: '',
        laborEnd: '',
        workdays: [],
      });

      expect(errors.horarioGlobal).toBe(
        'La hora de inicio y hora de fin son obligatorias.'
      );
      expect(errors.intervalo).toBe('El intervalo debe ser mayor a 0.');
      expect(errors.fechaInicio).toBe('La fecha de inicio es obligatoria.');
      expect(errors.fechaFin).toBe('La fecha de fin es obligatoria.');
      expect(errors.dias).toBe('Debe seleccionar al menos un día de atención.');
    });

    it('rechaza horario y período laboral invertidos', () => {
      const errors = service.validateForm({
        ...VALID_DOCTOR,
        startTime: '12:00',
        endTime: '07:00',
        laborStart: VALID_DOCTOR.laborEnd,
        laborEnd: VALID_DOCTOR.laborStart,
      });

      expect(errors.horarioGlobal).toBe(
        'La hora de inicio no puede ser igual o posterior a la hora de fin.'
      );
      expect(errors.fechas).toBe(
        'La fecha de inicio no puede ser igual o posterior a la fecha de fin.'
      );
    });

    it('valida el horario propio de cada día laboral contra el intervalo', () => {
      const errors = service.validateForm({
        ...VALID_DOCTOR,
        workdays: [1, 2, 3],
        daySchedules: {
          2: { startTime: '10:00', endTime: '09:00' },
          3: { startTime: '08:00', endTime: '08:15' },
          5: { startTime: '10:00', endTime: '09:00' },
        },
      });

      expect(errors.horariosDia).toEqual({
        2: 'La hora de inicio no puede ser igual o posterior a la hora de fin.',
        3: 'La franja horaria (15 min) no puede ser menor al intervalo (30 min).',
      });
    });
  });

  describe('horariosValidos', () => {
    it('es verdadero solo si la franja global y las de cada día alcanzan para el intervalo', () => {
      expect(service.horariosValidos(VALID_DOCTOR)).toBe(true);
      expect(
        service.horariosValidos({ ...VALID_DOCTOR, endTime: '07:15' })
      ).toBe(false);
      expect(
        service.horariosValidos({
          ...VALID_DOCTOR,
          daySchedules: { 1: { startTime: '08:00', endTime: '08:10' } },
        })
      ).toBe(false);
    });
  });
});
