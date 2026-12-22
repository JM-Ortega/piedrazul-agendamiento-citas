import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, Subject, throwError } from 'rxjs';
import { UnscheduledPatientRegisterComponent } from './unscheduledPatientRegister.component';
import { DoctorService } from '../../../../../core/services/doctor.service';
import { PatientService } from '../../../../../core/services/register.service';
import {
  PatientFormComponent,
  PatientFormData,
} from '../../../../../shared/components/forms/patientForm/patientForm.component';
import { ConfirmModalComponent } from '../../../../../designSystem/organisms/confirmModal/confirmModal.component';
import { Patient } from '../../../../../shared/models/interfaces/patient.model';
import { UnscheduledAttention } from '../../../../../shared/models/dtos/unscheduledAttention.dto';

const SPECIALTIES = [
  { value: 'TERAPIA_NEURAL', label: 'Terapia Neural' },
  { value: 'QUIROPRAXIA', label: 'Quiropraxia' },
];

const FORM: PatientFormData = {
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1990-05-10',
  email: 'luis@correo.com',
  guardianPhone: '',
};

const NOT_FOUND = { errorCode: 'PATIENT_NOT_FOUND', message: 'No existe' };

class FakeDoctorService {
  lookup$: Observable<Patient | null> = throwError(() => NOT_FOUND);
  register$: Observable<void> = of(undefined);
  lookups: string[] = [];
  registered: UnscheduledAttention[] = [];
  getPatientByDocument(document: string) {
    this.lookups.push(document);
    return this.lookup$;
  }
  registerUnscheduledAttention(request: UnscheduledAttention) {
    this.registered.push(request);
    return this.register$;
  }
}

class FakePatientService {
  documentTypes = signal<string[]>([]);
  sexOptions = signal<string[]>([]);
  loadDocumentTypes(): void {
    /* sin uso en las pruebas */
  }
  loadSexOptions(): void {
    /* sin uso en las pruebas */
  }
}

/** Pruebas del registro de un paciente nuevo con su atención sin cita. */
describe('UnscheduledPatientRegisterComponent', () => {
  let fixture: ComponentFixture<UnscheduledPatientRegisterComponent>;
  let component: UnscheduledPatientRegisterComponent;
  let doctors: FakeDoctorService;
  let validate: ReturnType<typeof spyOnValidate>;
  let events: string[];

  const spyOnValidate = () =>
    vi.spyOn(PatientFormComponent.prototype, 'validate');
  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const save = () => {
    button('Guardar atención')!.click();
    fixture.detectChanges();
  };
  const modal = () =>
    fixture.debugElement.query(By.directive(ConfirmModalComponent))
      .componentInstance as ConfirmModalComponent;

  beforeEach(() => {
    doctors = new FakeDoctorService();
    TestBed.configureTestingModule({
      imports: [UnscheduledPatientRegisterComponent],
      providers: [
        { provide: DoctorService, useValue: doctors },
        { provide: PatientService, useValue: new FakePatientService() },
      ],
    });
    fixture = TestBed.createComponent(UnscheduledPatientRegisterComponent);
    component = fixture.componentInstance;
    component.specialtyOptions = SPECIALTIES;
    component.prefillDocument = '1061234567';
    events = [];
    component.goBack.subscribe(() => events.push('volver'));
    component.advance.subscribe(() => events.push('avanzar'));
    component.documentAlreadyExists.subscribe((d) =>
      events.push(`ya existe ${d}`)
    );
    validate = spyOnValidate().mockReturnValue(true);
    fixture.detectChanges();
    component.onPatientFormChange({ ...FORM });
  });

  afterEach(() => vi.restoreAllMocks());

  it('precarga el documento buscado y el primer tipo de atención', () => {
    const fresh = TestBed.createComponent(UnscheduledPatientRegisterComponent);
    fresh.componentInstance.specialtyOptions = SPECIALTIES;
    fresh.componentInstance.prefillDocument = '999888';
    fresh.detectChanges();

    expect(fresh.componentInstance.patientFormValue().identification).toBe(
      '999888'
    );
    expect(fresh.componentInstance.selectedSpecialty()).toBe('TERAPIA_NEURAL');
  });

  it('con el formulario inválido o sin tipo de atención no consulta ni guarda', () => {
    validate.mockReturnValue(false);
    save();
    expect(doctors.lookups).toEqual([]);

    validate.mockReturnValue(true);
    component.onSpecialtyChange('');
    save();
    expect(text()).toContain('Debe seleccionar el tipo de atención.');
    expect(doctors.lookups).toEqual([]);
  });

  it('si el documento ya existe lo avisa; Aceptar vuelve a la búsqueda con ese documento y Cancelar se queda', () => {
    doctors.lookup$ = of({ id: 'p9' } as Patient);
    save();

    expect(component.showExistsModal()).toBe(true);
    expect(text()).toContain(
      'El paciente con el documento 1061234567 ya existe'
    );
    expect(doctors.registered).toEqual([]);

    modal().dismissed.emit();
    expect(component.showExistsModal()).toBe(false);
    expect(events).toEqual([]);

    save();
    modal().confirmed.emit();
    expect(events).toEqual(['ya existe 1061234567']);
  });

  it('si el paciente es nuevo registra la atención con la observación y avanza', () => {
    component.onSpecialtyChange('QUIROPRAXIA');
    component.onObservationChange(
      '  Dolor lumbar, se indica control médico.  '
    );

    save();

    expect(doctors.registered).toEqual([
      {
        documentType: 'CEDULA',
        documentNumber: '1061234567',
        firstName: 'Luis',
        lastName: 'Paz',
        phone: '3001234567',
        gender: 'MASCULINO',
        birthDate: '1990-05-10',
        email: 'luis@correo.com',
        guardianPhone: '',
        specialty: 'QUIROPRAXIA',
        medicalCheckup: 'Dolor lumbar, se indica control médico.',
      },
    ]);
    expect(events).toEqual(['avanzar']);
  });

  it('sin observación la envía como null', () => {
    component.onObservationChange('   ');

    save();

    expect(doctors.registered[0].medicalCheckup).toBeNull();
  });

  it('limita la observación a 700 caracteres y cuenta los que quedan', () => {
    component.onObservationChange('a'.repeat(705));
    fixture.detectChanges();

    expect(component.observation().length).toBe(700);
    expect(text()).toContain('0 caracteres restantes');
  });

  it('si la consulta del documento falla por otro motivo muestra el error y no registra', () => {
    doctors.lookup$ = throwError(() => ({
      errorCode: 'SERVER_ERROR',
      message: 'Servicio no disponible',
    }));

    save();

    expect(text()).toContain('Servicio no disponible');
    expect(doctors.registered).toEqual([]);
    expect(button('Guardar atención')!.disabled).toBe(false);
  });

  it('si el registro falla muestra el mensaje del backend, no avanza y permite reintentar', () => {
    doctors.register$ = throwError(() => ({
      errorCode: 'CONFLICT',
      message: 'El paciente ya tiene una atención hoy',
    }));

    save();

    expect(text()).toContain('El paciente ya tiene una atención hoy');
    expect(events).toEqual([]);
    expect(button('Guardar atención')!.disabled).toBe(false);
  });

  it('mientras guarda bloquea el botón para evitar un doble envío', () => {
    doctors.register$ = new Subject<void>();

    save();

    expect(button('Guardando...')!.disabled).toBe(true);
    expect(doctors.registered.length).toBe(1);
  });

  it('"Buscar de nuevo" vuelve a la búsqueda', () => {
    button('Buscar de nuevo')!.click();

    expect(events).toEqual(['volver']);
  });
});
