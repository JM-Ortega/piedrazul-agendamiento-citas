import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LucideAlertTriangle, LucideArrowLeft } from '@lucide/angular';
import { timer } from 'rxjs';
import { ButtonComponent } from '../../../../designSystem/atoms/button/button.component';
import { PatientSummaryCardComponent } from '../../../../designSystem/molecules/patientSummaryCard/patientSummaryCard.component';
import { ToastComponent } from '../../../../designSystem/molecules/toastMessage/toast.component';
import { PatientDocumentSearchComponent } from '../../../../designSystem/organisms/patientDocumentSearch/patientDocumentSearch.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { NuevaCitaService } from '../../../appointment/services/nuevaCita.service';
import { CreatePatientFormComponent } from '../../components/createPatientForm/createPatientForm.component';

const TOAST_DURATION_MS = 3000;

/**
 * Página del agendador para crear pacientes. Primero busca por documento
 * si el paciente existe muestra sus datos;
 * si no existe, abre el formulario de creación.
 */
@Component({
  selector: 'app-scheduler-create-patient',
  standalone: true,
  imports: [
    LucideAlertTriangle,
    LucideArrowLeft,
    ButtonComponent,
    PatientDocumentSearchComponent,
    PatientSummaryCardComponent,
    CreatePatientFormComponent,
    ToastComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './schedulerCreatePatient.component.html',
})
export class SchedulerCreatePatientComponent {
  private citaService = inject(NuevaCitaService);
  private destroyRef = inject(DestroyRef);

  existingPatient = signal<Patient | null>(null);
  documentToRegister = signal('');
  prefillDocument = signal('');
  successMessage = signal('');

  /**
   * Busca pacientes cuyo documento empieza por lo escrito en el buscador.
   *
   * @param query primeros caracteres del número de documento
   * @returns Observable con la lista de pacientes sugeridos
   */
  suggestionsFn = (query: string) =>
    this.citaService.getPatientSuggestionsByDocument(query);

  /**
   * Busca al paciente por su número de documento exacto.
   *
   * @param query número de documento completo
   * @returns Observable con el paciente; si no existe, emite el error `PATIENT_NOT_FOUND`
   */
  exactSearchFn = (query: string) =>
    this.citaService.getPatientByDocument(query);

  /**
   * Descarta el resultado o el formulario y vuelve a la búsqueda vacía.
   */
  backToSearch(): void {
    this.prefillDocument.set('');
    this.existingPatient.set(null);
    this.documentToRegister.set('');
  }

  /**
   * Vuelve a la búsqueda y consulta de inmediato al paciente que ya existe.
   *
   * @param document documento que ya está registrado
   */
  onDocumentAlreadyExists(document: string): void {
    this.backToSearch();
    this.prefillDocument.set(document);
  }

  /**
   * Vuelve a la búsqueda y confirma la creación con un mensaje temporal.
   */
  onPatientCreated(): void {
    this.backToSearch();
    this.successMessage.set('El paciente fue creado exitosamente');
    timer(TOAST_DURATION_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.successMessage.set(''));
  }
}
