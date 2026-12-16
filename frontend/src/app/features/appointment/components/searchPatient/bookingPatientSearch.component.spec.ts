import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingPatientSearchComponent } from './bookingPatientSearch.component';
import { BookingStateService } from '../../services/bookingState.service';
import { NuevaCitaService } from '../../services/nuevaCita.service';
import { Patient } from '../../../../shared/models/interfaces/patient.model';

const PATIENT = {
  id: 'p1',
  identification: '123456',
  firstName: 'Carlos',
} as Patient;

/** Pruebas de la búsqueda de paciente por documento (agendador). */
describe('BookingPatientSearchComponent', () => {
  let fixture: ComponentFixture<BookingPatientSearchComponent>;
  let component: BookingPatientSearchComponent;
  let state: BookingStateService;

  beforeEach(() => {
    window.scrollTo = (() => undefined) as typeof window.scrollTo;

    TestBed.configureTestingModule({
      imports: [BookingPatientSearchComponent],
      providers: [
        BookingStateService,
        { provide: NuevaCitaService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(BookingPatientSearchComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(BookingPatientSearchComponent);
    component = fixture.componentInstance;
    state = TestBed.inject(BookingStateService);
    fixture.detectChanges();
  });

  it('onFound guarda el paciente y el documento buscado', () => {
    component.onFound(PATIENT);

    expect(state.foundPatient()).toEqual(PATIENT);
    expect(state.patientId()).toBe('p1');
    expect(state.notFound()).toBe(false);
    expect(state.lastSearchedDocument()).toBe('123456');
  });

  it('onNotFound limpia el paciente, precarga el documento y emite patientMissing', () => {
    let missing = false;
    component.patientMissing.subscribe(() => (missing = true));
    state.foundPatient.set(PATIENT);

    component.onNotFound('999999');

    expect(state.foundPatient()).toBeNull();
    expect(state.notFound()).toBe(true);
    expect(state.patientForm().identification).toBe('999999');
    expect(state.lastSearchedDocument()).toBe('999999');
    expect(missing).toBe(true);
  });

  it('onQueryChanged oculta la tarjeta del paciente encontrado', () => {
    state.foundPatient.set(PATIENT);
    state.patientId.set('p1');

    component.onQueryChanged();

    expect(state.foundPatient()).toBeNull();
    expect(state.patientId()).toBeNull();
  });

  it('isNotFoundError solo reconoce PATIENT_NOT_FOUND', () => {
    expect(component.isNotFoundError({ errorCode: 'PATIENT_NOT_FOUND' })).toBe(
      true
    );
    expect(component.isNotFoundError({ errorCode: 'OTRO' })).toBe(false);
  });

  it('confirmPatient emite patientConfirmed', () => {
    let ok = false;
    component.patientConfirmed.subscribe(() => (ok = true));
    component.confirmPatient();
    expect(ok).toBe(true);
  });
});
