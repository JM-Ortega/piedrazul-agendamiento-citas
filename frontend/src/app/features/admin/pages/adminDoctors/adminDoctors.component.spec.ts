import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AdminDoctorsComponent } from './adminDoctors.component';
import { AdminService } from '../../service/admin.service';
import { AppService } from '../../../../core/services/app.service';
import { DoctorAdminDto } from '../../models/dtos/DoctorAdminDto';
import { PageResponse } from '../../../../shared/models/dtos/pageResponse.dto';

function page(content: DoctorAdminDto[]): PageResponse<DoctorAdminDto> {
  return {
    content,
    pageNumber: 0,
    pageSize: 4,
    totalElements: content.length,
    totalPages: 1,
    first: true,
    last: true,
    empty: content.length === 0,
  };
}

const DOCTORS: DoctorAdminDto[] = [
  {
    id: 'd1',
    firstName: 'Ana',
    lastName: 'Ruiz',
    documentId: '111',
    roles: ['DOCTOR'],
    specialties: ['TERAPIA_NEURAL'],
  },
  {
    id: 'd2',
    firstName: 'Luis',
    lastName: 'Paz',
    documentId: '222',
    roles: ['DOCTOR', 'SCHEDULER'],
    specialties: ['QUIROPRAXIA'],
  },
];

class FakeAdminService {
  list$: Observable<PageResponse<DoctorAdminDto>> = of(page(DOCTORS));
  roleChange$: Observable<void> = of(undefined);
  listCalls: [number, number, string][] = [];
  calls: string[] = [];

  getDoctorsAdmin(pageNumber: number, size: number, sort: string) {
    this.listCalls.push([pageNumber, size, sort]);
    return this.list$;
  }
  getAllSpecialties() {
    return of(['TERAPIA_NEURAL', 'QUIROPRAXIA']);
  }
  changeSpecialties(id: string, specialties: string[]) {
    this.calls.push(`especialidades ${id}: ${specialties.join(',')}`);
    return of(undefined);
  }
  giveDoctorSchedulerRole(documentId: string) {
    this.calls.push(`dar agendador ${documentId}`);
    return this.roleChange$;
  }
  revokeDoctorSchedulerRole(documentId: string) {
    this.calls.push(`quitar agendador ${documentId}`);
    return of(undefined);
  }
}

class FakeAppService {
  refreshCalls = 0;
  refreshRoles() {
    this.refreshCalls++;
    return Promise.resolve();
  }
}

/** Pruebas de la página de médicos: edición de especialidades y del rol de agendador. */
describe('AdminDoctorsComponent', () => {
  let fixture: ComponentFixture<AdminDoctorsComponent>;
  let component: AdminDoctorsComponent;
  let admin: FakeAdminService;
  let app: FakeAppService;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string, root: Element = el()) =>
    Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;
  const card = (id: string) => el().querySelector(`#doctor-card-${id}`)!;
  const edit = (id: string) => {
    button('Editar', card(id)).click();
    fixture.detectChanges();
  };
  const save = async (id: string) => {
    button('Guardar', card(id)).click();
    // Deja correr el guardado (incluye el `await refreshRoles()`); no se usa
    // whenStable porque esperaría también la animación de scroll de handleEdit.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  beforeEach(() => {
    admin = new FakeAdminService();
    app = new FakeAppService();
    TestBed.configureTestingModule({
      imports: [AdminDoctorsComponent],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: admin },
        { provide: AppService, useValue: app },
      ],
    });
    fixture = TestBed.createComponent(AdminDoctorsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => vi.restoreAllMocks());

  it('al iniciar pide 4 médicos ordenados por apellido', () => {
    fixture.detectChanges();

    expect(admin.listCalls).toEqual([[0, 4, 'lastName,asc']]);
    expect(text()).toContain('Ana Ruiz');
    expect(text()).toContain('Luis Paz');
  });

  it('si la carga falla muestra su aviso y no el estado vacío', () => {
    admin.list$ = throwError(() => new Error('500'));
    fixture.detectChanges();

    expect(text()).toContain('Error al cargar los médicos. Intente de nuevo.');
    expect(text()).not.toContain('No hay médicos registrados');
  });

  it('Editar muestra las especialidades y el rol actuales; Cancelar o un clic fuera la cierran', () => {
    fixture.detectChanges();
    edit('d2');

    expect(component.isEditing('d2')).toBe(true);
    expect(button('Quiropraxia', card('d2')).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(
      button('Terapia Neural', card('d2')).getAttribute('aria-pressed')
    ).toBe('false');
    expect(component.editingHasScheduler()).toBe(true);

    button('Cancelar', card('d2')).click();
    fixture.detectChanges();
    expect(component.editingDoctorId()).toBeNull();

    edit('d2');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(component.editingDoctorId()).toBeNull();
  });

  it('guardar sin cambios no llama al backend y cierra la edición', async () => {
    fixture.detectChanges();
    edit('d1');

    await save('d1');

    expect(admin.calls).toEqual([]);
    expect(component.editingDoctorId()).toBeNull();
  });

  it('cambiar especialidades y dar el rol de agendador actualiza la tarjeta y refresca los roles', async () => {
    fixture.detectChanges();
    edit('d1');
    button('Quiropraxia', card('d1')).click();
    button('Agendador', card('d1')).click();

    await save('d1');

    expect(admin.calls).toEqual([
      'especialidades d1: TERAPIA_NEURAL,QUIROPRAXIA',
      'dar agendador 111',
    ]);
    expect(component.doctors()[0]).toEqual({
      ...DOCTORS[0],
      roles: ['DOCTOR', 'SCHEDULER'],
      specialties: ['TERAPIA_NEURAL', 'QUIROPRAXIA'],
    });
    expect(app.refreshCalls).toBe(1);
    expect(component.savingDoctorId()).toBeNull();
    expect(component.editingDoctorId()).toBeNull();
  });

  it('quitar el rol de agendador usa su propio endpoint', async () => {
    fixture.detectChanges();
    edit('d2');
    button('Agendador', card('d2')).click();

    await save('d2');

    expect(admin.calls).toEqual(['quitar agendador 222']);
    expect(component.doctors()[1].roles).toEqual(['DOCTOR']);
    expect(app.refreshCalls).toBe(1);
  });

  it('cambiar solo especialidades no refresca los roles', async () => {
    fixture.detectChanges();
    edit('d2');
    button('Terapia Neural', card('d2')).click();

    await save('d2');

    expect(admin.calls).toEqual([
      'especialidades d2: QUIROPRAXIA,TERAPIA_NEURAL',
    ]);
    expect(app.refreshCalls).toBe(0);
  });

  it('no deja guardar a un médico sin especialidades', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    fixture.detectChanges();
    edit('d1');
    button('Terapia Neural', card('d1')).click();

    await save('d1');

    expect(alert).toHaveBeenCalledWith(
      'Debe seleccionar al menos una especialidad'
    );
    expect(admin.calls).toEqual([]);
    expect(component.isEditing('d1')).toBe(true);
  });

  it('si el guardado falla a medias muestra el error, libera el botón y recarga lo que quedó en el backend', async () => {
    fixture.detectChanges();
    edit('d1');
    button('Quiropraxia', card('d1')).click();
    button('Agendador', card('d1')).click();
    admin.roleChange$ = throwError(() => ({
      message: 'No se pudo asignar el rol',
    }));
    // El backend alcanzó a guardar las especialidades, pero no el rol.
    const savedInBackend = {
      ...DOCTORS[0],
      specialties: ['TERAPIA_NEURAL', 'QUIROPRAXIA'],
    };
    admin.list$ = of(page([savedInBackend, DOCTORS[1]]));

    await save('d1');

    expect(component.savingDoctorId()).toBeNull();
    expect(text()).toContain('No se pudo asignar el rol');
    expect(admin.listCalls).toEqual([
      [0, 4, 'lastName,asc'],
      [0, 4, 'lastName,asc'],
    ]);
    expect(component.doctors()[0]).toEqual(savedInBackend);
  });
});
