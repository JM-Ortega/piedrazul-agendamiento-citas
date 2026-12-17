import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import {
  LucideCalendar,
  LucideCalendarDays,
  LucideCalendarX,
  LucideClock,
} from '@lucide/angular';
import { PaginationComponent } from '../../molecules/pagination/pagination.component';
import {
  APPOINTMENT_STATUS_CLASSES,
  APPOINTMENT_STATUS_LABELS,
} from '../../../shared/helpers/appointmentStatus';
import { formatShortDateEs } from '../../../shared/helpers/dateFormat';
import { PaginationMeta } from '../../../shared/helpers/paginatedState';
import { parseLocalDateString } from '../../../shared/helpers/transformDateLocal';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { FormatoPipe } from '../../../shared/pipes/formatoPipe';

/**
 * Tabla paginada con el histórico de citas de un paciente con todos los
 * médicos. Es presentacional: recibe las citas de la página actual, la
 * metadata de paginación y el estado de carga, y emite `pageChange`.
 */
@Component({
  selector: 'app-patient-appointments-table',
  templateUrl: './patientAppointmentsTable.component.html',
  styleUrl: './patientAppointmentsTable.component.css',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [
    LucideCalendar,
    LucideCalendarDays,
    LucideCalendarX,
    LucideClock,
    PaginationComponent,
    FormatoPipe,
  ],
})
export class PatientAppointmentsTableComponent {
  // ── Inputs / Outputs ──────────────────────────────────────────────────────
  appointments = input.required<AppointmentsPatient[]>();
  pagination = input<PaginationMeta | null>(null);
  loading = input(false);
  /** Nueva página solicitada (base 0). */
  pageChange = output<number>();

  /** Filas del esqueleto de carga (mismo alto aproximado que una página). */
  readonly skeletonRows = [1, 2, 3, 4, 5];

  // ── Helpers de presentación ──────────────────────────────────────────────
  /**
   * Convierte una fecha al formato corto de la tabla (ej. "02 nov 2026").
   *
   * @param iso fecha en formato `yyyy-MM-dd`
   * @returns Fecha en formato corto en español
   */
  formatDate(iso: string): string {
    return formatShortDateEs(parseLocalDateString(iso));
  }

  /**
   * Obtiene el texto legible del estado de una cita.
   *
   * @param state estado de la cita (ej. 'AGENDADA')
   * @returns Texto a mostrar; si el estado no se reconoce, el mismo valor recibido
   */
  statusLabel(state: AppointmentsPatient['appointmentState']): string {
    return APPOINTMENT_STATUS_LABELS[state] ?? state;
  }

  /**
   * Obtiene las clases de color que corresponden al estado de una cita.
   *
   * @param state estado de la cita (ej. 'AGENDADA')
   * @returns Clases CSS de la etiqueta; gris si el estado no se reconoce
   */
  statusClass(state: AppointmentsPatient['appointmentState']): string {
    return APPOINTMENT_STATUS_CLASSES[state] ?? 'bg-gray-100 text-gray-700';
  }
}
