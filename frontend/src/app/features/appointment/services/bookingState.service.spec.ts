import { TestBed } from '@angular/core/testing';
import {
  BookingStateService,
  PATIENT_DEFAULT_SPECIALTY,
} from './bookingState.service';
import { SpecialtyDoctor } from '../models/dtos/specialtyDoctor.dto';
import { Patient } from '../../../shared/models/interfaces/patient.model';

/**
 * Pruebas unitarias del estado compartido del flujo de agendamiento.
 * Es una clase sin HTTP ni plantilla, así que se prueba directamente:
 * se cambian signals y se revisa lo que calculan los `computed`.
 */
describe('BookingStateService', () => {
  let state: BookingStateService;

  const doctors: SpecialtyDoctor[] = [
    {
      id: 'd1',
      name: 'Dra. Ana Ruiz',
      specialty: ['TERAPIA_NEURAL', 'FISIOTERAPIA'],
      availableDates: ['2026-12-10', '2026-12-11'],
    },
    {
      id: 'd2',
      name: 'Dr. Luis Mora',
      specialty: ['QUIROPRAXIA'],
      availableDates: [],
    },
  ];

  const patient = {
    id: 'p1',
    identificationType: 'CEDULA',
    identification: '123456',
    firstName: 'Carlos',
    lastName: 'Pérez',
    phone: '3001234567',
    sex: 'MASCULINO',
    birthDate: '1990-05-20',
    email: 'carlos@mail.com',
  } as Patient;

  beforeEach(() => {
    // El servicio no es `providedIn: 'root'`: se registra a mano.
    TestBed.configureTestingModule({ providers: [BookingStateService] });
    state = TestBed.inject(BookingStateService);
  });

  describe('contexto y pasos', () => {
    it('por defecto está en contexto patient y el origen es AUTONOMO', () => {
      expect(state.isPatientContext()).toBe(true);
      expect(state.schedulingOrigin()).toBe('AUTONOMO');
    });

    it('initContext("patient") fija la especialidad por defecto', () => {
      state.initContext('patient');
      expect(state.selectedSpecialty()).toBe(PATIENT_DEFAULT_SPECIALTY);
    });

    it('initContext("doctor") no fija especialidad y el origen es MANUAL', () => {
      state.initContext('doctor');
      expect(state.selectedSpecialty()).toBe('');
      expect(state.schedulingOrigin()).toBe('MANUAL');
    });

    it('el agendador tiene 3 pasos: paciente, agendamiento y confirmar', () => {
      state.initContext('scheduler');
      expect(state.hasPatientLookupStep()).toBe(true);
      expect(state.patientLookupStep()).toBe(1);
      expect(state.schedulingStep()).toBe(2);
      expect(state.confirmStep()).toBe(3);
      expect(state.stepLabels().length).toBe(3);
    });

    it('al reagendar, el agendador se salta la búsqueda de paciente', () => {
      state.initContext('scheduler');
      state.rescheduleAppointmentId.set('cita-1');

      expect(state.isReschedule()).toBe(true);
      expect(state.hasPatientLookupStep()).toBe(false);
      expect(state.patientLookupStep()).toBeNull();
      expect(state.schedulingStep()).toBe(1);
      expect(state.confirmStep()).toBe(2);
      expect(state.stepLabels()).toEqual(['1. Reagendamiento', '2. Confirmar']);
      expect(state.successTitle()).toBe('¡Cita Reagendada!');
    });

    it('el mensaje de éxito cambia según el contexto', () => {
      state.initContext('patient');
      expect(state.successMessage()).toBe(
        'Su cita fue registrada exitosamente.'
      );

      state.initContext('scheduler');
      expect(state.successMessage()).toBe(
        'La cita fue registrada exitosamente.'
      );
    });
  });

  describe('selección de médico, especialidad y fecha', () => {
    beforeEach(() => state.doctors.set(doctors));

    it('selectDoctor guarda id y nombre, y limpia fecha, hora y slots', () => {
      state.initContext('doctor');
      state.selectedDate.set(new Date(2026, 11, 10));
      state.selectedTime.set('08:00');
      state.availableSlots.set(['08:00']);

      state.selectDoctor('d1');

      expect(state.selectedDoctorId()).toBe('d1');
      expect(state.selectedDoctorName()).toBe('Dra. Ana Ruiz');
      expect(state.selectedSpecialty()).toBe('');
      expect(state.selectedDate()).toBeNull();
      expect(state.selectedTime()).toBe('');
      expect(state.availableSlots()).toEqual([]);
    });

    it('en contexto patient, selectDoctor conserva la especialidad fija', () => {
      state.initContext('patient');
      state.selectDoctor('d1');
      expect(state.selectedSpecialty()).toBe(PATIENT_DEFAULT_SPECIALTY);
    });

    it('specialtyOptionsForSelectedDoctor devuelve las especialidades del médico elegido', () => {
      state.selectDoctor('d1');
      expect(state.specialtyOptionsForSelectedDoctor()).toEqual([
        'TERAPIA_NEURAL',
        'FISIOTERAPIA',
      ]);
      expect(state.selectedDoctor()?.name).toBe('Dra. Ana Ruiz');
    });

    it('doctorSpecialtyComplete exige médico y especialidad fuera de patient', () => {
      state.initContext('scheduler');
      state.selectDoctor('d1');
      expect(state.doctorSpecialtyComplete()).toBe(false);

      state.selectSpecialty('FISIOTERAPIA');
      expect(state.doctorSpecialtyComplete()).toBe(true);
    });

    it('selectDate limpia la hora elegida y los slots', () => {
      state.selectedTime.set('09:00');
      state.availableSlots.set(['09:00', '10:00']);

      state.selectDate(new Date(2026, 11, 11));

      expect(state.selectedTime()).toBe('');
      expect(state.availableSlots()).toEqual([]);
    });

    it('canGoToConfirmStep solo es true con fecha y hora', () => {
      expect(state.canGoToConfirmStep()).toBe(false);
      state.selectedDate.set(new Date(2026, 11, 10));
      expect(state.canGoToConfirmStep()).toBe(false);
      state.selectedTime.set('08:00');
      expect(state.canGoToConfirmStep()).toBe(true);
    });
  });

  describe('datos del resumen de confirmación', () => {
    it('en scheduler usa el paciente encontrado si existe', () => {
      state.initContext('scheduler');
      state.foundPatient.set(patient);
      expect(state.confirmFirstName()).toBe('Carlos');
      expect(state.confirmDocument()).toBe('123456');
    });

    it('en scheduler sin paciente encontrado usa el formulario de registro', () => {
      state.initContext('scheduler');
      state.patientForm.update((f) => ({
        ...f,
        firstName: 'Nuevo',
        identification: '999999',
      }));
      expect(state.confirmFirstName()).toBe('Nuevo');
      expect(state.confirmDocument()).toBe('999999');
    });

    it('en patient usa el snapshot del paciente en sesión', () => {
      state.initContext('patient');
      state.patientSnapshot.set({ firstName: 'Laura', lastName: 'Gómez' });
      expect(state.confirmFirstName()).toBe('Laura');
      expect(state.confirmLastName()).toBe('Gómez');
    });

    it('confirmDate queda vacío si no hay fecha', () => {
      expect(state.confirmDate()).toBe('');
    });
  });

  describe('helpers', () => {
    it('formatLocalDate devuelve yyyy-MM-dd en hora local', () => {
      expect(state.formatLocalDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    });

    it('buildReschedulePayload arma el body y recorta la hora a HH:mm', () => {
      state.selectedDoctorId.set('d1');
      state.selectedSpecialty.set('FISIOTERAPIA');
      state.selectedDate.set(new Date(2026, 11, 10));
      state.selectedTime.set('08:30:00');

      expect(state.buildReschedulePayload()).toEqual({
        doctorId: 'd1',
        specialty: 'FISIOTERAPIA',
        date: '2026-12-10',
        startTime: '08:30',
      });
    });

    it('resolvePatientId toma el paciente buscado en scheduler y el snapshot en patient', () => {
      state.initContext('scheduler');
      state.patientId.set('buscado');
      expect(state.resolvePatientId()).toBe('buscado');

      state.initContext('patient');
      state.patientSnapshot.set({ id: 'en-sesion' });
      expect(state.resolvePatientId()).toBe('en-sesion');
    });

    it('resetSearchState limpia la búsqueda y el paciente encontrado', () => {
      state.foundPatient.set(patient);
      state.patientId.set('p1');
      state.notFound.set(true);
      state.lastSearchedDocument.set('123456');
      state.foundPatientAppointmentsTotal.set(3);

      state.resetSearchState();

      expect(state.foundPatient()).toBeNull();
      expect(state.patientId()).toBeNull();
      expect(state.notFound()).toBe(false);
      expect(state.lastSearchedDocument()).toBe('');
      expect(state.foundPatientAppointmentsTotal()).toBe(0);
    });

    it('resetDoctorState conserva la especialidad fija solo en patient', () => {
      state.initContext('patient');
      state.doctors.set(doctors);
      state.selectDoctor('d1');

      state.resetDoctorState();

      expect(state.doctors()).toEqual([]);
      expect(state.selectedDoctorId()).toBe('');
      expect(state.selectedSpecialty()).toBe(PATIENT_DEFAULT_SPECIALTY);
    });

    it('resetPatientForm deja el formulario vacío', () => {
      state.patientForm.update((f) => ({ ...f, firstName: 'X' }));
      state.resetPatientForm();
      expect(state.patientForm().firstName).toBe('');
    });
  });
});
