import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { Observable, of, Subject } from 'rxjs';
import { DoctorMedicalHistoryComponent } from './medicalCheckUp.component';
import { AuthRecoveryService } from '../../../core/services/authRecovery.service';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientService } from '../../../core/services/register.service';
import { ConfirmModalComponent } from '../../../designSystem/organisms/confirmModal/confirmModal.component';
import { PaginatedState } from '../../../shared/helpers/paginatedState';
import { MedicalRecord } from '../../../shared/models/dtos/medicalRecord.dto';
import { UnscheduledAttention } from '../../../shared/models/dtos/unscheduledAttention.dto';
import { Patient } from '../../../shared/models/interfaces/patient.model';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const CONTEXT_KEY = 'doctor-unscheduled-attention-context';

const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1990-05-10',
  email: 'luis@correo.com',
};

const TODAYS_RECORD: MedicalRecord = {
  idClinicalHistory: 'c1',
  appointmentId: 'a1',
  attendedAt: `${todayIso()}T08:15:00`,
  doctorName: 'Dra. Ana Ruiz',
  description: 'Control médico de hoy.',
};
const OTHER_TODAYS_RECORD: MedicalRecord = {
  idClinicalHistory: 'c3',
  appointmentId: 'a2',
  attendedAt: `${todayIso()}T07:00:00`,
  doctorName: 'Dra. Ana Ruiz',
  description: 'Control médico de otra cita de hoy.',
};
const OLD_RECORD: MedicalRecord = {
  idClinicalHistory: 'c2',
  appointmentId: 'a0',
  attendedAt: '2020-01-10T09:00:00',
  doctorName: 'Dra. Ana Ruiz',
  description: 'Control médico anterior.',
};

class FakeDoctorService {
  readonly medicalRecordsState = new PaginatedState<MedicalRecord>();
  readonly isLoadingRecords = signal(false);
  records: MedicalRecord[] = [OLD_RECORD];
  save$: Observable<unknown> = of(undefined);
  calls: string[] = [];
  unscheduled: UnscheduledAttention[] = [];

  getPatientByAppointment(id: string) {
    this.calls.push(`paciente de la cita ${id}`);
    return of(PATIENT);
  }
  getPatientByDocument(document: string) {
    this.calls.push(`paciente con documento ${document}`);
    return of(PATIENT);
  }
  loadMedicalRecordsByPatient(id: string, pageNumber = 0) {
    this.calls.push(`controles de ${id} página ${pageNumber}`);
    this.medicalRecordsState.set({
      content: this.records,
      pageNumber,
      pageSize: 5,
      totalElements: this.records.length,
      totalPages: 1,
      first: true,
      last: true,
      empty: false,
    });
  }
  resetMedicalRecords() {
    this.medicalRecordsState.clear();
  }
  updateAppointmentAsAttended(id: string, description: string | null) {
    this.calls.push(`atendida ${id}: ${description}`);
    return this.save$;
  }
  updateCheckup(id: string, description: string | null) {
    this.calls.push(`editar control ${id}: ${description}`);
    return this.save$;
  }
  registerUnscheduledAttention(request: UnscheduledAttention) {
    this.unscheduled.push(request);
    return this.save$;
  }
}

/** Evita depender de Keycloak: estas pruebas no ejercitan la autenticación. */
class FakeAuthRecovery {
  readonly sessionInvalid = signal(false);
  readonly usable = computed(() => !this.sessionInvalid());
  /** Protecciones activas (protectInput sin soltar): el formulario las gestiona. */
  active = 0;
  protectInput(): () => void {
    this.active++;
    let released = false;
    return () => {
      if (!released) this.active--;
      released = true;
    };
  }
  login(): void {
    /* sin uso en las pruebas */
  }
}

class FakePatientService {
  documentTypes = signal<string[]>([]);
  sexOptions = signal<string[]>([]);
  loadDocumentTypes(): void {
    /* sin uso en las pruebas */
  }
  loadSexOptions(): void {
    /* sin uso en las pruebas */
  }
}

/** Pruebas del registro y la edición del control médico de una atención. */
describe('DoctorMedicalHistoryComponent', () => {
  let auth: FakeAuthRecovery;
  let fixture: ComponentFixture<DoctorMedicalHistoryComponent>;
  let component: DoctorMedicalHistoryComponent;
  let doctors: FakeDoctorService;
  let navigations: unknown[][];
  /** Ruta activa: cada prueba fija sus parámetros antes de crear el componente. */
  const route: { snapshot: Record<string, unknown> } = { snapshot: {} };

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const exitModal = () =>
    fixture.debugElement
      .queryAll(By.directive(ConfirmModalComponent))
      .map((d) => d.componentInstance as ConfirmModalComponent)
      .find((m) => m.title === '¿Salir sin guardar?')!;

  /** Crea el componente como si se entrara por la ruta indicada. */
  const open = (
    params: Record<string, string>,
    query: Record<string, string> = {},
    navigationState: unknown = null
  ) => {
    history.replaceState(navigationState, '');
    route.snapshot = {
      paramMap: convertToParamMap(params),
      queryParamMap: convertToParamMap(query),
    };
    fixture = TestBed.createComponent(DoctorMedicalHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const save = (label = 'Guardar y salir') => {
    button(label)!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    doctors = new FakeDoctorService();
    TestBed.configureTestingModule({
      imports: [DoctorMedicalHistoryComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: DoctorService, useValue: doctors },
        { provide: PatientService, useValue: new FakePatientService() },
        {
          provide: AuthRecoveryService,
          useValue: (auth = new FakeAuthRecovery()),
        },
      ],
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];
  });

  afterEach(() => {
    history.replaceState(null, '');
    sessionStorage.clear();
  });

  describe('cita programada', () => {
    it('carga el paciente de la cita y sus controles médicos', () => {
      open({ idAppointment: 'a1' });

      expect(doctors.calls).toEqual([
        'paciente de la cita a1',
        'controles de p1 página 0',
      ]);
      expect(text()).toContain('Agregar Observación');
      expect(text()).toContain('Control médico anterior.');
    });

    it('guardar marca la cita como atendida con la observación recortada y vuelve sin pedir confirmación', async () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('  Mejoría notable.  ');

      save();

      expect(doctors.calls).toContain('atendida a1: Mejoría notable.');
      expect(navigations).toEqual([['/medico']]);
      expect(await component.canDeactivate()).toBe(true);
    });

    it('sin observación la envía como null', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('   ');

      save();

      expect(doctors.calls).toContain('atendida a1: null');
    });

    it('limita la observación a 700 caracteres y cuenta los que quedan', () => {
      open({ idAppointment: 'a1' });

      component.onObservationChange('x'.repeat(710));
      fixture.detectChanges();

      expect(component.newObservation().length).toBe(700);
      expect(text()).toContain('0 caracteres restantes');
    });

    it('mientras guarda bloquea el botón; un rechazo confirmado muestra el error y permite reintentar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });

      save();
      expect(button('Guardando...')!.disabled).toBe(true);

      pending.error({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        message: 'detalle crudo del backend',
      });
      fixture.detectChanges();
      expect(text()).toContain('El servidor rechazó los datos');
      expect(text()).not.toContain('detalle crudo del backend');
      expect(button('Guardar y salir')!.disabled).toBe(false);
      expect(navigations).toEqual([]);
    });

    it('si el resultado es incierto (500) no ofrece repetir el guardado y conserva el texto', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto clínico');

      save();
      pending.error({
        status: 500,
        errorCode: 'INTERNAL_ERROR',
        message: 'La cita ya fue atendida',
      });
      fixture.detectChanges();

      expect(text()).toContain('No pudimos confirmar si la atención quedó');
      expect(button('Guardar y salir')).toBeUndefined();
      expect(component.newObservation()).toBe('Texto clínico');
      expect(doctors.calls.filter((c) => c.startsWith('atendida'))).toEqual([
        'atendida a1: Texto clínico',
      ]);
      expect(navigations).toEqual([]);
    });
  });

  describe('edición del control médico del mismo día', () => {
    it('precarga la observación de hoy, la oculta del historial y guarda sobre ese control médico', () => {
      doctors.records = [TODAYS_RECORD, OLD_RECORD];
      open({ idAppointment: 'a1' }, { modo: 'editar' });

      expect(text()).toContain('Editar Observación');
      expect(component.newObservation()).toBe('Control médico de hoy.');
      expect(
        component.visibleRecords().map((r) => r.idClinicalHistory)
      ).toEqual(['c2']);

      component.onObservationChange('Control médico de hoy, corregido.');
      save('Guardar cambios');

      expect(doctors.calls).toContain(
        'editar control c1: Control médico de hoy, corregido.'
      );
      expect(navigations).toEqual([['/medico']]);
    });

    it('solo se edita el control médico de esta cita: el de otra cita del mismo día no se precarga', () => {
      doctors.records = [OTHER_TODAYS_RECORD, TODAYS_RECORD, OLD_RECORD];
      open({ idAppointment: 'a1' }, { modo: 'editar' });

      expect(component.newObservation()).toBe('Control médico de hoy.');
      expect(component.editingRecordId()).toBe('c1');
    });

    it('sin control médico de la cita no precarga nada', () => {
      doctors.records = [OTHER_TODAYS_RECORD, OLD_RECORD];
      open({ idAppointment: 'a1' }, { modo: 'editar' });

      expect(component.newObservation()).toBe('');
      expect(component.editingRecordId()).toBeNull();
      expect(component.visibleRecords().length).toBe(2);
    });

    it('si el control solo tiene el texto por defecto deja el campo vacío para escribir', () => {
      doctors.records = [{ ...TODAYS_RECORD, description: 'Sin observación' }];
      open({ idAppointment: 'a1' }, { modo: 'editar' });

      expect(component.editingRecordId()).toBe('c1');
      expect(component.newObservation()).toBe('');
    });

    it('si no se puede guardar avisa el motivo en vez de no hacer nada', () => {
      doctors.records = [OLD_RECORD];
      open({ idAppointment: 'a1' }, { modo: 'editar' });
      save('Guardar cambios');
      expect(text()).toContain(
        'No se puede guardar: no hay un control médico de esta cita para editar.'
      );

      open({}, {}, { documentNumber: '1061234567' });
      save();
      expect(text()).toContain(
        'No se puede guardar: falta el tipo de atención.'
      );

      expect(doctors.calls.some((c) => c.startsWith('editar control'))).toBe(
        false
      );
      expect(doctors.unscheduled).toEqual([]);
      expect(navigations).toEqual([]);
    });

    it('el botón de volver regresa a la agenda del médico', () => {
      doctors.records = [TODAYS_RECORD];
      open({ idAppointment: 'a1' }, { modo: 'editar' });

      component.goBack();

      expect(navigations).toEqual([['/medico']]);
    });
  });

  describe('atención sin cita', () => {
    it('carga el paciente por documento, guarda el contexto y registra la atención con su tipo', () => {
      open({}, {}, { documentNumber: '1061234567', specialty: 'QUIROPRAXIA' });
      expect(doctors.calls[0]).toBe('paciente con documento 1061234567');
      expect(JSON.parse(sessionStorage.getItem(CONTEXT_KEY)!)).toEqual({
        documentNumber: '1061234567',
        specialty: 'QUIROPRAXIA',
      });

      component.onObservationChange('Primera consulta.');
      save();

      expect(doctors.unscheduled).toEqual([
        {
          documentType: 'CEDULA',
          documentNumber: '1061234567',
          firstName: 'Luis',
          lastName: 'Paz',
          phone: '3001234567',
          gender: 'MASCULINO',
          birthDate: '1990-05-10',
          email: 'luis@correo.com',
          guardianPhone: undefined,
          specialty: 'QUIROPRAXIA',
          medicalCheckup: 'Primera consulta.',
        },
      ]);
      expect(sessionStorage.getItem(CONTEXT_KEY)).toBeNull();
      expect(navigations).toEqual([['/medico']]);
    });

    it('al recargar la página recupera el paciente desde el contexto guardado', () => {
      sessionStorage.setItem(
        CONTEXT_KEY,
        JSON.stringify({ documentNumber: '999888', specialty: 'QUIROPRAXIA' })
      );

      open({});

      expect(doctors.calls[0]).toBe('paciente con documento 999888');
    });

    it('sin documento ni contexto indica que no hay paciente', () => {
      open({});

      expect(text()).toContain('Paciente no encontrado.');
      expect(doctors.calls).toEqual([]);
    });
  });

  describe('salir sin guardar', () => {
    it('pide confirmación: cancelar se queda y confirmar sale y descarta el contexto sin cita', async () => {
      open({}, {}, { documentNumber: '1061234567', specialty: 'QUIROPRAXIA' });

      const firstAttempt = component.canDeactivate() as Promise<boolean>;
      fixture.detectChanges();
      expect(text()).toContain('Los datos no guardados se perderán.');
      exitModal().dismissed.emit();
      expect(await firstAttempt).toBe(false);
      expect(sessionStorage.getItem(CONTEXT_KEY)).not.toBeNull();

      const secondAttempt = component.canDeactivate() as Promise<boolean>;
      exitModal().confirmed.emit();
      expect(await secondAttempt).toBe(true);
      expect(sessionStorage.getItem(CONTEXT_KEY)).toBeNull();
    });
  });

  describe('fiabilidad del guardado', () => {
    const uncertain = {
      status: 0,
      errorCode: 'NETWORK_ERROR',
      message: 'sin conexión',
    };
    const stubNavigation = (impl: () => Promise<boolean>) => {
      const router = TestBed.inject(Router);
      router.navigate = ((commands: unknown[]) => {
        navigations.push(commands);
        return impl();
      }) as Router['navigate'];
    };
    const flush = async () => {
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();
    };

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('un doble clic o Enter repetido no envía otra mutación', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });

      button('Guardar y salir')!.click();
      component.confirmAttendanceAndExit();
      component.confirmAttendanceAndExit();
      fixture.detectChanges();

      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);
    });

    it('guardado confirmado: navega solo y ofrece desde el principio una acción solo de navegación', async () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      save();

      pending.next();
      await flush();

      expect(component.isSaved()).toBe(true);
      expect(navigations).toEqual([['/medico']]); // navegación automática
      expect(text()).toContain('La atención quedó registrada');
      expect(button('Ir a Mis citas')).toBeDefined();
    });

    it('guardado confirmado + navegación que falla: sigue guardado, no se reabre el guardado y navegar de nuevo no envía nada', async () => {
      stubNavigation(() => Promise.resolve(false));
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');

      save();
      await flush();

      expect(component.isSaved()).toBe(true);
      expect(text()).toContain('La atención quedó registrada');
      expect(button('Guardar y salir')).toBeUndefined(); // no se vuelve a habilitar
      expect(component.saveError()).toBe('');

      button('Ir a Mis citas')!.click();
      button('Ir a Mis citas')!.click();
      expect(navigations).toHaveLength(3);
      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);
      expect(await component.canDeactivate()).toBe(true); // sin modal de "salir sin guardar"
    });

    it('navegación rechazada (excepción del router) tampoco cambia el resultado guardado', async () => {
      stubNavigation(() => Promise.reject(new Error('chunk load failed')));
      open({ idAppointment: 'a1' });

      save();
      await flush();

      expect(component.isSaved()).toBe(true);
      expect(button('Ir a Mis citas')).toBeDefined();
    });

    it('navegación pendiente: sigue guardado, hay acción de navegación y el resultado tardío no cambia nada', async () => {
      let finish!: (ok: boolean) => void;
      stubNavigation(() => new Promise<boolean>((r) => (finish = r)));
      open({ idAppointment: 'a1' });

      save();
      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();

      expect(component.isSaved()).toBe(true);
      expect(button('Ir a Mis citas')).toBeDefined();
      expect(button('Guardar y salir')).toBeUndefined();

      finish(false);
      await flush();
      expect(component.isSaved()).toBe(true);
      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);
    });

    it('un componente destruido ignora el resultado tardío de la navegación y la respuesta tardía del guardado', async () => {
      let finish!: (ok: boolean) => void;
      stubNavigation(() => new Promise<boolean>((r) => (finish = r)));
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      save();

      fixture.destroy();
      pending.next(); // respuesta tardía de un intento abandonado
      pending.complete();
      await flush();

      expect(navigations).toEqual([]); // no hay navegación obsoleta
      void finish;
    });

    it('resultado incierto: conserva el texto, no ofrece repetir, muestra la referencia y permite salir sin enviar otra mutación', async () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto clínico escrito');
      save();

      pending.error(uncertain);
      fixture.detectChanges();

      expect(text()).toContain('NO vuelva a guardar');
      expect(text()).toMatch(/Referencia para soporte: [0-9a-f-]{36}/);
      expect(button('Guardar y salir')).toBeUndefined();
      expect(component.newObservation()).toBe('Texto clínico escrito');
      expect(
        (el().querySelector('textarea') as HTMLTextAreaElement).readOnly
      ).toBe(false);

      // intentar guardar por código tampoco envía nada
      component.confirmAttendanceAndExit();
      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);

      // salir: el modal advierte que no se podrá confirmar y no promete reenviar
      button('Ir a Mis citas sin guardar de nuevo')!.click();
      expect(navigations).toEqual([['/medico']]);
    });

    it('la salida con un resultado desconocido explica las consecuencias', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      save();
      pending.error(uncertain);
      fixture.detectChanges();

      void component.canDeactivate();
      fixture.detectChanges();

      expect(text()).toContain('No se sabe si la atención quedó registrada');
      expect(text()).not.toContain('la cita quedará sin atender');
    });

    it('un formulario recién abierto y sin texto NO protege la entrada (un 401 ajeno conserva su comportamiento histórico)', () => {
      open({ idAppointment: 'a1' });
      expect(auth.active).toBe(0);
    });

    it('al escribir se protege la entrada y al borrar todo se libera', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto clínico');
      fixture.detectChanges();
      expect(auth.active).toBe(1);

      component.onObservationChange('');
      fixture.detectChanges();
      expect(auth.active).toBe(0);
    });

    it('un guardado en curso protege la entrada aunque no haya texto; un guardado confirmado la libera', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      save();
      expect(auth.active).toBe(1);

      pending.next();
      fixture.detectChanges();
      expect(auth.active).toBe(0);
    });

    it('un resultado desconocido mantiene la protección hasta salir', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      save();
      pending.error(uncertain);
      fixture.detectChanges();
      expect(auth.active).toBe(1);

      fixture.destroy();
      expect(auth.active).toBe(0);
    });

    it('editar: abrir el formulario sin escribir no protege la entrada', () => {
      open({ idAppointment: 'a1' }, { edit: 'true' });
      fixture.detectChanges();
      expect(auth.active).toBe(0);
    });

    it('con la sesión inválida el botón de guardar queda inhabilitado hasta que se recupere', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      auth.sessionInvalid.set(true);
      fixture.detectChanges();

      // la acción de guardar queda inhabilitada; que nada se envíe de verdad aunque
      // se fuerce lo garantiza el interceptor (authPolicy.interceptor.spec)
      expect(button('Guardar y salir')!.disabled).toBe(true);

      auth.sessionInvalid.set(false); // recuperación genuina
      fixture.detectChanges();
      expect(button('Guardar y salir')!.disabled).toBe(false);
    });

    it('salir tras un guardado confirmado no pide confirmación, sea cual sea el resultado de la navegación', async () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      stubNavigation(() => Promise.resolve(false)); // la navegación falla
      open({ idAppointment: 'a1' });
      save();
      pending.next();
      await flush();
      expect(component.isSaved()).toBe(true);

      expect(await component.canDeactivate()).toBe(true);
    });

    it('sin identificar la cita no se envía nada y se avisa en pantalla', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      (
        component as unknown as { idAppointment: { set(v: string): void } }
      ).idAppointment.set('');
      fixture.detectChanges();

      component.confirmAttendanceAndExit();
      fixture.detectChanges();

      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(0);
      expect(text()).toContain('no se identificó la cita');
    });

    it('un componente destruido no puede despachar un guardado tardío', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      fixture.destroy();

      component.confirmAttendanceAndExit();

      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(0);
    });

    it('una respuesta confirmada que tarda guarda y navega igual (el aviso de 30 s y el éxito tardío con petición real se prueban en authPolicy.interceptor.spec)', async () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      save();
      vi.advanceTimersByTime(10_000);

      pending.next();
      await flush();

      expect(component.isSaved()).toBe(true);
      expect(navigations).toEqual([['/medico']]);
    });

    it('un rechazo de validación conserva el texto y permite corregir y reintentar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      save();

      pending.error({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        message: 'x',
      });
      fixture.detectChanges();

      expect(text()).toContain('rechazó los datos');
      expect(button('Guardar y salir')!.disabled).toBe(false);
      expect(component.newObservation()).toBe('Texto');
    });

    it('un 403 de cuerpo vacío (forma real) es terminal y NO afirma que no se registró: advierte, da referencia y no deja reenviar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      save();

      pending.error({ status: 403, errorCode: 'FORBIDDEN', message: 'x' });
      fixture.detectChanges();

      expect(text()).toContain('no podemos confirmar');
      // el aviso no afirma el resultado; la guía solo lo condiciona a lo que
      // se compruebe en «Mis citas»
      expect(component.visibleFailure()?.message).not.toMatch(/no se registr/i);
      expect(text()).toContain('Referencia para soporte');
      expect(button('Guardar y salir')).toBeUndefined();
      expect(component.newObservation()).toBe('Texto'); // se puede copiar
      // ni siquiera forzando la acción por código
      component.confirmAttendanceAndExit();
      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);
      // salir se trata como resultado desconocido
      void component.canDeactivate();
      fixture.detectChanges();
      expect(text()).toContain('No se sabe si la atención quedó registrada');
    });

    it('un 403 ACCESS_DENIED (JSON atribuible al backend) es terminal y se retira la acción de guardar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      save();

      pending.error({ status: 403, errorCode: 'ACCESS_DENIED', message: 'x' });
      fixture.detectChanges();

      expect(text()).toContain('denegó el permiso');
      expect(text()).toContain('no puede volver a intentarlo');
      expect(button('Guardar y salir')).toBeUndefined();
      component.confirmAttendanceAndExit();
      expect(
        doctors.calls.filter((c) => c.startsWith('atendida'))
      ).toHaveLength(1);
    });

    it('sesión inválida: avisa en el formulario con acción explícita de iniciar sesión y conserva el texto', () => {
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      const login = vi.spyOn(auth, 'login');

      auth.sessionInvalid.set(true);
      fixture.detectChanges();

      expect(text()).toContain('Su sesión ya no es válida');
      expect(component.newObservation()).toBe('Texto');
      expect(login).not.toHaveBeenCalled();
      button('Iniciar sesión de nuevo')!.click();
      expect(login).toHaveBeenCalledTimes(1);
    });

    it('edición: el mismo ciclo (incierto → sin repetir) sin cambiar su semántica de negocio', () => {
      doctors.records = [TODAYS_RECORD, OLD_RECORD];
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' }, { modo: 'editar' });
      component.onObservationChange('Corregido');
      save('Guardar cambios');

      expect(doctors.calls).toContain('editar control c1: Corregido');
      pending.error(uncertain);
      fixture.detectChanges();

      expect(button('Guardar cambios')).toBeUndefined();
      expect(text()).toContain('NO vuelva a guardar');
    });

    it('sin cita: el mismo ciclo con confirmación del alta y navegación independiente', async () => {
      stubNavigation(() => Promise.resolve(false));
      open({}, {}, { documentNumber: '1061234567', specialty: 'QUIROPRAXIA' });
      component.onObservationChange('Primera consulta.');

      save();
      await flush();

      expect(doctors.unscheduled).toHaveLength(1);
      expect(component.isSaved()).toBe(true);
      expect(button('Ir a Mis citas')).toBeDefined();
    });

    it('un 401 del guardado solo se muestra mientras la sesión sigue sin recuperar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });
      component.onObservationChange('Texto');
      save();
      pending.error({ status: 401, errorCode: 'UNAUTHORIZED', message: 'x' });
      auth.sessionInvalid.set(true);
      fixture.detectChanges();
      expect(text()).toContain('no aceptó su sesión');

      auth.sessionInvalid.set(false); // la sesión se recuperó de verdad
      fixture.detectChanges();
      expect(text()).not.toContain('no aceptó su sesión');
      expect(button('Guardar y salir')!.disabled).toBe(false);
    });

    describe('cómo conciliar un resultado desconocido, según el flujo', () => {
      const unknownOutcome = () => {
        const pending = new Subject<void>();
        doctors.save$ = pending;
        return pending;
      };

      it('atención programada: revisar el estado real de la cita en «Mis citas»', () => {
        const pending = unknownOutcome();
        open({ idAppointment: 'a1' });
        save();
        pending.error(uncertain);
        fixture.detectChanges();

        expect(text()).toContain(
          'No pudimos confirmar si la atención quedó registrada'
        );
        expect(text()).toContain(
          'revise en «Mis citas» el estado real de la cita'
        );
        expect(text()).toContain('Agendada');
        expect(text()).not.toContain('duplicada');

        void component.canDeactivate();
        fixture.detectChanges();
        expect(text()).toContain('No se sabe si la atención quedó registrada');
        expect(text()).toContain('estado real de la cita');
      });

      it('edición: la cita ya figura como atendida; comprobar el control y su contenido con «Ver y editar»', () => {
        doctors.records = [TODAYS_RECORD, OLD_RECORD];
        const pending = unknownOutcome();
        open({ idAppointment: 'a1' }, { modo: 'editar' });
        component.onObservationChange('Corregido');
        save('Guardar cambios');
        pending.error(uncertain);
        fixture.detectChanges();

        expect(text()).toContain('ya figura como Atendida');
        expect(text()).toContain('«Ver y editar»');
        expect(text()).toContain('compare la observación guardada');
        expect(text()).not.toContain('sigue Agendada');

        void component.canDeactivate();
        fixture.detectChanges();
        expect(text()).toContain('compare la observación guardada');
      });

      it('atención sin cita: comprobar si ya existe antes de registrar otra (riesgo de duplicado)', () => {
        const pending = unknownOutcome();
        open(
          {},
          {},
          { documentNumber: '1061234567', specialty: 'QUIROPRAXIA' }
        );
        component.onObservationChange('Primera consulta.');
        save();
        pending.error(uncertain);
        fixture.detectChanges();

        expect(text()).toContain('atención duplicada');
        expect(text()).toContain('atención sin cita de este paciente');
        expect(text()).not.toContain('sigue Agendada');

        void component.canDeactivate();
        fixture.detectChanges();
        expect(text()).toContain('atención duplicada');
      });

      it('un 403 sin atribución también indica cómo conciliar según el flujo', () => {
        const pending = unknownOutcome();
        open({ idAppointment: 'a1' });
        save();
        pending.error({ status: 403, errorCode: 'FORBIDDEN', message: 'x' });
        fixture.detectChanges();

        expect(text()).toContain('no podemos confirmar');
        expect(text()).toContain('estado real de la cita');
      });
    });
  });
});
