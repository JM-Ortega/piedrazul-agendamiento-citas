import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AdminUsersComponent } from './adminUsers.component';
import { AdminService } from '../../service/admin.service';
import { SystemUser } from '../../models/interfaces/systemUser.model';
import { PageResponse } from '../../../../shared/models/dtos/pageResponse.dto';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';
import { SortControlComponent } from '../../../../designSystem/molecules/sortControl/sortControl.component';

function page<T>(
  content: T[],
  pageNumber = 0,
  totalPages = 1
): PageResponse<T> {
  return {
    content,
    pageNumber,
    pageSize: 6,
    totalElements: totalPages * 6,
    totalPages,
    first: pageNumber === 0,
    last: pageNumber === totalPages - 1,
    empty: content.length === 0,
  };
}

const USERS: SystemUser[] = [
  {
    id: 'u1',
    firstName: 'Ana',
    lastName: 'Ruiz',
    documentId: '111',
    roles: ['doctor'],
  },
  {
    id: 'u2',
    firstName: 'Luis',
    lastName: 'Paz',
    documentId: '222',
    roles: ['scheduler'],
  },
  {
    id: 'u3',
    firstName: 'Eva',
    lastName: 'Mora',
    documentId: '333',
    roles: ['DOCTOR', 'SCHEDULER', 'ADMIN'] as unknown as SystemUser['roles'],
  },
];

/** Doble de AdminService: distingue la carga de la lista (paginada) de la de estadísticas (1000). */
class FakeAdminService {
  list$: Observable<PageResponse<SystemUser>> = of(page(USERS, 0, 3));
  stats$: Observable<PageResponse<SystemUser>> = of(page(USERS));
  listCalls: { page: number; size: number; sort?: string }[] = [];
  statsCalls = 0;

  getSystemUsers(page: number, size: number, sort?: string) {
    if (size === 1000) {
      this.statsCalls++;
      return this.stats$;
    }
    this.listCalls.push({ page, size, sort });
    return this.list$;
  }
}

/** Pruebas de la página de usuarios del sistema: carga, estadísticas, orden y paginación. */
describe('AdminUsersComponent', () => {
  let fixture: ComponentFixture<AdminUsersComponent>;
  let admin: FakeAdminService;
  let navigations: unknown[][];

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const child = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(type)).componentInstance as T;
  const lastListCall = () => admin.listCalls[admin.listCalls.length - 1];

  beforeEach(() => {
    admin = new FakeAdminService();
    TestBed.configureTestingModule({
      imports: [AdminUsersComponent],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: admin },
      ],
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(AdminUsersComponent);
  });

  it('al iniciar pide la primera página ordenada por nombre y muestra las tarjetas', () => {
    fixture.detectChanges();

    expect(admin.listCalls).toEqual([
      { page: 0, size: 6, sort: 'firstName,asc' },
    ]);
    expect(text()).toContain('Usuarios (18)');
    expect(text()).toContain('Ana Ruiz');
    expect(text()).toContain('Eva Mora');
  });

  it('las estadísticas cuentan todos los usuarios por combinación de roles, sin importar mayúsculas', () => {
    admin.list$ = of(page([USERS[0]]));
    fixture.detectChanges();
    const c = fixture.componentInstance;

    expect(admin.statsCalls).toBe(1);
    expect([c.doctorsCount(), c.schedulersCount(), c.bothCount()]).toEqual([
      1, 1, 1,
    ]);
  });

  it('cada tarjeta muestra solo los roles de médico y agendador', () => {
    admin.list$ = of(page([USERS[2]]));
    fixture.detectChanges();

    const badges = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('h3 + div span')
    ).map((s) => s.textContent!.trim());
    expect(badges).toEqual(['Médico', 'Agendador']);
  });

  it('si la carga falla muestra el error del backend y no el estado vacío', () => {
    admin.list$ = throwError(() => ({ message: 'Servicio no disponible' }));
    fixture.detectChanges();

    expect(text()).toContain('Servicio no disponible');
    expect(text()).not.toContain('No hay usuarios registrados');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('sin usuarios muestra el estado vacío', () => {
    admin.list$ = of(page<SystemUser>([]));
    fixture.detectChanges();

    expect(text()).toContain('No hay usuarios registrados');
  });

  it('cambiar de página conserva el orden; cambiar el orden vuelve a la primera página', () => {
    fixture.detectChanges();

    child(PaginationComponent).pageChange.emit(2);
    expect(lastListCall()).toEqual({ page: 2, size: 6, sort: 'firstName,asc' });

    child(SortControlComponent).fieldChange.emit('lastName');
    expect(lastListCall()).toEqual({ page: 0, size: 6, sort: 'lastName,asc' });

    child(SortControlComponent).directionChange.emit('desc');
    expect(lastListCall()).toEqual({ page: 0, size: 6, sort: 'lastName,desc' });
  });

  it('"Crear Usuario" lleva al formulario de creación', () => {
    fixture.detectChanges();

    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    )
      .find((b) => b.textContent?.includes('Crear Usuario'))!
      .click();

    expect(navigations).toEqual([['/admin/usuarios/crear']]);
  });
});
