import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { DoctorDashboardComponent } from './doctorDashboard.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { Doctor } from '../../../shared/models/interfaces/doctor.model';
import { PaginationComponent } from '../../../designSystem/molecules/pagination/pagination.component';
import { ConfirmModalComponent } from '../../../designSystem/organisms/confirmModal/confirmModal.component';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const TODAY = todayIso();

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
  agendaCalls: [string, number, number][] = [];
  unassistedCalls: [string, string][] = [];

  getMe() {
    return this.me$;
  }
  getDoctorDailyAgenda(date: string, pageNumber: number, size: number) {
    this.agendaCalls.push([date, pageNumber, size]);
    return this.agenda$;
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
    TestBed.configureTestingModule({
      imports: [DoctorDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DoctorService, useValue: doctors },
      ],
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

  afterEach(() => vi.restoreAllMocks());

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
});
