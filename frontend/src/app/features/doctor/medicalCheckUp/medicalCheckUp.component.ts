import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideArrowLeft,
  LucideClipboardPen,
  LucideSave,
  LucideTriangleAlert,
} from '@lucide/angular';
import { CanComponentDeactivate } from '../../../core/guards/canDeactivate.guard';
import { SaveAttemptRunner } from '../../../core/save/saveAttempt';
import { AuthRecoveryService } from '../../../core/services/authRecovery.service';
import { DoctorService } from '../../../core/services/doctor.service';
import { ButtonComponent } from '../../../designSystem/atoms/button/button.component';
import {
  ToastComponent,
  ToastType,
} from '../../../designSystem/molecules/toastMessage/toast.component';
import { ConfirmModalComponent } from '../../../designSystem/organisms/confirmModal/confirmModal.component';
import { MedicalRecord } from '../../../shared/models/dtos/medicalRecord.dto';
import { UnscheduledAttention } from '../../../shared/models/dtos/unscheduledAttention.dto';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { ClinicalHistoryListComponent } from '../components/clinicalHistoryList/clinicalHistoryList.component';
import { PatientInfoCardComponent } from '../../../designSystem/organisms/patientInfoCard/patientInfoCard.component';

type MedicalHistoryContext = 'scheduled' | 'unscheduled';

/**
 * Cómo conciliar un guardado de resultado desconocido, según el flujo. No afirma que
 * se guardó ni que no: indica dónde mirar el estado real. Cada texto se apoya en una
 * ruta que existe en la aplicación («Mis citas» = agenda del día del médico, con
 * «Ver y editar» en las citas atendidas, de cualquier origen).
 */
const RECONCILIATION_GUIDANCE = {
  scheduled:
    'Al salir, revise en «Mis citas» el estado real de la cita: si figura como Atendida, la atención quedó registrada (con «Ver y editar» puede comprobar la observación); si sigue Agendada, no se registró.',
  edit: 'Esta cita ya figura como Atendida, así que su estado no sirve para comprobarlo. Al salir, abra «Ver y editar» en «Mis citas» y compare la observación guardada con la que escribió; si no coincide, corríjala desde allí.',
  unscheduled:
    'No registre esta atención de nuevo sin comprobarlo antes: se crearía una atención duplicada. Al salir, busque en «Mis citas» de hoy una atención sin cita de este paciente: si aparece, ya está registrada (con «Ver y editar» puede comprobar la observación); si no aparece, no se registró.',
} as const;

@Component({
  selector: 'app-doctor-medical-history',
  templateUrl: './medicalCheckUp.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SaveAttemptRunner],
  imports: [
    LucideTriangleAlert,
    LucideClipboardPen,
    LucideSave,
    ButtonComponent,
    ConfirmModalComponent,
    LucideArrowLeft,
    ToastComponent,
    PatientInfoCardComponent,
    ClinicalHistoryListComponent,
  ],
})
export class DoctorMedicalHistoryComponent
  implements OnInit, OnDestroy, CanComponentDeactivate
{
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly doctorService = inject(DoctorService);
  /** Ciclo de vida del guardado (una instancia por formulario). */
  readonly runner = inject(SaveAttemptRunner);
  readonly authRecovery = inject(AuthRecoveryService);

  // ── Constantes ────────────────────────────────────────────────────────────
  /** Longitud máxima permitida para la observación de la historia clínica. */
  readonly OBSERVATION_MAX_LENGTH = 700;
  /** Texto que el backend guarda cuando la atención se registra sin observación. */
  private readonly DEFAULT_OBSERVATION = 'Sin observación';
  private readonly UNSCHEDULED_CONTEXT_KEY =
    'doctor-unscheduled-attention-context';

  // ── Estado: contexto (cita programada vs. atención no programada) ──────────
  private readonly context = signal<MedicalHistoryContext>('scheduled');
  readonly isScheduledContext = computed(() => this.context() === 'scheduled');
  private readonly unscheduledSpecialty = signal<string>('');
  private readonly idAppointment = signal<string>('');

  /** True si se navegó en modo edición (?modo=editar) sobre una cita ya atendida. */
  private readonly editModeRequested = signal(false);
  readonly isEditMode = computed(
    () => this.isScheduledContext() && this.editModeRequested()
  );

  // ── Estado: paciente ─────────────────────────────────────────────────────
  readonly patient = signal<Patient | undefined>(undefined);
  readonly isLoadingPatient = signal(true);

  // ── Estado: edición de paciente ──────────────────────────────────────────
  /** Toast de éxito exclusivo del flujo de edición de paciente. */
  readonly toastMessage = signal('');
  readonly toastType = signal<ToastType | null>(null);
  private toastTimeout: ReturnType<typeof setTimeout> | null = null;

  // ── Estado: historial clínico ────────────────────────────────────────────
  readonly records = this.doctorService.medicalRecordsState.content;
  readonly medicalRecordsPagination =
    this.doctorService.medicalRecordsState.pagination;
  readonly isLoadingRecords = this.doctorService.isLoadingRecords;

  /** ID del registro clínico que se está editando (se oculta del historial). */
  readonly editingRecordId = signal<string | null>(null);
  private readonly editObservationInitialized = signal(false);

  /** Historial visible: excluye el registro que se está editando actualmente. */
  readonly visibleRecords = computed(() =>
    this.records().filter((r) => r.idClinicalHistory !== this.editingRecordId())
  );

  // ── Estado: observación / guardado de la atención ───────────────────────
  readonly newObservation = signal('');
  /**
   * Texto con el que se abrió el formulario (vacío al registrar; el cargado al
   * editar). Lo que difiere de él es entrada del operador aún sin guardar.
   */
  private readonly observationBaseline = signal('');
  readonly remainingObservationChars = computed(
    () => this.OBSERVATION_MAX_LENGTH - this.newObservation().length
  );
  /** Avisos locales previos al envío (faltan datos); no corresponden a un intento. */
  readonly saveError = signal('');
  /** Hay un intento de guardado preparándose o en vuelo. */
  readonly isSaving = this.runner.busy;
  /** El guardado quedó confirmado: es terminal, no se vuelve a habilitar. */
  readonly isSaved = this.runner.saved;
  /**
   * Hay trabajo del operador que un 401 ajeno no debe destruir: texto sin guardar
   * o un guardado en curso / sin resultado. Un formulario vacío y sin guardado en
   * curso NO se protege (conserva el comportamiento histórico del 401).
   */
  private readonly hasUnsavedInput = computed(
    () =>
      !this.runner.saved() &&
      (this.runner.busy() ||
        this.runner.hasUnknownOutcome() ||
        this.newObservation().trim() !== this.observationBaseline().trim())
  );

  /**
   * Fallo a mostrar: un fallo que solo se resuelve con la sesión deja de mostrarse
   * cuando la sesión se recuperó de verdad.
   */
  readonly visibleFailure = computed(() => {
    const failure = this.runner.failure();
    return failure?.needsLogin && this.authRecovery.usable() ? null : failure;
  });
  /** Se puede guardar ahora: política del ejecutor y sesión utilizable. */
  readonly canSubmit = computed(
    () => this.runner.canSave() && this.authRecovery.usable()
  );
  /** Cómo comprobar el estado real tras un guardado de resultado desconocido. */
  readonly reconciliationGuidance = computed(() =>
    this.isEditMode()
      ? RECONCILIATION_GUIDANCE.edit
      : this.isScheduledContext()
        ? RECONCILIATION_GUIDANCE.scheduled
        : RECONCILIATION_GUIDANCE.unscheduled
  );

  private releaseInputProtection: (() => void) | null = null;

  // ── Estado: salida de la ruta (CanDeactivate) ────────────────────────────
  readonly showExitConfirmModal = signal(false);
  private exitResolver: ((value: boolean) => void) | null = null;

  constructor() {
    // Mientras haya trabajo sin guardar, un 401 ajeno no redirige al login y
    // destruye el texto: se avisa en pantalla (ver AuthRecoveryService).
    effect(() => {
      const protect = this.hasUnsavedInput();
      untracked(() => {
        if (protect && !this.releaseInputProtection) {
          this.releaseInputProtection = this.authRecovery.protectInput();
        } else if (!protect && this.releaseInputProtection) {
          this.releaseInputProtection();
          this.releaseInputProtection = null;
        }
      });
    });

    effect(
      () => {
        const records = this.records();
        if (
          this.isEditMode() &&
          !this.editObservationInitialized() &&
          records.length > 0
        ) {
          const appointmentRecord = this.findAppointmentRecord(records);
          if (!appointmentRecord) return;

          this.editingRecordId.set(appointmentRecord.idClinicalHistory);
          const initial = this.editableObservation(
            appointmentRecord.description
          );
          this.observationBaseline.set(initial);
          this.newObservation.set(initial);
          this.editObservationInitialized.set(true);
        }
      },
      { allowSignalWrites: true }
    );
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnDestroy(): void {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.releaseInputProtection?.();
    this.releaseInputProtection = null;
  }

  ngOnInit(): void {
    this.editModeRequested.set(
      this.route.snapshot.queryParamMap.get('modo') === 'editar'
    );

    this.doctorService.resetMedicalRecords();

    const idAppointment = this.route.snapshot.paramMap.get('idAppointment');
    if (idAppointment) {
      this.context.set('scheduled');
      this.idAppointment.set(idAppointment);
      this.loadPatientByAppointment(idAppointment);
      return;
    }

    this.context.set('unscheduled');
    const navigationState = (history.state ?? {}) as {
      documentNumber?: string;
      specialty?: string;
    };

    let documentNumber = navigationState.documentNumber;
    let specialty = navigationState.specialty;

    if (documentNumber) {
      this.persistUnscheduledContext(documentNumber, specialty ?? '');
    } else {
      const cached = this.readUnscheduledContext();
      documentNumber = cached?.documentNumber;
      specialty = cached?.specialty;
    }

    this.unscheduledSpecialty.set(specialty ?? '');

    if (!documentNumber) {
      this.isLoadingPatient.set(false);
      return;
    }
    this.loadPatientByDocument(documentNumber);
  }

  // ── Contexto no programado (persistencia en sessionStorage) ──────────────
  private persistUnscheduledContext(
    documentNumber: string,
    specialty: string
  ): void {
    sessionStorage.setItem(
      this.UNSCHEDULED_CONTEXT_KEY,
      JSON.stringify({ documentNumber, specialty })
    );
  }

  private readUnscheduledContext(): {
    documentNumber?: string;
    specialty?: string;
  } | null {
    const raw = sessionStorage.getItem(this.UNSCHEDULED_CONTEXT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private clearUnscheduledContext(): void {
    sessionStorage.removeItem(this.UNSCHEDULED_CONTEXT_KEY);
  }

  // ── Carga de datos del paciente ───────────────────────────────────────────
  private loadPatientByAppointment(idAppointment: string): void {
    this.doctorService.getPatientByAppointment(idAppointment).subscribe({
      next: (patient) => {
        this.patient.set(patient);
        this.isLoadingPatient.set(false);
        this.doctorService.loadMedicalRecordsByPatient(patient.id);
      },
      error: () => this.isLoadingPatient.set(false),
    });
  }

  private loadPatientByDocument(documentNumber: string): void {
    this.doctorService.getPatientByDocument(documentNumber).subscribe({
      next: (patient) => {
        this.patient.set(patient ?? undefined);
        this.isLoadingPatient.set(false);
        if (patient) this.doctorService.loadMedicalRecordsByPatient(patient.id);
      },
      error: () => this.isLoadingPatient.set(false),
    });
  }

  // ── Historial clínico ─────────────────────────────────────────────────────
  /** Cambia de página el historial clínico del paciente actual. */
  onMedicalRecordsPageChange(page: number): void {
    const patientId = this.patient()?.id;
    if (patientId) {
      this.doctorService.loadMedicalRecordsByPatient(patientId, page);
    }
  }

  /** Busca, en una página de registros, el control médico de la cita que se está editando. */
  private findAppointmentRecord(
    records: MedicalRecord[]
  ): MedicalRecord | undefined {
    return records.find((r) => r.appointmentId === this.idAppointment());
  }

  /** Deja el campo vacío si el control solo tiene el texto por defecto del backend. */
  private editableObservation(description: string): string {
    if (description === this.DEFAULT_OBSERVATION) return '';
    return description.slice(0, this.OBSERVATION_MAX_LENGTH);
  }

  // ── Observación clínica ───────────────────────────────────────────────────
  /** Trunca la observación al límite permitido para evitar pegar texto largo. */
  onObservationChange(value: string): void {
    this.newObservation.set(value.slice(0, this.OBSERVATION_MAX_LENGTH));
  }

  private trimmedObservation(): string | null {
    return (
      this.newObservation().trim().slice(0, this.OBSERVATION_MAX_LENGTH) || null
    );
  }

  // ── Guardado de la atención ───────────────────────────────────────────────
  confirmAttendanceAndExit(): void {
    if (this.isEditMode()) {
      this.saveEditedObservation();
      return;
    }
    if (this.isScheduledContext()) {
      this.saveScheduledAttendance();
    } else {
      this.saveUnscheduledAttendance();
    }
  }

  /** Actualiza la observación de un control médico ya existente. */
  private saveEditedObservation(): void {
    const idCheckUp = this.editingRecordId();
    if (!idCheckUp) {
      this.saveError.set(
        'No se puede guardar: no hay un control médico de esta cita para editar.'
      );
      return;
    }

    const description = this.trimmedObservation();
    this.saveError.set('');
    this.runner.start({
      expectedStatuses: [200],
      send: (options) =>
        this.doctorService.updateCheckup(idCheckUp, description, options),
      onSaved: () => this.finishAndExit(),
    });
  }

  /** Marca la cita programada como atendida. */
  private saveScheduledAttendance(): void {
    const idCita = this.idAppointment();
    if (!idCita) {
      // No se alcanza por la navegación normal (la ruta siempre trae el id), pero un
      // estado inconsistente no debe fallar en silencio ni enviar nada.
      this.saveError.set(
        'No se puede guardar: no se identificó la cita de esta pantalla. Vuelva a «Mis citas» y abra la atención de nuevo.'
      );
      return;
    }

    const description = this.trimmedObservation();
    this.saveError.set('');
    this.runner.start({
      expectedStatuses: [200],
      send: (options) =>
        this.doctorService.updateAppointmentAsAttended(
          idCita,
          description,
          options
        ),
      onSaved: () => this.finishAndExit(),
    });
  }

  /** Registra la atención de un paciente sin cita previa. */
  private saveUnscheduledAttendance(): void {
    const p = this.patient();
    const specialty = this.unscheduledSpecialty();
    if (!p || !specialty) {
      this.saveError.set(
        !p
          ? 'No se puede guardar: no hay un paciente cargado.'
          : 'No se puede guardar: falta el tipo de atención. Vuelva a la atención sin cita y elíjalo.'
      );
      return;
    }

    const request: UnscheduledAttention = {
      documentType: p.identificationType,
      documentNumber: p.identification,
      firstName: p.firstName,
      lastName: p.lastName,
      phone: p.phone,
      gender: p.sex,
      birthDate: p.birthDate,
      email: p.email,
      guardianPhone: p.guardianPhone,
      specialty,
      medicalCheckup: this.trimmedObservation(),
    };

    this.saveError.set('');
    this.runner.start({
      expectedStatuses: [201],
      send: (options) =>
        this.doctorService.registerUnscheduledAttention(request, options),
      onSaved: () => this.finishAndExit(),
    });
  }

  /**
   * Guardado confirmado: el resultado de los datos es terminal. Limpia el estado
   * local y navega; un fallo o retraso de la navegación NO cambia el resultado.
   */
  private finishAndExit(): void {
    this.doctorService.resetMedicalRecords();
    if (!this.isScheduledContext()) {
      this.clearUnscheduledContext();
    }
    this.navigateToAppointments();
  }

  /**
   * Navega a «Mis citas». Solo navega: no envía ninguna mutación ni cambia el
   * resultado del guardado, sea cual sea el desenlace de la navegación.
   */
  navigateToAppointments(): void {
    this.router.navigate(['/medico']).catch(() => undefined);
  }

  // ── Edición de datos del paciente ───────────────────────────────────────
  /** Recibe el paciente ya actualizado por el backend y muestra el toast de éxito. */
  onPatientSaved(updated: Patient): void {
    this.patient.set(updated);
    this.showToast('Datos del paciente actualizados correctamente.', 'success');
  }

  /** Muestra el toast (solo usado por la edición de paciente) y lo oculta a los 3.5s. */
  private showToast(message: string, type: ToastType): void {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimeout = setTimeout(() => {
      this.toastMessage.set('');
      this.toastType.set(null);
    }, 3500);
  }

  // ── Salida de la ruta (CanDeactivate) ────────────────────────────────────
  /**
   * Invocado por `unsavedChangesGuard` al intentar salir de esta ruta,
   * sin importar si la salida es por navegación programática, un enlace,
   * o el botón "atrás" del navegador.
   */
  canDeactivate(): boolean | Promise<boolean> {
    // Un guardado confirmado es terminal: salir ya no pierde nada. El permiso se
    // deriva del estado del guardado, no de un indicador aparte.
    if (this.runner.saved()) return true;
    return new Promise<boolean>((resolve) => {
      this.exitResolver = resolve;
      this.showExitConfirmModal.set(true);
    });
  }

  /** El usuario confirma que desea salir: la cita queda sin atender. */
  confirmExit(): void {
    this.showExitConfirmModal.set(false);
    if (!this.isScheduledContext()) {
      this.clearUnscheduledContext();
    }
    this.exitResolver?.(true);
    this.exitResolver = null;
  }

  /** El usuario cancela: permanece en el formulario, sin alterar la navegación. */
  cancelExit(): void {
    this.showExitConfirmModal.set(false);
    this.exitResolver?.(false);
    this.exitResolver = null;
  }

  // ── Navegación ────────────────────────────────────────────────────────────
  /** Vuelve a las citas de hoy del doctor, respetando el guard de cambios sin guardar. */
  goBack(): void {
    this.router.navigate(['/medico']);
  }
}
