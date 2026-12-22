import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AdminPatientsComponent } from './adminPatients.component';
import { AdminService } from '../../service/admin.service';
import { PageResponse } from '../../../../shared/models/dtos/pageResponse.dto';
import { Patient } from '../../../../shared/models/interfaces/patient.model';
import { SystemPatient } from '../../../../shared/models/interfaces/systemPatient.model';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';
import { SearchInputComponent } from '../../../../designSystem/molecules/searchInput/searchInput.component';

function page(
  content: SystemPatient[],
  totalElements = content.length
): PageResponse<SystemPatient> {
  return {
    content,
    pageNumber: 0,
    pageSize: 7,
    totalElements,
    totalPages: Math.ceil(totalElements / 7),
    first: true,
    last: totalElements <= 7,
    empty: content.length === 0,
  };
}

const PATIENTS: SystemPatient[] = [
  {
    id: 'p1',
    firstName: 'Ana',
    lastName: 'Ruiz',
    documentId: '1061',
    accountEnabled: true,
  },
  {
    id: 'p2',
    firstName: 'Luis',
    lastName: 'Paz',
    documentId: '1062',
    accountEnabled: false,
  },
];

const DETAIL: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061',
  firstName: 'Ana',
  lastName: 'Ruiz',
  phone: '3001234567',
  sex: 'FEMENINO',
  birthDate: '1990-05-10',
  email: 'ana.ruiz@correo.com',
};

class FakeAdminService {
  search$: Observable<PageResponse<SystemPatient>> = of(page(PATIENTS, 9));
  detail$: Observable<Patient> = of(DETAIL);
  action$: Observable<void> = of(undefined);
  searchCalls: [string, number][] = [];
  detailCalls: string[] = [];
  accountCalls: string[] = [];

  searchPatients(term: string, pageNumber: number) {
    this.searchCalls.push([term, pageNumber]);
    return this.search$;
  }
  getPatientDetail(documentId: string) {
    this.detailCalls.push(documentId);
    return this.detail$;
  }
  activatePatient(id: string) {
    this.accountCalls.push(`activar ${id}`);
    return this.action$;
  }
  deactivatePatient(id: string) {
    this.accountCalls.push(`bloquear ${id}`);
    return this.action$;
  }
}

/** Pruebas de la página de pacientes: búsqueda, detalle y bloqueo o reactivación de la cuenta. */
describe('AdminPatientsComponent', () => {
  let fixture: ComponentFixture<AdminPatientsComponent>;
  let component: AdminPatientsComponent;
  let admin: FakeAdminService;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const search = (term: string) => {
    fixture.debugElement
      .query(By.directive(SearchInputComponent))
      .componentInstance.searchChange.emit(term);
    fixture.detectChanges();
  };
  /** Busca y selecciona el paciente indicado de la lista de resultados. */
  const selectPatient = (name: string) => {
    search('ruiz');
    button(name)!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    admin = new FakeAdminService();
    TestBed.configureTestingModule({
      imports: [AdminPatientsComponent],
      providers: [{ provide: AdminService, useValue: admin }],
    });
    fixture = TestBed.createComponent(AdminPatientsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('antes de buscar invita a escribir y no consulta al backend', () => {
    expect(text()).toContain('Escriba un nombre o documento');
    expect(admin.searchCalls).toEqual([]);
  });

  it('busca desde la primera página, muestra el estado de cada cuenta y pagina con el mismo término', () => {
    search('ruiz');

    expect(admin.searchCalls).toEqual([['ruiz', 0]]);
    expect(text()).toContain('9 resultados encontrados');
    expect(button('Ana Ruiz')!.textContent).toContain('Activo');
    expect(button('Luis Paz')!.textContent).toContain('Bloqueado');

    fixture.debugElement
      .query(By.directive(PaginationComponent))
      .componentInstance.pageChange.emit(1);
    expect(admin.searchCalls).toEqual([
      ['ruiz', 0],
      ['ruiz', 1],
    ]);
  });

  it('borrar el término limpia los resultados sin consultar al backend', () => {
    search('ruiz');
    search('');

    expect(component.results()).toEqual([]);
    expect(component.pagination()).toBeNull();
    expect(text()).toContain('Escriba un nombre o documento');
    expect(admin.searchCalls.length).toBe(1);
  });

  it('si la búsqueda falla lo avisa y no deja los resultados de la búsqueda anterior', () => {
    search('ruiz');
    admin.search$ = throwError(() => ({ message: 'Error' }));
    search('paz');

    expect(component.results()).toEqual([]);
    expect(component.pagination()).toBeNull();
    expect(component.loading()).toBe(false);
    expect(text()).toContain('No se pudo realizar la búsqueda de pacientes.');
    expect(text()).not.toContain('No se encontraron pacientes.');
  });

  it('al seleccionar un paciente carga su detalle por documento; la X quita la selección', () => {
    const detail$ = new Subject<Patient>();
    admin.detail$ = detail$;
    selectPatient('Ana Ruiz');

    expect(admin.detailCalls).toEqual(['1061']);
    expect(text()).toContain('Cargando información del paciente...');

    detail$.next(DETAIL);
    fixture.detectChanges();
    expect(text()).toContain('CC 1061');
    expect(text()).toContain('3001234567');
    expect(text()).toContain('ana.ruiz@correo.com');
    expect(text()).toContain('Mujer');
    expect(text()).not.toContain('Teléfono del Acudiente');

    el()
      .querySelector<HTMLButtonElement>('[aria-label="Quitar selección"]')!
      .click();
    fixture.detectChanges();
    expect(component.selectedPatient()).toBeNull();
    expect(text()).toContain('Seleccione un paciente');
  });

  it('la edad no cuenta como cumplido un cumpleaños que es mañana', () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const birthDate = `${tomorrow.getFullYear() - 30}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    admin.detail$ = of({ ...DETAIL, birthDate });

    selectPatient('Ana Ruiz');

    expect(component.age()).toBe(29);
  });

  it('si el detalle falla lo avisa', () => {
    admin.detail$ = throwError(() => new Error('500'));
    selectPatient('Ana Ruiz');

    expect(text()).toContain(
      'No se pudo cargar el detalle completo del paciente.'
    );
  });

  it('bloquear pide confirmación y actualiza lista y selección; reactivar usa su propio endpoint', () => {
    selectPatient('Ana Ruiz');

    button('Bloquear Paciente')!.click();
    fixture.detectChanges();
    expect(text()).toContain('¿Bloquear a Ana Ruiz?');

    button('Sí, Bloquear')!.click();
    fixture.detectChanges();
    expect(admin.accountCalls).toEqual(['bloquear p1']);
    expect(component.pendingAction()).toBeNull();
    expect(component.results()[0].accountEnabled).toBe(false);
    expect(component.isBanned()).toBe(true);

    button('Reactivar Paciente')!.click();
    fixture.detectChanges();
    button('Sí, Reactivar')!.click();
    expect(admin.accountCalls).toEqual(['bloquear p1', 'activar p1']);
    expect(component.selectedPatient()!.accountEnabled).toBe(true);
  });

  it('si el cambio de estado falla muestra el error y no cambia la cuenta; Cancelar no llama al backend', () => {
    selectPatient('Ana Ruiz');

    component.openConfirm('deactivate');
    fixture.detectChanges();
    button('Cancelar')!.click();
    expect(admin.accountCalls).toEqual([]);
    expect(component.pendingAction()).toBeNull();

    admin.action$ = throwError(() => ({ message: 'No autorizado' }));
    component.openConfirm('deactivate');
    fixture.detectChanges();
    button('Sí, Bloquear')!.click();
    fixture.detectChanges();

    expect(text()).toContain('No autorizado');
    expect(component.pendingAction()).toBeNull();
    expect(component.isBanned()).toBe(false);
  });
});
