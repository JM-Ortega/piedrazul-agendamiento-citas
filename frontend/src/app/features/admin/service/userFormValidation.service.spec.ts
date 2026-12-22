import { TestBed } from '@angular/core/testing';
import { UserFormValidationService } from './userFormValidation.service';
import { UserForm } from '../models/interfaces/UserForm';

const BASIC_USER: UserForm = {
  documentId: '1061234567',
  identificationType: 'CEDULA',
  password: 'secreto1',
  firstName: 'Ana',
  lastName: 'Ruiz',
  email: 'ana.ruiz@correo.com',
  phone: '3001234567',
  specialty: [],
  laborStart: '',
  laborEnd: '',
  interval: null,
  workDays: [],
  startTime: '',
  endTime: '',
  bookingWindowWeeks: null,
};

const DOCTOR_USER: UserForm = {
  ...BASIC_USER,
  specialty: ['TERAPIA_NEURAL'],
  laborStart: '2027-01-01',
  laborEnd: '2027-12-31',
  startTime: '07:00',
  endTime: '12:00',
  interval: 30,
  workDays: [1, 3],
  bookingWindowWeeks: 4,
};

/** Pruebas de las validaciones del formulario de creación de usuarios del sistema. */
describe('UserFormValidationService', () => {
  let service: UserFormValidationService;

  /** Valida un campo de un usuario con rol de médico y un rol seleccionado. */
  const doctorField = (
    field: Parameters<UserFormValidationService['validateField']>[0],
    form: Partial<UserForm>
  ) => service.validateField(field, { ...DOCTOR_USER, ...form }, true, 1);

  beforeEach(() => {
    service = TestBed.inject(UserFormValidationService);
  });

  describe('validateAll', () => {
    it('un usuario sin rol de médico solo valida los datos básicos', () => {
      const errors = service.validateAll(BASIC_USER, false, 1);

      expect(Object.keys(errors).sort()).toEqual(
        [
          'documentId',
          'password',
          'identificationType',
          'phone',
          'firstName',
          'lastName',
          'email',
          'roles',
        ].sort()
      );
      expect(Object.values(errors).every((e) => e === undefined)).toBe(true);
    });

    it('un médico con todos sus datos correctos no tiene errores', () => {
      const errors = service.validateAll(DOCTOR_USER, true, 1);

      expect(errors['bookingWindowWeeks']).toBeUndefined();
      expect(Object.keys(errors)).toContain('bookingWindowWeeks');
      expect(Object.values(errors).every((e) => e === undefined)).toBe(true);
    });

    it('marca los datos básicos vacíos y la falta de roles', () => {
      const empty: UserForm = {
        ...BASIC_USER,
        documentId: '  ',
        identificationType: '',
        password: '',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
      };

      expect(service.validateAll(empty, false, 0)).toEqual({
        documentId: 'El documento de identidad es obligatorio.',
        password: 'La contraseña es obligatoria.',
        identificationType: 'El tipo de documento es obligatorio.',
        phone: 'El teléfono es obligatorio.',
        firstName: 'El nombre es obligatorio.',
        lastName: 'El apellido es obligatorio.',
        email: 'El correo electrónico es obligatorio.',
        roles: 'Debe seleccionar al menos un rol.',
      });
    });

    it('rechaza formatos inválidos en los datos básicos', () => {
      const errors = service.validateAll(
        {
          ...BASIC_USER,
          documentId: '10612abc',
          password: '12345',
          firstName: ' A ',
          email: 'ana@correo',
          phone: '300123456',
        },
        false,
        1
      );

      expect(errors['documentId']).toBe('La cédula solo debe contener números');
      expect(errors['password']).toBe('Mínimo 6 caracteres.');
      expect(errors['firstName']).toBe('Mínimo 2 caracteres.');
      expect(errors['email']).toBe('Ingrese un correo electrónico válido.');
      expect(errors['phone']).toBe(
        'El teléfono debe tener exactamente 10 dígitos.'
      );
    });

    it('nombre y apellido siguen las reglas del backend: letras, espacios, apóstrofes y guiones, hasta 60', () => {
      const errors = service.validateAll(
        { ...BASIC_USER, firstName: 'Ana2', lastName: 'R'.repeat(61) },
        false,
        1
      );
      expect(errors['firstName']).toBe(
        "Solo se permiten letras, espacios, apóstrofes (') y guiones (-)."
      );
      expect(errors['lastName']).toBe('Máximo 60 caracteres.');

      const valid = service.validateAll(
        { ...BASIC_USER, firstName: 'María José', lastName: "O'Neil-Ruíz" },
        false,
        1
      );
      expect(valid['firstName']).toBeUndefined();
      expect(valid['lastName']).toBeUndefined();
    });

    it('FIELD_ORDER incluye todos los campos que valida y ubica la ventana de reserva antes de los días', () => {
      const validated = Object.keys(service.validateAll(DOCTOR_USER, true, 1));

      expect(validated.filter((f) => !service.FIELD_ORDER.includes(f))).toEqual(
        []
      );
      const order = service.FIELD_ORDER;
      expect(order.indexOf('bookingWindowWeeks')).toBe(
        order.indexOf('interval') + 1
      );
      expect(order.indexOf('workDays')).toBe(
        order.indexOf('bookingWindowWeeks') + 1
      );
      expect(service.FIELD_TO_ELEMENT_ID['bookingWindowWeeks']).toBe(
        'bookingWindowWeeks'
      );
    });
  });

  describe('datos del médico', () => {
    it('la especialidad y las fechas laborales solo se exigen con rol de médico', () => {
      const noDoctorData = { ...BASIC_USER };

      expect(service.validateField('specialty', noDoctorData, false, 1)).toBe(
        undefined
      );
      expect(service.validateField('laborStart', noDoctorData, false, 1)).toBe(
        undefined
      );
      expect(doctorField('specialty', { specialty: [] })).toBe(
        'Debe seleccionar al menos una especialidad.'
      );
      expect(doctorField('laborStart', { laborStart: '' })).toBe(
        'La fecha de inicio laboral es obligatoria.'
      );
      expect(doctorField('laborEnd', { laborEnd: '' })).toBe(
        'La fecha de fin laboral es obligatoria.'
      );
    });

    it('rechaza años de más de 4 dígitos y períodos invertidos', () => {
      expect(doctorField('laborEnd', { laborEnd: '20271-01-01' })).toBe(
        'El año no puede tener más de 4 dígitos.'
      );

      const inverted = { laborStart: '2027-12-31', laborEnd: '2027-01-01' };
      expect(doctorField('laborStart', inverted)).toBe(
        'La fecha de inicio debe ser anterior a la fecha de fin.'
      );
      expect(doctorField('laborEnd', inverted)).toBe(
        'La fecha de fin debe ser posterior a la fecha de inicio.'
      );
    });
  });

  describe('grupo de horario', () => {
    const untouched: Partial<UserForm> = {
      startTime: '',
      endTime: '',
      interval: null,
      workDays: [],
      bookingWindowWeeks: null,
    };

    it('si el médico no diligenció nada del horario, no lo exige', () => {
      expect(
        service.isScheduleGroupTouched({ ...DOCTOR_USER, ...untouched })
      ).toBe(false);
      for (const field of service.SCHEDULE_GROUP_FIELDS) {
        expect(doctorField(field, untouched)).toBeUndefined();
      }
    });

    it('al diligenciar un campo del horario exige el resto del grupo', () => {
      const partial = { ...untouched, bookingWindowWeeks: 4 };

      expect(
        service.isScheduleGroupTouched({ ...DOCTOR_USER, ...partial })
      ).toBe(true);
      expect(doctorField('startTime', partial)).toBe(
        'La hora de inicio es obligatoria.'
      );
      expect(doctorField('endTime', partial)).toBe(
        'La hora de fin es obligatoria.'
      );
      expect(doctorField('interval', partial)).toBe(
        'El intervalo mínimo es 10 minutos.'
      );
      expect(doctorField('workDays', partial)).toBe(
        'Debe seleccionar al menos un día de atención.'
      );
    });

    it('rechaza un horario con inicio igual o posterior al fin', () => {
      const same = { startTime: '09:00', endTime: '09:00' };

      expect(doctorField('startTime', same)).toBe(
        'La hora de inicio no puede ser igual o posterior a la hora de fin.'
      );
      expect(doctorField('endTime', same)).toBe(
        'La hora de fin debe ser posterior a la hora de inicio.'
      );
    });

    it('el intervalo no puede superar la duración del turno', () => {
      expect(
        doctorField('interval', {
          startTime: '07:00',
          endTime: '07:45',
          interval: 60,
        })
      ).toBe('El intervalo no puede superar la duración del turno (45 min).');
    });

    it('la ventana de reserva debe estar entre 1 y 10 semanas', () => {
      expect(
        doctorField('bookingWindowWeeks', { bookingWindowWeeks: 11 })
      ).toBe('La ventana de reserva debe estar entre 1 y 10 semanas.');
      expect(
        doctorField('bookingWindowWeeks', { bookingWindowWeeks: 10 })
      ).toBe(undefined);
    });
  });
});
