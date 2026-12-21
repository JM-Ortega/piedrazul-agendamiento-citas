import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { LucideCalendarX, LucideTriangleAlert } from '@lucide/angular';
import { DoctorDailySummary } from '../../../shared/models/dtos/doctorDailySummary.dto';
import { AnimatedCounterComponent } from '../../atoms/animatedCounter/animatedCounter.component';
import { ButtonComponent } from '../../atoms/button/button.component';
import { ProgressIndicatorComponent } from '../../atoms/progressIndicator/progressIndicator.component';
import { StatItemComponent } from '../../molecules/statItem/statItem.component';

/**
 * Tarjeta «Resumen del día»: citas atendidas, por atender y total.
 *
 * Es presentacional: recibe el resumen y el estado de la consulta, y emite
 * `retry` cuando el usuario pide reintentar. Mientras se refresca conserva las
 * cifras anteriores atenuadas; el esqueleto solo aparece si aún no hay datos.
 */
@Component({
  selector: 'app-daily-summary-card',
  standalone: true,
  imports: [
    LucideCalendarX,
    LucideTriangleAlert,
    AnimatedCounterComponent,
    ButtonComponent,
    ProgressIndicatorComponent,
    StatItemComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './dailySummaryCard.component.html',
})
export class DailySummaryCardComponent {
  // ── Inputs / Outputs ──────────────────────────────────────────────────────
  /** Resumen a mostrar; `null` si todavía no se ha recibido ninguno. */
  summary = input.required<DoctorDailySummary | null>();
  loading = input(false);
  error = input(false);
  /** Si es `true`, se muestra compacta y sin marco, al pie de otra tarjeta. */
  embedded = input(false);
  /** El usuario pidió volver a consultar el resumen tras un error. */
  retry = output<void>();

  readonly skeletonItems = [1, 2, 3];
  readonly emptyMessage = 'Hoy no tienes citas agendadas';

  // ── Computed ──────────────────────────────────────────────────────────────
  protected readonly view = computed<'error' | 'loading' | 'empty' | 'data'>(
    () => {
      if (this.error() && !this.loading()) return 'error';
      const summary = this.summary();
      if (!summary) return 'loading';
      return summary.total === 0 ? 'empty' : 'data';
    }
  );

  protected readonly stats = computed(() => {
    const summary = this.summary();
    if (!summary) return [];
    return [
      {
        label: 'Atendidas',
        value: summary.attended,
        hint: 'Citas de hoy que ya atendiste',
        dotClass: 'bg-[#215c98]',
      },
      {
        label: 'Por atender',
        value: summary.pending,
        hint: 'Citas de hoy agendadas y aún sin atender',
        dotClass: 'bg-[#4e92d9]',
      },
      {
        label: 'Total',
        value: summary.total,
        hint: this.totalHint(summary),
        dotClass: 'bg-[#a7c9ec]',
      },
    ];
  });

  /** Texto para lectores de pantalla; el error se anuncia con su propia alerta. */
  protected readonly announcement = computed(() => {
    const summary = this.summary();
    switch (this.view()) {
      case 'error':
        return '';
      case 'loading':
        return 'Cargando el resumen del día';
      case 'empty':
        return this.emptyMessage;
      case 'data':
        return `${summary!.attended} atendidas, ${summary!.pending} por atender, ${summary!.total} en total`;
    }
  });

  /** Explica por qué el total puede superar a atendidas + por atender. */
  private totalHint({ attended, pending, total }: DoctorDailySummary): string {
    const others = Math.max(total - attended - pending, 0);
    return (
      'Todas las citas de hoy, incluidas las canceladas\n' +
      'y aquellas a las que el paciente no asistió' +
      (others > 0 ? ` (${others})` : '')
    );
  }
}
