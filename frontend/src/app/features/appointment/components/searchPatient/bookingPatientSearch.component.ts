import {
  ChangeDetectionStrategy,
  Component,
  Input,
  inject,
  output,
  OnInit,
} from '@angular/core';
import { ButtonComponent } from '../../../../designSystem/atoms/button/button.component';
import { PatientSummaryCardComponent } from '../../../../designSystem/molecules/patientSummaryCard/patientSummaryCard.component';
import { PatientDocumentSearchComponent } from '../../../../designSystem/organisms/patientDocumentSearch/patientDocumentSearch.component';
import { PatientScheduledAppointmentsComponent } from '../../../../designSystem/organisms/patientScheduledAppointments/patientScheduledAppointments.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { scrollToElementById } from '../../../../shared/helpers/scrollToElement';

/** Espacio (px) bajo "Continuar" para que no lo tape el botón flotante de ayuda. */
const HELP_WIDGET_SPACE = 80;

/**
 * Localizar un paciente existente mediante autocompletado por número de
 * documento y mostrar su información básica junto con sus citas agendadas.
 */
@Component({
  selector: 'app-booking-patient-search',
  standalone: true,
  imports: [
    ButtonComponent,
    PatientScheduledAppointmentsComponent,
    PatientDocumentSearchComponent,
    PatientSummaryCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bookingPatientSearch.component.html',
})
export class BookingPatientSearchComponent implements OnInit {
  protected state = inject(BookingStateService);
  private citaService = inject(NuevaCitaService);

  readonly continueSectionId = 'booking-patient-continue';

  /**
   * Lleva la página al inicio al entrar a este paso.
   */
  ngOnInit(): void {
    window.scrollTo(0, 0);
  }

  @Input() prefillDocument = '';

  patientConfirmed = output<void>();
  patientMissing = output<void>();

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
   * Guarda el paciente encontrado en el estado del agendamiento.
   *
   * @param patient paciente encontrado
   */
  onFound(patient: Patient): void {
    this.state.foundPatient.set(patient);
    this.state.patientId.set(patient.id);
    this.state.notFound.set(false);
    this.state.lastSearchedDocument.set(patient.identification);
  }

  /**
   * Prepara el registro de un paciente nuevo con el documento buscado.
   *
   * @param identification documento que no está registrado
   */
  onNotFound(identification: string): void {
    this.state.foundPatient.set(null);
    this.state.notFound.set(true);
    this.state.patientId.set(null);
    this.state.resetPatientForm();
    this.state.patientForm.update((f) => ({ ...f, identification }));
    this.state.lastSearchedDocument.set(identification);
    this.patientMissing.emit();
  }

  /**
   * Oculta el resultado anterior apenas el usuario vuelve a escribir.
   */
  onQueryChanged(): void {
    this.state.foundPatient.set(null);
    this.state.patientId.set(null);
  }

  /**
   * Baja hasta el botón "Continuar". Se llama cuando las citas ya cargaron,
   * porque antes la tarjeta todavía no tiene su altura final.
   */
  scrollToContinue(): void {
    scrollToElementById(this.continueSectionId, {
      align: 'end',
      offset: HELP_WIDGET_SPACE,
    });
  }

  /**
   * Confirma el paciente encontrado para continuar con el agendamiento.
   */
  confirmPatient(): void {
    this.patientConfirmed.emit();
  }
}
