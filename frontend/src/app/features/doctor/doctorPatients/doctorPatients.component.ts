import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnDestroy,
} from '@angular/core';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientBrowserComponent } from '../../../designSystem/organisms/patientBrowser/patientBrowser.component';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { ClinicalHistoryListComponent } from '../components/clinicalHistoryList/clinicalHistoryList.component';

/**
 * Vista "Pacientes" del médico. Usa `app-patient-browser` para buscar, ver y
 * editar un paciente y sus citas, y le agrega su historial de consultas.
 */
@Component({
  selector: 'app-doctor-patients',
  templateUrl: './doctorPatients.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PatientBrowserComponent, ClinicalHistoryListComponent],
})
export class DoctorPatientsComponent implements OnDestroy {
  private doctorService = inject(DoctorService);

  private patientId: string | null = null;

  // Historial clínico (compartido con control médico)
  readonly records = this.doctorService.medicalRecordsState.content;
  readonly recordsPagination =
    this.doctorService.medicalRecordsState.pagination;
  readonly isLoadingRecords = this.doctorService.isLoadingRecords;

  /**
   * Limpia el historial clínico al salir de la vista.
   */
  ngOnDestroy(): void {
    this.doctorService.resetMedicalRecords();
  }

  /**
   * Carga el historial clínico del paciente seleccionado, o lo limpia si no hay.
   *
   * @param patient paciente seleccionado, o `null` si se quitó
   */
  onPatientChanged(patient: Patient | null): void {
    this.patientId = patient?.id ?? null;
    if (patient) {
      this.doctorService.loadMedicalRecordsByPatient(patient.id);
    } else {
      this.doctorService.resetMedicalRecords();
    }
  }

  /**
   * Carga otra página del historial clínico del paciente seleccionado.
   *
   * @param pageNumber número de página a solicitar, base 0
   */
  onRecordsPageChange(pageNumber: number): void {
    if (this.patientId) {
      this.doctorService.loadMedicalRecordsByPatient(
        this.patientId,
        pageNumber
      );
    }
  }
}
