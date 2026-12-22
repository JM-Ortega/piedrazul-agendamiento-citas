import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FiltersPanelComponent } from './filtersPanel.component';
import { FilterValues } from '../../../../designSystem/organisms/filters/filters.component';

/** Pruebas del panel colapsable de filtros del agendador. */
describe('FiltersPanelComponent', () => {
  let fixture: ComponentFixture<FiltersPanelComponent>;
  let component: FiltersPanelComponent;
  let panel: HTMLElement;

  beforeEach(() => {
    // Al abrir, el panel hace scroll hasta su contenedor: se crea ese elemento
    // y se neutraliza el scroll real, que el entorno de pruebas no soporta.
    window.scrollTo = (() => undefined) as typeof window.scrollTo;
    Element.prototype.scrollIntoView = () => undefined;
    panel = document.createElement('div');
    panel.id = 'filters-panel';
    document.body.appendChild(panel);

    TestBed.configureTestingModule({ imports: [FiltersPanelComponent] });
    TestBed.overrideComponent(FiltersPanelComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(FiltersPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('fields', []);
    fixture.componentRef.setInput('appliedValues', { doctor: '', status: '' });
    fixture.detectChanges();
  });

  afterEach(() => panel.remove());

  it('sin filtros aplicados el contador está en 0', () => {
    expect(component.activeFilterCount()).toBe(0);
    expect(component.hasActiveFilters()).toBe(false);
  });

  it('cuenta solo los filtros con valor', () => {
    fixture.componentRef.setInput('appliedValues', {
      doctor: 'd1',
      status: '',
      date: '2026-12-10',
    });

    expect(component.activeFilterCount()).toBe(2);
    expect(component.hasActiveFilters()).toBe(true);
  });

  it('toggleFilters abre y cierra el panel', () => {
    component.toggleFilters();
    expect(component.filtersOpen()).toBe(true);

    component.toggleFilters();
    expect(component.filtersOpen()).toBe(false);
  });

  it('al aplicar emite los valores y cierra el panel', () => {
    const emitted: FilterValues[] = [];
    component.apply.subscribe((v) => emitted.push(v));
    component.filtersOpen.set(true);

    component.onFiltersApply({ doctor: 'd1', status: 'AGENDADA' });

    expect(emitted).toEqual([{ doctor: 'd1', status: 'AGENDADA' }]);
    expect(component.filtersOpen()).toBe(false);
  });
});
