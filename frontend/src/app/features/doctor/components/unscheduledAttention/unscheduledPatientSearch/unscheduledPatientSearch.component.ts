import {
  ChangeDetectionStrategy,
  Component,
  Input,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PatientSummaryCardComponent } from '../../../../../designSystem/molecules/patientSummaryCard/patientSummaryCard.component';
import { PatientDocumentSearchComponent } from '../../../../../designSystem/organisms/patientDocumentSearch/patientDocumentSearch.component';
import { PatientScheduledAppointmentsComponent } from '../../../../../designSystem/organisms/patientScheduledAppointments/patientScheduledAppointments.component';
import { ButtonComponent } from '../../../../../designSystem/atoms/button/button.component';
import {
  SelectComponent,
  SelectOption,
} from '../../../../../designSystem/atoms/select/select.component';
import { DoctorService } from '../../../../../core/services/doctor.service';
import { scrollToElementById } from '../../../../../shared/helpers/scrollToElement';
import { Patient } from '../../../../../shared/models/interfaces/patient.model';

/** Espacio (px) bajo "Continuar" para que no lo tape el botón flotante de ayuda. */
const HELP_WIDGET_SPACE = 80;

export interface UnscheduledAttendanceStart {
  patient: Patient;
  specialty: string;
}

/**
 * Búsqueda de un paciente por documento para el flujo de atención sin cita
 * previa. Si se encuentra, muestra su información, sus citas agendadas y
 * el selector de tipo de atención debajo del buscador; emite `found` solo
 * cuando el usuario elige una especialidad y confirma con "Continuar".
 */
@Component({
  selector: 'app-unscheduled-patient-search',
  standalone: true,
  imports: [
    FormsModule,
    PatientScheduledAppointmentsComponent,
    PatientDocumentSearchComponent,
    PatientSummaryCardComponent,
    ButtonComponent,
    SelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unscheduledPatientSearch.component.html',
})
export class UnscheduledPatientSearchComponent {
  private doctorService = inject(DoctorService);

  @Input() prefillDocument = '';
  @Input() specialtyOptions: SelectOption[] = [];

  found = output<UnscheduledAttendanceStart>();
  notFound = output<string>();

  readonly continueSectionId = 'unscheduled-patient-continue';

  foundPatient = signal<Patient | null>(null);
  selectedSpecialty = signal('');

  /**
   * Busca pacientes cuyo documento empieza por lo escrito en el buscador.
   *
   * @param query primeros caracteres del número de documento
   * @returns Observable con la lista de pacientes sugeridos
   */
  suggestionsFn = (query: string) =>
    this.doctorService.getPatientSuggestionsByDocument(query);

  /**
   * Busca al paciente por su número de documento exacto.
   *
   * @param query número de documento completo
   * @returns Observable con el paciente; si no existe, emite el error `PATIENT_NOT_FOUND`
   */
  exactSearchFn = (query: string) =>
    this.doctorService.getPatientByDocument(query);

  /**
   * Primera especialidad del médico, que se usa como valor inicial.
   *
   * @returns Especialidad, o '' si aún no hay opciones
   */
  private get defaultSpecialty(): string {
    return this.specialtyOptions[0]?.value ?? '';
  }

  /**
   * Muestra el paciente encontrado y preselecciona el tipo de atención.
   *
   * @param patient paciente encontrado
   */
  onResultFound(patient: Patient): void {
    this.foundPatient.set(patient);
    this.selectedSpecialty.set(this.defaultSpecialty);
  }

  /**
   * Limpia el resultado y avisa que el paciente no existe.
   *
   * @param identification documento que no está registrado
   */
  onResultNotFound(identification: string): void {
    this.foundPatient.set(null);
    this.selectedSpecialty.set('');
    this.notFound.emit(identification);
  }

  /**
   * Oculta el resultado anterior apenas el usuario vuelve a escribir.
   */
  onQueryChanged(): void {
    this.foundPatient.set(null);
    this.selectedSpecialty.set('');
  }

  /**
   * Guarda el tipo de atención seleccionado.
   *
   * @param value especialidad elegida
   */
  onSpecialtyChange(value: string): void {
    this.selectedSpecialty.set(value);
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
   * Emite el paciente y el tipo de atención elegidos. No hace nada si falta
   * alguno de los dos.
   */
  onContinue(): void {
    const patient = this.foundPatient();
    const specialty = this.selectedSpecialty();
    if (!patient || !specialty) return;
    this.found.emit({ patient, specialty });
  }
}
