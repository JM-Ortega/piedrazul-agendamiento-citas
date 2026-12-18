import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideCheckCircle } from '@lucide/angular';
import { formatLongDateEs } from '../../../shared/helpers/dateFormat';
import { calcAge } from '../../../shared/helpers/patientValidation';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { FormatoPipe } from '../../../shared/pipes/formatoPipe';

/**
 * Tarjeta con los datos básicos de un paciente encontrado.
 */
@Component({
  selector: 'app-patient-summary-card',
  standalone: true,
  imports: [LucideCheckCircle, FormatoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './patientSummaryCard.component.html',
})
export class PatientSummaryCardComponent {
  patient = input.required<Patient>();

  formatLongDateEs = formatLongDateEs;
  calculateAge = calcAge;
}
