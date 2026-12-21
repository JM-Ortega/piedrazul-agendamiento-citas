import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AnimatedCounterComponent } from '../../atoms/animatedCounter/animatedCounter.component';
import { TooltipDirective } from '../../atoms/tooltip/tooltip.directive';

let nextId = 0;

/**
 * Cifra con su etiqueta y una explicación en tooltip, accesible con ratón,
 * teclado y toque. Se muestra como fila (`row`) o como mosaico (`tile`).
 */
@Component({
  selector: 'app-stat-item',
  standalone: true,
  imports: [AnimatedCounterComponent, TooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './statItem.component.html',
})
export class StatItemComponent {
  label = input.required<string>();
  value = input.required<number>();
  /** Explicación de la cifra. */
  hint = input.required<string>();
  /** Clase de fondo del punto de color que acompaña la etiqueta. */
  dotClass = input('bg-[#215c98]');
  layout = input<'row' | 'tile'>('row');
  /** Si es `false`, la cifra inicial se muestra sin contar desde 0. */
  animateOnInit = input(true);

  protected readonly hintId = `stat-item-hint-${nextId++}`;
}
