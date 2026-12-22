import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnimatedCounterComponent } from './animatedCounter.component';

/** Pruebas del número animado: conteo, cambios y movimiento reducido. */
describe('AnimatedCounterComponent', () => {
  let fixture: ComponentFixture<AnimatedCounterComponent>;

  const visible = () =>
    Number(
      fixture.nativeElement.querySelector('[aria-hidden="true"]').textContent
    );
  const announced = () =>
    fixture.nativeElement.querySelector('.sr-only').textContent.trim();
  const advance = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  const create = (value: number, animateOnInit = true) => {
    fixture = TestBed.createComponent(AnimatedCounterComponent);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('animateOnInit', animateOnInit);
    fixture.detectChanges();
  };

  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sube de 0 al valor, y el lector de pantalla solo recibe el valor final', () => {
    create(100);
    expect(visible()).toBe(0);
    expect(announced()).toBe('100');

    advance(300);
    expect(visible()).toBeGreaterThan(50); // ease-out: más de la mitad
    expect(visible()).toBeLessThan(100);

    advance(400);
    expect(visible()).toBe(100);
  });

  it('al cambiar parte del valor anterior, no de 0', () => {
    create(100, false);
    expect(visible()).toBe(100);

    fixture.componentRef.setInput('value', 50);
    fixture.detectChanges();
    advance(100);
    expect(visible()).toBeLessThan(100);
    expect(visible()).toBeGreaterThan(50);

    advance(600);
    expect(visible()).toBe(50);
  });

  it('con movimiento reducido muestra el valor final de inmediato', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    create(12);
    fixture.detectChanges();
    expect(visible()).toBe(12);
  });

  it('al destruirse cancela la animación en curso', () => {
    create(100);
    advance(100);
    fixture.destroy();

    const nextFrame = vi.spyOn(window, 'requestAnimationFrame');
    vi.advanceTimersByTime(600);
    expect(nextFrame).not.toHaveBeenCalled();
  });
});
