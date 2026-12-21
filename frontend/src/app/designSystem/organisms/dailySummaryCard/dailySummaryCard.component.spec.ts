import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DoctorDailySummary } from '../../../shared/models/dtos/doctorDailySummary.dto';
import { StatItemComponent } from '../../molecules/statItem/statItem.component';
import { DailySummaryCardComponent } from './dailySummaryCard.component';

const SUMMARY: DoctorDailySummary = {
  date: '2026-12-20',
  attended: 3,
  pending: 8,
  total: 12,
};

/** Pruebas de la tarjeta «Resumen del día» en cada uno de sus estados. */
describe('DailySummaryCardComponent', () => {
  let fixture: ComponentFixture<DailySummaryCardComponent>;
  let retries: number;

  const el = (): HTMLElement => fixture.nativeElement;
  const skeleton = () => el().querySelector('[data-testid="summary-skeleton"]');
  const alert = () => el().querySelector('[role="alert"]');
  const announced = () =>
    el().querySelector('[aria-live="polite"]')!.textContent!.trim();
  const stats = () =>
    fixture.debugElement
      .queryAll(By.directive(StatItemComponent))
      .map((d) => d.componentInstance as StatItemComponent);
  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(DailySummaryCardComponent);
    retries = 0;
    fixture.componentInstance.retry.subscribe(() => retries++);
  });

  it('en la primera carga muestra el esqueleto', () => {
    render({ summary: null, loading: true });
    expect(skeleton()).not.toBeNull();
    expect(announced()).toBe('Cargando el resumen del día');
  });

  it('muestra las cifras, las anuncia y explica el total', () => {
    render({ summary: SUMMARY });

    expect(stats().map((s) => [s.label(), s.value()])).toEqual([
      ['Atendidas', 3],
      ['Por atender', 8],
      ['Total', 12],
    ]);
    expect(announced()).toBe('3 atendidas, 8 por atender, 12 en total');
    expect(stats()[2].hint()).toContain('incluidas las canceladas');
    expect(stats()[2].hint()).toContain('no asistió (1)');
    expect(skeleton()).toBeNull();
  });

  it('al refrescar conserva las cifras anteriores atenuadas', () => {
    render({ summary: SUMMARY, loading: true });

    const content = el().querySelector('[aria-busy="true"]')!;
    expect(content.classList).toContain('opacity-70');
    expect(stats().length).toBe(3);
    expect(skeleton()).toBeNull();

    render({
      summary: { ...SUMMARY, attended: 4, pending: 7 },
      loading: false,
    });
    expect(el().querySelector('.opacity-70')).toBeNull();
    expect(announced()).toBe('4 atendidas, 7 por atender, 12 en total');
  });

  it('sin citas lo indica en lugar de mostrar ceros', () => {
    render({ summary: { ...SUMMARY, attended: 0, pending: 0, total: 0 } });
    expect(el().textContent).toContain('Hoy no tienes citas agendadas');
    expect(stats()).toEqual([]);
  });

  it('si falla muestra el error y permite reintentar', () => {
    render({ summary: null, error: true });
    expect(alert()!.textContent).toContain('No se pudo cargar el resumen');

    alert()!.querySelector('button')!.click();
    expect(retries).toBe(1);
  });

  it('incrustada usa mosaicos y barra, sin marco ni título propios', () => {
    render({ summary: SUMMARY, embedded: true });
    expect(el().querySelector('h2')).toBeNull();
    expect(stats().every((s) => s.layout() === 'tile')).toBe(true);
    expect(el().querySelector('[role="progressbar"] svg')).toBeNull();
  });
});
