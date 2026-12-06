import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { AppointmentBookingComponent } from './appointmentBooking.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { PatientAppointmentService } from '../../../../core/services/patient.service';
import { SpecialtyDoctor } from '../../models/dtos/specialtyDoctor.dto';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

const DOCTORS: SpecialtyDoctor[] = [
  {
    id: 'd1',
    name: 'Dra. Ana Ruiz',
    specialty: ['TERAPIA_NEURAL', 'FISIOTERAPIA'],
    availableDates: ['2026-12-10'],
  },
  {
    id: 'd2',
    name: 'Dr. Luis Mora',
    specialty: ['QUIROPRAXIA'],
    availableDates: [],
  },
];

/** Doble de prueba de NuevaCitaService: responde lo que el test le indique y guarda las llamadas. */
class FakeNuevaCitaService {
  doctors$: Observable<SpecialtyDoctor[]> = of(DOCTORS);
  patient$: Observable<Patient | null> = of({ id: 'p1' } as Patient);
  doctorCalls: { patientId: string | null; origin: string }[] = [];
  patientCalls: string[] = [];

  getSpecialtiesWithActiveDoctors(patientId: string | null, origin: string) {
    this.doctorCalls.push({ patientId, origin });
    return this.doctors$;
  }
  getPatientByDocument(doc: string) {
    this.patientCalls.push(doc);
    return this.patient$;
  }
}

class FakePatientAppointmentService {
  hasAppointments$: Observable<boolean> = of(true);
  hasAppointments() {
    return this.hasAppointments$;
  }
}

/**
 * Pruebas del orquestador del flujo de agendamiento. La plantilla se
 * reemplaza por una vacía para probar solo la lógica (qué paso se muestra,
 * qué se pide al backend y cómo se manejan los errores), sin depender de los
 * componentes hijos.
 */
describe('AppointmentBookingComponent', () => {
  let fixture: ComponentFixture<AppointmentBookingComponent>;
  let component: AppointmentBookingComponent;
  let state: BookingStateService;
  let cita: FakeNuevaCitaService;
  let patientAppointments: FakePatientAppointmentService;

  beforeEach(() => {
    cita = new FakeNuevaCitaService();
    patientAppointments = new FakePatientAppointmentService();

    TestBed.configureTestingModule({
      imports: [AppointmentBookingComponent],
      providers: [
        { provide: NuevaCitaService, useValue: cita },
        { provide: PatientAppointmentService, useValue: patientAppointments },
      ],
    });
    TestBed.overrideComponent(AppointmentBookingComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(AppointmentBookingComponent);
    component = fixture.componentInstance;
    // BookingStateService se provee en el propio componente, no en root.
    state = fixture.debugElement.injector.get(BookingStateService);
  });

  /** Ejecuta ngOnInit con el contexto indicado. */
  function init(context: 'patient' | 'scheduler' | 'doctor') {
    component.context = context;
    fixture.detectChanges();
  }

  describe('inicio según el contexto', () => {
    it('patient: arranca en agendamiento y carga médicos con origen AUTONOMO', () => {
      component.patientData = { id: 'p-sesion' };
      init('patient');

      expect(state.step()).toBe(1);
      expect(state.doctors().length).toBe(2);
      expect(cita.doctorCalls).toEqual([
        { patientId: 'p-sesion', origin: 'AUTONOMO' },
      ]);
    });

    it('scheduler: arranca en el paso de búsqueda y aún no pide médicos', () => {
      init('scheduler');

      expect(component.isPatientStep).toBe(true);
      expect(cita.doctorCalls.length).toBe(0);
    });

    it('doctor con documento: busca al paciente y luego carga médicos con su id', () => {
      component.documentNumber = '123456';
      init('doctor');

      expect(cita.patientCalls).toEqual(['123456']);
      expect(state.patientId()).toBe('p1');
      expect(cita.doctorCalls).toEqual([{ patientId: 'p1', origin: 'MANUAL' }]);
    });

    it('doctor: si falla la búsqueda del paciente, muestra el error y aun así carga médicos', () => {
      cita.patient$ = throwError(
        () => ({ message: 'Falla de red' }) as AppError
      );
      component.documentNumber = '123456';
      init('doctor');

      expect(cita.doctorCalls.length).toBe(1);
      expect(state.patientId()).toBeNull();
      expect(state.globalErrorMessage()).toBe('Falla de red');
    });
  });

  describe('carga de médicos', () => {
    it('sin médicos disponibles, marca noDoctorsFound con mensaje', () => {
      cita.doctors$ = of([]);
      init('patient');

      expect(state.noDoctorsFound()).toBe(true);
      expect(state.errorMessageDoctors()).toContain(
        'No hay espacio disponible'
      );
    });

    it('error NO_ACTIVE_DOCTORS se muestra como "sin médicos", no como error global', () => {
      cita.doctors$ = throwError(
        () =>
          ({
            message: 'Sin médicos',
            errorCode: 'NO_ACTIVE_DOCTORS',
          }) as AppError
      );
      init('patient');

      expect(state.noDoctorsFound()).toBe(true);
      expect(state.errorMessageDoctors()).toBe('Sin médicos');
      expect(state.globalErrorMessage()).toBe('');
    });

    it('cualquier otro error va al mensaje global', () => {
      cita.doctors$ = throwError(() => ({ message: 'Error 500' }) as AppError);
      init('patient');

      expect(state.globalErrorMessage()).toBe('Error 500');
      expect(state.noDoctorsFound()).toBe(false);
    });
  });

  describe('precarga de médico (doctor / reagendamiento)', () => {
    it('preselecciona el médico por id y la especialidad pedida', () => {
      component.prefillDoctorId = 'd1';
      component.prefillSpecialty = 'FISIOTERAPIA';
      init('doctor');

      expect(state.selectedDoctorId()).toBe('d1');
      expect(state.selectedDoctorName()).toBe('Dra. Ana Ruiz');
      expect(state.selectedSpecialty()).toBe('FISIOTERAPIA');
    });

    it('busca por nombre (sin importar mayúsculas) si no llega id', () => {
      component.prefillDoctorName = '  dr. luis MORA ';
      init('doctor');

      expect(state.selectedDoctorId()).toBe('d2');
      expect(state.selectedSpecialty()).toBe('QUIROPRAXIA');
    });

    it('si la especialidad pedida no es del médico, usa la primera del médico', () => {
      component.prefillDoctorId = 'd1';
      component.prefillSpecialty = 'QUIROPRAXIA';
      init('doctor');

      expect(state.selectedSpecialty()).toBe('TERAPIA_NEURAL');
    });

    it('avisa si el médico anterior ya no está disponible', () => {
      component.prefillDoctorId = 'no-existe';
      init('doctor');

      expect(state.selectedDoctorId()).toBe('');
      expect(state.errorMessageDoctors()).toContain('ya no está disponible');
    });
  });

  describe('navegación entre pasos (agendador)', () => {
    beforeEach(() => init('scheduler'));

    it('al confirmar paciente existente revisa si es nuevo y pasa a agendamiento', () => {
      patientAppointments.hasAppointments$ = of(true);
      state.patientId.set('p1');

      component.onPatientConfirmed();

      expect(state.isNewPatient()).toBe(true);
      expect(state.step()).toBe(2);
      expect(cita.doctorCalls.length).toBe(1);
    });

    it('si falla la consulta de citas previas muestra el error y avanza igual', () => {
      patientAppointments.hasAppointments$ = throwError(
        () => ({ message: 'Servicio no disponible' }) as AppError
      );
      state.patientId.set('p1');

      component.onPatientConfirmed();

      expect(state.isNewPatient()).toBe(false);
      expect(state.globalErrorMessage()).toBe('Servicio no disponible');
      expect(state.step()).toBe(2);
      expect(cita.doctorCalls.length).toBe(1);
    });

    it('onPatientMissing cambia al subpaso de registro', () => {
      component.onPatientMissing();
      expect(component.patientSubStep).toBe('register');
    });

    it('documento ya existente vuelve a búsqueda con el documento precargado', () => {
      component.patientSubStep = 'register';
      component.onExistingDocumentConfirmed('123456');

      expect(component.patientSubStep).toBe('search');
      expect(state.lastSearchedDocument()).toBe('123456');
    });

    it('al registrar paciente nuevo lo marca como nuevo y avanza', () => {
      component.onRegisterAdvance();

      expect(state.isNewPatient()).toBe(true);
      expect(state.step()).toBe(2);
    });

    it('agendamiento → confirmar → volver a agendamiento', () => {
      state.step.set(2);
      component.onSchedulingAdvance();
      expect(state.step()).toBe(3);

      component.onConfirmBack();
      expect(state.step()).toBe(2);
    });

    it('volver desde agendamiento regresa al registro si el paciente no existía', () => {
      state.step.set(2);
      state.notFound.set(true);
      state.doctors.set(DOCTORS);

      component.onSchedulingBack();

      expect(state.step()).toBe(1);
      expect(component.patientSubStep).toBe('register');
      expect(state.doctors()).toEqual([]);
    });
  });

  it('en contexto patient, volver desde agendamiento sale del flujo', () => {
    init('patient');
    let exited = false;
    component.goBack.subscribe(() => (exited = true));

    component.onSchedulingBack();

    expect(exited).toBe(true);
  });
});
