import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuditFilterBarComponent } from './auditFilterBar.component';
import { AuditFilterCatalog } from '../../models/audit.dto';
import { AuditFilters, EMPTY_AUDIT_FILTERS } from '../../models/audit.model';

const CATALOG: AuditFilterCatalog = {
  modules: [
    { code: 'CITAS', name: 'Citas' },
    { code: 'USUARIOS', name: 'Usuarios' },
  ],
  actions: [
    {
      code: 'CITA_CREADA',
      name: 'Cita creada',
      moduleCode: 'CITAS',
      moduleName: 'Citas',
    },
    {
      code: 'USUARIO_CREADO',
      name: 'Usuario creado',
      moduleCode: 'USUARIOS',
      moduleName: 'Usuarios',
    },
  ],
  outcomes: [
    { code: 'EXITOSO', name: 'Exitoso' },
    { code: 'FALLIDO', name: 'Fallido' },
  ],
  targetEntityTypes: [],
  maxRangeDays: 31,
  maxSearchLength: 50,
};

/**
 * Pruebas de la barra de filtros. Sus métodos son `protected` (solo para la
 * plantilla), por eso se accede con `component['metodo']`, que TypeScript
 * permite en los tests.
 */
describe('AuditFilterBarComponent', () => {
  let fixture: ComponentFixture<AuditFilterBarComponent>;
  let component: AuditFilterBarComponent;
  let emitted: AuditFilters[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AuditFilterBarComponent] });
    TestBed.overrideComponent(AuditFilterBarComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(AuditFilterBarComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('catalog', CATALOG);
    fixture.detectChanges();

    emitted = [];
    component.apply.subscribe((f) => emitted.push(f));
  });

  const draft = () => component['draft']();

  describe('opciones de los selects', () => {
    it('sin módulo elegido muestra todas las acciones', () => {
      expect(component['actionOptions']().length).toBe(2);
    });

    it('con módulo elegido filtra las acciones de ese módulo', () => {
      component['patch']({ moduleCode: 'CITAS' });
      expect(component['actionOptions']()).toEqual([
        { value: 'CITA_CREADA', label: 'Cita creada' },
      ]);
    });

    it('sin catálogo no hay opciones', () => {
      fixture.componentRef.setInput('catalog', null);
      expect(component['outcomeOptions']()).toEqual([]);
      expect(component['moduleOptions']()).toEqual([]);
    });
  });

  describe('patch', () => {
    it('al cambiar a un módulo que no tiene la acción elegida, limpia la acción', () => {
      component['patch']({ moduleCode: 'CITAS', action: 'CITA_CREADA' });
      component['patch']({ moduleCode: 'USUARIOS' });

      expect(draft().action).toBe('');
    });

    it('conserva la acción si sigue perteneciendo al módulo', () => {
      component['patch']({ moduleCode: 'CITAS', action: 'CITA_CREADA' });
      component['patch']({ moduleCode: 'CITAS' });

      expect(draft().action).toBe('CITA_CREADA');
    });

    it('patchOutcome descarta valores que no están en el catálogo', () => {
      component['patchOutcome']('INVENTADO');
      expect(draft().outcome).toBe('');

      component['patchOutcome']('FALLIDO');
      expect(draft().outcome).toBe('FALLIDO');
    });

    it('patchSearch convierte valores no texto en ""', () => {
      component['patchSearch'](123);
      expect(draft().search).toBe('');
    });

    it('patchFrom / patchTo guardan la fecha como YYYY-MM-DD', () => {
      component['patchFrom'](new Date(2026, 11, 1));
      component['patchTo'](null);

      expect(draft().from).toBe('2026-12-01');
      expect(draft().to).toBe('');
      expect(component['fromDate']()?.getDate()).toBe(1);
    });
  });

  describe('validación del rango de fechas', () => {
    it('no hay error si falta alguna de las dos fechas', () => {
      component['patch']({ from: '2026-12-10' });
      expect(component['rangeError']()).toBeNull();
    });

    it('error si "Desde" es posterior a "Hasta"', () => {
      component['patch']({ from: '2026-12-10', to: '2026-12-01' });
      expect(component['rangeError']()).toContain('no puede ser posterior');
    });

    it('error si el rango supera maxRangeDays del catálogo', () => {
      component['patch']({ from: '2026-01-01', to: '2026-03-01' });
      expect(component['rangeError']()).toBe(
        'El rango no puede superar 31 días'
      );
    });

    it('un rango válido no tiene error', () => {
      component['patch']({ from: '2026-12-01', to: '2026-12-15' });
      expect(component['rangeError']()).toBeNull();
    });
  });

  describe('buscar y limpiar', () => {
    it('submit emite los filtros recortando espacios y cierra el panel', () => {
      component['toggleAdvanced']();
      component['patch']({
        search: '  Ana  ',
        targetEntityId: ' id-1 ',
        outcome: 'EXITOSO',
      });

      component['submit']();

      expect(emitted.length).toBe(1);
      expect(emitted[0].search).toBe('Ana');
      expect(emitted[0].targetEntityId).toBe('id-1');
      expect(component['advancedOpen']()).toBe(false);
      expect(component['advancedActiveCount']()).toBe(2);
    });

    it('submit no emite si el rango de fechas es inválido', () => {
      component['patch']({ from: '2026-12-10', to: '2026-12-01' });
      component['submit']();
      expect(emitted.length).toBe(0);
    });

    it('clear restablece todo y emite filtros vacíos', () => {
      component['patch']({ search: 'Ana', moduleCode: 'CITAS' });
      component['submit']();

      component['clear']();

      expect(draft()).toEqual(EMPTY_AUDIT_FILTERS);
      expect(emitted[emitted.length - 1]).toEqual(EMPTY_AUDIT_FILTERS);
      expect(component['hasFilters']()).toBe(false);
      expect(component['advancedActiveCount']()).toBe(0);
    });

    it('advancedIsDirty indica cambios avanzados sin aplicar', () => {
      expect(component['advancedIsDirty']()).toBe(false);
      component['patch']({ outcome: 'FALLIDO' });
      expect(component['advancedIsDirty']()).toBe(true);
      component['submit']();
      expect(component['advancedIsDirty']()).toBe(false);
    });
  });

  describe('chips', () => {
    it('muestra un chip con el nombre legible de cada select con valor', () => {
      component['patch']({
        outcome: 'EXITOSO',
        moduleCode: 'CITAS',
        action: 'CITA_CREADA',
      });

      expect(component['draftChips']()).toEqual([
        { id: 'outcome', label: 'Exitoso' },
        { id: 'moduleCode', label: 'Citas' },
        { id: 'action', label: 'Cita creada' },
      ]);
    });

    it('quitar un chip limpia ese campo y busca de inmediato', () => {
      component['patch']({ outcome: 'EXITOSO', moduleCode: 'CITAS' });

      component['clearDraftField']('outcome');

      expect(draft().outcome).toBe('');
      expect(emitted.length).toBe(1);
      expect(emitted[0].moduleCode).toBe('CITAS');
    });
  });
});
