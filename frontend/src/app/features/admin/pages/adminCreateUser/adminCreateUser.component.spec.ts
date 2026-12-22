import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AdminCreateUserComponent } from './adminCreateUser.component';
import { AdminService } from '../../service/admin.service';
import { CreateUserRequestDto } from '../../models/dtos/CreateUserRequestDto';
import { UserForm } from '../../models/interfaces/UserForm';

/** Fecha local `yyyy-mm-dd` desplazada `days` días respecto a hoy. */
function isoFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const BASIC_DATA: Partial<UserForm> = {
  documentId: '1061234567',
  identificationType: 'CEDULA',
  password: 'secreto1',
  firstName: '  Ana ',
  lastName: 'Ruiz ',
  email: ' ana.ruiz@correo.com ',
  phone: '3001234567',
};

const DOCTOR_DATA: Partial<UserForm> = {
  specialty: ['TERAPIA_NEURAL'],
  laborStart: isoFromToday(1),
  laborEnd: isoFromToday(365),
};

const SCHEDULE_DATA: Partial<UserForm> = {
  startTime: '07:00',
  endTime: '12:00',
  interval: 30,
  workDays: [1, 3],
  bookingWindowWeeks: 4,
};

class FakeAdminService {
  documentTypes$: Observable<string[]> = of(['CEDULA', 'PASAPORTE']);
  create$: Observable<void> = of(undefined);
  created: CreateUserRequestDto[] = [];

  specialties$: Observable<string[]> = of(['TERAPIA_NEURAL', 'QUIROPRAXIA']);

  getAllSpecialties() {
    return this.specialties$;
  }
  getAllDocumentTypes() {
    return this.documentTypes$;
  }
  createUser(payload: CreateUserRequestDto) {
    this.created.push(payload);
    return this.create$;
  }
}

/** Pruebas de la página de creación de usuarios del sistema. */
describe('AdminCreateUserComponent', () => {
  let fixture: ComponentFixture<AdminCreateUserComponent>;
  let component: AdminCreateUserComponent;
  let admin: FakeAdminService;
  let navigations: unknown[][];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;
  /** Llena el formulario como si el usuario lo hubiera diligenciado. */
  const fill = (...parts: Partial<UserForm>[]) =>
    Object.assign(component.userForm, ...parts);
  const submit = () => {
    button('Crear Usuario').click();
    fixture.detectChanges();
  };
  const confirm = () => {
    submit();
    button('Confirmar y Crear').click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    admin = new FakeAdminService();
    TestBed.configureTestingModule({
      imports: [AdminCreateUserComponent],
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

    fixture = TestBed.createComponent(AdminCreateUserComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('solo muestra los datos del médico cuando se elige ese rol', () => {
    fixture.detectChanges();
    expect(text()).not.toContain('Información del Médico');

    button('Médico / Terapista').click();
    fixture.detectChanges();

    expect(component.selectedRoles).toEqual(['scheduler', 'doctor']);
    expect(text()).toContain('Información del Médico');
    expect(text()).toContain('Quiropraxia');
  });

  it('no permite dejar al usuario sin ningún rol', () => {
    fixture.detectChanges();

    button('Agendador').click();

    expect(component.selectedRoles).toEqual(['scheduler']);
  });

  it('si no cargan los tipos de documento lo avisa', () => {
    admin.documentTypes$ = throwError(() => ({ message: 'Sin catálogo' }));
    fixture.detectChanges();

    expect(text()).toContain('Sin catálogo');
  });

  it('si no cargan las especialidades lo avisa en la sección del médico, no como error de creación', () => {
    admin.specialties$ = throwError(() => ({
      message: 'No se pudieron cargar las especialidades.',
    }));
    fixture.detectChanges();
    button('Médico / Terapista').click();
    fixture.detectChanges();

    expect(text()).toContain('No se pudieron cargar las especialidades.');
    expect(text()).not.toContain('Cargando especialidades...');
    expect(component.submitError).toBeNull();
    expect(el().querySelector('#submit-error-banner')).toBeNull();
  });

  it('con errores no abre la confirmación y hace scroll al primer error del formulario', () => {
    fixture.detectChanges();
    button('Médico / Terapista').click();
    vi.runAllTimers();
    fill(BASIC_DATA);
    const getById = vi.spyOn(document, 'getElementById');

    submit();
    vi.runAllTimers();

    expect(el().querySelector('app-create-user-confirm-modal')).toBeNull();
    expect(text()).toContain('Debe seleccionar al menos una especialidad.');
    expect(getById).toHaveBeenCalledWith('error-anchor-specialty');
    expect(getById).not.toHaveBeenCalledWith('documentId');
  });

  it('tras un intento fallido, tocar un campo del horario revalida todo el grupo', () => {
    fixture.detectChanges();
    component.onDoctorFormChange({ startTime: '07:00' });
    expect(component.errors).toEqual({});

    button('Médico / Terapista').click();
    fill(BASIC_DATA, DOCTOR_DATA);
    submit();
    component.onDoctorFormChange({ endTime: '12:00' });

    expect(component.errors['interval']).toBeDefined();
    expect(component.errors['workDays']).toBeDefined();
    expect(component.errors['bookingWindowWeeks']).toBeDefined();
    expect(component.errors['startTime']).toBeUndefined();
  });

  it('con datos válidos pide confirmación y "Revisar" vuelve sin crear', () => {
    fixture.detectChanges();
    fill(BASIC_DATA);

    submit();
    expect(text()).toContain('Confirmar Creación');

    button('Revisar').click();
    fixture.detectChanges();
    expect(component.showConfirmModal).toBe(false);
    expect(admin.created).toEqual([]);
  });

  it('un agendador se envía sin datos de médico y con los textos recortados', () => {
    fixture.detectChanges();
    fill(BASIC_DATA);

    confirm();

    expect(admin.created).toEqual([
      {
        user: {
          identification: '1061234567',
          identificationType: 'CEDULA',
          phone: '3001234567',
          firstName: 'Ana',
          lastName: 'Ruiz',
          email: 'ana.ruiz@correo.com',
          password: 'secreto1',
        },
        doctor: null,
        patient: null,
        roles: ['SCHEDULER'],
      },
    ]);
  });

  it('un médico con horario envía sus días como horarios del backend', () => {
    fixture.detectChanges();
    button('Médico / Terapista').click();
    fill(BASIC_DATA, DOCTOR_DATA, SCHEDULE_DATA);

    confirm();

    expect(admin.created[0].roles).toEqual(['DOCTOR', 'SCHEDULER']);
    expect(admin.created[0].doctor).toEqual({
      specialty: ['TERAPIA_NEURAL'],
      laborStart: DOCTOR_DATA.laborStart,
      laborEnd: DOCTOR_DATA.laborEnd,
      appointmentInterval: 30,
      schedules: [
        { workday: 'LUNES', startTime: '07:00:00', endTime: '12:00:00' },
        { workday: 'MIERCOLES', startTime: '07:00:00', endTime: '12:00:00' },
      ],
      bookingWindowWeeks: 4,
    });
  });

  it('un médico sin horario se envía sin intervalo, días ni ventana de reserva', () => {
    fixture.detectChanges();
    button('Médico / Terapista').click();
    button('Agendador').click();
    fill(BASIC_DATA, DOCTOR_DATA);

    confirm();

    expect(admin.created[0].roles).toEqual(['DOCTOR']);
    expect(admin.created[0].doctor).toMatchObject({
      appointmentInterval: null,
      schedules: [],
      bookingWindowWeeks: null,
    });
  });

  it('al crear con éxito vuelve a la lista de usuarios, igual que "Volver"', () => {
    fixture.detectChanges();
    fill(BASIC_DATA);

    confirm();
    expect(navigations).toEqual([['/admin/usuarios']]);

    button('Volver a Gestión de Usuarios').click();
    expect(navigations).toEqual([['/admin/usuarios'], ['/admin/usuarios']]);
  });

  it('si la creación falla muestra el error y permite reintentar', () => {
    admin.create$ = throwError(() => ({ message: 'El documento ya existe' }));
    fixture.detectChanges();
    fill(BASIC_DATA);

    confirm();

    expect(text()).toContain('El documento ya existe');
    expect(navigations).toEqual([]);
    expect(button('Crear Usuario').disabled).toBe(false);
  });
});
