import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { StatisticsService } from './statistics.service';
import { environment } from '../../../../environments/environment';

/** Pruebas del servicio de estadísticas: URLs y filtros enviados al backend. */
describe('StatisticsService', () => {
  let service: StatisticsService;
  let httpMock: HttpTestingController;
  const base = `${environment.apiUrl}/statistics`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StatisticsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('envía el año o la fecha consultada como parámetro y devuelve la respuesta', () => {
    const years: number[][] = [];
    service.getAvailableYears().subscribe((y) => years.push(y));
    service.getMonthlyTotals(2026).subscribe();
    service.getDailyWorkload('2026-12-07').subscribe();

    httpMock.expectOne(`${base}/years`).flush([2026, 2025]);
    httpMock.expectOne(`${base}/appointments/monthly?year=2026`).flush([]);
    httpMock
      .expectOne(`${base}/appointments/daily-workload?date=2026-12-07`)
      .flush({});

    expect(years).toEqual([[2026, 2025]]);
  });

  it('los desgloses combinan el año con el estado o el motivo elegido', () => {
    service.getMonthlyByDoctor(2026, 'ATENDIDA').subscribe();
    service.getMonthlyBySpecialty(2025, 'AGENDADA').subscribe();
    service.getCancellationRate(2026, 'NO_ASISTIO').subscribe();

    httpMock
      .expectOne(`${base}/appointments/by-doctor?year=2026&estado=ATENDIDA`)
      .flush({});
    httpMock
      .expectOne(`${base}/appointments/by-specialty?year=2025&estado=AGENDADA`)
      .flush({});
    httpMock
      .expectOne(
        `${base}/appointments/cancellation-rate?year=2026&motivo=NO_ASISTIO`
      )
      .flush({});
  });

  it('propaga al suscriptor el error del backend', () => {
    let error: HttpErrorResponse | undefined;
    service.getMonthlyTotals(1999).subscribe({ error: (e) => (error = e) });

    httpMock
      .expectOne(`${base}/appointments/monthly?year=1999`)
      .flush(null, { status: 400, statusText: 'Bad Request' });

    expect(error?.status).toBe(400);
  });
});
