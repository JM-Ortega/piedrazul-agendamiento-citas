import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  computed,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';
import { PatientService } from '../../../../core/services/register.service';
import {
  InputComponent,
  SanitizeRule,
} from '../../../../designSystem/atoms/input/input.component';
import {
  SelectComponent,
  SelectOption,
} from '../../../../designSystem/atoms/select/select.component';
import { DatepickerComponent } from '../../../../designSystem/molecules/datepicker/datepicker.component';
import { EmailInputComponent } from '../../../../designSystem/molecules/emailInput/emailInput.component';
import {
  DEFAULT_DOCUMENT_MAX_LENGTH,
  DOCUMENT_RULES,
  validateDocumentForType,
} from '../../../helpers/documentValidation';
import {
  EMAIL_MAX_DEFAULT,
  NAME_MAX_DEFAULT,
  NAME_MIN_DEFAULT,
  isMinorPatient,
  validateBirthDate,
  validateEmail,
  validateGuardianPhone,
  validateName,
  validatePhone,
} from '../../../helpers/patientValidation';
import {
  parseLocalDateString,
  toIsoDateString,
} from '../../../helpers/transformDateLocal';
import { Patient } from '../../../models/interfaces/patient.model';
import { FormatoPipe } from '../../../pipes/formatoPipe';

export type PatientFormData = Omit<Patient, 'id'>;

export const EMPTY_PATIENT_FORM: PatientFormData = {
  identificationType: '',
  identification: '',
  firstName: '',
  lastName: '',
  phone: '',
  sex: '',
  birthDate: '',
  guardianPhone: '',
  email: '',
};

/**
 * Formulario completo de datos de un paciente: tipo de documento (y,
 * opcionalmente, número de documento vía `showDocumentNumber`), nombres,
 * apellidos, teléfono, sexo, fecha de nacimiento, correo y teléfono de
 * acudiente.
 */
@Component({
  selector: 'app-patient-data-form',
  standalone: true,
  imports: [
    FormsModule,
    InputComponent,
    EmailInputComponent,
    SelectComponent,
    DatepickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PatientFormComponent),
      multi: true,
    },
  ],
  templateUrl: './patientForm.component.html',
})
export class PatientFormComponent implements ControlValueAccessor, OnInit {
  protected patientService = inject(PatientService);
  private formatoPipe = new FormatoPipe();
  private cdr = inject(ChangeDetectorRef);

  /** Fecha máxima seleccionable en el datepicker de fecha de nacimiento (por defecto, hoy). */
  @Input() maxBirthDate = new Date();
  /** Longitud máxima permitida para nombres y apellidos. */
  @Input() nameMax = NAME_MAX_DEFAULT;
  /** Si es `true`, renderiza y valida también el número de documento. */
  @Input() showDocumentNumber = false;

  /**
   * Campos que se muestran pero no se pueden editar.
   * Para bloquear otro campo enlazar `[disabled]="isLocked('campo')"` en su control.
   */
  @Input() lockedFields: readonly (keyof PatientFormData)[] = [];

  /** Emite el formulario completo cada vez que cambia cualquier campo. */
  @Output() valueChange = new EventEmitter<PatientFormData>();

  readonly nameMin = NAME_MIN_DEFAULT;
  readonly emailMax = EMAIL_MAX_DEFAULT;
  readonly documentMaxLength = DEFAULT_DOCUMENT_MAX_LENGTH;

  value: PatientFormData = { ...EMPTY_PATIENT_FORM };
  /** Errores de validación por campo, mostrados en cada input del formulario. */
  errors = signal<Record<string, string>>({});

  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-function
  private onChange = (_: PatientFormData) => {};
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  private onTouched = () => {};

  private birthDateSignal = signal('');
  private documentTypeSignal = signal('');

  documentTypeOptions = computed<SelectOption[]>(() =>
    this.patientService.documentTypes().map((type) => ({
      value: type,
      label: this.formatoPipe.transform(type),
    }))
  );

  /** Regla de sanitización del número de documento según el tipo elegido. */
  documentSanitizeRule = computed<SanitizeRule>(() => {
    const type = this.documentTypeSignal();
    if (!type) return 'alphanumeric';
    return DOCUMENT_RULES[type]?.sanitize ?? 'alphanumeric';
  });

  /**
   * true si, según el tipo de documento o la fecha de nacimiento ingresada,
   * el paciente es menor de edad. Controla si el teléfono de acudiente es obligatorio.
   */
  isMinor = computed(() =>
    isMinorPatient(this.documentTypeSignal(), this.birthDateSignal())
  );

  sexOptions = computed<SelectOption[]>(() =>
    this.patientService.sexOptions().map((sex) => ({
      value: sex,
      label: this.formatoPipe.transform(sex),
    }))
  );

  ngOnInit(): void {
    this.patientService.loadDocumentTypes();
    this.patientService.loadSexOptions();
  }

  isLocked(field: keyof PatientFormData): boolean {
    return this.lockedFields.includes(field);
  }

  /** Lee el valor actual de un campo del formulario. */
  get<K extends keyof PatientFormData>(field: K): string {
    return (this.value[field] as string) ?? '';
  }

  /**
   * Actualiza un campo del formulario, notifica al `ControlValueAccessor`/padre,
   * y revalida en vivo cualquier error que ya estuviera mostrado para ese
   * campo (y los campos que dependen de él) para que desaparezca apenas el
   * valor deja de ser inválido.
   */
  set<K extends keyof PatientFormData>(field: K, val: string): void {
    this.value = { ...this.value, [field]: val as PatientFormData[K] };
    if (field === 'birthDate') this.birthDateSignal.set(val);
    if (field === 'identificationType') this.documentTypeSignal.set(val);

    this.revalidateIfTouched(field);
    if (field === 'identificationType') {
      this.revalidateIfTouched('identification');
      this.revalidateIfTouched('birthDate');
      this.revalidateIfTouched('guardianPhone');
    }
    if (field === 'birthDate') {
      this.revalidateIfTouched('guardianPhone');
    }

    this.onChange(this.value);
    this.valueChange.emit(this.value);
  }

  /** Igual que {@link set}, pero acepta el tipo genérico que emiten los inputs del design system. */
  setFromInput<K extends keyof PatientFormData>(
    field: K,
    val: string | number | boolean | null
  ): void {
    this.set(field, String(val ?? ''));
  }

  onBirthDateChange(date: Date | null): void {
    const formatted = date ? toIsoDateString(date) : '';
    this.set('birthDate', formatted);
  }

  birthDateAsDate = computed<Date | null>(() => {
    const raw = this.birthDateSignal();
    return raw ? parseLocalDateString(raw) : null;
  });

  /**
   * Valida todos los campos del formulario (el número de documento solo si
   * `showDocumentNumber` está activo) y actualiza los errores.
   *
   * @returns `true` si el formulario es válido en su totalidad.
   */
  validate(): boolean {
    const fields: (keyof PatientFormData)[] = [
      'identificationType',
      'firstName',
      'lastName',
      'phone',
      'sex',
      'birthDate',
      'email',
      'guardianPhone',
      ...(this.showDocumentNumber ? (['identification'] as const) : []),
    ];

    const e: Record<string, string> = {};
    for (const field of fields) {
      const message = this.validateField(field, this.value[field]);
      if (message) e[field as string] = message;
    }

    this.errors.set(e);
    return Object.keys(e).length === 0;
  }

  /** Limpia todos los errores mostrados (usado al reiniciar el formulario desde el padre). */
  clearErrors(): void {
    this.errors.set({});
  }

  writeValue(value: PatientFormData | null): void {
    this.value = value ? { ...value } : { ...EMPTY_PATIENT_FORM };
    this.birthDateSignal.set(this.value.birthDate ?? '');
    this.documentTypeSignal.set(this.value.identificationType ?? '');
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: PatientFormData) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  /**
   * Valida un único campo. Única fuente de verdad usada tanto por
   * {@link validate} (validación completa al continuar) como por
   * {@link revalidateIfTouched} (revalidación en vivo mientras se escribe).
   */
  private validateField(field: keyof PatientFormData, value: unknown): string {
    const str = String(value ?? '');
    switch (field) {
      case 'identificationType':
      case 'sex':
        return str ? '' : 'Este campo es obligatorio';
      case 'identification':
        if (!this.showDocumentNumber) return '';
        return this.validateDocumentNumber(str, this.value.identificationType);
      case 'firstName':
      case 'lastName':
        return validateName(str, { max: this.nameMax }) ?? '';
      case 'phone':
        return validatePhone(str, true) ?? '';
      case 'birthDate':
        return validateBirthDate(str, this.value.identificationType) ?? '';
      case 'email':
        return validateEmail(str, this.emailMax) ?? '';
      case 'guardianPhone':
        return (
          validateGuardianPhone(
            str,
            isMinorPatient(this.value.identificationType, this.value.birthDate)
          ) ?? ''
        );
      default:
        return '';
    }
  }

  private validateDocumentNumber(doc: string, type: string): string {
    const trimmed = doc.trim();
    if (!trimmed) return 'Este campo es obligatorio';
    if (!type) return '';
    return validateDocumentForType(type, trimmed) ?? '';
  }

  /**
   * Si el campo indicado ya tiene un error mostrado, lo recalcula y lo
   * actualiza (o lo limpia si ya es válido). No introduce errores nuevos
   * para campos que el usuario aún no ha intentado enviar.
   */
  private revalidateIfTouched(field: keyof PatientFormData): void {
    if (!(field in this.errors())) return;

    const message = this.validateField(field, this.value[field]);
    this.errors.update((current) => {
      const next = { ...current };
      if (message) {
        next[field as string] = message;
      } else {
        delete next[field as string];
      }
      return next;
    });
  }
}
