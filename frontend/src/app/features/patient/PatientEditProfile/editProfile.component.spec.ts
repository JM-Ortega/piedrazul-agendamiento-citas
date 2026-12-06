import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { EditProfileComponent } from './editProfile.component';
import {
  PatientService,
  UpdatePatientRequest,
} from '../../../core/services/register.service';
import { Patient } from '../../../shared/models/interfaces/patient.model';

const PATIENT = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '123456',
  firstName: 'Carlos',
  lastName: 'Pérez',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1990-05-20',
  email: 'carlos@mail.com',
  guardianPhone: undefined,
} as Patient;

class FakePatientService {
  me = signal<Patient | null>(PATIENT);
  update$: Observable<void> = of(undefined);
  updates: UpdatePatientRequest[] = [];
  getMeCalls = 0;
  getMe() {
    this.getMeCalls++;
    return of(PATIENT);
  }
  updateMe(req: UpdatePatientRequest) {
    this.updates.push(req);
    return this.update$;
  }
}

/** Pruebas del perfil del paciente: modo consulta, edición y guardado. */
describe('EditProfileComponent', () => {
  let fixture: ComponentFixture<EditProfileComponent>;
  let component: EditProfileComponent;
  let patients: FakePatientService;

  /**
   * Con la plantilla vacía no existe `<app-patient-form>`, así que se
   * reemplaza la consulta `viewChild` por un formulario falso.
   */
  function setFormValid(valid: boolean) {
    (component as unknown as { form: () => { validate: () => boolean } }).form =
      () => ({ validate: () => valid });
  }

  beforeEach(() => {
    patients = new FakePatientService();
    TestBed.configureTestingModule({
      imports: [EditProfileComponent],
      providers: [{ provide: PatientService, useValue: patients }],
    });
    TestBed.overrideComponent(EditProfileComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(EditProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('pide el perfil al crearse', () => {
    expect(patients.getMeCalls).toBe(1);
  });

  it('fields arma la vista de solo lectura con 9 datos', () => {
    const fields = component.fields();
    expect(fields.length).toBe(9);
    expect(fields[0].value).toBe('Carlos');
    expect(fields.find((f) => f.label === 'Teléfono de acudiente')?.value).toBe(
      ''
    );
  });

  it('fields queda vacío si aún no hay paciente', () => {
    patients.me.set(null);
    expect(component.fields()).toEqual([]);
  });

  it('startEditing precarga el formulario y normaliza opcionales a ""', () => {
    component.startEditing();

    expect(component.editing()).toBe(true);
    expect(component.formValue().firstName).toBe('Carlos');
    expect(component.formValue().guardianPhone).toBe('');
  });

  it('hasChanges solo es true si algo cambió respecto al perfil', () => {
    expect(component.hasChanges()).toBe(false); // no está editando

    component.startEditing();
    expect(component.hasChanges()).toBe(false);

    component.formValue.update((v) => ({ ...v, phone: '3109999999' }));
    expect(component.hasChanges()).toBe(true);

    component.formValue.update((v) => ({ ...v, phone: PATIENT.phone }));
    expect(component.hasChanges()).toBe(false);
  });

  it('cancelEditing vuelve al modo consulta', () => {
    component.startEditing();
    component.cancelEditing();
    expect(component.editing()).toBe(false);
  });

  it('save no envía nada si el formulario es inválido', () => {
    component.startEditing();
    setFormValid(false);

    component.save();

    expect(patients.updates.length).toBe(0);
  });

  it('save envía solo campos editables y convierte opcionales vacíos en undefined', () => {
    component.startEditing();
    component.formValue.update((v) => ({
      ...v,
      firstName: 'Carlos A.',
      email: '',
    }));
    setFormValid(true);

    component.save();

    expect(patients.updates.length).toBe(1);
    const req = patients.updates[0] as unknown as Record<string, unknown>;
    expect(req['firstName']).toBe('Carlos A.');
    expect(req['email']).toBeUndefined();
    expect(req['guardianPhone']).toBeUndefined();
    expect('identification' in req).toBe(false);
    expect('identificationType' in req).toBe(false);

    expect(component.editing()).toBe(false);
    expect(component.saving()).toBe(false);
    expect(component.saved()).toBe(true);
  });

  it('si el guardado falla sigue en edición y apaga el estado "guardando"', () => {
    patients.update$ = throwError(() => new Error('500'));
    component.startEditing();
    setFormValid(true);

    component.save();

    expect(component.saving()).toBe(false);
    expect(component.editing()).toBe(true);
    expect(component.saved()).toBe(false);
  });
});
