import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  of,
  Subject,
  tap,
  throwError,
} from 'rxjs';
import { DoctorDashboardComponent } from './doctorDashboard.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { DoctorDailySummary } from '../../../shared/models/dtos/doctorDailySummary.dto';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { todayInColombia } from '../../../shared/helpers/transformDateLocal';
import { Doctor } from '../../../shared/models/interfaces/doctor.model';
import { PaginationComponent } from '../../../designSystem/molecules/pagination/pagination.component';
import { DailySummaryCardComponent } from '../../../designSystem/organisms/dailySummaryCard/dailySummaryCard.component';
import { PatientQuickSearchComponent } from '../../../designSystem/organisms/patientQuickSearch/patientQuickSearch.component';
import { ConfirmModalComponent } from '../../../designSystem/organisms/confirmModal/confirmModal.component';

@Component({ selector: 'app-patient-quick-search', template: '' })
class StubQuickSearchComponent {
  @Input() selectedPatient: PatientQuickResult | null = null;
  @Output() patientSelected = new EventEmitter<PatientQuickResult>();
  @Output() cleared = new EventEmitter<void>();
}

const TODAY = todayInColombia();

const PATIENT: PatientQuickResult = {
  id: 'p1',
  identification: 'doc-a2',
  firstName: 'Luis',
  lastName: 'Paz',
};

const appointment = (
  idAppointment: string,
  appointmentState: AppointmentsPatient['appointmentState'],
  startTime: string,
  date = TODAY
): AppointmentsPatient => ({
  idAppointment,
  date,
  startTime,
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
    pageSize: 10,
    totalElements: content.length,
    totalPages: 1,
    first: true,
    last: true,
    empty: content.length === 0,
  };
}

const DOCTOR = {
  id: 'd1',
  name: 'Dra. Ana Ruiz',
  specialty: ['TERAPIA_NEURAL', 'QUIROPRAXIA'],
} as Doctor;

const SUMMARY: DoctorDailySummary = {
  date: TODAY,
  attended: 1,
  pending: 2,
  total: 4,
};

class FakeDoctorService {
  me$: Observable<Doctor> = of(DOCTOR);
  agenda$: Observable<PageResponse<AppointmentsPatient>> = of(
    page([
      appointment('a1', 'ATENDIDA', '07:00:00'),
      appointment('a2', 'AGENDADA', '09:00:00'),
      appointment('a3', 'CANCELADA', '06:30:00'),
      appointment('a4', 'AGENDADA', '08:00:00'),
      appointment('a5', 'AGENDADA', '10:00:00', '2020-01-01'),
    ])
  );
  unassisted$: Observable<void> = of(undefined);
  summary$: Observable<DoctorDailySummary> = of(SUMMARY);
  dailySummary = signal<DoctorDailySummary | null>(null);
  summaryCalls: string[] = [];
  agendaCalls: [string, number, number][] = [];
  unassistedCalls: [string, string][] = [];
  patientAgenda$: Observable<PageResponse<AppointmentsPatient>> = of(
    page([appointment('a2', 'AGENDADA', '09:00:00')])
  );
  patientAgendaCalls: unknown[][] = [];

  getMe() {
    return this.me$;
  }
  getDoctorDailyAgenda(date: string, pageNumber: number, size: number) {
    this.agendaCalls.push([date, pageNumber, size]);
    return this.agenda$;
  }
  getAppointmentsByDoctor(...args: unknown[]) {
    this.patientAgendaCalls.push(args);
    return this.patientAgenda$;
  }
  getDoctorDailySummary(date: string) {
    this.summaryCalls.push(date);
    return this.summary$.pipe(tap((s) => this.dailySummary.set(s)));
  }
  updateAppointmentAsUnassisted(id: string, outcome: string) {
    this.unassistedCalls.push([id, outcome]);
    return this.unassisted$;
  }
}

/** Pruebas del panel del médico con su agenda del día. */
describe('DoctorDashboardComponent', () => {
  let fixture: ComponentFixture<DoctorDashboardComponent>;
  let component: DoctorDashboardComponent;
  let doctors: FakeDoctorService;
  let breakpoint: BehaviorSubject<{ matches: boolean }>;
  let navigations: { commands: unknown[]; extras: unknown }[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;
  const modal = () =>
    fixture.debugElement.query(By.directive(ConfirmModalComponent))
      .componentInstance as ConfirmModalComponent;
  const search = () =>
    fixture.debugElement.query(By.directive(StubQuickSearchComponent))
      .componentInstance as StubQuickSearchComponent;
  const selectPatient = () => {
    search().patientSelected.emit(PATIENT);
    fixture.detectChanges();
  };
  const shownAppointments = () =>
    component.todaysAppointments().map((a) => a.idAppointment);
  const summaryCards = () =>
    fixture.debugElement.queryAll(By.directive(DailySummaryCardComponent));
  const summaryCard = () =>
    summaryCards()[0].componentInstance as DailySummaryCardComponent;
  /** Simula salir del panel y volver: el router lo destruye y lo crea. */
  const leaveAndReturn = () => {
    fixture.destroy();
    fixture = TestBed.createComponent(DoctorDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  /** Abre el menú de estado de una cita y elige el resultado. */
  const chooseOutcome = (id: string, label: 'Atender' | 'No asistió') => {
    component.toggleCardDropdown(id);
    fixture.detectChanges();
    Array.from(el().querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === label)!
      .click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    doctors = new FakeDoctorService();
    breakpoint = new BehaviorSubject<{ matches: boolean }>({ matches: true });
    TestBed.configureTestingModule({
      imports: [DoctorDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DoctorService, useValue: doctors },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => breakpoint },
        },
      ],
    });
    TestBed.overrideComponent(DoctorDashboardComponent, {
      remove: { imports: [PatientQuickSearchComponent] },
      add: { imports: [StubQuickSearchComponent] },
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(DoctorDashboardComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('muestra al médico y su agenda de hoy sin canceladas, primero las agendadas por hora', () => {
    fixture.detectChanges();

    expect(doctors.agendaCalls).toEqual([[TODAY, 0, 10]]);
    expect(text()).toContain('Bienvenido, Dra. Ana Ruiz');
    expect(text()).toContain('Terapia Neural, Quiropraxia');
    expect(component.todaysAppointments().map((a) => a.idAppointment)).toEqual([
      'a4',
      'a2',
      'a1',
    ]);
  });

  it('sin citas para hoy lo indica; si la agenda falla muestra el error', () => {
    doctors.agenda$ = of(page([]));
    fixture.detectChanges();
    expect(text()).toContain('No tiene citas programadas para hoy');

    doctors.agenda$ = throwError(() => ({ message: 'Servicio no disponible' }));
    component.onPageChange(0);
    fixture.detectChanges();
    expect(text()).toContain('Servicio no disponible');
  });

  it('si no se puede identificar al médico vuelve al inicio', () => {
    doctors.me$ = throwError(() => ({ message: 'Sesión vencida' }));
    fixture.detectChanges();

    expect(navigations).toEqual([{ commands: ['/'], extras: undefined }]);
    expect(doctors.agendaCalls).toEqual([]);
  });

  it('al cambiar de página pide esa página de la agenda', () => {
    fixture.detectChanges();

    fixture.debugElement
      .query(By.directive(PaginationComponent))
      .componentInstance.pageChange.emit(2);

    expect(doctors.agendaCalls[1]).toEqual([TODAY, 2, 10]);
  });

  it('atender una cita pide confirmación y lleva a su control médico sin cambiar su estado', () => {
    fixture.detectChanges();
    chooseOutcome('a2', 'Atender');
    expect(text()).toContain('¿Deseas atender esta cita?');

    modal().confirmed.emit();

    expect(navigations).toEqual([
      { commands: ['medico/control-medico/', 'a2'], extras: undefined },
    ]);
    expect(doctors.unassistedCalls).toEqual([]);
    expect(component.showConfirmModal()).toBe(false);
  });

  it('marcar que no asistió actualiza la cita y recarga la agenda', () => {
    fixture.detectChanges();
    chooseOutcome('a2', 'No asistió');

    modal().confirmed.emit();

    expect(doctors.unassistedCalls).toEqual([['a2', 'NO_ASISTIO']]);
    expect(doctors.agendaCalls.length).toBe(2);
    expect(doctors.summaryCalls.length).toBe(2);
    expect(component.showConfirmModal()).toBe(false);
  });

  it('si marcar la inasistencia falla lo avisa y deja la confirmación abierta para reintentar', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    doctors.unassisted$ = throwError(() => ({ message: 'La cita ya cambió' }));
    fixture.detectChanges();
    chooseOutcome('a2', 'No asistió');

    modal().confirmed.emit();

    expect(alert).toHaveBeenCalledWith('La cita ya cambió');
    expect(component.showConfirmModal()).toBe(true);
    expect(component.isMarkingAttended()).toBe(false);
  });

  it('desde una cita atendida edita su control médico o agenda otra; también abre la atención sin cita', () => {
    fixture.detectChanges();

    button('Ver y editar').click();
    button('Nueva cita').click();
    component.goToUnscheduledAttention();

    expect(navigations).toEqual([
      {
        commands: ['/medico/control-medico', 'a1'],
        extras: { queryParams: { modo: 'editar' } },
      },
      {
        commands: ['/medico/nueva-cita'],
        extras: {
          state: {
            documentNumber: 'doc-a1',
            specialty: 'TERAPIA_NEURAL',
            idDoctor: 'd1',
          },
        },
      },
      { commands: ['/medico/atencion-sin-cita'], extras: undefined },
    ]);
  });

  // ── Resumen del día ──────────────────────────────────────────────

  it('al entrar consulta una sola vez el resumen de hoy: cargando y luego las cifras', () => {
    const response = new Subject<DoctorDailySummary>();
    doctors.summary$ = response;
    fixture.detectChanges();

    expect(doctors.summaryCalls).toEqual([TODAY]);
    expect(summaryCard().loading()).toBe(true);
    expect(summaryCard().summary()).toBeNull();

    response.next(SUMMARY);
    fixture.detectChanges();
    expect(summaryCard().loading()).toBe(false);
    expect(summaryCard().summary()).toEqual(SUMMARY);
  });

  it('al volver al panel consulta de nuevo y conserva las cifras mientras tanto', () => {
    fixture.detectChanges();
    const response = new Subject<DoctorDailySummary>();
    doctors.summary$ = response;
    leaveAndReturn();

    expect(doctors.summaryCalls).toEqual([TODAY, TODAY]);
    expect(summaryCard().loading()).toBe(true);
    expect(summaryCard().summary()).toEqual(SUMMARY);

    const updated = { ...SUMMARY, attended: 2, pending: 1 };
    response.next(updated);
    fixture.detectChanges();
    expect(summaryCard().summary()).toEqual(updated);
  });

  it('no muestra un resumen guardado de otro día', () => {
    doctors.dailySummary.set({ ...SUMMARY, date: '2020-01-01' });
    doctors.summary$ = new Subject();
    fixture.detectChanges();
    expect(summaryCard().summary()).toBeNull();
  });

  it('sin citas lo indica en el resumen', () => {
    doctors.summary$ = of({ date: TODAY, attended: 0, pending: 0, total: 0 });
    fixture.detectChanges();
    expect(text()).toContain('Hoy no tienes citas agendadas');
  });

  it('si el resumen falla la agenda sigue disponible y se puede reintentar', () => {
    doctors.summary$ = throwError(() => ({ message: 'Error' }));
    fixture.detectChanges();
    expect(text()).toContain('No se pudo cargar el resumen');
    expect(text()).toContain('Paciente a2');
    expect(component.errorCarga()).toBe('');

    doctors.summary$ = of(SUMMARY);
    button('Reintentar').click();
    fixture.detectChanges();
    expect(summaryCard().error()).toBe(false);
    expect(summaryCard().summary()).toEqual(SUMMARY);
  });

  it('una consulta nueva cancela la anterior, y salir del panel cancela la que esté en curso', () => {
    const first = new Subject<DoctorDailySummary>();
    const second = new Subject<DoctorDailySummary>();
    doctors.summary$ = first;
    fixture.detectChanges();
    doctors.summary$ = second;
    component.refreshSummary();

    expect(first.observed).toBe(false);
    expect(second.observed).toBe(true);

    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('muestra una sola tarjeta de resumen: propia en escritorio e incrustada en móvil', () => {
    fixture.detectChanges();
    expect(summaryCards().length).toBe(1);
    expect(summaryCard().embedded()).toBe(false);

    breakpoint.next({ matches: false });
    fixture.detectChanges();
    expect(summaryCards().length).toBe(1);
    expect(summaryCard().embedded()).toBe(true);
    expect(doctors.summaryCalls.length).toBe(1);
  });

  // ── Búsqueda de paciente en las citas de hoy ─────────────────────

  it('al elegir un paciente pide sus citas con este médico y la fecha de hoy', () => {
    fixture.detectChanges();
    selectPatient();

    expect(doctors.patientAgendaCalls).toEqual([
      ['d1', 0, 10, { patientId: 'p1', date: TODAY }],
    ]);
    expect(shownAppointments()).toEqual(['a2']);
    expect(text()).toContain('Citas de Hoy de Luis Paz');
    expect(search().selectedPatient).toEqual(PATIENT);
  });

  it('conserva al paciente y la fecha al cambiar de página y tras marcar una inasistencia', () => {
    fixture.detectChanges();
    selectPatient();

    component.onPageChange(1);
    chooseOutcome('a2', 'No asistió');
    modal().confirmed.emit();

    const filters = { patientId: 'p1', date: TODAY };
    expect(doctors.patientAgendaCalls.slice(1)).toEqual([
      ['d1', 1, 10, filters],
      ['d1', 0, 10, filters],
    ]);
    expect(doctors.agendaCalls.length).toBe(1);
  });

  it('si el paciente no tiene citas hoy lo indica con su nombre', () => {
    doctors.patientAgenda$ = of(page([]));
    fixture.detectChanges();
    selectPatient();
    expect(text()).toContain(
      'Luis Paz no tiene citas programadas con usted para hoy'
    );
  });

  it('al quitar el paciente vuelve a toda la agenda de hoy', () => {
    fixture.detectChanges();
    selectPatient();

    search().cleared.emit();
    fixture.detectChanges();

    expect(doctors.agendaCalls).toEqual([
      [TODAY, 0, 10],
      [TODAY, 0, 10],
    ]);
    expect(search().selectedPatient).toBeNull();
    expect(shownAppointments()).toEqual(['a4', 'a2', 'a1']);
  });

  it('si la búsqueda falla muestra el error, no que el paciente esté sin citas', () => {
    doctors.patientAgenda$ = throwError(() => ({
      message: 'Servicio no disponible',
    }));
    fixture.detectChanges();
    selectPatient();

    expect(text()).toContain('Servicio no disponible');
    expect(text()).toContain('No se pudieron cargar las citas');
    expect(text()).not.toContain('no tiene citas');
  });

  it('mientras carga atenúa la lista, y una respuesta tardía no pisa la última consulta', () => {
    fixture.detectChanges();
    const late = new Subject<PageResponse<AppointmentsPatient>>();
    doctors.patientAgenda$ = late;
    selectPatient();
    expect(el().querySelector('[aria-busy="true"]')).not.toBeNull();

    search().cleared.emit();
    fixture.detectChanges();
    expect(late.observed).toBe(false);
    expect(shownAppointments()).toEqual(['a4', 'a2', 'a1']);
  });

  it('si pasa la medianoche en Colombia con el panel abierto, busca en el nuevo día', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T04:59:00Z')); // 20 dic, 23:59
    leaveAndReturn();
    expect(doctors.agendaCalls.at(-1)![0]).toBe('2026-12-20');

    vi.setSystemTime(new Date('2026-12-21T05:01:00Z')); // 21 dic, 00:01
    selectPatient();
    expect(doctors.patientAgendaCalls.at(-1)![3]).toEqual({
      patientId: 'p1',
      date: '2026-12-21',
    });
    expect(doctors.summaryCalls.at(-1)).toBe('2026-12-21');
  });
});
