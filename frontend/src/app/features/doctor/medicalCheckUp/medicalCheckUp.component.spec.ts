import { signal } from '@angular/core';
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

    it('mientras guarda bloquea el botón; si falla muestra el error y permite reintentar', () => {
      const pending = new Subject<void>();
      doctors.save$ = pending;
      open({ idAppointment: 'a1' });

      save();
      expect(button('Guardando...')!.disabled).toBe(true);

      pending.error({ message: 'La cita ya fue atendida' });
      fixture.detectChanges();
      expect(text()).toContain('La cita ya fue atendida');
      expect(button('Guardar y salir')!.disabled).toBe(false);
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
});
