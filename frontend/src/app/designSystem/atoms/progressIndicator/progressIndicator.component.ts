import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

/**
 * Indicador de avance (`value` de `max`) en forma de anillo o de barra. El
 * contenido proyectado se muestra en el centro del anillo.
 */
@Component({
  selector: 'app-progress-indicator',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './progressIndicator.component.html',
  styleUrl: './progressIndicator.component.css',
})
export class ProgressIndicatorComponent {
  value = input.required<number>();
  max = input.required<number>();
  /** Qué mide el indicador, para lectores de pantalla. */
  label = input.required<string>();
  shape = input<'ring' | 'bar'>('bar');

  /** Avance entre 0 y 100; 0 si no hay nada que medir. */
  protected readonly percent = computed(() => {
    const max = this.max();
    if (max <= 0) return 0;
    return Math.min(Math.max((this.value() / max) * 100, 0), 100);
  });
}
