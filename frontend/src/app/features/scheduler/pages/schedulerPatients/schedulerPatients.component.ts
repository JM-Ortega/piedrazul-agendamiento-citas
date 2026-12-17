import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LucideUserPlus, LucideUsers } from '@lucide/angular';
import { PageBannerComponent } from '../../../../designSystem/molecules/pageBanner/pageBanner.component';
import { PatientBrowserComponent } from '../../../../designSystem/organisms/patientBrowser/patientBrowser.component';

/**
 * Vista "Pacientes" del agendador: acceso a la creación de pacientes y
 * búsqueda para ver y editar su información y consultar sus citas.
 */
@Component({
  selector: 'app-scheduler-patients',
  standalone: true,
  imports: [
    LucideUserPlus,
    LucideUsers,
    PageBannerComponent,
    PatientBrowserComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './schedulerPatients.component.html',
})
export class SchedulerPatientsComponent {
  private router = inject(Router);

  /**
   * Abre la página para crear un paciente.
   */
  navigateToCreate(): void {
    this.router.navigate(['/agendador/pacientes/crear']);
  }
}
