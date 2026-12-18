import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { LucideTriangleAlert } from '@lucide/angular';
import {
  catchError,
  EMPTY,
  finalize,
  Observable,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { DoctorService } from '../../../core/services/doctor.service';
import { PaginatedState } from '../../../shared/helpers/paginatedState';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { AppError } from '../../../shared/models/interfaces/apiError.model';
import { PatientAppointmentsTableComponent } from '../patientAppointmentsTable/patientAppointmentsTable.component';

const PAGE_SIZE = 5;

/**
 * Historial de citas de un paciente con cualquier médico, de la más reciente
 * a la más antigua. Carga y pagina las citas a partir de `patientId`.
 */
@Component({
  selector: 'app-patient-appointments-panel',
  standalone: true,
  imports: [LucideTriangleAlert, PatientAppointmentsTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-2' },
  templateUrl: './patientAppointmentsPanel.component.html',
})
export class PatientAppointmentsPanelComponent {
  private doctorService = inject(DoctorService);

  patientId = input.required<string>();

  private readonly state = new PaginatedState<AppointmentsPatient>();
  readonly appointments = this.state.content;
  readonly pagination = this.state.pagination;
  readonly isLoading = signal(false);
  readonly error = signal('');

  private readonly requestedPage$ = new Subject<number>();

  constructor() {
    toObservable(this.patientId)
      .pipe(
        switchMap((patientId) => {
          this.state.clear();
          return this.requestedPage$.pipe(
            startWith(0),
            switchMap((page) => this.loadPage(patientId, page))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((response) => this.state.set(response));
  }

  /**
   * Pide otra página de citas y cancela la carga que esté en curso.
   *
   * @param page número de página a solicitar, base 0
   */
  onPageChange(page: number): void {
    this.requestedPage$.next(page);
  }

  /**
   * Consulta una página de citas y actualiza los estados de carga y error.
   *
   * @param patientId id del paciente a consultar
   * @param page número de página a solicitar, base 0
   * @returns Observable con la página de citas; si falla, se completa sin emitir
   */
  private loadPage(
    patientId: string,
    page: number
  ): Observable<PageResponse<AppointmentsPatient>> {
    this.error.set('');
    this.isLoading.set(true);

    return this.doctorService
      .getPatientAppointments(patientId, page, PAGE_SIZE)
      .pipe(
        catchError((err: AppError) => {
          this.state.clear();
          this.error.set(err.message);
          return EMPTY;
        }),
        finalize(() => this.isLoading.set(false))
      );
  }
}
