import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  LucideCalendar,
  LucideCheck,
  LucideChevronDown,
  LucideClipboardList,
  LucideClock,
  LucideFileText,
  LucideUser,
  LucideUserPlus,
  LucideUserX,
} from '@lucide/angular';
import {
  catchError,
  map,
  of,
  Subject,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { DoctorService } from '../../../core/services/doctor.service';
import { ButtonComponent } from '../../../designSystem/atoms/button/button.component';
import { TooltipDirective } from '../../../designSystem/atoms/tooltip/tooltip.directive';
import { PaginationComponent } from '../../../designSystem/molecules/pagination/pagination.component';
import { ConfirmModalComponent } from '../../../designSystem/organisms/confirmModal/confirmModal.component';
import { DailySummaryCardComponent } from '../../../designSystem/organisms/dailySummaryCard/dailySummaryCard.component';
import { PatientQuickSearchComponent } from '../../../designSystem/organisms/patientQuickSearch/patientQuickSearch.component';
import { PaginatedState } from '../../../shared/helpers/paginatedState';
import {
  parseLocalDateString,
  todayInColombia,
} from '../../../shared/helpers/transformDateLocal';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { AppError } from '../../../shared/models/interfaces/apiError.model';
import { Doctor } from '../../../shared/models/interfaces/doctor.model';
import { FormatoPipe } from '../../../shared/pipes/formatoPipe';

/**
 * Panel principal del médico autenticado.
 *
 * Muestra los datos del doctor logueado, el resumen y la agenda del día actual
 *   Permite marcar una cita como atendida
 * (redirige a control médico) o como no asistida (actualiza el estado
 * in-place), y da acceso directo a la atención de pacientes sin cita previa.
 */
@Component({
  selector: 'app-doctor-dashboard',
  templateUrl: './doctorDashboard.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideCalendar,
    LucideCheck,
    LucideChevronDown,
    LucideClipboardList,
    LucideClock,
    LucideFileText,
    LucideUser,
    LucideUserPlus,
    LucideUserX,
    NgTemplateOutlet,
    ButtonComponent,
    DailySummaryCardComponent,
    ConfirmModalComponent,
    PaginationComponent,
    PatientQuickSearchComponent,
    TooltipDirective,
  ],
})
export class DoctorDashboardComponent implements OnInit {
  private formatoPipe = new FormatoPipe();
  private doctorService = inject(DoctorService);
  private router = inject(Router);

  /** Fecha de hoy en Colombia, en formato ISO (`yyyy-MM-dd`). */
  today = signal(todayInColombia());

  // ── Signals de datos ─────────────────────────────────────────────

  /** Doctor autenticado actualmente (null mientras carga o si falla `getMe()`). */
  currentDoctor = signal<Doctor | null>(null);

  /** Mensaje de error a mostrar en el banner*/
  errorCarga = signal('');

  // ── Signals de paginación ────────────────────────────────────────

  private appointmentsState = new PaginatedState<AppointmentsPatient>();
  pagination = this.appointmentsState.pagination;
  readonly PAGE_SIZE = 10;

  /** Paciente elegido en el buscador; `null` muestra toda la agenda de hoy. */
  selectedPatient = signal<PatientQuickResult | null>(null);

  loadingAppointments = signal(true);
  /** Consulta de citas en curso (se cancela si llega otra). */
  private appointmentsRequest: Subscription | null = null;

  // ── Resumen del día ──────────────────────────────────────────────

  /** Último resumen recibido; se descarta si es de otro día. */
  dailySummary = computed(() => {
    const summary = this.doctorService.dailySummary();
    return summary?.date === this.today() ? summary : null;
  });

  /** Estado de la última consulta del resumen. */
  summaryStatus = signal<'loading' | 'ready' | 'error'>('loading');

  private summaryRefresh$ = new Subject<void>();

  /** Coincide con el breakpoint `lg` de Tailwind que usa la plantilla. */
  isDesktop = toSignal(
    inject(BreakpointObserver)
      .observe('(min-width: 64rem)')
      .pipe(map((state) => state.matches)),
    { requireSync: true }
  );

  // ── Signals de UI: modal de confirmación ────────────────────────

  /** Controla la visibilidad del modal de confirmación de estado. */
  showConfirmModal = signal(false);

  /** ID de la cita seleccionada para actualizar (null si no hay ninguna). */
  selectedAppointmentId = signal<string | null>(null);

  /** Resultado elegido en el dropdown de la tarjeta ('ATENDIDA' o 'NO_ASISTIO'). */
  selectedOutcome = signal<'ATENDIDA' | 'NO_ASISTIO' | null>(null);

  /** Indica si la actualización de estado está en curso (deshabilita acciones). */
  isMarkingAttended = signal(false);

  // ── Signals de UI: dropdowns ─────────────────────────────────────

  /** ID de la tarjeta cuyo dropdown "Estado" está abierto (null = todos cerrados). */
  openCardDropdownId = signal<string | null>(null);

  /** Visibilidad del dropdown de resultado dentro del modal (uso auxiliar). */
  showOutcomeDropdown = signal(false);

  // ── Computed / filtros derivados ─────────────────────────────────

  /**
   * Citas de hoy listas para renderizar: excluye canceladas y ordena
   * primero por prioridad de estado (Agendada > Atendida) y luego por
   * hora de inicio. El backend ya filtra por doctor y fecha; este filtro
   * es una salvaguarda adicional en el cliente.
   */
  todaysAppointments = computed(() =>
    [...this.appointmentsState.content()]
      .filter(
        (a) => a.date === this.today() && a.appointmentState !== 'CANCELADA'
      )
      .sort((a, b) => {
        const stateOrder: Record<string, number> = {
          AGENDADA: 1,
          ATENDIDA: 2,
        };
        const stateDiff =
          (stateOrder[a.appointmentState] ?? 99) -
          (stateOrder[b.appointmentState] ?? 99);
        if (stateDiff !== 0) return stateDiff;
        return a.startTime.localeCompare(b.startTime);
      })
  );

  // ── Ciclo de vida ─────────────────────────────────────────────────

  constructor() {
    inject(DestroyRef).onDestroy(() => this.appointmentsRequest?.unsubscribe());

    // `switchMap` cancela la consulta anterior si llega una nueva; al salir
    // del panel se cancela la que esté en curso.
    this.summaryRefresh$
      .pipe(
        tap(() => this.summaryStatus.set('loading')),
        switchMap(() =>
          this.doctorService.getDoctorDailySummary(this.today()).pipe(
            map(() => 'ready' as const),
            catchError(() => of('error' as const))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((status) => this.summaryStatus.set(status));
  }

  /**
   * Consulta el resumen del día, carga el doctor autenticado y, si tiene
   * éxito, dispara la carga inicial de su agenda diaria. Si falla, redirige
   * a la raíz.
   *
   * El router crea el panel cada vez que se entra o se vuelve a él (también
   * tras registrar una atención), así que el resumen siempre se refresca.
   */
  ngOnInit(): void {
    this.refreshSummary();
    this.doctorService.getMe().subscribe({
      next: (doctor) => {
        this.currentDoctor.set(doctor);
        this.loadAppointments();
      },
      error: (err: AppError) => {
        this.errorCarga.set(err.message);
        this.router.navigate(['/']);
      },
    });
  }

  // ── Carga de datos / paginación ──────────────────────────────────

  /** Vuelve a consultar el resumen del día. */
  refreshSummary(): void {
    this.summaryRefresh$.next();
  }

  /**
   * Carga una página de las citas de hoy: toda la agenda del doctor o, si hay
   * un paciente elegido, solo las de ese paciente con este doctor. Siempre
   * envía la fecha de hoy.
   *
   * @param pageNumber - Índice de página (base 0). Por defecto 0.
   */
  private loadAppointments(pageNumber = 0): void {
    const doctor = this.currentDoctor();
    if (!doctor) return; // se carga en cuanto se identifique al doctor

    this.syncToday();
    this.errorCarga.set('');
    this.loadingAppointments.set(true);
    this.appointmentsRequest?.unsubscribe();

    const date = this.today();
    const patient = this.selectedPatient();
    const request = patient
      ? this.doctorService.getAppointmentsByDoctor(
          doctor.id,
          pageNumber,
          this.PAGE_SIZE,
          { patientId: patient.id, date }
        )
      : this.doctorService.getDoctorDailyAgenda(
          date,
          pageNumber,
          this.PAGE_SIZE
        );

    this.appointmentsRequest = request.subscribe({
      next: (response) => {
        this.appointmentsState.set(response);
        this.loadingAppointments.set(false);
      },
      error: (err: AppError) => {
        this.errorCarga.set(err.message);
        this.appointmentsState.clear();
        this.loadingAppointments.set(false);
      },
    });
  }

  /** Si el panel quedó abierto y ya es otro día, pasa a ese día. */
  private syncToday(): void {
    const today = todayInColombia();
    if (today === this.today()) return;
    this.today.set(today);
    this.refreshSummary();
  }

  /** Muestra solo las citas de hoy del paciente elegido en el buscador. */
  onPatientSelected(patient: PatientQuickResult): void {
    this.selectedPatient.set(patient);
    this.loadAppointments();
  }

  /** Quita el paciente elegido y vuelve a toda la agenda de hoy. */
  onClearPatientFilter(): void {
    this.selectedPatient.set(null);
    this.loadAppointments();
  }

  /**
   * Handler del evento de cambio de página emitido por `app-pagination`.
   *
   * @param pageNumber - Nueva página seleccionada (base 0).
   */
  onPageChange(pageNumber: number): void {
    this.loadAppointments(pageNumber);
  }

  // ── Acciones sobre una cita ──────────────────────────────────────

  /**
   * Abre/cierra el dropdown "Estado" de una tarjeta puntual, cerrando
   * cualquier otro dropdown abierto.
   *
   * @param appointmentId - ID de la cita cuya tarjeta se alterna.
   */
  toggleCardDropdown(appointmentId: string): void {
    this.openCardDropdownId.update((current) =>
      current === appointmentId ? null : appointmentId
    );
  }

  /**
   * Selecciona el resultado elegido desde el dropdown de una tarjeta
   * y abre el modal de confirmación correspondiente.
   *
   * @param appointmentId - ID de la cita afectada.
   * @param outcome - Resultado elegido ('ATENDIDA' o 'NO_ASISTIO').
   */
  selectCardOutcome(
    appointmentId: string,
    outcome: 'ATENDIDA' | 'NO_ASISTIO'
  ): void {
    this.openCardDropdownId.set(null);
    this.selectedOutcome.set(outcome);
    this.selectedAppointmentId.set(appointmentId);
    this.showOutcomeDropdown.set(false);
    this.showConfirmModal.set(true);
  }

  /** Alterna la visibilidad del dropdown de resultado dentro del modal. */
  toggleOutcomeDropdown(): void {
    this.showOutcomeDropdown.update((v) => !v);
  }

  /**
   * Fija el resultado elegido dentro del modal y cierra su dropdown.
   *
   * @param value - Resultado elegido ('ATENDIDA' o 'NO_ASISTIO').
   */
  selectOutcome(value: 'ATENDIDA' | 'NO_ASISTIO'): void {
    this.selectedOutcome.set(value);
    this.showOutcomeDropdown.set(false);
  }

  /**
   * Confirma la acción elegida en el modal:
   * - 'ATENDIDA': cierra el modal y redirige a control médico.
   * - 'NO_ASISTIO': actualiza el estado de la cita en backend y recarga la agenda.
   */
  confirmMarkAsAttended(): void {
    const id = this.selectedAppointmentId();
    const outcome = this.selectedOutcome();
    if (!id || !outcome) return;
    if (outcome === 'ATENDIDA') {
      this.closeModal();
      this.router.navigate(['medico/control-medico/', id]);
      return;
    }

    this.isMarkingAttended.set(true);

    this.doctorService.updateAppointmentAsUnassisted(id, outcome).subscribe({
      next: () => {
        this.closeModal();
        this.loadAppointments();
        this.refreshSummary();
      },
      error: (err: AppError) => {
        this.isMarkingAttended.set(false);
        alert(err.message);
      },
    });
  }

  /** Cierra el modal de confirmación y resetea todo su estado asociado. */
  closeModal(): void {
    this.showConfirmModal.set(false);
    this.selectedAppointmentId.set(null);
    this.selectedOutcome.set(null);
    this.showOutcomeDropdown.set(false);
    this.openCardDropdownId.set(null);
    this.isMarkingAttended.set(false);
  }

  // ── Navegación ────────────────────────────────────────────────────

  /**
   * Navega al formulario de nueva cita, precargando documento,
   * especialidad y doctor mediante el estado de navegación de Angular.
   *
   * @param documentNumber - Documento del paciente a preseleccionar.
   * @param specialty - Especialidad a preseleccionar.
   * @param idDoctor - ID del doctor actual (puede ser undefined si aún no cargó).
   */
  scheduleNewAppointment(
    documentNumber: string,
    specialty: string,
    idDoctor: string | undefined
  ): void {
    this.router.navigate(['/medico/nueva-cita'], {
      state: { documentNumber, specialty, idDoctor },
    });
  }
  /**
   * Navega al detalle de control médico de una cita ya atendida, en modo
   * edición: precarga la observación más reciente para modificarla, en
   * vez de agregar una nueva.
   *
   * @param appointmentId - ID de la cita atendida.
   */
  goToControlMedico(appointmentId: string): void {
    this.router.navigate(['/medico/control-medico', appointmentId], {
      queryParams: { modo: 'editar' },
    });
  }
  /** Navega al flujo de atención de un paciente sin cita previa. */
  goToUnscheduledAttention(): void {
    this.router.navigate(['/medico/atencion-sin-cita']);
  }

  // ── Formateo / helpers de presentación ───────────────────────────

  /**
   * Formatea una fecha ISO a texto legible en español ("jueves, 10 de...").
   *
   * @param dateStr - Fecha en formato ISO (`yyyy-MM-dd`).
   * @returns Fecha formateada en `es-CO`.
   */
  formatDate(dateStr: string): string {
    const date = parseLocalDateString(dateStr);
    return new Intl.DateTimeFormat('es-CO', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }

  /**
   * Clases de color (fondo/texto/borde) asociadas a un estado de cita.
   *
   * @param state - Estado de la cita.
   * @returns Clases Tailwind correspondientes, o gris por defecto si no coincide.
   */
  statusColor(state: string): string {
    const map: Record<string, string> = {
      AGENDADA: 'bg-green-100 text-green-800 border-green-300',
      CANCELADA: 'bg-gray-100 text-gray-800 border-gray-300',
      NO_ASISTIO: 'bg-orange-100 text-orange-800 border-orange-300',
      ATENDIDA: 'bg-blue-100 text-blue-800 border-blue-300',
    };
    return map[state] ?? 'bg-gray-100 text-gray-800 border-gray-300';
  }

  /**
   * Etiqueta legible en español para un estado de cita.
   *
   * @param state - Estado de la cita.
   * @returns Etiqueta correspondiente, o el estado crudo si no coincide.
   */
  statusLabel(state: string): string {
    const map: Record<string, string> = {
      AGENDADA: 'Agendada',
      ATENDIDA: 'Atendida',
      CANCELADA: 'Cancelada',
      NO_ASISTIO: 'No asistió',
    };
    return map[state] ?? state;
  }

  /**
   * Formatea la lista de especialidades del doctor para mostrarla en el header.
   *
   * @param specialties - Lista cruda de especialidades (puede ser undefined).
   * @returns Especialidades formateadas y unidas por coma.
   */
  formattedSpecialties(specialties: string[] | undefined): string {
    return (specialties ?? [])
      .map((s) => this.formatoPipe.transform(s))
      .join(', ');
  }
}
