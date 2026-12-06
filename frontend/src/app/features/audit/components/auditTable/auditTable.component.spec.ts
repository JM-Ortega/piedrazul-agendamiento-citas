import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuditTableComponent } from './auditTable.component';
import { AuditEventResponse } from '../../models/audit.dto';

/** Pruebas de los helpers de presentación de la tabla de auditoría. */
describe('AuditTableComponent', () => {
  let fixture: ComponentFixture<AuditTableComponent>;
  let component: AuditTableComponent;

  const event = (overrides: Partial<AuditEventResponse>) =>
    ({ actorName: null, actorId: 'kc-1', ...overrides }) as AuditEventResponse;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AuditTableComponent] });
    TestBed.overrideComponent(AuditTableComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(AuditTableComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('rows', []);
    fixture.detectChanges();
  });

  describe('actorLabel', () => {
    it('muestra el nombre del actor si existe', () => {
      expect(component['actorLabel'](event({ actorName: 'Ana Ruiz' }))).toBe(
        'Ana Ruiz'
      );
    });

    it('muestra "Sistema" cuando la acción la hizo el sistema', () => {
      expect(component['actorLabel'](event({ actorId: 'system' }))).toBe(
        'Sistema'
      );
    });

    it('muestra un texto genérico si la cuenta no tiene persona', () => {
      expect(component['actorLabel'](event({}))).toBe(
        'Cuenta sin persona asociada'
      );
    });
  });

  describe('fechas en hora de Colombia', () => {
    // 03:30 UTC del 19 de sept = 22:30 del 18 de sept en Bogotá (UTC-5).
    const ts = '2026-09-19T03:30:00Z';

    it('formatDate usa el día de Bogotá, no el UTC', () => {
      expect(component['formatDate'](ts)).toContain('18');
      expect(component['formatDate'](ts)).toContain('septiembre');
    });

    it('formatTime muestra la hora de Bogotá en formato 12 h', () => {
      expect(component['formatTime'](ts)).toMatch(/10:30/);
    });
  });
});
