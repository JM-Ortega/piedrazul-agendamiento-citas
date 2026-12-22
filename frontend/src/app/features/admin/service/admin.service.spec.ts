import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { AdminService } from './admin.service';
import { CreateUserRequestDto } from '../models/dtos/CreateUserRequestDto';
import { CreateTimeOffRequest } from '../models/dtos/timeOff.dto';
import { environment } from '../../../../environments/environment';

/** Pruebas del servicio de administración: parámetros, verbos, URLs y cuerpos enviados. */
describe('AdminService', () => {
  let service: AdminService;
  let httpMock: HttpTestingController;
  const api = environment.apiUrl;

  /** Espera una única petición con ese verbo a esa URL (sin contar la query string). */
  const expectRequest = (method: string, url: string): TestRequest =>
    httpMock.expectOne((r) => r.method === method && r.url === `${api}${url}`);
  /** Query string de la petición como objeto, para compararla de una vez. */
  const paramsOf = (req: TestRequest): Record<string, string | null> =>
    Object.fromEntries(
      req.request.params.keys().map((k) => [k, req.request.params.get(k)])
    );

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('getDoctors', () => {
    it('sin argumentos pide la página 0 de 4 médicos ordenada por intervalo', () => {
      service.getDoctors().subscribe();

      expect(paramsOf(expectRequest('GET', '/doctor/detailed'))).toEqual({
        page: '0',
        size: '4',
        sort: 'appointmentInterval,asc',
      });
    });

    it('envía "search" solo cuando trae texto', () => {
      service.getDoctors(2, 10, 'name,desc', 'ana').subscribe();
      service.getDoctors(0, 4, 'name,asc', '').subscribe();

      const [withSearch, emptySearch] = httpMock.match(
        (r) => r.url === `${api}/doctor/detailed`
      );
      expect(paramsOf(withSearch)).toEqual({
        page: '2',
        size: '10',
        sort: 'name,desc',
        search: 'ana',
      });
      expect(emptySearch.request.params.has('search')).toBe(false);
    });
  });

  it('los demás listados paginados usan sus valores por defecto', () => {
    service.getDoctorsAdmin().subscribe();
    service.getSystemUsers().subscribe();
    service.searchPatients('ruiz').subscribe();

    expect(paramsOf(expectRequest('GET', '/user/system-doctors'))).toEqual({
      page: '0',
      size: '4',
      sort: 'lastName,asc',
    });
    expect(paramsOf(expectRequest('GET', '/user/system-users'))).toEqual({
      page: '0',
      size: '6',
      sort: 'lastName,asc',
    });
    expect(paramsOf(expectRequest('GET', '/user/patients'))).toEqual({
      search: 'ruiz',
      page: '0',
      size: '7',
    });
  });

  it('las actualizaciones por query string van por PUT con cuerpo nulo', () => {
    service
      .updateDoctorInfo('d1', '2026-01-01', '2026-12-31', 20, 4)
      .subscribe();
    service.setAutonomousSchedulingStatus(false).subscribe();

    const info = expectRequest('PUT', '/doctor/d1/update-info');
    expect(info.request.body).toBeNull();
    expect(paramsOf(info)).toEqual({
      laborStart: '2026-01-01',
      laborEnd: '2026-12-31',
      appointmentInterval: '20',
      bookingWindowWeeks: '4',
    });

    const config = expectRequest(
      'PUT',
      '/appointments/config/autonomous-scheduling'
    );
    expect(config.request.body).toBeNull();
    expect(paramsOf(config)).toEqual({ enabled: 'false' });
  });

  it('las creaciones y cambios con datos envían el cuerpo esperado', () => {
    const user: CreateUserRequestDto = {
      user: {
        identification: '1061234567',
        identificationType: 'CEDULA',
        phone: '3001234567',
        firstName: 'Ana',
        lastName: 'Ruiz',
        email: 'ana.ruiz@correo.com',
        password: 'secreto1',
      },
      doctor: null,
      patient: null,
      roles: ['SCHEDULER'],
    };
    const timeOff: CreateTimeOffRequest = {
      doctorId: 'd1',
      startDate: '2026-12-21',
      endDate: '2027-01-04',
      reason: 'Semanas de receso',
    };

    service.createUser(user).subscribe();
    service.createTimeOff(timeOff).subscribe();
    service.updateSchedule('d1', 'LUNES', '07:00:00', '12:00:00').subscribe();
    service.changeSpecialties('d1', ['TERAPIA_NEURAL']).subscribe();

    expect(expectRequest('POST', '/user/users').request.body).toBe(user);
    expect(expectRequest('POST', '/doctor/time-off').request.body).toBe(
      timeOff
    );
    expect(expectRequest('PUT', '/doctor/schedules/d1').request.body).toEqual({
      startTime: '07:00:00',
      endTime: '12:00:00',
      workday: 'LUNES',
    });
    expect(expectRequest('PUT', '/doctor/d1/specialties').request.body).toEqual(
      ['TERAPIA_NEURAL']
    );
  });

  it('las acciones sobre un recurso usan el verbo y la ruta con su identificador', () => {
    service.disableDoctor('d1').subscribe();
    service.deleteSchedule('d1', 'MARTES').subscribe();
    service.deleteTimeOff('t1').subscribe();
    service.giveDoctorSchedulerRole('1061234567').subscribe();
    service.revokeDoctorSchedulerRole('1061234567').subscribe();
    service.activatePatient('p1').subscribe();
    service.deactivatePatient('p1').subscribe();

    expect(expectRequest('PUT', '/doctor/d1/disable').request.body).toBeNull();
    expectRequest('DELETE', '/doctor/schedules/d1/MARTES');
    expectRequest('DELETE', '/doctor/time-off/t1');
    expect(
      expectRequest('POST', '/user/1061234567/give-doctor-scheduler').request
        .body
    ).toBeNull();
    expectRequest('DELETE', '/user/1061234567/revoke-doctor-scheduler');
    expectRequest('PUT', '/user/patients/p1/activate');
    expectRequest('PUT', '/user/patients/p1/deactivate');
  });

  it('las consultas simples devuelven la respuesta del backend sin cambios', () => {
    const results: unknown[] = [];
    const keep = (v: unknown) => results.push(v);

    service.getSchedulesByDoctor('d1').subscribe(keep);
    service.getTimeOffs('d1').subscribe(keep);
    service.getAllSpecialties().subscribe(keep);
    service.getAllDocumentTypes().subscribe(keep);
    service.getAutonomousSchedulingStatus().subscribe(keep);
    service.getPatientDetail('1061234567').subscribe(keep);

    expectRequest('GET', '/doctor/schedules/d1').flush([{ workday: 'LUNES' }]);
    expectRequest('GET', '/doctor/time-off/d1').flush([]);
    expectRequest('GET', '/doctor/all-specialties').flush(['TERAPIA_NEURAL']);
    expectRequest('GET', '/patients/document-types').flush(['CEDULA']);
    expectRequest('GET', '/appointments/config/autonomous-scheduling').flush(
      true
    );
    expectRequest('GET', '/patients/document/1061234567').flush({ id: 'p1' });

    expect(results).toEqual([
      [{ workday: 'LUNES' }],
      [],
      ['TERAPIA_NEURAL'],
      ['CEDULA'],
      true,
      { id: 'p1' },
    ]);
  });

  it('propaga al suscriptor el error del backend', () => {
    let error: HttpErrorResponse | undefined;
    service.disableDoctor('d1').subscribe({ error: (e) => (error = e) });

    expectRequest('PUT', '/doctor/d1/disable').flush(
      { message: 'El médico tiene citas pendientes' },
      { status: 409, statusText: 'Conflict' }
    );

    expect(error?.status).toBe(409);
    expect(error?.error).toEqual({
      message: 'El médico tiene citas pendientes',
    });
  });
});
