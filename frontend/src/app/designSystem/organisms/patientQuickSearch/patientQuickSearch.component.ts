import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  LucideArrowRight,
  LucideFileText,
  LucideUser,
  LucideX,
} from '@lucide/angular';
import { Subscription } from 'rxjs';
import { SchedulerService } from '../../../core/services/scheduler.service';
import { PaginatedState } from '../../../shared/helpers/paginatedState';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { PaginationComponent } from '../../molecules/pagination/pagination.component';
import { SearchInputComponent } from '../../molecules/searchInput/searchInput.component';

@Component({
  selector: 'app-patient-quick-search',
  standalone: true,
  imports: [
    SearchInputComponent,
    LucideUser,
    LucideX,
    LucideArrowRight,
    LucideFileText,
    PaginationComponent,
  ],
  templateUrl: './patientQuickSearch.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientQuickSearchComponent {
  private schedulerService = inject(SchedulerService);

  selectedPatient = input<PatientQuickResult | null>(null);
  /** Texto de la acción en cada resultado del desplegable. */
  ctaLabel = input('Ver citas');
  /** Etiqueta accesible del botón que quita el paciente seleccionado. */
  clearLabel = input('Quitar filtro de paciente');
  /** Bloquea quitar el paciente seleccionado (p. ej. mientras se edita). */
  disabled = input(false);

  patientSelected = output<PatientQuickResult>();
  cleared = output<void>();
  loading = signal(false);
  /** La última búsqueda falló (distinto de no encontrar pacientes). */
  searchFailed = signal(false);
  showDropdown = false;

  private readonly searchState = new PaginatedState<PatientQuickResult>();
  readonly results = this.searchState.content;
  readonly pagination = this.searchState.pagination;
  private currentTerm = '';
  /** Búsqueda en curso (se cancela si llega otra). */
  private searchRequest: Subscription | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.searchRequest?.unsubscribe());
  }

  /** Busca al dejar de escribir; si el texto queda vacío, cierra la lista. */
  onSearchChange(term: string): void {
    if (!term) {
      this.reset();
      return;
    }
    // Ya se buscó con Enter: no se repite la consulta.
    if (term !== this.currentTerm) this.onSearchNow(term);
  }

  /** Busca de inmediato (Enter), sin esperar a que se deje de escribir. */
  onSearchNow(term: string): void {
    if (!term) return;
    this.currentTerm = term;
    this.showDropdown = true;
    this.loadPage(0);
  }

  onPageChange(page: number): void {
    this.loadPage(page);
  }

  private loadPage(page: number): void {
    this.searchRequest?.unsubscribe();
    this.loading.set(true);
    this.searchFailed.set(false);
    this.searchRequest = this.schedulerService
      .searchPatients(this.currentTerm, page, 7)
      .subscribe({
        next: (res) => {
          this.searchState.set(res);
          this.loading.set(false);
        },
        error: () => {
          this.searchState.clear();
          this.searchFailed.set(true);
          this.loading.set(false);
        },
      });
  }

  /** Cancela la búsqueda en curso y vuelve al estado inicial. */
  private reset(): void {
    this.searchRequest?.unsubscribe();
    this.currentTerm = '';
    this.showDropdown = false;
    this.loading.set(false);
    this.searchFailed.set(false);
    this.searchState.clear();
  }

  select(patient: PatientQuickResult): void {
    this.reset();
    this.patientSelected.emit(patient);
  }

  clear(): void {
    if (this.disabled()) return;
    this.cleared.emit();
  }
}
