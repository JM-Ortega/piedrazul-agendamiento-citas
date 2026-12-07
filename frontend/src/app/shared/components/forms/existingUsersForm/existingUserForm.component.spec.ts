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
  EMPTY_GUARDIAN_FORM,
  ExistingUserFormComponent,
  ExistingUserFormData,
} from './existingUserForm.component';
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

@Component({
  selector: 'app-input',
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
  @Input() placeholder?: string;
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

const STUBS = [
  FormsModule,
  StubSelectComponent,
  StubInputComponent,
  StubDatepickerComponent,
];

/** Fecha local `yyyy-mm-dd` desplazada `years` años y `days` días respecto a hoy. */
function isoFromToday(years: number, days = 0): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + years);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ADULT_BIRTH_DATE = isoFromToday(-30);
const MINOR_BIRTH_DATE = isoFromToday(-10);

/** Pruebas del formulario de datos de una persona con cuenta que aún no es paciente. */
describe('ExistingUserFormComponent', () => {
  let fixture: ComponentFixture<ExistingUserFormComponent>;
  let component: ExistingUserFormComponent;
  let emitted: ExistingUserFormData[];

  const stub = <T>(type: Type<T>, id: string): T =>
    fixture.debugElement
      .queryAll(By.directive(type))
      .map((d) => d.componentInstance as T & { id: string })
      .find((c) => c.id === id)!;
  const sexSelect = () => stub(StubSelectComponent, 'sex');
  const birthDatePicker = () => stub(StubDatepickerComponent, 'birthDate');
  const guardianInput = () => stub(StubInputComponent, 'guardianPhone');
  const guardianLabel = () =>
    (fixture.nativeElement as HTMLElement)
      .querySelector('label[for="guardianPhone"]')!
      .textContent!.replace(/\s+/g, ' ')
      .trim();

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ExistingUserFormComponent] });
    TestBed.overrideComponent(ExistingUserFormComponent, {
      set: { imports: STUBS },
    });

    fixture = TestBed.createComponent(ExistingUserFormComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  describe('estado inicial', () => {
    it('arranca vacío, sin errores y sin considerar a la persona menor de edad', () => {
      expect(component.value).toEqual(EMPTY_GUARDIAN_FORM);
      expect(component.errors()).toEqual({});
      expect(component.isMinor()).toBe(false);
      expect(component.birthDateAsDate()).toBeNull();
      expect(guardianLabel()).toContain('(requerido para menores de edad)');
    });

    it('ofrece las opciones de sexo y limita la fecha de nacimiento a hoy', () => {
      expect(sexSelect().options).toEqual([
        { value: 'MASCULINO', label: 'Masculino' },
        { value: 'FEMENINO', label: 'Femenino' },
      ]);
      expect(birthDatePicker().max?.toDateString()).toBe(
        new Date().toDateString()
      );
    });
  });

  describe('cambios de los campos', () => {
    it('al elegir el sexo emite el formulario completo', () => {
      sexSelect().valueChange.emit('FEMENINO');

      expect(component.get('sex')).toBe('FEMENINO');
      expect(emitted).toEqual([{ ...EMPTY_GUARDIAN_FORM, sex: 'FEMENINO' }]);
    });

    it('convierte la fecha del datepicker a yyyy-mm-dd en hora local', () => {
      birthDatePicker().valueChange.emit(new Date(2001, 0, 5));

      expect(component.value.birthDate).toBe('2001-01-05');
      expect(component.birthDateAsDate()).toEqual(new Date(2001, 0, 5));
      expect(emitted.at(-1)?.birthDate).toBe('2001-01-05');
    });

    it('al borrar la fecha en el datepicker deja el campo vacío', () => {
      birthDatePicker().valueChange.emit(new Date(2001, 0, 5));
      birthDatePicker().valueChange.emit(null);

      expect(component.value.birthDate).toBe('');
      expect(component.birthDateAsDate()).toBeNull();
    });

    it('convierte a texto lo que emite el input del teléfono', () => {
      guardianInput().valueChange.emit(3001234567);
      expect(component.value.guardianPhone).toBe('3001234567');

      guardianInput().valueChange.emit(null);
      expect(component.value.guardianPhone).toBe('');
    });

    it('con una fecha de menor de edad marca el teléfono de familiar como obligatorio', () => {
      birthDatePicker().valueChange.emit(new Date(MINOR_BIRTH_DATE + 'T00:00'));
      fixture.detectChanges();

      expect(component.isMinor()).toBe(true);
      expect(guardianLabel()).toBe('Teléfono de familiar *');
    });

    it('no muestra errores de campos que aún no se han validado', () => {
      guardianInput().valueChange.emit('12');

      expect(component.errors()).toEqual({});
    });
  });

  describe('validate()', () => {
    const fill = (data: Partial<ExistingUserFormData>) => {
      component.writeValue({ ...EMPTY_GUARDIAN_FORM, ...data });
    };

    it('con el formulario vacío marca sexo y fecha de nacimiento como inválidos', () => {
      expect(component.validate()).toBe(false);

      expect(component.errors()).toEqual({
        sex: 'Este campo es obligatorio',
        birthDate: 'Ingrese una fecha de nacimiento válida',
      });
    });

    it('muestra cada error en su control', () => {
      component.validate();
      fixture.detectChanges();

      expect(sexSelect().errorMessage).toBe('Este campo es obligatorio');
      expect(birthDatePicker().errorMessage).toBe(
        'Ingrese una fecha de nacimiento válida'
      );
      expect(guardianInput().errorMessage).toBeUndefined();
    });

    it('rechaza como fecha de nacimiento la de hoy y las futuras', () => {
      fill({ sex: 'MASCULINO', birthDate: isoFromToday(0) });
      expect(component.validate()).toBe(false);
      expect(component.errors()['birthDate']).toBe(
        'La fecha de nacimiento debe ser anterior a hoy'
      );

      fill({ sex: 'MASCULINO', birthDate: isoFromToday(0, 1) });
      expect(component.validate()).toBe(false);
      expect(component.errors()['birthDate']).toBe(
        'La fecha de nacimiento debe ser anterior a hoy'
      );
    });

    it('exige el teléfono de familiar a los menores de edad', () => {
      fill({ sex: 'FEMENINO', birthDate: MINOR_BIRTH_DATE });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        guardianPhone:
          'El celular del acudiente es obligatorio para menores de 18 años',
      });
    });

    it('valida el formato del teléfono de familiar aunque sea opcional', () => {
      fill({
        sex: 'FEMENINO',
        birthDate: ADULT_BIRTH_DATE,
        guardianPhone: '12345',
      });

      expect(component.validate()).toBe(false);
      expect(component.errors()).toEqual({
        guardianPhone: 'Ingrese un número válido de 10 dígitos',
      });
    });

    it('un adulto sin teléfono de familiar es válido', () => {
      fill({ sex: 'MASCULINO', birthDate: ADULT_BIRTH_DATE });

      expect(component.validate()).toBe(true);
      expect(component.errors()).toEqual({});
    });

    it('un menor con teléfono de familiar válido es válido', () => {
      fill({
        sex: 'MASCULINO',
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '3001234567',
      });

      expect(component.validate()).toBe(true);
    });
  });

  describe('revalidación en vivo', () => {
    it('al corregir un campo con error, su error desaparece', () => {
      component.validate();

      sexSelect().valueChange.emit('MASCULINO');

      expect(component.errors()).toEqual({
        birthDate: 'Ingrese una fecha de nacimiento válida',
      });
    });

    it('el error se actualiza si el campo sigue siendo inválido', () => {
      component.validate();

      birthDatePicker().valueChange.emit(
        new Date(isoFromToday(0, 1) + 'T00:00')
      );

      expect(component.errors()['birthDate']).toBe(
        'La fecha de nacimiento debe ser anterior a hoy'
      );
    });

    it('al pasar de menor a adulto quita el error del teléfono de familiar', () => {
      component.writeValue({
        sex: 'FEMENINO',
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '',
      });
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
    it('writeValue carga los datos y recalcula si es menor de edad', () => {
      component.writeValue({
        sex: 'FEMENINO',
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '3001234567',
      });

      expect(component.get('sex')).toBe('FEMENINO');
      expect(component.isMinor()).toBe(true);
      expect(component.birthDateAsDate()).toEqual(
        new Date(MINOR_BIRTH_DATE + 'T00:00')
      );
    });

    it('writeValue(null) reinicia el formulario', () => {
      component.writeValue({
        sex: 'FEMENINO',
        birthDate: MINOR_BIRTH_DATE,
        guardianPhone: '3001234567',
      });

      component.writeValue(null);

      expect(component.value).toEqual(EMPTY_GUARDIAN_FORM);
      expect(component.isMinor()).toBe(false);
    });

    it('writeValue copia el objeto en vez de modificar el del padre', () => {
      const parentValue = { ...EMPTY_GUARDIAN_FORM };
      component.writeValue(parentValue);

      sexSelect().valueChange.emit('MASCULINO');

      expect(parentValue.sex).toBe('');
    });

    it('notifica cada cambio a la función registrada por ngModel', () => {
      const changes: ExistingUserFormData[] = [];
      component.registerOnChange((v) => changes.push(v));

      sexSelect().valueChange.emit('MASCULINO');

      expect(changes).toEqual([{ ...EMPTY_GUARDIAN_FORM, sex: 'MASCULINO' }]);
    });
  });
});

@Component({
  template: `<app-user-data-form [(ngModel)]="form" />`,
  imports: [FormsModule, ExistingUserFormComponent],
})
class HostComponent {
  form = signal<ExistingUserFormData>({
    sex: 'FEMENINO',
    birthDate: '2001-01-05',
    guardianPhone: '',
  });
}

/** Pruebas del formulario usado con [(ngModel)] desde un componente padre. */
describe('ExistingUserFormComponent con ngModel', () => {
  let fixture: ComponentFixture<HostComponent>;

  const child = () =>
    fixture.debugElement.query(By.directive(ExistingUserFormComponent))
      .componentInstance as ExistingUserFormComponent;
  const select = () =>
    fixture.debugElement.query(By.directive(StubSelectComponent))
      .componentInstance as StubSelectComponent;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    TestBed.overrideComponent(ExistingUserFormComponent, {
      set: { imports: STUBS },
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('recibe el valor inicial del padre y lo pasa a sus controles', () => {
    expect(child().value.sex).toBe('FEMENINO');
    expect(select().written).toBe('FEMENINO');
  });

  it('actualiza el modelo del padre cuando cambia un campo', () => {
    select().valueChange.emit('MASCULINO');

    expect(fixture.componentInstance.form()).toEqual({
      sex: 'MASCULINO',
      birthDate: '2001-01-05',
      guardianPhone: '',
    });
  });
});
