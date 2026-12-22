import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatItemComponent } from './statItem.component';

/** Pruebas de la cifra con etiqueta y explicación. */
describe('StatItemComponent', () => {
  let fixture: ComponentFixture<StatItemComponent>;

  const el = (): HTMLElement => fixture.nativeElement;
  const button = () => el().querySelector('button')!;

  beforeEach(() => {
    fixture = TestBed.createComponent(StatItemComponent);
    fixture.componentRef.setInput('label', 'Total');
    fixture.componentRef.setInput('value', 12);
    fixture.componentRef.setInput('hint', 'Todas las citas de hoy');
    fixture.componentRef.setInput('animateOnInit', false);
    fixture.detectChanges();
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('muestra la etiqueta con su cifra y la describe para lectores de pantalla', () => {
    expect(button().textContent).toContain('Total');
    expect(button().textContent).toContain('12');

    const hintId = button().getAttribute('aria-describedby')!;
    expect(el().querySelector(`#${hintId}`)!.textContent).toBe(
      'Todas las citas de hoy'
    );
  });

  it('al tocarla muestra la explicación en un tooltip', () => {
    button().click();
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
      'Todas las citas de hoy'
    );
  });
});
