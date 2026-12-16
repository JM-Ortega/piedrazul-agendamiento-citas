import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  LucideCalendar,
  LucideClock,
  LucideStethoscope,
} from '@lucide/angular';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';
import { PatientAppointmentService } from '../../../core/services/patient.service';
import { formatLongDateEs } from '../../../shared/helpers/dateFormat';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { AppError } from '../../../shared/models/interfaces/apiError.model';

/** Máximo de citas agendadas que se muestran del paciente. */
const APPOINTMENTS_LIMIT = 5;

interface ScheduledAppointmentsView {
  loading: boolean;
  error: string;
  appointments: AppointmentsPatient[];
  total: number;
}

const LOADING_VIEW: ScheduledAppointmentsView = {
  loading: true,
  error: '',
  appointments: [],
  total: 0,
};

/**
 * Muestra las próximas citas en estado `AGENDADA` de un paciente. Las carga
 * por su cuenta a partir de `patientId`; si el paciente cambia o el
 * componente se destruye, cancela la petición en curso.
 */
@Component({
  selector: 'app-patient-scheduled-appointments',
  standalone: true,
  imports: [LucideCalendar, LucideClock, LucideStethoscope],
  templateUrl: './patientScheduledAppointments.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientScheduledAppointmentsComponent {
  private patientAppointmentService = inject(PatientAppointmentService);

  /** Id del paciente cuyas citas se muestran. */
  patientId = input.required<string>();

  /** Avisa que terminó la consulta, con resultado o con error. */
  loaded = output<void>();

  formatLongDateEs = formatLongDateEs;

  readonly view = toSignal(
    toObservable(this.patientId).pipe(switchMap((id) => this.loadView(id))),
    { initialValue: LOADING_VIEW }
  );

  /** Consulta las citas y emite los estados de carga, resultado o error. */
  private loadView(patientId: string) {
    return this.patientAppointmentService
      .getScheduledAppointments(patientId, APPOINTMENTS_LIMIT)
      .pipe(
        map((page): ScheduledAppointmentsView => ({
          loading: false,
          error: '',
          appointments: page.content,
          total: page.totalElements,
        })),
        catchError((err: AppError) =>
          of<ScheduledAppointmentsView>({
            loading: false,
            error:
              'No se pudieron cargar las citas del paciente: ' + err.message,
            appointments: [],
            total: 0,
          })
        ),
        tap(() => this.loaded.emit()),
        startWith(LOADING_VIEW)
      );
  }
}
