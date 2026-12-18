import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideArrowLeft, LucideSave } from '@lucide/angular';
import { ButtonComponent } from '../../../../designSystem/atoms/button/button.component';
import { DocumentExistsModalComponent } from '../../../../designSystem/organisms/documentExistsModal/documentExistsModal.component';
import {
  EMPTY_PATIENT_FORM,
  PatientFormComponent,
  PatientFormData,
} from '../../../../shared/components/forms/patientForm/patientForm.component';
import { patientExists } from '../../../../shared/helpers/patientLookup';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';
import { NuevaCitaService } from '../../../appointment/services/nuevaCita.service';

/**
 * Captura los datos de un paciente que no existe en el sistema y lo crea.
 * El documento buscado se puede corregir, por eso siempre se verifica que no
 * exista antes de crear.
 */
@Component({
  selector: 'app-create-patient-form',
  standalone: true,
  imports: [
    FormsModule,
    LucideArrowLeft,
    LucideSave,
    ButtonComponent,
    DocumentExistsModalComponent,
    PatientFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './createPatientForm.component.html',
})
export class CreatePatientFormComponent implements OnInit {
  private citaService = inject(NuevaCitaService);

  documentNumber = input.required<string>();

  goBack = output<void>();
  created = output<void>();
  /** Emite el documento que ya existía, para mostrar a ese paciente. */
  documentAlreadyExists = output<string>();

  formValue = signal<PatientFormData>({ ...EMPTY_PATIENT_FORM });
  isSaving = signal(false);
  saveError = signal('');

  showExistsModal = signal(false);
  existingDocument = signal('');

  /**
   * Precarga en el formulario el documento que se buscó.
   */
  ngOnInit(): void {
    this.formValue.update((f) => ({
      ...f,
      identification: this.documentNumber(),
    }));
  }

  /**
   * Valida el formulario y verifica que el documento no exista antes de crear
   * el paciente. Si ya existe, muestra el aviso y no crea nada.
   *
   * @param form formulario de datos del paciente, para ejecutar su validación
   */
  onSave(form: PatientFormComponent): void {
    if (this.isSaving() || !form.validate()) return;

    const doc = this.formValue().identification.trim();
    this.saveError.set('');
    this.isSaving.set(true);

    patientExists(this.citaService.getPatientByDocument(doc)).subscribe({
      next: (exists) => {
        if (exists) {
          this.isSaving.set(false);
          this.existingDocument.set(doc);
          this.showExistsModal.set(true);
          return;
        }
        this.createPatient();
      },
      error: (err: AppError) => this.handleError(err),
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

  /**
   * Crea el paciente con los datos del formulario y avisa al terminar.
   */
  private createPatient(): void {
    this.citaService.addPatient(this.buildPayload()).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.created.emit();
      },
      error: (err: AppError) => this.handleError(err),
    });
  }

  /**
   * Muestra el error del backend y permite reintentar.
   *
   * @param err error recibido del backend
   */
  private handleError(err: AppError): void {
    this.isSaving.set(false);
    this.saveError.set(err.message);
  }

  /**
   * Arma los datos a enviar. Omite los campos opcionales vacíos porque el
   * backend rechaza un teléfono de acudiente en blanco.
   *
   * @returns Datos del paciente listos para enviar
   */
  private buildPayload(): PatientFormData {
    const form = this.formValue();
    return {
      ...form,
      identification: form.identification.trim(),
      email: form.email || undefined,
      guardianPhone: form.guardianPhone || undefined,
    };
  }
}
