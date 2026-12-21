import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TooltipDirective } from './tooltip.directive';

@Component({
  standalone: true,
  imports: [TooltipDirective],
  template: `
    <button id="normal" appTooltip="Ayuda">A</button>
    <button id="toque" appTooltip="Detalle" [appTooltipOnClick]="true">
      B
    </button>
  `,
})
class HostComponent {}

/** Pruebas del tooltip con ratón, teclado y toque. */
describe('TooltipDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  const button = (id: string) =>
    fixture.nativeElement.querySelector(`#${id}`) as HTMLButtonElement;
  const tooltip = () => document.querySelector('[role="tooltip"]');
  /** Simula el foco: `:focus-visible` solo se cumple si llegó por teclado. */
  const focus = (el: HTMLElement, byKeyboard: boolean) => {
    vi.spyOn(el, 'matches').mockReturnValue(byKeyboard);
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(300);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('aparece al pasar el ratón y se oculta al salir o al hacer clic', () => {
    button('normal').dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(300);
    expect(tooltip()?.textContent).toBe('Ayuda');

    button('normal').click();
    expect(tooltip()).toBeNull();
  });

  it('aparece con el foco del teclado y se cierra con Escape o al perderlo', () => {
    focus(button('normal'), true);
    expect(tooltip()).not.toBeNull();
    button('normal').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape' })
    );
    expect(tooltip()).toBeNull();

    focus(button('normal'), true);
    button('normal').dispatchEvent(new FocusEvent('focusout'));
    expect(tooltip()).toBeNull();
  });

  it('el foco que llega por un clic no lo abre', () => {
    focus(button('normal'), false);
    expect(tooltip()).toBeNull();
  });

  it('con appTooltipOnClick un toque lo muestra', () => {
    button('toque').click();
    expect(tooltip()?.textContent).toBe('Detalle');
  });
});
