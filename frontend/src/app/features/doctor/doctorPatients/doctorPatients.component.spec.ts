import {
  Component,
  contentChild,
  output,
  signal,
  TemplateRef,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgTemplateOutlet } from '@angular/common';
import { By } from '@angular/platform-browser';
import { DoctorPatientsComponent } from './doctorPatients.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientBrowserComponent } from '../../../designSystem/organisms/patientBrowser/patientBrowser.component';
import { PaginatedState } from '../../../shared/helpers/paginatedState';
import { MedicalRecord } from '../../../shared/models/dtos/medicalRecord.dto';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { ClinicalHistoryListComponent } from '../components/clinicalHistoryList/clinicalHistoryList.component';

/** Buscador falso: solo muestra la columna lateral que recibe. */
@Component({
  selector: 'app-patient-browser',
  imports: [NgTemplateOutlet],
  template: '<ng-container [ngTemplateOutlet]="sideColumn()" />',
})
class StubBrowserComponent {
  sideColumn = contentChild.required<TemplateRef<unknown>>('sideColumn');
  patientChanged = output<Patient | null>();
}

class FakeDoctorService {
  readonly medicalRecordsState = new PaginatedState<MedicalRecord>();
  readonly isLoadingRecords = signal(false);
  recordCalls: [string, number][] = [];
  resets = 0;

  loadMedicalRecordsByPatient(id: string, pageNumber = 0) {
    this.recordCalls.push([id, pageNumber]);
  }
  resetMedicalRecords() {
    this.resets++;
  }
}

/** Pruebas de la vista de pacientes del médico: historial de consultas. */
describe('DoctorPatientsComponent', () => {
  let fixture: ComponentFixture<DoctorPatientsComponent>;
  let doctors: FakeDoctorService;

  const child = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(type)).componentInstance as T;
  const changePatient = (patient: Patient | null) =>
    child(StubBrowserComponent).patientChanged.emit(patient);

  beforeEach(() => {
    doctors = new FakeDoctorService();
    TestBed.configureTestingModule({
      imports: [DoctorPatientsComponent],
      providers: [{ provide: DoctorService, useValue: doctors }],
    });
    TestBed.overrideComponent(DoctorPatientsComponent, {
      remove: { imports: [PatientBrowserComponent] },
      add: { imports: [StubBrowserComponent] },
    });
    fixture = TestBed.createComponent(DoctorPatientsComponent);
    fixture.detectChanges();
  });

  it('al seleccionar un paciente carga y pagina su historial de consultas', () => {
    changePatient({ id: 'p1' } as Patient);
    child(ClinicalHistoryListComponent).pageChange.emit(1);

    expect(doctors.recordCalls).toEqual([
      ['p1', 0],
      ['p1', 1],
    ]);
  });

  it('sin paciente limpia el historial y no pagina', () => {
    changePatient({ id: 'p1' } as Patient);
    changePatient(null);
    child(ClinicalHistoryListComponent).pageChange.emit(1);

    expect(doctors.resets).toBe(1);
    expect(doctors.recordCalls).toEqual([['p1', 0]]);
  });

  it('al salir de la vista limpia el historial', () => {
    fixture.destroy();

    expect(doctors.resets).toBe(1);
  });
});
