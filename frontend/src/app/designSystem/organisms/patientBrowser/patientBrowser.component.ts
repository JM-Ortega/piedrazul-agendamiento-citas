import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideTriangleAlert, LucideUserSearch } from '@lucide/angular';
import {
  catchError,
  distinctUntilChanged,
  map,
  Observable,
  of,
  Subscription,
  switchMap,
  tap,
  timer,
} from 'rxjs';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { AppError } from '../../../shared/models/interfaces/apiError.model';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { ToastComponent } from '../../molecules/toastMessage/toast.component';
import { PatientAppointmentsPanelComponent } from '../patientAppointmentsPanel/patientAppointmentsPanel.component';
import { PatientInfoCardComponent } from '../patientInfoCard/patientInfoCard.component';
import { PatientQuickSearchComponent } from '../patientQuickSearch/patientQuickSearch.component';

/** Query param que guarda el paciente seleccionado (sobrevive a recargas). */
const PATIENT_QUERY_PARAM = 'paciente';
const TOAST_DURATION_MS = 3500;

/**
 * Buscador de pacientes con su detalle: información editable e historial de
 * citas. El paciente seleccionado vive en la URL (`?paciente=<id>`).
 *
 * El título se proyecta con el atributo `heading`, y un `<ng-template
 * #sideColumn>` opcional agrega una columna a la derecha de las citas.
 */
@Component({
  selector: 'app-patient-browser',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    LucideTriangleAlert,
    LucideUserSearch,
    ToastComponent,
    PatientQuickSearchComponent,
    PatientInfoCardComponent,
    PatientAppointmentsPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './patientBrowser.component.html',
  styleUrl: './patientBrowser.component.css',
})
export class PatientBrowserComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private doctorService = inject(DoctorService);
  private destroyRef = inject(DestroyRef);

  /** Si es `true`, los datos del paciente aparecen ya desplegados. */
  infoExpanded = input(false);

  /** Emite el paciente cargado, o `null` cuando deja de haber uno. */
  patientChanged = output<Patient | null>();

  readonly sideColumn = contentChild<TemplateRef<unknown>>('sideColumn');
  private readonly infoCard = viewChild(PatientInfoCardComponent);

  readonly patient = signal<Patient | null>(null);
  readonly isLoading = signal(false);
  readonly error = signal('');

  /** True mientras la tarjeta del paciente está en modo edición. */
  readonly isEditing = computed(
    () => this.infoCard()?.isEditingPatient() ?? false
  );

  readonly toastMessage = signal('');
  private toastTimer?: Subscription;

  /**
   * Escucha el paciente indicado en la URL y lo carga cada vez que cambia.
   */
  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get(PATIENT_QUERY_PARAM)),
        distinctUntilChanged(),
        tap((patientId) => this.resetSelection(!!patientId)),
        switchMap((patientId) =>
          patientId ? this.loadPatient(patientId) : of(null)
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((patient) => {
        this.isLoading.set(false);
        this.patient.set(patient);
        if (patient) this.patientChanged.emit(patient);
      });
  }

  /**
   * Selecciona un paciente guardando su id en la URL.
   *
   * @param patient paciente elegido en el buscador
   */
  onPatientSelected(patient: PatientQuickResult): void {
    this.setPatientParam(patient.id);
  }

  /**
   * Quita el paciente seleccionado. No hace nada mientras se esté editando.
   */
  onClearPatient(): void {
    if (this.isEditing()) return;
    this.setPatientParam(null);
  }

  /**
   * Muestra los datos recién guardados y lo confirma con un mensaje temporal.
   *
   * @param updated paciente con los datos actualizados
   */
  onPatientSaved(updated: Patient): void {
    this.patient.set(updated);
    this.toastMessage.set('Datos del paciente actualizados correctamente.');
    this.toastTimer?.unsubscribe();
    this.toastTimer = timer(TOAST_DURATION_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.toastMessage.set(''));
  }

  /**
   * Consulta los datos de un paciente. Si falla, guarda el mensaje de error.
   *
   * @param patientId id del paciente a consultar
   * @returns Observable con el paciente, o `null` si la consulta falla
   */
  private loadPatient(patientId: string): Observable<Patient | null> {
    return this.doctorService.getPatientById(patientId).pipe(
      catchError((err: AppError) => {
        this.error.set(err.message);
        return of(null);
      })
    );
  }

  /**
   * Limpia el paciente anterior y avisa que ya no hay uno seleccionado.
   *
   * @param willLoad `true` si a continuación se cargará otro paciente
   */
  private resetSelection(willLoad: boolean): void {
    this.patient.set(null);
    this.error.set('');
    this.isLoading.set(willLoad);
    this.patientChanged.emit(null);
  }

  /**
   * Actualiza en la URL el paciente seleccionado.
   *
   * @param patientId id del paciente, o `null` para quitarlo
   */
  private setPatientParam(patientId: string | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PATIENT_QUERY_PARAM]: patientId },
    });
  }
}
