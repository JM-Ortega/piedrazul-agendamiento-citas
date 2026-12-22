import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { DoctorService } from './doctor.service';

const URL = `${environment.apiUrl}/appointments/doctor-daily-summary?date=2026-12-20`;
const SUMMARY = { date: '2026-12-20', attended: 3, pending: 8, total: 12 };

/** Pruebas del resumen diario de citas del doctor autenticado. */
describe('DoctorService · resumen diario', () => {
  let service: DoctorService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DoctorService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('envía la fecha, devuelve el resumen y lo conserva hasta cerrar sesión', () => {
    const received: unknown[] = [];
    service.getDoctorDailySummary('2026-12-20').subscribe((s) => {
      received.push(s);
    });
    httpMock.expectOne(URL).flush(SUMMARY);

    expect(received).toEqual([SUMMARY]);
    expect(service.dailySummary()).toEqual(SUMMARY);

    service.clearAllData();
    expect(service.dailySummary()).toBeNull();
  });

  it('si falla propaga el error y conserva el último resumen', () => {
    service.getDoctorDailySummary('2026-12-20').subscribe();
    httpMock.expectOne(URL).flush(SUMMARY);

    let error: HttpErrorResponse | undefined;
    service
      .getDoctorDailySummary('2026-12-20')
      .subscribe({ error: (e) => (error = e) });
    httpMock
      .expectOne(URL)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(error?.status).toBe(500);
    expect(service.dailySummary()).toEqual(SUMMARY);
  });
});
