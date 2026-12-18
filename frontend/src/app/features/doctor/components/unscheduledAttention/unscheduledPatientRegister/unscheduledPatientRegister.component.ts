import {
  ChangeDetectionStrategy,
  Component,
  Input,
  computed,
  inject,
  output,
  signal,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideArrowLeft,
  LucideSave,
  LucideAlertTriangle,
} from '@lucide/angular';
import { ButtonComponent } from '../../../../../designSystem/atoms/button/button.component';
import {
  SelectComponent,
  SelectOption,
} from '../../../../../designSystem/atoms/select/select.component';
import { DocumentExistsModalComponent } from '../../../../../designSystem/organisms/documentExistsModal/documentExistsModal.component';
import { DoctorService } from '../../../../../core/services/doctor.service';
import {
  PatientFormComponent,
  PatientFormData,
  EMPTY_PATIENT_FORM,
} from '../../../../../shared/components/forms/patientForm/patientForm.component';
import { UnscheduledAttention } from '../../../../../shared/models/dtos/unscheduledAttention.dto';
import { patientExists } from '../../../../../shared/helpers/patientLookup';
import { AppError } from '../../../../../shared/models/interfaces/apiError.model';

const OBSERVATION_MAX_LENGTH = 700;

/**
 * Registro de un paciente nuevo + captura de la observación clínica para
 * el flujo de atención sin cita previa.
 */
@Component({
  selector: 'app-unscheduled-patient-register',
  standalone: true,
  imports: [
    FormsModule,
    LucideArrowLeft,
    LucideSave,
    LucideAlertTriangle,
    ButtonComponent,
    SelectComponent,
    PatientFormComponent,
    DocumentExistsModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unscheduledPatientRegister.component.html',
})
export class UnscheduledPatientRegisterComponent implements OnInit {
  private doctorService = inject(DoctorService);

  @Input() set prefillDocument(value: string) {
    if (!value) return;
    this.patientFormValue.update((f) => ({ ...f, identification: value }));
  }
  @Input() specialtyOptions: SelectOption[] = [];

  goBack = output<void>();
  advance = output<void>();
  documentAlreadyExists = output<string>();

  readonly maxBirthDate = new Date();
  readonly observationMaxLength = OBSERVATION_MAX_LENGTH;

  patientFormValue = signal<PatientFormData>({ ...EMPTY_PATIENT_FORM });
  selectedSpecialty = signal('');
  specialtyError = signal('');
  observation = signal('');
  saveError = signal('');
  isSaving = signal(false);

  showExistsModal = signal(false);
  existingDocument = signal('');

  readonly remainingObservationChars = computed(
    () => this.observationMaxLength - this.observation().length
  );

  /**
   * Preselecciona el primer tipo de atención disponible.
   */
  ngOnInit(): void {
    this.selectedSpecialty.set(this.specialtyOptions[0]?.value ?? '');
  }

  /**
   * Guarda los datos del formulario cada vez que cambian.
   *
   * @param value datos actuales del formulario
   */
  onPatientFormChange(value: PatientFormData): void {
    this.patientFormValue.set(value);
  }

  /**
   * Guarda el tipo de atención y quita su error si se eligió uno.
   *
   * @param value especialidad elegida
   */
  onSpecialtyChange(value: string): void {
    this.selectedSpecialty.set(value);
    if (value) this.specialtyError.set('');
  }

  /**
   * Guarda la observación, recortada a la longitud máxima permitida.
   *
   * @param value texto escrito por el médico
   */
  onObservationChange(value: string): void {
    this.observation.set(value.slice(0, this.observationMaxLength));
  }

  /**
   * Vuelve al paso de búsqueda del paciente.
   */
  onGoBack(): void {
    this.goBack.emit();
  }

  /**
   * Valida el formulario y el tipo de atención y, si son válidos, verifica que
   * el documento no exista antes de guardar.
   *
   * @param form formulario de datos del paciente, para ejecutar su validación
   */
  onSave(form: PatientFormComponent): void {
    if (!form.validate()) return;
    if (!this.selectedSpecialty()) {
      this.specialtyError.set('Debe seleccionar el tipo de atención.');
      return;
    }
    this.specialtyError.set('');
    this.checkDocumentAndSave();
  }

  /**
   * Verifica en el backend si el documento ya existe. Si existe muestra el
   * aviso; si no, guarda la atención.
   */
  private checkDocumentAndSave(): void {
    const doc = this.patientFormValue().identification.trim();
    this.saveError.set('');
    this.isSaving.set(true);

    patientExists(this.doctorService.getPatientByDocument(doc)).subscribe({
      next: (exists) => {
        this.isSaving.set(false);
        if (exists) {
          this.existingDocument.set(doc);
          this.showExistsModal.set(true);
          return;
        }
        this.saveUnscheduledAttention();
      },
      error: (err: AppError) => {
        this.isSaving.set(false);
        this.saveError.set(err.message);
      },
    });
  }

  /**
   * Registra el paciente nuevo junto con su atención. Si falla, muestra el error.
   */
  private saveUnscheduledAttention(): void {
    const p = this.patientFormValue();
    const request: UnscheduledAttention = {
      documentType: p.identificationType,
      documentNumber: p.identification,
      firstName: p.firstName,
      lastName: p.lastName,
      phone: p.phone,
      gender: p.sex,
      birthDate: p.birthDate,
      email: p.email,
      guardianPhone: p.guardianPhone,
      specialty: this.selectedSpecialty(),
      medicalCheckup:
        this.observation().trim().slice(0, this.observationMaxLength) || null,
    };

    this.isSaving.set(true);

    this.doctorService.registerUnscheduledAttention(request).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.advance.emit();
      },
      error: (err: AppError) => {
        this.isSaving.set(false);
        this.saveError.set(
          err.message || 'Ocurrió un error al guardar la atención'
        );
      },
    });
  }

  /**
   * Cierra el aviso de documento existente y emite ese documento, para volver
   * a la búsqueda y mostrar al paciente.
   */
  confirmExistingDocument(): void {
    this.showExistsModal.set(false);
    this.documentAlreadyExists.emit(this.existingDocument());
  }

  /**
   * Cierra el aviso de documento existente y deja el formulario como estaba.
   */
  dismissExistsModal(): void {
    this.showExistsModal.set(false);
  }
}
