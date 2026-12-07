import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, Subject, throwError } from 'rxjs';
import { PatientEditPanelComponent } from './patientEditPanel.component';
import { DoctorService } from '../../../../core/services/doctor.service';
import { PatientService } from '../../../../core/services/register.service';
import { PatientFormComponent } from '../../../../shared/components/forms/patientForm/patientForm.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { PatientUpdatePayload } from '../../../../shared/models/dtos/PatientUpdatePayload';

const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1990-05-10',
};

class FakeDoctorService {
  update$: Observable<Patient> = of({ ...PATIENT, firstName: 'Luis Ángel' });
  updates: [string, PatientUpdatePayload][] = [];
  updatePatient(id: string, payload: PatientUpdatePayload) {
    this.updates.push([id, payload]);
    return this.update$;
  }
}

/** Catálogos vacíos: el formulario solo los necesita para sus selects. */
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

/** Pruebas del panel con el que el médico edita los datos de un paciente. */
describe('PatientEditPanelComponent', () => {
  let fixture: ComponentFixture<PatientEditPanelComponent>;
  let component: PatientEditPanelComponent;
  let doctors: FakeDoctorService;
  let saved: Patient[];
  let cancelled: number;
  let validate: ReturnType<typeof spyOnValidate>;

  const spyOnValidate = () =>
    vi.spyOn(PatientFormComponent.prototype, 'validate');
  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;
  const save = () => {
    button('Guardar cambios').click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    doctors = new FakeDoctorService();
    TestBed.configureTestingModule({
      imports: [PatientEditPanelComponent],
      providers: [
        { provide: DoctorService, useValue: doctors },
        { provide: PatientService, useValue: new FakePatientService() },
      ],
    });
    fixture = TestBed.createComponent(PatientEditPanelComponent);
    component = fixture.componentInstance;
    component.patient = PATIENT;
    saved = [];
    cancelled = 0;
    component.saved.subscribe((p) => saved.push(p));
    component.cancelled.subscribe(() => cancelled++);
    validate = spyOnValidate().mockReturnValue(true);
    fixture.detectChanges();
  });

  afterEach(() => vi.restoreAllMocks());

  it('precarga el formulario con los datos del paciente', async () => {
    await fixture.whenStable();

    const form = fixture.debugElement.query(By.directive(PatientFormComponent))
      .componentInstance as PatientFormComponent;
    expect(form.value).toEqual({
      identificationType: 'CEDULA',
      identification: '1061234567',
      firstName: 'Luis',
      lastName: 'Paz',
      phone: '3001234567',
      sex: 'MASCULINO',
      birthDate: '1990-05-10',
      email: '',
      guardianPhone: '',
    });
  });

  it('si el formulario no es válido no guarda', () => {
    validate.mockReturnValue(false);

    save();

    expect(validate).toHaveBeenCalled();
    expect(doctors.updates).toEqual([]);
  });

  it('guarda con correo y teléfono de acudiente recortados, o null si quedan vacíos, y emite el paciente actualizado', () => {
    component.onFormChange({
      ...component.formData(),
      firstName: 'Luis Ángel',
      email: '  luis@correo.com ',
      guardianPhone: '   ',
    });

    save();

    expect(doctors.updates).toEqual([
      [
        'p1',
        {
          identificationType: 'CEDULA',
          identification: '1061234567',
          firstName: 'Luis Ángel',
          lastName: 'Paz',
          phone: '3001234567',
          sex: 'MASCULINO',
          birthDate: '1990-05-10',
          email: 'luis@correo.com',
          guardianPhone: null,
        },
      ],
    ]);
    expect(saved).toEqual([{ ...PATIENT, firstName: 'Luis Ángel' }]);
  });

  it('mientras guarda deshabilita los botones', () => {
    doctors.update$ = new Subject<Patient>();

    save();

    expect(text()).toContain('Guardando...');
    expect(button('Guardando...').disabled).toBe(true);
    expect(button('Cancelar').disabled).toBe(true);
  });

  it('si el guardado falla muestra el error y permite reintentar', () => {
    doctors.update$ = throwError(() => ({ message: 'El documento ya existe' }));

    save();

    expect(text()).toContain('El documento ya existe');
    expect(saved).toEqual([]);
    expect(button('Guardar cambios').disabled).toBe(false);
  });

  it('Cancelar avisa al padre sin guardar', () => {
    button('Cancelar').click();

    expect(cancelled).toBe(1);
    expect(doctors.updates).toEqual([]);
  });
});
