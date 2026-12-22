import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { BookingPatientRegisterComponent } from './bookingPatientRegister.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { PatientFormComponent } from '../../../../shared/components/forms/patientForm/patientForm.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

class FakeNuevaCitaService {
  patient$: Observable<Patient | null> = of(null);
  calls: string[] = [];
  getPatientByDocument(doc: string) {
    this.calls.push(doc);
    return this.patient$;
  }
}

/** Formulario falso: solo expone `validate()`, que es lo que usa el componente. */
function fakeForm(valid: boolean): PatientFormComponent {
  return { validate: () => valid } as PatientFormComponent;
}

/** Pruebas del registro de paciente nuevo dentro del flujo del agendador. */
describe('BookingPatientRegisterComponent', () => {
  let fixture: ComponentFixture<BookingPatientRegisterComponent>;
  let component: BookingPatientRegisterComponent;
  let state: BookingStateService;
  let cita: FakeNuevaCitaService;
  let advanced: boolean;

  beforeEach(() => {
    cita = new FakeNuevaCitaService();
    TestBed.configureTestingModule({
      imports: [BookingPatientRegisterComponent],
      providers: [
        BookingStateService,
        { provide: NuevaCitaService, useValue: cita },
      ],
    });
    TestBed.overrideComponent(BookingPatientRegisterComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(BookingPatientRegisterComponent);
    component = fixture.componentInstance;
    state = TestBed.inject(BookingStateService);
    fixture.detectChanges();

    advanced = false;
    component.advance.subscribe(() => (advanced = true));
    state.patientForm.update((f) => ({ ...f, identification: '  123456 ' }));
  });

  it('si el formulario es inválido no consulta el backend', () => {
    component.onContinue(fakeForm(false));
    expect(cita.calls.length).toBe(0);
    expect(advanced).toBe(false);
  });

  it('consulta el documento sin espacios', () => {
    component.onContinue(fakeForm(true));
    expect(cita.calls).toEqual(['123456']);
  });

  it('si el documento no existe (respuesta vacía), avanza', () => {
    cita.patient$ = of(null);
    component.onContinue(fakeForm(true));

    expect(advanced).toBe(true);
    expect(component.isChecking()).toBe(false);
  });

  it('si el backend responde PATIENT_NOT_FOUND, también avanza', () => {
    cita.patient$ = throwError(
      () =>
        ({ message: 'No existe', errorCode: 'PATIENT_NOT_FOUND' }) as AppError
    );
    component.onContinue(fakeForm(true));

    expect(advanced).toBe(true);
    expect(component.globalErrorMessage()).toBe('');
  });

  it('si el documento ya existe, abre el modal y no avanza', () => {
    cita.patient$ = of({ id: 'p1' } as Patient);
    component.onContinue(fakeForm(true));

    expect(advanced).toBe(false);
    expect(component.showExistsModal()).toBe(true);
    expect(component.existingDocument()).toBe('123456');
  });

  it('otros errores se muestran como error global', () => {
    cita.patient$ = throwError(
      () => ({ message: 'Servidor caído' }) as AppError
    );
    component.onContinue(fakeForm(true));

    expect(advanced).toBe(false);
    expect(component.globalErrorMessage()).toBe('Servidor caído');
  });

  it('confirmar el modal emite el documento existente', () => {
    let doc = '';
    component.documentAlreadyExists.subscribe((d) => (doc = d));
    component.existingDocument.set('123456');
    component.showExistsModal.set(true);

    component.confirmExistingDocument();

    expect(component.showExistsModal()).toBe(false);
    expect(doc).toBe('123456');
  });

  it('onPatientFormChange guarda el formulario en el estado compartido', () => {
    const value = { ...state.patientForm(), firstName: 'Ana' };
    component.onPatientFormChange(value);
    expect(state.patientForm().firstName).toBe('Ana');
    expect(component.patientFormValue().firstName).toBe('Ana');
  });
});
