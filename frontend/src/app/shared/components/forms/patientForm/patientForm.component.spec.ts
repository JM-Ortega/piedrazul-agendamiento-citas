import {
  Component,
  Directive,
  EventEmitter,
  Input,
  Output,
  Type,
  forwardRef,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';
import { By } from '@angular/platform-browser';
import {
  EMPTY_PATIENT_FORM,
  PatientFormComponent,
  PatientFormData,
} from './patientForm.component';
import { PatientService } from '../../../../core/services/register.service';
import { SelectOption } from '../../../../designSystem/atoms/select/select.component';

/** Base de los dobles de los controles del design system: guardan lo que les escribe ngModel. */
@Directive()
abstract class StubControl<T> implements ControlValueAccessor {
  @Input() id = '';
  @Input() errorMessage?: string;
  @Input() disabled = false;
  written: T | null = null;
  writeValue(value: T | null): void {
    this.written = value;
  }
  registerOnChange(): void {
    /* sin uso en las pruebas */
  }
  registerOnTouched(): void {
    /* sin uso en las pruebas */
  }
}

@Component({
  selector: 'app-select',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => StubSelectComponent),
      multi: true,
    },
  ],
})
class StubSelectComponent extends StubControl<string> {
  @Input() options: SelectOption[] = [];
  @Output() valueChange = new EventEmitter<string>();
}

/** Doble de `app-input` y de `app-email-input` (el correo usa este último). */
@Component({
  selector: 'app-input, app-email-input',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => StubInputComponent),
      multi: true,
    },
  ],
})
class StubInputComponent extends StubControl<string> {
  @Input() type = 'text';
  @Input() sanitize = 'none';
  @Input() maxLength?: number;
  @Input() minLength?: number;
  @Input() placeholder?: string;
  @Input() stripAccents = false;
  @Input() titleCase = false;
  @Input() trimLeadingSpaces = false;
  @Input() collapseSpaces = false;
  @Output() valueChange = new EventEmitter<string | number | null>();
}

@Component({
  selector: 'app-datepicker',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => StubDatepickerComponent),
      multi: true,
    },
  ],
})
class StubDatepickerComponent extends StubControl<Date> {
  @Input() max?: Date;
  @Output() valueChange = new EventEmitter<Date | null>();
}

const DOCUMENT_TYPES = ['CEDULA', 'TARJETA_IDENTIDAD', 'PASAPORTE'];
const SEX_OPTIONS = ['MASCULINO', 'FEMENINO'];

/**
 * Doble de PatientService: los catálogos se cargan en sus signals, salvo que
 * `catalogsFail` simule que el backend respondió con error (el servicio real
 * deja los signals vacíos en ese caso).
 */
class FakePatientService {
  documentTypes = signal<string[]>([]);
  sexOptions = signal<string[]>([]);
  catalogsFail = false;
  loadDocumentTypesCalls = 0;
  loadSexOptionsCalls = 0;

  loadDocumentTypes(): void {
    this.loadDocumentTypesCalls++;
    if (!this.catalogsFail) this.documentTypes.set(DOCUMENT_TYPES);
  }
  loadSexOptions(): void {
    this.loadSexOptionsCalls++;
    if (!this.catalogsFail) this.sexOptions.set(SEX_OPTIONS);
  }
}

/** Fecha local `yyyy-mm-dd` desplazada `years` años y `days` días respecto a hoy. */
function isoFromToday(years: number, days = 0): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + years);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ADULT_BIRTH_DATE = isoFromToday(-30);
const MINOR_BIRTH_DATE = isoFromToday(-10);

const VALID_ADULT: PatientFormData = {
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Ana Maria',
  lastName: 'Ruiz Lopez',
  phone: '3001234567',
  sex: 'FEMENINO',
  birthDate: ADULT_BIRTH_DATE,
  guardianPhone: '',
  email: 'ana.ruiz@correo.com',
};

/** Pruebas del formulario completo de datos del paciente. */
describe('PatientFormComponent', () => {
  let fixture: ComponentFixture<PatientFormComponent>;
  let component: PatientFormComponent;
  let patients: FakePatientService;
  let emitted: PatientFormData[];

  const stub = <T>(type: Type<T>, id: string): T | undefined =>
    fixture.debugElement
      .queryAll(By.directive(type))
      .map((d) => d.componentInstance as T & { id: string })
      .find((c) => c.id === id);
  const documentTypeSelect = () => stub(StubSelectComponent, 'documentType')!;
  const sexSelect = () => stub(StubSelectComponent, 'sex')!;
  const documentNumberInput = () => stub(StubInputComponent, 'documentNumber');
  const input = (id: string) => stub(StubInputComponent, id)!;
  const birthDatePicker = () => stub(StubDatepickerComponent, 'birthDate')!;
  const guardianLabel = () =>
    (fixture.nativeElement as HTMLElement)
      .querySelector('label[for="guardianPhone"]')!
      .textContent!.replace(/\s+/g, ' ')
      .trim();

  /** Crea el componente con los @Input indicados y ejecuta ngOnInit. */
  const init = (inputs: Partial<PatientFormComponent> = {}) => {
    fixture = TestBed.createComponent(PatientFormComponent);
    component = fixture.componentInstance;
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    emitted = [];
    component.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  };
  const fill = (data: Partial<PatientFormData>) =>
    component.writeValue({ ...EMPTY_PATIENT_FORM, ...data });

  beforeEach(() => {
    patients = new FakePatientService();

    TestBed.configureTestingModule({
      imports: [PatientFormComponent],
      providers: [{ provide: PatientService, useValue: patients }],
    });
    TestBed.overrideComponent(PatientFormComponent, {
      set: {
        imports: [
          FormsModule,
          StubSelectComponent,
          StubInputComponent,
          StubDatepickerComponent,
        ],
      },
    });
  });

  describe('catálogos de PatientService', () => {
    it('al iniciar pide los tipos de documento y las opciones de sexo', () => {
      init();

      expect(patients.loadDocumentTypesCalls).toBe(1);
      expect(patients.loadSexOptionsCalls).toBe(1);
    });

    it('si cargan, los muestra como opciones con etiquetas legibles', () => {
      init();

      expect(documentTypeSelect().options).toEqual([
        { value: 'CEDULA', label: 'Cedula' },
        { value: 'TARJETA_IDENTIDAD', label: 'Tarjeta Identidad' },
        { value: 'PASAPORTE', label: 'Pasaporte' },
      ]);
      expect(sexSelect().options).toEqual([
        { value: 'MASCULINO', label: 'Masculino' },
        { value: 'FEMENINO', label: 'Femenino' },
      ]);
    });

    it('si fallan, deja los selects sin opciones y siguen siendo obligatorios', () => {
      patients.catalogsFail = true;
      init();

      expect(documentTypeSelect().options).toEqual([]);
      expect(sexSelect().options).toEqual([]);

      fill({ ...VALID_ADULT, identificationType: '', sex: '' });
      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        identificationType: 'Este campo es obligatorio',
        sex: 'Este campo es obligatorio',
      });
    });

    it('si los catálogos llegan después, actualiza las opciones', () => {
      patients.catalogsFail = true;
      init();

      patients.documentTypes.set(['CEDULA']);
      fixture.detectChanges();

      expect(documentTypeSelect().options).toEqual([
        { value: 'CEDULA', label: 'Cedula' },
      ]);
    });
  });

  describe('inicialización según los @Input', () => {
    it('por defecto no muestra ni exige el número de documento', () => {
      init();

      expect(documentNumberInput()).toBeUndefined();
      fill({ ...VALID_ADULT, identification: '' });
      expect(component.validate()).toBe(true);
    });

    it('con showDocumentNumber muestra el número de documento y lo exige', () => {
      init({ showDocumentNumber: true });

      expect(documentNumberInput()).toBeDefined();
      fill({ ...VALID_ADULT, identification: '' });
      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        identification: 'Este campo es obligatorio',
      });
    });

    it('lockedFields deshabilita el tipo y el número de documento', () => {
      init({
        showDocumentNumber: true,
        lockedFields: ['identificationType', 'identification'],
      });

      expect(component.isLocked('identificationType')).toBe(true);
      expect(component.isLocked('firstName')).toBe(false);
      expect(documentTypeSelect().disabled).toBe(true);
      expect(documentNumberInput()!.disabled).toBe(true);
    });

    it('sin lockedFields los controles quedan habilitados', () => {
      init({ showDocumentNumber: true });

      expect(documentTypeSelect().disabled).toBe(false);
      expect(documentNumberInput()!.disabled).toBe(false);
    });

    it('nameMax limita los nombres en el input y en la validación', () => {
      init({ nameMax: 5 });

      expect(input('firstName').maxLength).toBe(5);
      expect(input('lastName').maxLength).toBe(5);
      fill({ ...VALID_ADULT, firstName: 'Alejandra', lastName: 'Ruiz' });
      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        firstName: 'Se permiten ingresar máximo 5 caracteres',
      });
    });

    it('maxBirthDate se pasa como fecha máxima del datepicker', () => {
      const max = new Date(2020, 5, 1);
      init({ maxBirthDate: max });

      expect(birthDatePicker().max).toBe(max);
    });
  });

  describe('campos', () => {
    beforeEach(() => init({ showDocumentNumber: true }));

    it('cada cambio emite el formulario completo y lo notifica a ngModel', () => {
      const changes: PatientFormData[] = [];
      component.registerOnChange((v) => changes.push(v));

      documentTypeSelect().valueChange.emit('PASAPORTE');

      const expected = {
        ...EMPTY_PATIENT_FORM,
        identificationType: 'PASAPORTE',
      };
      expect(emitted).toEqual([expected]);
      expect(changes).toEqual([expected]);
    });

    it('convierte a texto lo que emiten los inputs', () => {
      input('phone').valueChange.emit(3001234567);
      expect(component.get('phone')).toBe('3001234567');

      input('phone').valueChange.emit(null);
      expect(component.get('phone')).toBe('');
    });

    it('convierte la fecha del datepicker a yyyy-mm-dd en hora local', () => {
      birthDatePicker().valueChange.emit(new Date(1990, 11, 31));

      expect(component.value.birthDate).toBe('1990-12-31');
      expect(component.birthDateAsDate()).toEqual(new Date(1990, 11, 31));

      birthDatePicker().valueChange.emit(null);
      expect(component.value.birthDate).toBe('');
      expect(component.birthDateAsDate()).toBeNull();
    });

    it('la sanitización del número de documento depende del tipo', () => {
      expect(documentNumberInput()!.sanitize).toBe('alphanumeric');

      documentTypeSelect().valueChange.emit('CEDULA');
      fixture.detectChanges();
      expect(documentNumberInput()!.sanitize).toBe('numeric');

      documentTypeSelect().valueChange.emit('PASAPORTE');
      fixture.detectChanges();
      expect(documentNumberInput()!.sanitize).toBe('alphanumeric');

      documentTypeSelect().valueChange.emit('OTRO');
      fixture.detectChanges();
      expect(documentNumberInput()!.sanitize).toBe('alphanumeric');
    });

    it('un documento de menor marca el teléfono de familiar como obligatorio', () => {
      expect(guardianLabel()).toContain('(requerido para menores de edad)');

      documentTypeSelect().valueChange.emit('TARJETA_IDENTIDAD');
      fixture.detectChanges();

      expect(component.isMinor()).toBe(true);
      expect(guardianLabel()).toBe('Teléfono de familiar *');
    });

    it('una fecha de nacimiento de menor también lo marca como obligatorio', () => {
      birthDatePicker().valueChange.emit(new Date(MINOR_BIRTH_DATE + 'T00:00'));

      expect(component.isMinor()).toBe(true);
    });
  });

  describe('validate()', () => {
    beforeEach(() => init({ showDocumentNumber: true }));

    it('con el formulario vacío marca todos los campos obligatorios', () => {
      expect(component.validate()).toBe(false);

      expect(component.errors()).toEqual({
        identificationType: 'Este campo es obligatorio',
        identification: 'Este campo es obligatorio',
        firstName: 'Este campo es obligatorio',
        lastName: 'Este campo es obligatorio',
        phone: 'Este campo es obligatorio',
        sex: 'Este campo es obligatorio',
        birthDate: 'Ingrese una fecha de nacimiento válida',
        email: 'Este campo es obligatorio',
      });
    });

    it('muestra cada error en su control', () => {
      component.validate();
      fixture.detectChanges();

      expect(documentTypeSelect().errorMessage).toBe(
        'Este campo es obligatorio'
      );
      expect(input('email').errorMessage).toBe('Este campo es obligatorio');
      expect(birthDatePicker().errorMessage).toBe(
        'Ingrese una fecha de nacimiento válida'
      );
      expect(input('guardianPhone').errorMessage).toBeUndefined();
    });

    it('un adulto con todos los datos correctos es válido', () => {
      fill(VALID_ADULT);

      expect(component.validate()).toBe(true);
      expect(component.errors()).toEqual({});
    });

    it('rechaza nombres cortos o con caracteres que no son letras', () => {
      fill({ ...VALID_ADULT, firstName: 'A', lastName: 'Ruiz2' });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        firstName: 'Debe ingresar al menos 2 caracteres',
        lastName: 'Solo se permiten letras y espacios',
      });
    });

    it('exige un teléfono de 10 dígitos', () => {
      fill({ ...VALID_ADULT, phone: '300123' });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        phone: 'Ingrese un número válido de 10 dígitos',
      });
    });

    it.each([
      [
        'ana@correo',
        'La estructura del correo no es válida. Ejemplo: nombre@dominio.com',
      ],
      [
        'ana<x>@correo.com',
        'No se permiten caracteres especiales como \', ", <, >, (, ), [, ], etc.',
      ],
      [
        `${'a'.repeat(45)}@correo.com`,
        'El correo no puede superar los 50 caracteres',
      ],
    ])('rechaza el correo "%s"', (email, message) => {
      fill({ ...VALID_ADULT, email });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({ email: message });
    });

    it('rechaza como fecha de nacimiento la de hoy', () => {
      fill({ ...VALID_ADULT, birthDate: isoFromToday(0) });

      expect(component.validate()).toBe(false);
      expect(component.errors()['birthDate']).toBe(
        'La fecha de nacimiento debe ser anterior a hoy'
      );
    });

    it('una cédula exige que la fecha corresponda a un mayor de edad', () => {
      fill({
        ...VALID_ADULT,
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '3009876543',
      });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        birthDate:
          'La fecha ingresada indica que el paciente es menor de edad. Para Cédula el paciente debe tener 18 años o más.',
      });
    });

    it('una tarjeta de identidad exige que la fecha corresponda a un menor', () => {
      fill({
        ...VALID_ADULT,
        identificationType: 'TARJETA_IDENTIDAD',
        identification: '1061234567',
        guardianPhone: '3009876543',
      });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        birthDate:
          'La fecha ingresada indica que el paciente es mayor de edad. El tipo de documento seleccionado no es válido.',
      });
    });

    it('a un menor le exige el teléfono de familiar', () => {
      fill({
        ...VALID_ADULT,
        identificationType: 'TARJETA_IDENTIDAD',
        birthDate: MINOR_BIRTH_DATE,
      });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        guardianPhone:
          'El celular del acudiente es obligatorio para menores de 18 años',
      });
    });

    it('un menor con teléfono de familiar válido es válido', () => {
      fill({
        ...VALID_ADULT,
        identificationType: 'TARJETA_IDENTIDAD',
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '3009876543',
      });

      expect(component.validate()).toBe(true);
    });

    it('valida el número de documento según el tipo', () => {
      fill({ ...VALID_ADULT, identification: '12ab' });
      component.validate();
      expect(component.errors()['identification']).toBe(
        'La cédula solo debe contener números'
      );

      fill({ ...VALID_ADULT, identification: '123' });
      component.validate();
      expect(component.errors()['identification']).toBe(
        'La cédula debe tener entre 6 y 10 caracteres'
      );

      fill({
        ...VALID_ADULT,
        identificationType: 'PASAPORTE',
        identification: 'AB12-34',
      });
      component.validate();
      expect(component.errors()['identification']).toBe(
        'El pasaporte solo debe contener letras y números'
      );
    });

    it('sin tipo de documento solo exige que el número no esté vacío', () => {
      fill({ ...VALID_ADULT, identificationType: '', identification: 'x' });

      component.validate();

      expect(component.errors()['identification']).toBeUndefined();
      expect(component.errors()['identificationType']).toBe(
        'Este campo es obligatorio'
      );
    });
  });

  describe('revalidación en vivo', () => {
    beforeEach(() => init({ showDocumentNumber: true }));

    it('al corregir un campo con error, solo ese error desaparece', () => {
      component.validate();

      input('firstName').valueChange.emit('Ana');

      expect(component.errors()['firstName']).toBeUndefined();
      expect(component.errors()['lastName']).toBe('Este campo es obligatorio');
    });

    it('no agrega errores a campos que aún no se han validado', () => {
      input('email').valueChange.emit('no-es-correo');

      expect(component.errors()).toEqual({});
    });

    it('al cambiar el tipo de documento revalida documento, fecha y teléfono de familiar', () => {
      fill({
        ...VALID_ADULT,
        birthDate: MINOR_BIRTH_DATE,
        identification: '12345678901',
      });
      component.validate();
      expect(Object.keys(component.errors()).sort()).toEqual([
        'birthDate',
        'guardianPhone',
        'identification',
      ]);

      documentTypeSelect().valueChange.emit('TARJETA_IDENTIDAD');

      expect(component.errors()).toEqual({
        guardianPhone:
          'El celular del acudiente es obligatorio para menores de 18 años',
      });
    });

    it('al cambiar la fecha a la de un adulto quita el error del teléfono de familiar', () => {
      fill({ ...VALID_ADULT, birthDate: MINOR_BIRTH_DATE });
      component.validate();
      expect(component.errors()['guardianPhone']).toBeDefined();

      birthDatePicker().valueChange.emit(new Date(ADULT_BIRTH_DATE + 'T00:00'));

      expect(component.errors()).toEqual({});
    });

    it('clearErrors() quita todos los errores mostrados', () => {
      component.validate();

      component.clearErrors();

      expect(component.errors()).toEqual({});
    });
  });

  describe('ControlValueAccessor', () => {
    beforeEach(() => init());

    it('writeValue carga los datos y actualiza la vista', () => {
      component.writeValue({
        ...VALID_ADULT,
        identificationType: 'TARJETA_IDENTIDAD',
        birthDate: MINOR_BIRTH_DATE,
      });
      fixture.detectChanges();

      expect(component.get('firstName')).toBe('Ana Maria');
      expect(component.isMinor()).toBe(true);
      expect(component.birthDateAsDate()).toEqual(
        new Date(MINOR_BIRTH_DATE + 'T00:00')
      );
      expect(guardianLabel()).toBe('Teléfono de familiar *');
    });

    it('writeValue(null) reinicia el formulario', () => {
      component.writeValue(VALID_ADULT);

      component.writeValue(null);

      expect(component.value).toEqual(EMPTY_PATIENT_FORM);
      expect(component.isMinor()).toBe(false);
      expect(component.birthDateAsDate()).toBeNull();
    });

    it('writeValue copia el objeto en vez de modificar el del padre', () => {
      const parentValue = { ...VALID_ADULT };
      component.writeValue(parentValue);

      input('firstName').valueChange.emit('Luisa');

      expect(parentValue.firstName).toBe('Ana Maria');
    });
  });
});

@Component({
  template: `<app-patient-data-form [(ngModel)]="form" />`,
  imports: [FormsModule, PatientFormComponent],
})
class HostComponent {
  form = signal<PatientFormData>({ ...VALID_ADULT });
}

/** Pruebas del formulario usado con [(ngModel)] desde un componente padre. */
describe('PatientFormComponent con ngModel', () => {
  let fixture: ComponentFixture<HostComponent>;

  const child = () =>
    fixture.debugElement.query(By.directive(PatientFormComponent))
      .componentInstance as PatientFormComponent;
  const firstNameInput = () =>
    fixture.debugElement
      .queryAll(By.directive(StubInputComponent))
      .map((d) => d.componentInstance as StubInputComponent)
      .find((c) => c.id === 'firstName')!;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: PatientService, useValue: new FakePatientService() },
      ],
    });
    TestBed.overrideComponent(PatientFormComponent, {
      set: {
        imports: [
          FormsModule,
          StubSelectComponent,
          StubInputComponent,
          StubDatepickerComponent,
        ],
      },
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('recibe el valor del padre y lo pasa a sus controles', () => {
    expect(child().value).toEqual(VALID_ADULT);
    expect(firstNameInput().written).toBe('Ana Maria');
  });

  it('refleja en sus controles un valor nuevo del padre', async () => {
    fixture.componentInstance.form.set({ ...VALID_ADULT, firstName: 'Luisa' });
    await settle();

    expect(firstNameInput().written).toBe('Luisa');
  });

  it('actualiza el modelo del padre cuando cambia un campo', () => {
    firstNameInput().valueChange.emit('Luisa');

    expect(fixture.componentInstance.form()).toEqual({
      ...VALID_ADULT,
      firstName: 'Luisa',
    });
  });
});
