import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { AuditService } from './audit.service';
import { AuditEventResponse, AuditFilterCatalog } from '../models/audit.dto';
import { environment } from '../../../../environments/environment';

const CATALOG: AuditFilterCatalog = {
  modules: [{ code: 'CITAS', name: 'Citas' }],
  actions: [
    {
      code: 'CITA_CREADA',
      name: 'Cita creada',
      moduleCode: 'CITAS',
      moduleName: 'Citas',
    },
    {
      code: 'CITA_CANCELADA',
      name: 'Cita cancelada',
      moduleCode: 'CITAS',
      moduleName: 'Citas',
    },
  ],
  outcomes: [{ code: 'EXITOSO', name: 'Exitoso' }],
  targetEntityTypes: [],
  maxRangeDays: 31,
  maxSearchLength: 50,
};

const EVENT = { id: 'e1', action: 'CITA_CREADA' } as AuditEventResponse;

/** Pruebas del servicio de auditoría: filtros enviados, caché del catálogo y estado. */
describe('AuditService', () => {
  let service: AuditService;
  let httpMock: HttpTestingController;
  const api = environment.apiUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuditService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('catálogo', () => {
    it('lo pide al backend y calcula actionNames', () => {
      service.loadCatalog().subscribe();
      httpMock.expectOne(`${api}/audit/catalog/filters`).flush(CATALOG);

      expect(service.catalog()).toEqual(CATALOG);
      expect(service.actionNames()).toEqual({
        CITA_CREADA: 'Cita creada',
        CITA_CANCELADA: 'Cita cancelada',
      });
    });

    it('la segunda vez usa la caché y no vuelve a llamar al backend', () => {
      service.loadCatalog().subscribe();
      httpMock.expectOne(`${api}/audit/catalog/filters`).flush(CATALOG);

      let second: AuditFilterCatalog | undefined;
      service.loadCatalog().subscribe((c) => (second = c));

      httpMock.expectNone(`${api}/audit/catalog/filters`);
      expect(second).toEqual(CATALOG);
    });

    it('clearAllData borra la caché del catálogo', () => {
      service.loadCatalog().subscribe();
      httpMock.expectOne(`${api}/audit/catalog/filters`).flush(CATALOG);

      service.clearAllData();

      expect(service.catalog()).toBeNull();
      expect(service.actionNames()).toEqual({});
    });
  });

  describe('registros', () => {
    it('solo envía los filtros que tienen valor', () => {
      service
        .loadEvents({
          from: '2026-12-01',
          to: '',
          moduleCode: 'CITAS',
          action: '',
          outcome: '',
          search: '   ',
          targetEntityId: '',
          pageNumber: 0,
          pageSize: 20,
        })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === `${api}/audit`);
      const params = req.request.params;
      expect(params.get('from')).toBe('2026-12-01');
      expect(params.get('moduleCode')).toBe('CITAS');
      expect(params.has('to')).toBe(false);
      expect(params.has('action')).toBe(false);
      expect(params.has('outcome')).toBe(false);
      expect(params.has('search')).toBe(false); // solo espacios
      expect(params.has('targetEntityId')).toBe(false);
      req.flush({ content: [], totalElements: 0 });
    });

    it('recorta espacios de search y targetEntityId', () => {
      service
        .loadEvents({ search: '  Ana ', targetEntityId: ' abc-1 ' })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === `${api}/audit`);
      expect(req.request.params.get('search')).toBe('Ana');
      expect(req.request.params.get('targetEntityId')).toBe('abc-1');
      req.flush({ content: [], totalElements: 0 });
    });

    it('guarda los registros recibidos en el signal events', () => {
      service.loadEvents({ pageNumber: 0, pageSize: 20 }).subscribe();
      httpMock
        .expectOne((r) => r.url === `${api}/audit`)
        .flush({
          content: [EVENT],
          totalElements: 1,
          pageNumber: 0,
          pageSize: 20,
          totalPages: 1,
        });

      expect(service.events()).toEqual([EVENT]);
    });

    it('clearEvents vacía los registros cargados', () => {
      service.loadEvents().subscribe();
      httpMock
        .expectOne((r) => r.url === `${api}/audit`)
        .flush({
          content: [EVENT],
          totalElements: 1,
          pageNumber: 0,
          pageSize: 20,
          totalPages: 1,
        });

      service.clearEvents();

      expect(service.events()).toEqual([]);
    });
  });
});
