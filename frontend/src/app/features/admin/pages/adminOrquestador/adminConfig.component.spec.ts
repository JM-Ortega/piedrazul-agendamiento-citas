import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AdminConfigComponent } from './adminConfig.component';
import { AdminService } from '../../service/admin.service';
import { Doctor } from '../../../../shared/models/interfaces/doctor.model';
import { PageResponse } from '../../../../shared/models/dtos/pageResponse.dto';
import { dtoSchedule } from '../../models/dtos/schedule.dto';
import { TimeOffDto } from '../../models/dtos/timeOff.dto';
import { DoctorCardComponent } from '../../components/doctorCard/doctorCard.component';
import { DoctorEditFormComponent } from '../../components/doctorEditForm/doctorEditForm.component';
import { AdminModalsComponent } from '../../components/modals/modalHorarios/adminModals.component';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';
import { SearchInputComponent } from '../../../../designSystem/molecules/searchInput/searchInput.component';
import { SortControlComponent } from '../../../../designSystem/molecules/sortControl/sortControl.component';
import { ConfirmModalComponent } from '../../../../designSystem/organisms/confirmModal/confirmModal.component';

/** Fecha local `yyyy-mm-dd` desplazada `days` días respecto a hoy. */
function isoFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Médicos como los devuelve /doctor/detailed: sin horario (llega por otro endpoint). */
const ACTIVE = {
  id: 'd1',
  name: 'Dra. Ana Ruiz',
  specialty: ['TERAPIA_NEURAL'],
  appointmentInterval: 30,
  bookingWindowWeeks: 2,
  laborStart: isoFromToday(-30),
  laborEnd: isoFromToday(365),
  status: true,
} as Doctor;
const INACTIVE = { ...ACTIVE, id: 'd2', name: 'Dr. Luis Paz', status: false };

const schedule = (
  idDoctor: string,
  workday: dtoSchedule['workday'],
  start: string,
  end: string
): dtoSchedule => ({
  idSchedule: `${idDoctor}-${workday}`,
  idDoctor,
  workday,
  startTime: `${start}:00`,
  endTime: `${end}:00`,
});

const SCHEDULES: Record<string, dtoSchedule[]> = {
  d1: [
    schedule('d1', 'LUNES', '07:00', '12:00'),
    schedule('d1', 'MIERCOLES', '07:00', '12:00'),
    schedule('d1', 'VIERNES', '08:00', '10:00'),
  ],
  d2: [],
};

function page(
  content: Doctor[],
  pageNumber = 0,
  totalPages = 1
): PageResponse<Doctor> {
  return {
    content,
    pageNumber,
    pageSize: 4,
    totalElements: totalPages * 4,
    totalPages,
    first: pageNumber === 0,
    last: pageNumber === totalPages - 1,
    empty: content.length === 0,
  };
}

class FakeAdminService {
  doctors$: Observable<PageResponse<Doctor>> = of(page([ACTIVE, INACTIVE]));
  schedules$: (id: string) => Observable<dtoSchedule[]> = (id) =>
    of(SCHEDULES[id] ?? []);
  save$: Observable<void> = of(undefined);
  toggle$: Observable<void> = of(undefined);
  autonomous$: Observable<boolean> = of(true);
  listCalls: [number, number, string, string | undefined][] = [];
  calls: string[] = [];

  getDoctors(page: number, size: number, sort: string, search?: string) {
    this.listCalls.push([page, size, sort, search]);
    return this.doctors$;
  }
  getSchedulesByDoctor(id: string) {
    return this.schedules$(id);
  }
  getTimeOffs(id: string): Observable<TimeOffDto[]> {
    return id === 'd2' ? throwError(() => new Error('500')) : of([]);
  }
  getAutonomousSchedulingStatus() {
    return this.autonomous$;
  }
  setAutonomousSchedulingStatus(enabled: boolean) {
    this.calls.push(`autónomo ${enabled}`);
    return this.toggle$;
  }
  updateDoctorInfo(
    id: string,
    start: string,
    end: string,
    interval: number,
    weeks: number
  ) {
    this.calls.push(`info ${id} ${interval} ${weeks}`);
    return this.save$;
  }
  updateSchedule(id: string, workday: string, start: string, end: string) {
    this.calls.push(`horario ${id} ${workday} ${start}-${end}`);
    return this.save$;
  }
  deleteSchedule(id: string, workday: string) {
    this.calls.push(`borrar ${id} ${workday}`);
    return this.save$;
  }
  enableDoctor(id: string) {
    this.calls.push(`habilitar ${id}`);
    return this.toggle$;
  }
  disableDoctor(id: string) {
    this.calls.push(`deshabilitar ${id}`);
    return this.toggle$;
  }
}

/** Pruebas de la configuración de médicos: horarios, habilitación y agendamiento autónomo. */
describe('AdminConfigComponent', () => {
  let fixture: ComponentFixture<AdminConfigComponent>;
  let component: AdminConfigComponent;
  let admin: FakeAdminService;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const child = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(type)).componentInstance as T;
  const cards = () =>
    fixture.debugElement
      .queryAll(By.directive(DoctorCardComponent))
      .map((d) => d.componentInstance as DoctorCardComponent);
  const doctor = (id: string) => component.doctors().find((d) => d.id === id)!;
  const lastListCall = () => admin.listCalls[admin.listCalls.length - 1];
  const render = () => fixture.detectChanges();

  beforeEach(() => {
    vi.useFakeTimers();
    admin = new FakeAdminService();
    TestBed.configureTestingModule({
      imports: [AdminConfigComponent],
      providers: [{ provide: AdminService, useValue: admin }],
    });
    fixture = TestBed.createComponent(AdminConfigComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  describe('carga', () => {
    it('combina cada médico con su horario: días, horario más frecuente y horarios por día', () => {
      render();

      expect(admin.listCalls).toEqual([[0, 4, 'name,asc', undefined]]);
      expect(doctor('d1')).toMatchObject({
        workdays: [1, 3, 5],
        startTime: '07:00',
        endTime: '12:00',
        daySchedules: {
          1: { startTime: '07:00', endTime: '12:00' },
          3: { startTime: '07:00', endTime: '12:00' },
          5: { startTime: '08:00', endTime: '10:00' },
        },
      });
      expect(doctor('d2').workdays).toEqual([]);
      expect(component.timeOffsByDoctor()).toEqual({ d1: [], d2: [] });
      expect(cards().length).toBe(2);
    });

    it('si fallan los horarios muestra los médicos sin horario', () => {
      admin.schedules$ = () => throwError(() => new Error('500'));
      render();

      expect(component.doctors().map((d) => d.workdays)).toEqual([[], []]);
    });

    it('si falla la carga de la lista muestra el mensaje de error', () => {
      admin.doctors$ = throwError(() => ({
        message: 'Servicio no disponible',
      }));
      render();

      expect(text()).toContain('⚠️ Servicio no disponible');
      expect(component.loading()).toBe(false);
    });
  });

  describe('búsqueda, orden y paginación', () => {
    it('busca con el término recortado desde la primera página y no repite la misma búsqueda', () => {
      render();
      const search = child(SearchInputComponent);

      search.searchChange.emit('  ruiz ');
      search.searchNow.emit('ruiz');

      expect(admin.listCalls).toEqual([
        [0, 4, 'name,asc', undefined],
        [0, 4, 'name,asc', 'ruiz'],
      ]);
    });

    it('pagina dentro del rango y al cambiar el orden vuelve a la primera página', () => {
      admin.doctors$ = of(page([ACTIVE], 0, 3));
      render();
      const pagination = child(PaginationComponent);

      pagination.pageChange.emit(0);
      pagination.pageChange.emit(3);
      expect(admin.listCalls.length).toBe(1);

      pagination.pageChange.emit(2);
      expect(lastListCall()).toEqual([2, 4, 'name,asc', undefined]);

      child(SortControlComponent).fieldChange.emit('status');
      expect(lastListCall()).toEqual([0, 4, 'status,asc', undefined]);
    });
  });

  describe('edición del horario', () => {
    const save = (form: Doctor, removedWorkdays: number[] = []) =>
      child(DoctorEditFormComponent).saved.emit({
        form,
        originalDoctor: doctor(form.id),
        originalWorkdays: doctor(form.id).workdays,
        removedWorkdays,
      });

    beforeEach(() => {
      render();
      cards()[0].edit.emit(doctor('d1'));
      render();
    });

    it('Editar abre el formulario del médico y Cancelar lo cierra', () => {
      expect(component.editingId()).toBe('d1');
      expect(
        fixture.debugElement.query(By.directive(DoctorEditFormComponent))
      ).not.toBeNull();

      child(DoctorEditFormComponent).cancelled.emit();
      render();
      expect(
        fixture.debugElement.query(By.directive(DoctorEditFormComponent))
      ).toBeNull();
    });

    it('al guardar envía la información, borra los días quitados y guarda el horario de cada día', () => {
      const form: Doctor = {
        ...doctor('d1'),
        appointmentInterval: 20,
        workdays: [1, 5],
        daySchedules: {
          1: { startTime: '07:00', endTime: '12:00' },
          5: { startTime: '08:00', endTime: '10:00' },
        },
      };

      save(form, [3]);

      expect(admin.calls).toEqual([
        'info d1 20 2',
        'borrar d1 MIERCOLES',
        'horario d1 LUNES 07:00:00-12:00:00',
        'horario d1 VIERNES 08:00:00-10:00:00',
      ]);
    });

    it('si se guarda bien cierra la edición, recarga el médico y oculta los avisos a los 3 s', () => {
      save({ ...doctor('d1'), bookingWindowWeeks: 3 });
      render();

      expect(component.editingId()).toBeNull();
      expect(component.savedId()).toBe('d1');
      expect(text()).toContain('Configuración guardada correctamente.');
      expect(admin.listCalls.length).toBe(2);

      vi.advanceTimersByTime(3000);
      render();
      expect(component.savedId()).toBeNull();
      expect(component.toastMessage()).toBe('');
    });

    it('si el guardado falla muestra el error y deja abierta la edición', () => {
      admin.save$ = throwError(() => ({ message: 'Horario fuera de rango' }));

      save({ ...doctor('d1'), bookingWindowWeeks: 3 });
      render();

      expect(text()).toContain('Horario fuera de rango');
      expect(component.editingId()).toBe('d1');
    });

    it('mientras guarda ignora un segundo guardado y libera el bloqueo aunque falle', () => {
      const pending = new Subject<void>();
      admin.save$ = pending;
      const form = { ...doctor('d1'), bookingWindowWeeks: 3 };

      save(form);
      render();
      expect(component.savingDoctorId()).toBe('d1');
      expect(child(DoctorEditFormComponent).isSaving()).toBe(true);
      const callsAfterFirstSave = admin.calls.length;

      save(form);
      expect(admin.calls.length).toBe(callsAfterFirstSave);

      pending.error({ message: 'Horario fuera de rango' });
      expect(component.savingDoctorId()).toBeNull();
    });
  });

  describe('habilitar y deshabilitar', () => {
    beforeEach(() => render());

    it('no deja habilitar a un médico sin horario y lo explica', () => {
      cards()[1].toggleModal.emit(doctor('d2'));
      render();

      expect(component.showConfirmModal()).toBe(false);
      expect(text()).toContain(
        'Debes añadir un horario laboral al médico antes de poder habilitarlo.'
      );
    });

    it('tras confirmar, deshabilita o habilita al médico y actualiza su estado', () => {
      cards()[0].toggleModal.emit(doctor('d1'));
      child(AdminModalsComponent).confirmToggle.emit();
      expect(doctor('d1').status).toBe(false);

      cards()[0].toggleModal.emit(doctor('d1'));
      child(AdminModalsComponent).confirmToggle.emit();
      expect(doctor('d1').status).toBe(true);

      expect(admin.calls).toEqual(['deshabilitar d1', 'habilitar d1']);
      expect(component.showConfirmModal()).toBe(false);
    });

    it('si el cambio de estado falla cierra la confirmación y muestra el error', () => {
      admin.toggle$ = throwError(() => ({ message: 'Tiene citas agendadas' }));
      cards()[0].toggleModal.emit(doctor('d1'));
      child(AdminModalsComponent).confirmToggle.emit();
      render();

      expect(component.showConfirmModal()).toBe(false);
      expect(text()).toContain('Tiene citas agendadas');
      expect(doctor('d1').status).toBe(true);
    });
  });

  describe('agendamiento autónomo', () => {
    const confirmModal = () =>
      fixture.debugElement
        .queryAll(By.directive(ConfirmModalComponent))
        .map((d) => d.componentInstance as ConfirmModalComponent)
        .find((m) => m.visible)!;

    it('carga el estado actual y al confirmar lo invierte y avisa', () => {
      admin.autonomous$ = of(false);
      render();
      expect(component.autonomousBookingEnabled()).toBe(false);

      component.openAutonomousBookingModal();
      render();
      confirmModal().confirmed.emit();
      render();

      expect(admin.calls).toEqual(['autónomo true']);
      expect(component.autonomousBookingEnabled()).toBe(true);
      expect(component.showAutonomousBookingModal()).toBe(false);
      expect(text()).toContain('Agendamiento autónomo habilitado.');
    });

    it('si el cambio falla conserva el estado y muestra el error', () => {
      admin.toggle$ = throwError(() => ({ message: 'Sin permisos' }));
      render();

      component.openAutonomousBookingModal();
      render();
      confirmModal().confirmed.emit();
      render();

      expect(component.autonomousBookingEnabled()).toBe(true);
      expect(text()).toContain('Sin permisos');
    });
  });
});
