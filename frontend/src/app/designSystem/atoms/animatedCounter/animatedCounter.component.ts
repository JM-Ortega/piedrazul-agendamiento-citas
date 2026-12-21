import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

const DURATION_MS = 600;

/**
 * Número que avanza suavemente hasta su valor: desde 0 al aparecer y desde el
 * valor anterior en cada cambio. Con `prefers-reduced-motion` muestra
 * directamente el valor final. Los lectores de pantalla solo leen el valor
 * final, nunca los intermedios.
 */
@Component({
  selector: 'app-animated-counter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tabular-nums' },
  templateUrl: './animatedCounter.component.html',
})
export class AnimatedCounterComponent {
  value = input.required<number>();
  /** Si es `false`, el primer valor se muestra sin contar desde 0. */
  animateOnInit = input(true);

  /** Número visible en cada cuadro de la animación. */
  protected readonly displayed = signal(0);

  private frame = 0;
  private isFirstValue = true;

  constructor() {
    effect(() => {
      const target = this.value();
      untracked(() => this.goTo(target));
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private goTo(target: number): void {
    cancelAnimationFrame(this.frame);
    const skipAnimation = this.isFirstValue && !this.animateOnInit();
    this.isFirstValue = false;

    const from = this.displayed();
    if (from === target || skipAnimation || this.prefersReducedMotion()) {
      this.displayed.set(target);
      return;
    }

    const startTime = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(Math.max(now - startTime, 0) / DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out
      this.displayed.set(Math.round(from + (target - from) * eased));
      if (progress < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private prefersReducedMotion(): boolean {
    return (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    );
  }
}
