import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideArrowLeft } from '@lucide/angular';
import { ButtonComponent } from '../../../../designSystem/atoms/button/button.component';
import { DocumentExistsModalComponent } from '../../../../designSystem/organisms/documentExistsModal/documentExistsModal.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import {
  PatientFormComponent,
  PatientFormData,
} from '../../../../shared/components/forms/patientForm/patientForm.component';
import { patientExists } from '../../../../shared/helpers/patientLookup';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

/**
 * Capturar y validar los datos de un paciente que no fue encontrado en el sistema para
 * que pueda ser registrado al confirmar la cita. El documento se captura y valida
 * dentro de `PatientFormComponent` (vía `showDocumentNumber`).
 */
@Component({
  selector: 'app-booking-patient-register',
  standalone: true,
  imports: [
    FormsModule,
    LucideArrowLeft,
    ButtonComponent,
    DocumentExistsModalComponent,
    PatientFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bookingPatientRegister.component.html',
})
export class BookingPatientRegisterComponent {
  protected state = inject(BookingStateService);
  private citaService = inject(NuevaCitaService);

  advance = output<void>();
  goBack = output<void>();
  documentAlreadyExists = output<string>();

  readonly maxBirthDate = new Date();

  globalErrorMessage = signal('');
  isChecking = signal(false);

  showExistsModal = signal(false);
  existingDocument = signal('');

  patientFormValue = computed<PatientFormData>(() => this.state.patientForm());

  /**
   * Guarda los datos del formulario cada vez que cambian.
   *
   * @param value datos actuales del formulario
   */
  onPatientFormChange(value: PatientFormData): void {
    this.state.patientForm.set(value);
  }

  /**
   * Valida el formulario y, si es válido, verifica que el documento no exista
   * antes de avanzar.
   *
   * @param form formulario de datos del paciente, para ejecutar su validación
   */
  onContinue(form: PatientFormComponent): void {
    if (!form.validate()) return;
    this.checkDocumentExistsAndAdvance();
  }

  /**
   * Verifica en el backend si el documento ya existe. Si existe muestra el
   * aviso; si no, avanza al siguiente paso.
   */
  private checkDocumentExistsAndAdvance(): void {
    const doc = this.state.patientForm().identification.trim();
    this.globalErrorMessage.set('');
    this.isChecking.set(true);

    patientExists(this.citaService.getPatientByDocument(doc)).subscribe({
      next: (exists) => {
        this.isChecking.set(false);
        if (exists) {
          this.existingDocument.set(doc);
          this.showExistsModal.set(true);
          return;
        }
        this.advance.emit();
      },
      error: (err: AppError) => {
        this.isChecking.set(false);
        this.globalErrorMessage.set(err.message);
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

  /**
   * Vuelve al paso de búsqueda del paciente.
   */
  onGoBack(): void {
    this.goBack.emit();
  }
}
