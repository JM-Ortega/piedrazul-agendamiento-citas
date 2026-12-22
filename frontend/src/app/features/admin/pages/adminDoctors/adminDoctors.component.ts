import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideCalendar,
  LucideCheck,
  LucideDynamicIcon,
  LucideEdit3,
  LucideSave,
  LucideStethoscope,
} from '@lucide/angular';
import { forkJoin, Observable } from 'rxjs';
import { AppService } from '../../../../core/services/app.service';
import { ButtonComponent } from '../../../../designSystem/atoms/button/button.component';
import { TooltipDirective } from '../../../../designSystem/atoms/tooltip/tooltip.directive';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';
import {
  SortControlComponent,
  SortDirection,
  SortOption,
} from '../../../../designSystem/molecules/sortControl/sortControl.component';
import { toggleInArray } from '../../../../shared/helpers/arrayUtils';
import { PaginationMeta } from '../../../../shared/helpers/paginatedState';
import { scrollToElementById } from '../../../../shared/helpers/scrollToElement';
import {
  getSpecialtiesMeta,
  getSpecialtyMeta,
  SpecialtyMeta,
} from '../../../../shared/helpers/specialtyCatalog';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';
import { DoctorAdminDto } from '../../models/dtos/DoctorAdminDto';
import { AdminService } from '../../service/admin.service';

@Component({
  selector: 'app-admin-doctors',
  templateUrl: './adminDoctors.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LucideCalendar,
    LucideCheck,
    LucideEdit3,
    LucideSave,
    LucideStethoscope,
    LucideDynamicIcon,
    ButtonComponent,
    PaginationComponent,
    SortControlComponent,
    TooltipDirective,
  ],
})
export class AdminDoctorsComponent implements OnInit {
  private adminService = inject(AdminService);
  public router = inject(Router);
  private appService = inject(AppService);

  specialtiesList = signal<SpecialtyMeta[]>([]);
  loadingSpecialties = signal(false);
  errorSpecialties = signal('');
  // ── State ─────────────────────────────────────────────────────────────────
  doctors = signal<DoctorAdminDto[]>([]);
  pagination = signal<PaginationMeta | null>(null);
  loading = signal(false);
  errorCarga = signal('');
  editingDoctorId = signal<string | null>(null);
  editingSpecialties = signal<string[]>([]);
  editingHasScheduler = signal(false);
  savingDoctorId = signal<string | null>(null);

  // ── Ordenamiento ──────────────────────────────────────────────────────────
  sortField = signal('lastName');
  sortDirection = signal<SortDirection>('asc');

  readonly sortOptions: SortOption[] = [
    { value: 'firstName', label: 'Nombre' },
    { value: 'lastName', label: 'Apellido' },
    { value: 'documentId', label: 'Documento' },
  ];

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnInit(): void {
    this.loadDoctors();
    this.loadSpecialties();
  }

  private loadSpecialties(): void {
    this.loadingSpecialties.set(true);
    this.adminService.getAllSpecialties().subscribe({
      next: (names) => {
        this.specialtiesList.set(getSpecialtiesMeta(names));
        this.loadingSpecialties.set(false);
      },
      error: () => {
        this.errorSpecialties.set('No se pudieron cargar las especialidades.');
        this.loadingSpecialties.set(false);
      },
    });
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.edit-container')) {
      this.handleCancel();
    }
  }

  // ── Data ──────────────────────────────────────────────────────────────────
  loadDoctors(pageNumber = 0): void {
    this.loading.set(true);
    this.errorCarga.set('');
    const sort = `${this.sortField()},${this.sortDirection()}`;
    this.adminService.getDoctorsAdmin(pageNumber, 4, sort).subscribe({
      next: (page) => {
        this.doctors.set(page.content);
        this.pagination.set({
          pageNumber: page.pageNumber,
          pageSize: page.pageSize,
          totalElements: page.totalElements,
          totalPages: page.totalPages,
          first: page.first,
          last: page.last,
        });
        this.loading.set(false);
      },
      error: () => {
        this.errorCarga.set('Error al cargar los médicos. Intente de nuevo.');
        this.loading.set(false);
      },
    });
  }

  onPageChange(pageNumber: number): void {
    this.loadDoctors(pageNumber);
  }
  onSortFieldChange(field: string): void {
    this.sortField.set(field);
    this.loadDoctors(0);
  }

  onSortDirectionChange(direction: SortDirection): void {
    this.sortDirection.set(direction);
    this.loadDoctors(0);
  }
  // ── Edit ──────────────────────────────────────────────────────────────────
  handleEdit(doctor: DoctorAdminDto): void {
    this.editingDoctorId.set(doctor.id);
    this.editingSpecialties.set([...doctor.specialties]);
    this.editingHasScheduler.set(doctor.roles.includes('SCHEDULER'));
    scrollToElementById(`doctor-card-${doctor.id}`);
  }
  handleCancel(): void {
    this.editingDoctorId.set(null);
    this.editingSpecialties.set([]);
    this.editingHasScheduler.set(false);
  }

  handleSave(doctor: DoctorAdminDto): void {
    if (this.editingSpecialties().length === 0) {
      alert('Debe seleccionar al menos una especialidad');
      return;
    }

    this.savingDoctorId.set(doctor.id);

    const currentSpecialties = doctor.specialties;
    const newSpecialties = this.editingSpecialties();

    const specialtiesChanged =
      newSpecialties.length !== currentSpecialties.length ||
      newSpecialties.some((s) => !currentSpecialties.includes(s));

    const hadScheduler = doctor.roles
      .map((r) => r.toUpperCase())
      .includes('SCHEDULER');
    const wantsScheduler = this.editingHasScheduler();

    const calls: Observable<void>[] = [];

    if (specialtiesChanged)
      calls.push(
        this.adminService.changeSpecialties(doctor.id, newSpecialties)
      );
    if (!hadScheduler && wantsScheduler)
      calls.push(this.adminService.giveDoctorSchedulerRole(doctor.documentId));
    if (hadScheduler && !wantsScheduler)
      calls.push(
        this.adminService.revokeDoctorSchedulerRole(doctor.documentId)
      );

    if (calls.length === 0) {
      this.savingDoctorId.set(null);
      this.handleCancel();
      return;
    }
    forkJoin(calls).subscribe({
      next: async () => {
        this.doctors.update((list) =>
          list.map((d) => {
            if (d.id !== doctor.id) return d;
            const updatedRoles = wantsScheduler
              ? [...new Set([...d.roles, 'SCHEDULER'])]
              : d.roles.filter((r) => r.toUpperCase() !== 'SCHEDULER');
            return {
              ...d,
              specialties: newSpecialties,
              roles: updatedRoles as DoctorAdminDto['roles'],
            };
          })
        );

        // Refresh del token solo si cambió el rol
        const roleChanged = hadScheduler !== wantsScheduler;
        if (roleChanged) {
          await this.appService.refreshRoles();
        }

        this.savingDoctorId.set(null);
        this.handleCancel();
      },
      error: (err: AppError) => {
        this.savingDoctorId.set(null);
        // Alguna llamada pudo aplicarse antes del error: se recarga la página
        // actual para reflejar lo que quedó en el backend. El error se asigna
        // después porque loadDoctors limpia errorCarga al empezar.
        this.loadDoctors(this.pagination()?.pageNumber ?? 0);
        this.errorCarga.set(err.message);
      },
    });
  }

  toggleSpecialty(name: string): void {
    this.editingSpecialties.update((prev) => toggleInArray(prev, name));
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  isEditing(doctorId: string): boolean {
    return this.editingDoctorId() === doctorId;
  }

  hasScheduler(doctor: DoctorAdminDto): boolean {
    return doctor.roles.includes('SCHEDULER');
  }

  getSpecialtyIcon(name: string) {
    return getSpecialtyMeta(name).icon;
  }

  getSpecialtyColor(name: string): string {
    return getSpecialtyMeta(name).color;
  }

  getSpecialtyName(value: string): string {
    return getSpecialtyMeta(value).label;
  }
}
