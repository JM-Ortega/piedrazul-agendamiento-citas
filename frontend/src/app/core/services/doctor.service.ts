import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { map, Observable, of, Subscription, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TrackedRequestOptions } from '../save/saveAttempt';
import { PatientSuggestion } from '../../features/appointment/models/dtos/patientSuggestion.dto';
import { withPagination } from '../../shared/helpers/httpPagination';
import { PaginatedState } from '../../shared/helpers/paginatedState';
import { AppointmentsPatient } from '../../shared/models/dtos/appointments.dto';
import { DoctorDailySummary } from '../../shared/models/dtos/doctorDailySummary.dto';
import { MedicalRecord } from '../../shared/models/dtos/medicalRecord.dto';
import { PageResponse } from '../../shared/models/dtos/pageResponse.dto';
import { PatientUpdatePayload } from '../../shared/models/dtos/PatientUpdatePayload';
import { UnscheduledAttention } from '../../shared/models/dtos/unscheduledAttention.dto';
import { Doctor } from '../../shared/models/interfaces/doctor.model';
import { Patient } from '../../shared/models/interfaces/patient.model';

@Injectable({ providedIn: 'root' })
export class DoctorService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;

  /** Tamaño de página por defecto para el historial clínico (3 registros a la vez). */
  private readonly MEDICAL_RECORDS_PAGE_SIZE = 3;

  /** Historial clínico paginado del paciente actualmente visualizado. */
  readonly medicalRecordsState = new PaginatedState<MedicalRecord>();
  readonly isLoadingRecords = signal(false);
  /** Petición en curso del historial clínico (se cancela si llega otra). */
  private medicalRecordsRequest: Subscription | null = null;
  /**
   * Último resumen diario recibido. Permite que el panel muestre las cifras
   * anteriores mientras se consultan las nuevas al volver a él.
   */
  readonly dailySummary = signal<DoctorDailySummary | null>(null);
  private meCache: Doctor | null = null;
  private meCacheTimestamp = 0;
  private readonly ME_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

  /**
   * Obtiene los datos del doctor autenticado actualmente (según el token de sesión).
   * Usa un caché en memoria de 5 minutos para evitar llamadas repetidas al backend
   * cuando el componente se vuelve a montar en poco tiempo.
   *
   * @param forceRefresh - Si es true, ignora el caché y fuerza una nueva petición
   * (útil después de editar el perfil del doctor).
   * @returns Observable con los datos del doctor logueado.
   */
  getMe(forceRefresh = false): Observable<Doctor> {
    const isCacheValid =
      this.meCache && Date.now() - this.meCacheTimestamp < this.ME_CACHE_TTL_MS;

    if (isCacheValid && !forceRefresh) {
      return of(this.meCache as Doctor);
    }

    interface DoctorMeResponse {
      id: string;
      name: string;
      specialty: string[];
      appointmentInterval: number;
      bookingWindowWeeks: number;
      laborStart: string;
      laborEnd: string;
      status: boolean;
    }

    return this.http.get<DoctorMeResponse>(`${this.apiUrl}/doctor/me`).pipe(
      map(
        (res) =>
          ({
            id: res.id,
            name: res.name,
            specialty: res.specialty,
            appointmentInterval: res.appointmentInterval,
            bookingWindowWeeks: res.bookingWindowWeeks,
            laborStart: res.laborStart,
            laborEnd: res.laborEnd,
            status: res.status,
            workdays: [],
            startTime: '',
            endTime: '',
            daySchedules: {},
          }) as Doctor
      ),
      tap((doctor) => {
        this.meCache = doctor;
        this.meCacheTimestamp = Date.now();
      })
    );
  }

  /**
   * Obtiene la agenda diaria del doctor autenticado (resuelto vía JWT en backend),
   * organizada por prioridad de estado. Reemplaza al antiguo endpoint de citas
   * filtradas manualmente por `idDoctor` + `date`.
   *
   * @param date - Fecha (ISO `yyyy-MM-dd`) de la agenda a consultar.
   * @param pageNumber - Índice de página (base 0). Por defecto 0.
   * @param pageSize - Cantidad de citas por página. Por defecto 10.
   * @param state - (Opcional) Filtrar por un estado de cita específico.
   * @returns Observable con la respuesta paginada completa (content + metadata).
   */
  getDoctorDailyAgenda(
    date: string,
    pageNumber = 0,
    pageSize = 10,
    state?: string
  ): Observable<PageResponse<AppointmentsPatient>> {
    let params = withPagination(
      new HttpParams().set('date', date),
      pageNumber,
      pageSize
    );
    if (state) {
      params = params.set('state', state);
    }
    return this.http.get<PageResponse<AppointmentsPatient>>(
      `${this.apiUrl}/appointments/doctor-daily-agenda`,
      { params }
    );
  }

  /**
   * Obtiene cuántas citas del doctor autenticado (resuelto vía JWT en backend)
   * están atendidas, por atender y en total en una fecha, y lo conserva en
   * `dailySummary`.
   *
   * @param date - Fecha (ISO `yyyy-MM-dd`) a consultar.
   * @returns Observable con el resumen del día.
   */
  getDoctorDailySummary(date: string): Observable<DoctorDailySummary> {
    const params = new HttpParams().set('date', date);
    return this.http
      .get<DoctorDailySummary>(
        `${this.apiUrl}/appointments/doctor-daily-summary`,
        { params }
      )
      .pipe(tap((summary) => this.dailySummary.set(summary)));
  }

  // Después
  /**
   * Obtiene una página de citas de un médico específico, opcionalmente
   * filtradas por paciente, fecha o estado.
   *
   * @param doctorId - ID del médico.
   * @param pageNumber - Índice de página (base 0). Por defecto 0.
   * @param pageSize - Cantidad de citas por página. Por defecto 10.
   * @param filters.patientId - Filtra además por un paciente específico (opcional).
   * @param filters.date - Filtra por fecha, formato `YYYY-MM-DD` (opcional).
   * @param filters.state - Filtra por estado de cita (opcional).
   * @param filters.sortDirection - Orden por fecha; si se omite, aplica el del backend (ascendente).
   * @returns Observable con la respuesta paginada completa (content + metadata).
   */
  getAppointmentsByDoctor(
    doctorId: string,
    pageNumber = 0,
    pageSize = 4,
    filters?: {
      patientId?: string;
      date?: string;
      state?: string;
      sortDirection?: 'asc' | 'desc';
    }
  ): Observable<PageResponse<AppointmentsPatient>> {
    let params = new HttpParams().set('idDoctor', doctorId);
    if (filters?.patientId) params = params.set('idPatient', filters.patientId);
    if (filters?.date) params = params.set('date', filters.date);
    if (filters?.state) params = params.set('state', filters.state);
    if (filters?.sortDirection)
      params = params.set('sortDirection', filters.sortDirection.toUpperCase());
    params = withPagination(params, pageNumber, pageSize);

    return this.http.get<PageResponse<AppointmentsPatient>>(
      `${this.apiUrl}/appointments`,
      { params }
    );
  }

  /**
   * Obtiene una página con todas las citas de un paciente, con cualquier
   * médico, de la más reciente a la más antigua. No envía `idDoctor` a
   * propósito: si se enviara, el backend filtraría por ese médico.
   *
   * @param patientId - ID del paciente.
   * @param pageNumber - Índice de página (base 0). Por defecto 0.
   * @param pageSize - Cantidad de citas por página. Por defecto 5.
   * @returns Observable con la respuesta paginada completa (content + metadata).
   */
  getPatientAppointments(
    patientId: string,
    pageNumber = 0,
    pageSize = 5
  ): Observable<PageResponse<AppointmentsPatient>> {
    const params = withPagination(
      new HttpParams().set('idPatient', patientId).set('sortDirection', 'DESC'),
      pageNumber,
      pageSize
    );

    return this.http.get<PageResponse<AppointmentsPatient>>(
      `${this.apiUrl}/appointments`,
      { params }
    );
  }
  /**
   * Marca una cita como atendida.
   *
   * @param appointmentId - ID de la cita a actualizar.
   * @param state - Nuevo estado a enviar en el body (ej. `'ATENDIDA'`).
   * @returns Observable vacío que se completa al confirmar la actualización.
   */
  updateAppointmentAsAttended(
    appointmentId: string,
    description: string | null,
    options?: TrackedRequestOptions
  ): Observable<void> {
    return this.http.put<void>(
      `${this.apiUrl}/appointments/${appointmentId}/mark-as-attended`,
      { description },
      options
    );
  }

  /**
   * Marca una cita como atendida, opcionalmente con una observación clínica.
   *
   * @param appointmentId - ID de la cita a actualizar.
   * @param description - Observación clínica a registrar (o `null` si no aplica).
   * @returns Observable vacío que se completa al confirmar la actualización.
   */
  updateAppointmentAsUnassisted(
    appointmentId: string,
    state: string
  ): Observable<void> {
    return this.http.put<void>(
      `${this.apiUrl}/appointments/${appointmentId}/mark-as-unassisted`,
      { appointmentState: state }
    );
  }

  /**
   * Carga una página del historial clínico del paciente. Si ya hay una
   * carga en curso (otra página u otro paciente), se cancela y prevalece
   * la última solicitada.
   *
   * @param patientId - ID del paciente cuyo historial se desea cargar.
   * @param pageNumber - Índice de página (base 0). Por defecto 0.
   */
  loadMedicalRecordsByPatient(patientId: string, pageNumber = 0): void {
    this.medicalRecordsRequest?.unsubscribe();

    this.isLoadingRecords.set(true);
    const params = withPagination(
      new HttpParams(),
      pageNumber,
      this.MEDICAL_RECORDS_PAGE_SIZE
    );

    this.medicalRecordsRequest = this.http
      .get<PageResponse<MedicalRecord>>(
        `${this.apiUrl}/medical-check-up/patient/${patientId}`,
        { params }
      )
      .subscribe({
        next: (res) => {
          this.medicalRecordsState.set(res);
          this.isLoadingRecords.set(false);
        },
        error: () => this.isLoadingRecords.set(false),
      });
  }

  /**
   * Actualiza la descripción/observación de un control médico ya existente.
   *
   * @param idCheckUp - ID del control médico a actualizar.
   * @param description - Nueva descripción/observación a guardar.
   * @returns Observable con el control médico actualizado.
   */
  updateCheckup(
    idCheckUp: string,
    description: string | null,
    options?: TrackedRequestOptions
  ): Observable<MedicalRecord> {
    return this.http.post<MedicalRecord>(
      `${this.apiUrl}/medical-check-up/updateCheckup/${idCheckUp}`,
      { description },
      options
    );
  }
  /**
   * Obtiene los datos del paciente asociado a una cita específica.
   *
   * @param appointmentId - ID de la cita de la que se quiere obtener el paciente.
   * @returns Observable con los datos del paciente.
   */
  getPatientByAppointment(appointmentId: string): Observable<Patient> {
    return this.http.get<Patient>(
      `${this.apiUrl}/patients/${appointmentId}/patient-attended`
    );
  }

  /**
   * Obtiene los datos completos de un paciente por su identificador.
   *
   * @param patientId - ID (UUID) del paciente.
   * @returns Observable con los datos del paciente.
   */
  getPatientById(patientId: string): Observable<Patient> {
    return this.http.get<Patient>(`${this.apiUrl}/patients/${patientId}`);
  }

  /**
   * Obtiene los datos completos de un paciente mediante su número de documento.
   *
   * @param {string} documentId - El número de documento del paciente.
   * @returns {Observable<Patient | null>} Un Observable que emite el objeto del paciente si existe, o null si no se encuentra.
   */
  getPatientByDocument(documentId: string): Observable<Patient | null> {
    return this.http.get<Patient>(
      `${this.apiUrl}/patients/document/${documentId}`
    );
  }

  /**
   * Obtiene una lista de sugerencias de pacientes cuyo número de documento coincida con el prefijo ingresado.
   *
   * @param {string} documentPrefix - Prefijo o primeros dígitos del documento para realizar la búsqueda predictiva.
   * @returns {Observable<PatientSuggestion[]>} Un Observable que emite un listado de sugerencias de pacientes coincidentes.
   */
  getPatientSuggestionsByDocument(
    documentPrefix: string
  ): Observable<PatientSuggestion[]> {
    return this.http.get<PatientSuggestion[]>(
      `${this.apiUrl}/patients/search/by-document-prefix`,
      { params: { documentPrefix } }
    );
  }

  /**
   * Registra la atención de un paciente sin cita previa.
   * Incluye sus datos completos (para el caso en que también deba registrarse como paciente nuevo),
   * la especialidad y la observación clínica opcional.
   *
   * @param {UnscheduledAttention} request - Objeto con la información requerida para la atención no programada y datos del paciente.
   * @returns {Observable<void>} Un Observable que se completa cuando la solicitud de registro es exitosa.
   */
  registerUnscheduledAttention(
    request: UnscheduledAttention,
    options?: TrackedRequestOptions
  ): Observable<void> {
    return this.http.post<void>(
      `${this.apiUrl}/appointments/unscheduled`,
      request,
      options
    );
  }

  /**
   * Verifica si el doctor autenticado tiene al menos una cita (de hoy) en el
   * estado indicado. Se usa para habilitar/deshabilitar el paso 2 del modal
   * de exportación sin depender de un conteo local sobre datos paginados.
   *
   * @param doctorId - ID del doctor a consultar.
   * @param state - Estado de cita a verificar (ej. `'AGENDADA'`).
   * @returns Observable<boolean> - `true` si existe al menos una cita de hoy con ese estado.
   */
  checkExistenceByDoctorAndState(
    doctorId: string,
    state: string
  ): Observable<boolean> {
    const params = new HttpParams()
      .set('idDoctor', doctorId)
      .set('state', state);

    return this.http.get<boolean>(
      `${this.apiUrl}/appointments/checkExistenceByDoctorAndState`,
      { params }
    );
  }

  /**
   * Limpia el caché en memoria de `getMe()`, forzando que la próxima
   * llamada consulte al backend en lugar de devolver el dato cacheado.
   * Útil tras editar el perfil del doctor o al cerrar sesión.
   */
  clearMeCache(): void {
    this.meCache = null;
    this.meCacheTimestamp = 0;
  }

  /**
   * Reinicia el historial clínico paginado y cancela cualquier carga en
   * curso, para que una respuesta tardía no repueble el estado. Debe
   * llamarse siempre que se cambie de paciente, antes de cargar la página 0.
   */
  resetMedicalRecords(): void {
    this.medicalRecordsRequest?.unsubscribe();
    this.medicalRecordsRequest = null;
    this.isLoadingRecords.set(false);
    this.medicalRecordsState.clear();
  }
  /**
   * Reemplaza todos los datos de un paciente (incluido su documento).
   * Solo lo puede invocar un doctor.
   *
   * @param patientId - ID del paciente a actualizar.
   * @param data - Datos completos del paciente.
   * @returns Observable con el paciente ya actualizado.
   */
  updatePatient(
    patientId: string,
    data: PatientUpdatePayload
  ): Observable<Patient> {
    return this.http.put<Patient>(`${this.apiUrl}/patients/${patientId}`, data);
  }
  /**
   * Limpia todo el estado en memoria del doctor
   * (perfil, resumen diario, historial clínico, paginación).
   */
  clearAllData(): void {
    this.clearMeCache();
    this.dailySummary.set(null);
    this.resetMedicalRecords();
  }
}
