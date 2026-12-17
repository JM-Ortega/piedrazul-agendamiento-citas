import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { CreatePatientFormComponent } from './createPatientForm.component';
import { NuevaCitaService } from '../../../appointment/services/nuevaCita.service';
import { PatientFormComponent } from '../../../../shared/components/forms/patientForm/patientForm.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';

class FakeNuevaCitaService {
  lookup$: Observable<Patient | null> = throwError(() => ({
    errorCode: 'PATIENT_NOT_FOUND',
  }));
  lookups: string[] = [];
  getPatientByDocument(document: string) {
    this.lookups.push(document);
    return this.lookup$;
  }
  response$: Observable<unknown> = of({ id: 'p1' });
  payloads: Record<string, unknown>[] = [];
  addPatient(payload: Record<string, unknown>) {
    this.payloads.push(payload);
    return this.response$;
  }
}

/** Formulario falso: solo expone `validate()`, que es lo que usa el componente. */
function fakeForm(valid: boolean): PatientFormComponent {
  return { validate: () => valid } as PatientFormComponent;
}

/** Pruebas de la creación de un paciente nuevo por el agendador. */
describe('CreatePatientFormComponent', () => {
  let fixture: ComponentFixture<CreatePatientFormComponent>;
  let component: CreatePatientFormComponent;
  let cita: FakeNuevaCitaService;
  let created: number;

  beforeEach(() => {
    cita = new FakeNuevaCitaService();
    TestBed.configureTestingModule({
      imports: [CreatePatientFormComponent],
      providers: [{ provide: NuevaCitaService, useValue: cita }],
    });
    TestBed.overrideComponent(CreatePatientFormComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(CreatePatientFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('documentNumber', '123456');
    created = 0;
    component.created.subscribe(() => created++);
    fixture.detectChanges();
  });

  it('precarga el documento buscado', () => {
    expect(component.formValue().identification).toBe('123456');
  });

  it('si el formulario es inválido no llama al backend', () => {
    component.onSave(fakeForm(false));

    expect(cita.lookups).toEqual([]);
    expect(cita.payloads).toEqual([]);
    expect(created).toBe(0);
  });

  it('verifica y crea con el documento corregido, sin espacios', () => {
    component.formValue.update((f) => ({ ...f, identification: ' 777888 ' }));
    component.onSave(fakeForm(true));

    expect(cita.lookups).toEqual(['777888']);
    expect(cita.payloads[0]['identification']).toBe('777888');
  });

  it('si el documento ya existe avisa y no crea; Cancelar se queda y Aceptar lo emite', () => {
    const existing: string[] = [];
    component.documentAlreadyExists.subscribe((d) => existing.push(d));
    cita.lookup$ = of({ id: 'p9' } as Patient);

    component.onSave(fakeForm(true));
    expect(component.showExistsModal()).toBe(true);
    expect(component.isSaving()).toBe(false);
    expect(cita.payloads).toEqual([]);

    component.dismissExistsModal();
    expect(component.showExistsModal()).toBe(false);
    expect(component.formValue().identification).toBe('123456');
    expect(existing).toEqual([]);

    component.onSave(fakeForm(true));
    component.confirmExistingDocument();
    expect(existing).toEqual(['123456']);
  });

  it('si la verificación falla muestra el error y no crea', () => {
    cita.lookup$ = throwError(() => ({ message: 'Servidor caído' }));
    component.onSave(fakeForm(true));

    expect(component.saveError()).toBe('Servidor caído');
    expect(component.isSaving()).toBe(false);
    expect(cita.payloads).toEqual([]);
  });

  it('crea el paciente omitiendo los opcionales vacíos y avisa', () => {
    component.formValue.update((f) => ({ ...f, firstName: 'Ana' }));
    component.onSave(fakeForm(true));

    expect(cita.payloads[0]['identification']).toBe('123456');
    expect(cita.payloads[0]['firstName']).toBe('Ana');
    expect(cita.payloads[0]['guardianPhone']).toBeUndefined();
    expect(created).toBe(1);
    expect(component.isSaving()).toBe(false);
  });

  it('mientras guarda no envía la petición dos veces', () => {
    cita.response$ = new Subject();
    component.onSave(fakeForm(true));
    component.onSave(fakeForm(true));

    expect(cita.payloads.length).toBe(1);
  });

  it('si el backend falla muestra el error y no avisa', () => {
    cita.response$ = throwError(() => ({ message: 'Ya existe una persona' }));
    component.onSave(fakeForm(true));

    expect(component.saveError()).toBe('Ya existe una persona');
    expect(component.isSaving()).toBe(false);
    expect(created).toBe(0);
  });
});
