import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { NuevaCitaService } from './nuevaCita.service';
import { environment } from '../../../../environments/environment';

/**
 * Pruebas del servicio HTTP de agendamiento. No se llama al backend real:
 * `HttpTestingController` intercepta cada petición para revisar URL, método,
 * parámetros y body, y responder con datos falsos.
 */
describe('NuevaCitaService', () => {
  let service: NuevaCitaService;
  let httpMock: HttpTestingController;
  const api = environment.apiUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NuevaCitaService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  // Falla el test si quedó alguna petición sin revisar.
  afterEach(() => httpMock.verify());

  it('getPatientByDocument hace GET a /patients/document/{doc}', () => {
    let result: unknown;
    service.getPatientByDocument('123456').subscribe((p) => (result = p));

    const req = httpMock.expectOne(`${api}/patients/document/123456`);
    expect(req.request.method).toBe('GET');
    req.flush({ id: 'p1', identification: '123456' });

    expect(result).toEqual({ id: 'p1', identification: '123456' });
  });

  it('getPatientSuggestionsByDocument envía el prefijo como query param', () => {
    service.getPatientSuggestionsByDocument('123').subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === `${api}/patients/search/by-document-prefix`
    );
    expect(req.request.params.get('documentPrefix')).toBe('123');
    req.flush([]);
  });

  it('getSpecialtiesWithActiveDoctors incluye patientId solo si existe', () => {
    service.getSpecialtiesWithActiveDoctors(null, 'MANUAL').subscribe();
    const sinPaciente = httpMock.expectOne(
      (r) => r.url === `${api}/doctor/specialties-with-active-doctors`
    );
    expect(sinPaciente.request.params.get('schedulingOrigin')).toBe('MANUAL');
    expect(sinPaciente.request.params.has('patientId')).toBe(false);
    sinPaciente.flush([]);

    service.getSpecialtiesWithActiveDoctors('p1', 'AUTONOMO').subscribe();
    const conPaciente = httpMock.expectOne(
      (r) => r.url === `${api}/doctor/specialties-with-active-doctors`
    );
    expect(conPaciente.request.params.get('patientId')).toBe('p1');
    expect(conPaciente.request.params.get('schedulingOrigin')).toBe('AUTONOMO');
    conPaciente.flush([]);
  });

  it('getAvailableSlots pide los horarios de un médico para una fecha', () => {
    let slots: string[] = [];
    service.getAvailableSlots('d1', '2026-12-10').subscribe((s) => (slots = s));

    const req = httpMock.expectOne(
      (r) => r.url === `${api}/doctor/d1/available-slots`
    );
    expect(req.request.params.get('date')).toBe('2026-12-10');
    req.flush(['08:00', '08:30']);

    expect(slots).toEqual(['08:00', '08:30']);
  });

  it('addAppointment hace POST a /appointments con el body', () => {
    const body = {
      doctorId: 'd1',
      specialty: 'TERAPIA_NEURAL',
      date: '2026-12-10',
      startTime: '08:00',
      schedulingOrigin: 'AUTONOMO' as const,
      patientId: 'p1',
    };
    service.addAppointment(body).subscribe();

    const req = httpMock.expectOne(`${api}/appointments`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush(null);
  });

  it('rescheduleAppointment hace POST a /appointments/{id}/reschedule', () => {
    const body = {
      doctorId: 'd1',
      specialty: 'TERAPIA_NEURAL',
      date: '2026-12-11',
      startTime: '09:00',
    };
    service.rescheduleAppointment('cita-1', body).subscribe();

    const req = httpMock.expectOne(`${api}/appointments/cita-1/reschedule`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush(null);
  });

  it('addPatient hace POST a /patients con los datos del paciente', () => {
    const body = {
      identificationType: 'CEDULA' as const,
      identification: '123456',
      firstName: 'Ana',
      lastName: 'Ruiz',
      phone: '3001234567',
      sex: 'FEMENINO' as const,
      birthDate: '1990-01-01',
    };
    service.addPatient(body).subscribe();

    const req = httpMock.expectOne(`${api}/patients`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ id: 'p1', ...body });
  });

  it('propaga el error cuando el backend responde 404', () => {
    let status = 0;
    service.getPatientByDocument('000000').subscribe({
      error: (err) => (status = err.status),
    });

    httpMock
      .expectOne(`${api}/patients/document/000000`)
      .flush(
        { message: 'No existe' },
        { status: 404, statusText: 'Not Found' }
      );

    expect(status).toBe(404);
  });
});
