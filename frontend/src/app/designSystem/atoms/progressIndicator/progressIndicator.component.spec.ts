import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProgressIndicatorComponent } from './progressIndicator.component';

/** Pruebas del indicador de avance en anillo o barra. */
describe('ProgressIndicatorComponent', () => {
  let fixture: ComponentFixture<ProgressIndicatorComponent>;

  const bar = () =>
    fixture.nativeElement.querySelector('[role="progressbar"]') as HTMLElement;
  const progress = () => bar().style.getPropertyValue('--progress');
  const render = (value: number, max: number, shape: 'ring' | 'bar') => {
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('max', max);
    fixture.componentRef.setInput('label', 'Citas atendidas hoy');
    fixture.componentRef.setInput('shape', shape);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(ProgressIndicatorComponent);
  });

  it('expone el avance a los lectores de pantalla y lo dibuja en la forma pedida', () => {
    render(3, 12, 'ring');
    expect(bar().getAttribute('aria-label')).toBe('Citas atendidas hoy');
    expect(bar().getAttribute('aria-valuetext')).toBe('3 de 12');
    expect(progress()).toBe('25');
    expect(bar().querySelector('svg')).not.toBeNull();

    render(6, 12, 'bar');
    expect(progress()).toBe('50');
    expect(bar().querySelector('svg')).toBeNull();
  });

  it('no se sale de 0–100 ni divide entre cero', () => {
    render(0, 0, 'bar');
    expect(progress()).toBe('0');
    render(5, 3, 'bar');
    expect(progress()).toBe('100');
  });
});
