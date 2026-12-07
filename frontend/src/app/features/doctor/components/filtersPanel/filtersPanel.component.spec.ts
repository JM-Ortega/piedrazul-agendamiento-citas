import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FiltersPanelComponent } from './filtersPanel.component';
import {
  FiltersComponent,
  FilterValues,
} from '../../../../designSystem/organisms/filters/filters.component';
import { FilterFieldConfig } from '../../../../designSystem/molecules/filterField/filterField.model';

const FIELDS: FilterFieldConfig[] = [
  { id: 'date', type: 'date', label: 'Fecha' },
  {
    id: 'status',
    type: 'select',
    label: 'Estado',
    options: [{ value: 'ATENDIDA', label: 'Atendida' }],
  },
];

/** Pruebas del panel colapsable de filtros de las citas del médico. */
describe('FiltersPanelComponent', () => {
  let fixture: ComponentFixture<FiltersPanelComponent>;
  let component: FiltersPanelComponent;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const toggle = () => el().querySelector<HTMLButtonElement>('button')!;
  const render = (appliedValues: FilterValues) => {
    fixture.componentRef.setInput('fields', FIELDS);
    fixture.componentRef.setInput('appliedValues', appliedValues);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FiltersPanelComponent] });
    fixture = TestBed.createComponent(FiltersPanelComponent);
    component = fixture.componentInstance;
  });

  it('cuenta solo los filtros con valor, en singular o en plural', () => {
    render({ date: '', status: '' });
    expect(text()).not.toContain('activo');

    render({ date: '2026-11-02', status: '' });
    expect(text()).toContain('1 activo');

    render({ date: '2026-11-02', status: 'ATENDIDA' });
    expect(text()).toContain('2 activos');
  });

  it('el encabezado abre y cierra el panel', () => {
    render({});
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(text()).toContain('Toca aquí para buscar por fecha o estado');

    toggle().click();
    fixture.detectChanges();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(text()).toContain('Selecciona los filtros y aplica los cambios');

    toggle().click();
    fixture.detectChanges();
    expect(component.filtersOpen()).toBe(false);
  });

  it('al aplicar reenvía los valores y cierra el panel', () => {
    const applied: FilterValues[] = [];
    component.apply.subscribe((v) => applied.push(v));
    render({});
    toggle().click();

    fixture.debugElement
      .query(By.directive(FiltersComponent))
      .componentInstance.apply.emit({ status: 'ATENDIDA' });

    expect(applied).toEqual([{ status: 'ATENDIDA' }]);
    expect(component.filtersOpen()).toBe(false);
  });
});
