import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, throwError } from 'rxjs';
import {
  UnscheduledAttendanceStart,
  UnscheduledPatientSearchComponent,
} from './unscheduledPatientSearch.component';
import { DoctorService } from '../../../../../core/services/doctor.service';
import { PatientAppointmentService } from '../../../../../core/services/patient.service';
import { Patient } from '../../../../../shared/models/interfaces/patient.model';
import { SearchSuggestionsComponent } from '../../../../../designSystem/organisms/searchSuggestions/searchSuggestions.component';
import { SelectComponent } from '../../../../../designSystem/atoms/select/select.component';

/** Nacido el 1 de enero de hace 40 años: la edad es siempre 40. */
const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: `${new Date().getFullYear() - 40}-01-01`,
};

const SPECIALTIES = [
  { value: 'TERAPIA_NEURAL', label: 'Terapia Neural' },
  { value: 'QUIROPRAXIA', label: 'Quiropraxia' },
];

class FakeDoctorService {
  lookup$: Observable<Patient | null> = of(PATIENT);
  lookups: string[] = [];
  getPatientByDocument(document: string) {
    this.lookups.push(document);
    return this.lookup$;
  }
  getPatientSuggestionsByDocument() {
    return of([]);
  }
}

class FakePatientAppointmentService {
  patientIds: string[] = [];
  getScheduledAppointments(patientId: string) {
    this.patientIds.push(patientId);
    return of({
      content: [
        {
          idAppointment: 'c1',
          date: '2026-07-20',
          startTime: '08:30:00',
          doctorName: 'Ana Ruiz',
        },
      ],
      totalElements: 1,
    });
  }
}

/** Pruebas del buscador de pacientes para la atención sin cita. */
describe('UnscheduledPatientSearchComponent', () => {
  let fixture: ComponentFixture<UnscheduledPatientSearchComponent>;
  let component: UnscheduledPatientSearchComponent;
  let doctors: FakeDoctorService;
  let appointments: FakePatientAppointmentService;
  let found: UnscheduledAttendanceStart[];
  let notFound: string[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const continueButton = () =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continuar')
    );
  const search = (document = '1061234567') => {
    const searcher = fixture.debugElement.query(
      By.directive(SearchSuggestionsComponent)
    ).componentInstance as SearchSuggestionsComponent<unknown, Patient>;
    searcher.searchQuery.set(document);
    searcher.onSearchExact();
    fixture.detectChanges();
  };

  beforeEach(() => {
    doctors = new FakeDoctorService();
    appointments = new FakePatientAppointmentService();
    TestBed.configureTestingModule({
      imports: [UnscheduledPatientSearchComponent],
      providers: [
        { provide: DoctorService, useValue: doctors },
        { provide: PatientAppointmentService, useValue: appointments },
      ],
    });
    fixture = TestBed.createComponent(UnscheduledPatientSearchComponent);
    component = fixture.componentInstance;
    component.specialtyOptions = SPECIALTIES;
    found = [];
    notFound = [];
    component.found.subscribe((f) => found.push(f));
    component.notFound.subscribe((d) => notFound.push(d));
    fixture.detectChanges();
  });

  it('con el paciente encontrado muestra sus datos y continúa con el primer tipo de atención', () => {
    search();

    expect(doctors.lookups).toEqual(['1061234567']);
    expect(text()).toContain('Paciente Encontrado');
    expect(text()).toContain('Luis Paz');
    expect(text()).toContain('Masculino');
    expect(text()).toContain('40 años');

    continueButton()!.click();
    expect(found).toEqual([{ patient: PATIENT, specialty: 'TERAPIA_NEURAL' }]);
  });

  it('muestra las citas agendadas del paciente encontrado', () => {
    expect(appointments.patientIds).toEqual([]);
    search();
    fixture.detectChanges();

    expect(appointments.patientIds).toEqual(['p1']);
    expect(text()).toContain('Citas agendadas');
    expect(text()).toContain('Ana Ruiz');
  });

  it('continúa con el tipo de atención que elija el médico', () => {
    search();

    fixture.debugElement
      .query(By.directive(SelectComponent))
      .componentInstance.valueChange.emit('QUIROPRAXIA');
    continueButton()!.click();

    expect(found[0].specialty).toBe('QUIROPRAXIA');
  });

  it('sin tipos de atención disponibles no deja continuar', () => {
    component.specialtyOptions = [];
    search();

    expect(continueButton()!.disabled).toBe(true);
    component.onContinue();
    expect(found).toEqual([]);
  });

  it('si el paciente no existe avisa con el documento buscado, tanto con respuesta vacía como con PATIENT_NOT_FOUND', () => {
    doctors.lookup$ = of(null);
    search('111222');

    doctors.lookup$ = throwError(() => ({
      errorCode: 'PATIENT_NOT_FOUND',
      message: 'No existe',
    }));
    search('333444');

    expect(notFound).toEqual(['111222', '333444']);
    expect(text()).not.toContain('Paciente Encontrado');
  });

  it('si la búsqueda falla por otro motivo muestra el error y no avisa nada', () => {
    doctors.lookup$ = throwError(() => ({
      errorCode: 'SERVER_ERROR',
      message: 'Servicio no disponible',
    }));
    search();

    expect(text()).toContain('Servicio no disponible');
    expect(notFound).toEqual([]);
    expect(found).toEqual([]);
  });

  it('al volver a escribir oculta el paciente encontrado', () => {
    search();

    fixture.debugElement
      .query(By.directive(SearchSuggestionsComponent))
      .componentInstance.queryChanged.emit('10612');
    fixture.detectChanges();

    expect(text()).not.toContain('Paciente Encontrado');
    expect(component.selectedSpecialty()).toBe('');
  });
});
