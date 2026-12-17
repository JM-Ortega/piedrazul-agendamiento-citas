import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { PatientBrowserComponent } from './patientBrowser.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientService } from '../../../core/services/register.service';
import { PatientQuickSearchComponent } from '../patientQuickSearch/patientQuickSearch.component';
import { AppointmentsPatient } from '../../../shared/models/dtos/appointments.dto';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { PatientInfoCardComponent } from '../patientInfoCard/patientInfoCard.component';
import { PatientAppointmentsTableComponent } from '../patientAppointmentsTable/patientAppointmentsTable.component';

@Component({ selector: 'app-patient-quick-search', template: '' })
class StubQuickSearchComponent {
  @Input() selectedPatient: PatientQuickResult | null = null;
  @Input() ctaLabel = '';
  @Input() clearLabel = '';
  @Input() disabled = false;
  @Output() patientSelected = new EventEmitter<PatientQuickResult>();
  @Output() cleared = new EventEmitter<void>();
}

const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1990-05-10',
};

function page<T>(content: T[], pageNumber = 0): PageResponse<T> {
  return {
    content,
    pageNumber,
    pageSize: 5,
    totalElements: 12,
    totalPages: 3,
    first: pageNumber === 0,
    last: false,
    empty: content.length === 0,
  };
}

const APPOINTMENT = {
  idAppointment: 'a1',
  date: '2026-11-02',
  startTime: '07:30:00',
  appointmentState: 'ATENDIDA',
  doctorName: 'Dra. Ana Ruiz',
  specialty: 'TERAPIA_NEURAL',
} as AppointmentsPatient;

class FakeDoctorService {
  patient$: (id: string) => Observable<Patient> = (id) =>
    of({ ...PATIENT, id });
  appointments$: Observable<PageResponse<AppointmentsPatient>> = of(
    page([APPOINTMENT])
  );
  appointmentCalls: [string, number, number][] = [];

  getPatientById(id: string) {
    return this.patient$(id);
  }
  getPatientAppointments(id: string, pageNumber: number, size: number) {
    this.appointmentCalls.push([id, pageNumber, size]);
    return this.appointments$;
  }
}

class FakePatientService {
  documentTypes = signal<string[]>([]);
  sexOptions = signal<string[]>([]);
  loadDocumentTypes(): void {
  }
  loadSexOptions(): void {
  }
}

/** Pruebas del buscador de pacientes: selección por URL, datos y citas. */
describe('PatientBrowserComponent', () => {
  let fixture: ComponentFixture<PatientBrowserComponent>;
  let component: PatientBrowserComponent;
  let doctors: FakeDoctorService;
  let queryParams: BehaviorSubject<ParamMap>;
  let changes: (string | null)[];
  let navigations: { commands: unknown[]; extras: unknown }[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const child = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(type))?.componentInstance as T;
  /** Simula la URL con `?paciente=<id>` (o sin él). */
  const openPatient = (id: string | null) => {
    queryParams.next(convertToParamMap(id ? { paciente: id } : {}));
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    doctors = new FakeDoctorService();
    queryParams = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [PatientBrowserComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams } },
        { provide: DoctorService, useValue: doctors },
        { provide: PatientService, useValue: new FakePatientService() },
      ],
    });
    TestBed.overrideComponent(PatientBrowserComponent, {
      remove: { imports: [PatientQuickSearchComponent] },
      add: { imports: [StubQuickSearchComponent] },
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(PatientBrowserComponent);
    component = fixture.componentInstance;
    changes = [];
    component.patientChanged.subscribe((p) => changes.push(p?.id ?? null));
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('sin paciente en la URL invita a seleccionar uno y no consulta nada', () => {
    expect(text()).toContain('Seleccione un paciente');
    expect(doctors.appointmentCalls).toEqual([]);
  });

  it('elegir o quitar un paciente solo cambia el parámetro de la URL', () => {
    child(StubQuickSearchComponent).patientSelected.emit({
      id: 'p7',
    } as PatientQuickResult);
    child(StubQuickSearchComponent).cleared.emit();

    expect(navigations.map((n) => n.extras)).toEqual([
      {
        relativeTo: TestBed.inject(ActivatedRoute),
        queryParams: { paciente: 'p7' },
      },
      {
        relativeTo: TestBed.inject(ActivatedRoute),
        queryParams: { paciente: null },
      },
    ]);
  });

  it('con un paciente en la URL carga sus datos y sus citas, y avisa al padre', () => {
    openPatient('p1');

    expect(child(PatientInfoCardComponent).patient().firstName).toBe('Luis');
    expect(child(StubQuickSearchComponent).selectedPatient).toEqual(PATIENT);
    expect(doctors.appointmentCalls).toEqual([['p1', 0, 5]]);
    expect(changes.at(-1)).toBe('p1');

    openPatient(null);
    expect(changes.at(-1)).toBeNull();
  });

  it('si el paciente no carga muestra el error', () => {
    doctors.patient$ = () =>
      throwError(() => ({ message: 'Paciente no encontrado' }));
    openPatient('p404');

    expect(text()).toContain('Paciente no encontrado');
    expect(doctors.appointmentCalls).toEqual([]);
  });

  it('si fallan las citas muestra su error sin ocultar el resto del paciente', () => {
    doctors.appointments$ = throwError(() => ({
      message: 'No se pudieron cargar las citas',
    }));
    openPatient('p1');

    expect(text()).toContain('No se pudieron cargar las citas');
    expect(child(PatientInfoCardComponent)).toBeDefined();
  });

  it('pagina las citas', () => {
    openPatient('p1');

    child(PatientAppointmentsTableComponent).pageChange.emit(2);

    expect(doctors.appointmentCalls).toEqual([
      ['p1', 0, 5],
      ['p1', 2, 5],
    ]);
  });

  it('cambiar de paciente descarta la carga del anterior', () => {
    const slow = new Subject<Patient>();
    doctors.patient$ = (id) =>
      id === 'p1' ? slow : of({ ...PATIENT, id, firstName: 'Ana' });
    openPatient('p1');
    openPatient('p2');

    slow.next(PATIENT);
    fixture.detectChanges();

    expect(component.patient()!.id).toBe('p2');
    expect(doctors.appointmentCalls).toEqual([['p2', 0, 5]]);
  });

  it('al guardar los datos del paciente los muestra y avisa durante 3,5 s', () => {
    openPatient('p1');

    child(PatientInfoCardComponent).saved.emit({
      ...PATIENT,
      phone: '3109876543',
    });
    fixture.detectChanges();
    expect(component.patient()!.phone).toBe('3109876543');
    expect(text()).toContain('Datos del paciente actualizados correctamente.');

    vi.advanceTimersByTime(3500);
    expect(component.toastMessage()).toBe('');
  });

  it('con infoExpanded muestra los datos desplegados', () => {
    openPatient('p1');
    expect(text()).not.toContain('Fecha de Nacimiento');

    openPatient(null);
    fixture.componentRef.setInput('infoExpanded', true);
    openPatient('p1');
    expect(text()).toContain('Fecha de Nacimiento');
  });

  it('mientras se editan sus datos no deja quitar al paciente', () => {
    openPatient('p1');
    child(PatientInfoCardComponent).isEditingPatient.set(true);
    fixture.detectChanges();

    expect(child(StubQuickSearchComponent).disabled).toBe(true);
    child(StubQuickSearchComponent).cleared.emit();
    expect(navigations).toEqual([]);
  });
});
