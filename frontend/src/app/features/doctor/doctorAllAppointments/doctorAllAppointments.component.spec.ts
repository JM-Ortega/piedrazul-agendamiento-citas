import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { KEYCLOAK_EVENT_SIGNAL, KeycloakEventType } from 'keycloak-angular';
import { Observable, of, throwError } from 'rxjs';
import { DoctorAllAppointmentsComponent } from './doctorAllAppointments.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { ExportModalComponent } from '../components/exportModal/exportModal.component';
import { FiltersPanelComponent } from '../components/filtersPanel/filtersPanel.component';
import { PatientQuickSearchComponent } from '../../../designSystem/organisms/patientQuickSearch/patientQuickSearch.component';
import { PaginationComponent } from '../../../designSystem/molecules/pagination/pagination.component';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { Doctor } from '../../../shared/models/interfaces/doctor.model';

@Component({ selector: 'app-patient-quick-search', template: '' })
class StubQuickSearchComponent {
  @Input() selectedPatient: PatientQuickResult | null = null;
  @Input() ctaLabel = '';
  @Input() clearLabel = '';
  @Input() disabled = false;
  @Output() patientSelected = new EventEmitter<PatientQuickResult>();
  @Output() cleared = new EventEmitter<void>();
}

@Component({ selector: 'app-export-modal', template: '' })
class StubExportModalComponent {
  @Input() idDoctor: string | null = null;
  @Input() doctorName: string | null = null;
  @Input() todayFormatted = '';
  @Input() appointments: AppointmentsPatient[] = [];
  @Output() closed = new EventEmitter<void>();
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const TODAY = todayIso();

const appointment = (
  idAppointment: string,
  date: string,
  appointmentState: AppointmentsPatient['appointmentState']
): AppointmentsPatient => ({
  idAppointment,
  date,
  startTime: '08:00:00',
  appointmentState,
  doctorName: 'Dra. Ana Ruiz',
  specialty: 'TERAPIA_NEURAL',
  patientFirstName: `Paciente ${idAppointment}`,
  patientLastName: 'Paz',
  documentNumber: `doc-${idAppointment}`,
});

function page(
  content: AppointmentsPatient[]
): PageResponse<AppointmentsPatient> {
  return {
    content,
    pageNumber: 0,
    pageSize: 4,
    totalElements: 9,
    totalPages: 3,
    first: true,
    last: false,
    empty: content.length === 0,
  };
}

const DOCTOR = { id: 'd1', name: 'Dra. Ana Ruiz' } as Doctor;
interface Filters {
  patientId?: string;
  date?: string;
  state?: string;
  sortDirection?: string;
}

class FakeDoctorService {
  me$: Observable<Doctor | null> = of(DOCTOR);
  list$: Observable<PageResponse<AppointmentsPatient>> = of(
    page([
      appointment('a1', '2020-01-10', 'ATENDIDA'),
      appointment('a2', '2020-01-11', 'CANCELADA'),
    ])
  );
  today$: Observable<PageResponse<AppointmentsPatient>> = of(
    page([appointment('t1', TODAY, 'AGENDADA')])
  );
  listCalls: [number, number, Filters][] = [];
  todayCalls: [string, number, number, Filters][] = [];

  getMe() {
    return this.me$;
  }
  getAppointmentsByDoctor(
    id: string,
    pageNumber: number,
    size: number,
    filters: Filters
  ) {
    if (size === 200) {
      this.todayCalls.push([id, pageNumber, size, filters]);
      return this.today$;
    }
    this.listCalls.push([pageNumber, size, filters]);
    return this.list$;
  }
}

/** Pruebas del historial de citas del médico: filtros, paciente, paginación y exportación. */
describe('DoctorAllAppointmentsComponent', () => {
  let fixture: ComponentFixture<DoctorAllAppointmentsComponent>;
  let component: DoctorAllAppointmentsComponent;
  let doctors: FakeDoctorService;
  let keycloakEvent: ReturnType<typeof signal<{ type: KeycloakEventType }>>;
  let navigations: unknown[][];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const child = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(type))?.componentInstance as T;
  const lastListCall = () => doctors.listCalls[doctors.listCalls.length - 1];

  beforeEach(() => {
    doctors = new FakeDoctorService();
    keycloakEvent = signal({ type: KeycloakEventType.Ready });
    TestBed.configureTestingModule({
      imports: [DoctorAllAppointmentsComponent],
      providers: [
        provideRouter([]),
        { provide: DoctorService, useValue: doctors },
        { provide: KEYCLOAK_EVENT_SIGNAL, useValue: keycloakEvent },
      ],
    });
    TestBed.overrideComponent(DoctorAllAppointmentsComponent, {
      remove: { imports: [PatientQuickSearchComponent, ExportModalComponent] },
      add: { imports: [StubQuickSearchComponent, StubExportModalComponent] },
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(DoctorAllAppointmentsComponent);
    component = fixture.componentInstance;
  });

  it('tras la señal de Keycloak carga una sola vez las citas del médico y las de hoy', () => {
    fixture.detectChanges();
    keycloakEvent.set({ type: KeycloakEventType.AuthRefreshSuccess });
    fixture.detectChanges();

    expect(doctors.listCalls).toEqual([
      [
        0,
        4,
        {
          patientId: undefined,
          date: undefined,
          state: undefined,
          sortDirection: 'desc',
        },
      ],
    ]);
    expect(doctors.todayCalls).toEqual([['d1', 0, 200, { date: TODAY }]]);
  });

  it('si no se identifica al médico vuelve al inicio sin consultar citas', () => {
    doctors.me$ = of(null);
    fixture.detectChanges();

    expect(navigations).toEqual([['/']]);
    expect(doctors.listCalls).toEqual([]);
  });

  it('marca como pasadas las citas anteriores a hoy que no se cancelaron', () => {
    fixture.detectChanges();

    const rows = Array.from(el().querySelectorAll('h3')).map((h) =>
      h.textContent!.replace(/\s+/g, ' ').trim()
    );
    expect(rows).toContain('Paciente a1 Paz (pasada)');
    expect(rows).toContain('Paciente a2 Paz');
  });

  it('aplicar filtros consulta desde la primera página conservando al paciente elegido', () => {
    fixture.detectChanges();
    child(StubQuickSearchComponent).patientSelected.emit({
      id: 'p1',
      firstName: 'Luis',
      lastName: 'Paz',
    } as PatientQuickResult);

    child(FiltersPanelComponent).apply.emit({
      date: '2026-11-02',
      status: 'ATENDIDA',
    });

    expect(lastListCall()).toEqual([
      0,
      4,
      {
        patientId: 'p1',
        date: '2026-11-02',
        state: 'ATENDIDA',
        sortDirection: 'desc',
      },
    ]);
  });

  it('al elegir un paciente muestra sus citas y al quitarlo vuelve a todas, sin perder los filtros', () => {
    fixture.detectChanges();
    child(FiltersPanelComponent).apply.emit({ date: '', status: 'AGENDADA' });

    child(StubQuickSearchComponent).patientSelected.emit({
      id: 'p1',
      firstName: 'Luis',
      lastName: 'Paz',
    } as PatientQuickResult);
    fixture.detectChanges();
    expect(text()).toContain('Citas de Luis Paz');
    expect(lastListCall()[2]).toMatchObject({
      patientId: 'p1',
      state: 'AGENDADA',
    });

    child(StubQuickSearchComponent).cleared.emit();
    expect(lastListCall()[2]).toMatchObject({
      patientId: undefined,
      state: 'AGENDADA',
    });
  });

  it('al cambiar de página conserva paciente y filtros', () => {
    fixture.detectChanges();
    child(FiltersPanelComponent).apply.emit({ date: '2026-11-02', status: '' });

    child(PaginationComponent).pageChange.emit(2);

    expect(lastListCall()).toEqual([
      2,
      4,
      {
        patientId: undefined,
        date: '2026-11-02',
        state: undefined,
        sortDirection: 'desc',
      },
    ]);
  });

  it('sin citas que coincidan lo indica; si la carga falla muestra el error', () => {
    doctors.list$ = of(page([]));
    fixture.detectChanges();
    expect(text()).toContain(
      'No hay citas que coincidan con los filtros seleccionados'
    );

    doctors.list$ = throwError(() => ({ message: 'Servicio no disponible' }));
    component.onPageChange(1);
    fixture.detectChanges();
    expect(text()).toContain('Servicio no disponible');
  });

  it('solo permite exportar si hoy hay citas no canceladas, y abre el reporte con las de hoy', () => {
    doctors.today$ = of(page([appointment('t1', TODAY, 'CANCELADA')]));
    fixture.detectChanges();
    expect(text()).toContain('no es posible exportar');

    doctors.today$ = of(page([appointment('t2', TODAY, 'AGENDADA')]));
    const fresh = TestBed.createComponent(DoctorAllAppointmentsComponent);
    fresh.detectChanges();
    Array.from((fresh.nativeElement as HTMLElement).querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Exportar Citas'))!
      .click();
    fresh.detectChanges();

    const modal = fresh.debugElement.query(
      By.directive(StubExportModalComponent)
    ).componentInstance as StubExportModalComponent;
    expect(modal.idDoctor).toBe('d1');
    expect(modal.doctorName).toBe('Dra. Ana Ruiz');
    expect(modal.appointments.map((a) => a.idAppointment)).toEqual(['t2']);

    modal.closed.emit();
    fresh.detectChanges();
    expect(
      fresh.debugElement.query(By.directive(StubExportModalComponent))
    ).toBeNull();
  });
});
