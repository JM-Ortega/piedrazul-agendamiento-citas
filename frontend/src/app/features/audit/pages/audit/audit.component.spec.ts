import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AuditComponent } from './audit.component';
import { AuditService } from '../../service/audit.service';
import { AuditQueryParams } from '../../models/audit.dto';
import { AUDIT_PAGE_SIZE, EMPTY_AUDIT_FILTERS } from '../../models/audit.model';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

class FakeAuditService {
  events = signal([]);
  pagination = signal(null);
  catalog = signal(null);
  actionNames = computed(() => ({}));
  catalog$: Observable<unknown> = of({});
  events$: Observable<unknown> = of({});
  loadCalls: AuditQueryParams[] = [];
  cleared = 0;

  clearEvents() {
    this.cleared++;
  }
  loadCatalog() {
    return this.catalog$;
  }
  loadEvents(params: AuditQueryParams) {
    this.loadCalls.push(params);
    return this.events$;
  }
}

/** Pruebas de la página de auditoría: carga inicial, filtros y paginación. */
describe('AuditComponent', () => {
  let fixture: ComponentFixture<AuditComponent>;
  let component: AuditComponent;
  let audit: FakeAuditService;

  beforeEach(() => {
    audit = new FakeAuditService();
    TestBed.configureTestingModule({
      imports: [AuditComponent],
      providers: [{ provide: AuditService, useValue: audit }],
    });
    TestBed.overrideComponent(AuditComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(AuditComponent);
    component = fixture.componentInstance;
  });

  it('al iniciar limpia registros viejos y pide la página 0 sin filtros', () => {
    fixture.detectChanges();

    expect(audit.cleared).toBe(1);
    expect(audit.loadCalls).toEqual([
      { ...EMPTY_AUDIT_FILTERS, pageNumber: 0, pageSize: AUDIT_PAGE_SIZE },
    ]);
  });

  it('si falla el catálogo muestra un error', () => {
    // Subject: el error llega después, como una respuesta HTTP real.
    const catalog$ = new Subject<unknown>();
    audit.catalog$ = catalog$;
    fixture.detectChanges();

    catalog$.error({ message: '403' } as AppError);

    expect(component['errorMessage']()).toBe(
      'No se pudieron cargar los filtros: 403'
    );
  });

  it('si fallan los registros muestra un error', () => {
    audit.events$ = throwError(() => ({ message: 'timeout' }) as AppError);
    fixture.detectChanges();

    expect(component['errorMessage']()).toBe(
      'No se pudieron cargar los registros: timeout'
    );
  });

  it('aplicar filtros vuelve a la página 0 con esos filtros', () => {
    fixture.detectChanges();
    const filters = {
      ...EMPTY_AUDIT_FILTERS,
      moduleCode: 'CITAS',
      search: 'Ana',
    };

    component['onApplyFilters'](filters);

    expect(audit.loadCalls[1]).toEqual({
      ...filters,
      pageNumber: 0,
      pageSize: AUDIT_PAGE_SIZE,
    });
  });

  it('cambiar de página conserva los filtros aplicados', () => {
    fixture.detectChanges();
    component['onApplyFilters']({ ...EMPTY_AUDIT_FILTERS, outcome: 'FALLIDO' });

    component['onPageChange'](4);

    const last = audit.loadCalls[audit.loadCalls.length - 1];
    expect(last.pageNumber).toBe(4);
    expect(last.outcome).toBe('FALLIDO');
  });
});
