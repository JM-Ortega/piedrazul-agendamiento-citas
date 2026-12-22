import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, Subject, throwError } from 'rxjs';
import { DoctorTimeOffDrawerComponent } from './doctorTimeOffDrawer.component';
import { AdminService } from '../../service/admin.service';
import {
  CreateTimeOffRequest,
  TimeOffDto,
} from '../../models/dtos/timeOff.dto';
import { Doctor } from '../../../../shared/models/interfaces/doctor.model';
import { ConfirmModalComponent } from '../../../../designSystem/organisms/confirmModal/confirmModal.component';

/**
 * Hoy es fijo: lunes 4 de enero de 2027. Con 2 semanas de agendamiento la
 * ventana termina el 18 de enero y el receso puede empezar desde el 19.
 */
const TODAY = new Date(2027, 0, 4, 9, 0);

const DOCTOR = {
  id: 'd1',
  name: 'Dra. Ana Ruiz',
  specialty: ['TERAPIA_NEURAL'],
  bookingWindowWeeks: 2,
  laborEnd: '2027-06-30',
  workdays: [1, 2, 3],
  status: true,
} as Doctor;

const timeOff = (
  id: string,
  status: TimeOffDto['status'],
  startDate: string,
  endDate: string
): TimeOffDto => ({
  id,
  doctorId: 'd1',
  startDate,
  endDate,
  reason: `Semanas de receso ${id}`,
  status,
});

const ONGOING = timeOff('t1', 'EN_CURSO', '2026-12-28', '2027-01-08');
const FEBRUARY = timeOff('t2', 'PROGRAMADO', '2027-02-01', '2027-02-05');
const JANUARY = timeOff('t3', 'PROGRAMADO', '2027-01-25', '2027-01-26');
const FINISHED = timeOff('t4', 'FINALIZADO', '2026-10-01', '2026-10-05');

class FakeAdminService {
  list$: Observable<TimeOffDto[]> = of([FEBRUARY, ONGOING, JANUARY, FINISHED]);
  create$: Observable<TimeOffDto> = of(JANUARY);
  delete$: Observable<void> = of(undefined);
  listCalls: string[] = [];
  created: CreateTimeOffRequest[] = [];
  deleted: string[] = [];

  getTimeOffs(doctorId: string) {
    this.listCalls.push(doctorId);
    return this.list$;
  }
  createTimeOff(payload: CreateTimeOffRequest) {
    this.created.push(payload);
    return this.create$;
  }
  deleteTimeOff(id: string) {
    this.deleted.push(id);
    return this.delete$;
  }
}

/** Pruebas del panel de semanas de receso de un médico. */
describe('DoctorTimeOffDrawerComponent', () => {
  let fixture: ComponentFixture<DoctorTimeOffDrawerComponent>;
  let component: DoctorTimeOffDrawerComponent;
  let admin: FakeAdminService;
  let notified: string[];
  let changes: TimeOffDto[][];
  let closed: number;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const removalModal = () =>
    fixture.debugElement.query(By.directive(ConfirmModalComponent))
      .componentInstance as ConfirmModalComponent;
  const item = (id: string) =>
    component.activeItems().find((i) => i.id === id)!;
  const render = (doctor: Doctor = DOCTOR) => {
    fixture.componentRef.setInput('doctor', doctor);
    fixture.detectChanges();
  };
  /** Llena el formulario como lo harían los datepickers y el campo de motivo. */
  const fill = (
    start: Date | null,
    end: Date | null,
    reason = 'Vacaciones'
  ) => {
    component.onStartChange(start);
    component.onEndChange(end);
    component.onReasonChange(reason);
  };
  const submit = () => {
    button('Programar semanas de receso')!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(TODAY);
    document.body.style.overflow = 'auto';
    admin = new FakeAdminService();
    TestBed.configureTestingModule({
      imports: [DoctorTimeOffDrawerComponent],
      providers: [{ provide: AdminService, useValue: admin }],
    });
    fixture = TestBed.createComponent(DoctorTimeOffDrawerComponent);
    component = fixture.componentInstance;
    notified = [];
    changes = [];
    closed = 0;
    component.notify.subscribe((m) => notified.push(m));
    component.timeOffsChange.subscribe((l) => changes.push(l));
    component.closed.subscribe(() => closed++);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    document.body.style.overflow = '';
  });

  describe('lista', () => {
    it('bloquea el scroll de la página mientras está abierto y carga los recesos del médico', () => {
      render();
      expect(document.body.style.overflow).toBe('hidden');
      expect(admin.listCalls).toEqual(['d1']);

      fixture.destroy();
      expect(document.body.style.overflow).toBe('auto');
    });

    it('muestra primero el receso en curso, luego los programados por fecha, y los finalizados aparte', () => {
      render();

      expect(component.activeItems().map((i) => i.id)).toEqual([
        't1',
        't3',
        't2',
      ]);
      expect(component.historyItems().map((i) => i.id)).toEqual(['t4']);
      expect(text()).toContain('7 días tomados · quedan 5');
      expect(text()).toContain('1 finalizado');
    });

    it('si no carga la lista muestra el error', () => {
      admin.list$ = throwError(() => ({ message: 'Servicio no disponible' }));
      render();

      expect(text()).toContain('Servicio no disponible');
      expect(component.loadingList()).toBe(false);
    });
  });

  describe('validación', () => {
    beforeEach(() => render());

    it('al enviar vacío marca los campos obligatorios y no llama al backend', () => {
      submit();

      expect(component.startError()).toBe('Seleccione la fecha de inicio.');
      expect(component.endError()).toBe('Seleccione la fecha de fin.');
      expect(component.reasonError()).toBe('El motivo es obligatorio.');
      expect(admin.created).toEqual([]);
    });

    it('el inicio debe quedar fuera de la ventana de agendamiento y el fin dentro del contrato', () => {
      fill(new Date(2027, 0, 18), new Date(2027, 0, 20));
      expect(component.startError()).toContain('Debe ser desde el');

      fill(new Date(2027, 0, 19), new Date(2027, 0, 10));
      expect(component.startError()).toBe('');
      expect(component.endError()).toBe('No puede ser anterior al inicio.');

      fill(new Date(2027, 5, 20), new Date(2027, 6, 1));
      expect(component.endError()).toContain('No puede pasar del');

      submit();
      expect(admin.created).toEqual([]);
    });

    it('avisa si el rango se cruza con otro receso y no lo envía', () => {
      fill(new Date(2027, 1, 3), new Date(2027, 1, 10));
      fixture.detectChanges();

      expect(text()).toContain('Se cruza con el receso del');
      submit();
      expect(admin.created).toEqual([]);
    });

    it('resume el total de días del rango y cuántos son de atención', () => {
      fill(new Date(2027, 0, 19), new Date(2027, 0, 25));

      expect(component.rangeSummary()).toMatchObject({ days: 7, attention: 3 });
    });
  });

  describe('creación', () => {
    beforeEach(() => render());

    it('envía las fechas en formato del backend y el motivo recortado; luego limpia, avisa y recarga', () => {
      fill(new Date(2027, 0, 19), new Date(2027, 0, 22), '  Vacaciones  ');
      admin.list$ = of([ONGOING]);

      submit();

      expect(admin.created).toEqual([
        {
          doctorId: 'd1',
          startDate: '2027-01-19',
          endDate: '2027-01-22',
          reason: 'Vacaciones',
        },
      ]);
      expect(component.startDate()).toBeNull();
      expect(component.reason()).toBe('');
      expect(notified).toEqual(['Receso programado correctamente.']);
      expect(changes).toEqual([[ONGOING]]);
    });

    it('ignora un segundo envío mientras el primero está en curso', () => {
      const pending = new Subject<TimeOffDto>();
      admin.create$ = pending;
      fill(new Date(2027, 0, 19), new Date(2027, 0, 22));

      submit();
      expect(text()).toContain('Programando...');
      component.onSubmit();
      expect(admin.created.length).toBe(1);

      pending.next(JANUARY);
      pending.complete();
      expect(component.creating()).toBe(false);
    });

    it('si el backend rechaza el receso muestra su mensaje hasta que se edite un campo', () => {
      admin.create$ = throwError(() => ({
        message: 'El doctor tiene 2 cita(s) agendada(s) en esas fechas',
      }));
      fill(new Date(2027, 0, 19), new Date(2027, 0, 22));

      submit();
      expect(text()).toContain('El doctor tiene 2 cita(s) agendada(s)');
      expect(notified).toEqual([]);

      component.onReasonChange('Otro motivo');
      expect(component.formAlert()).toBe('');
    });
  });

  describe('eliminación', () => {
    beforeEach(() => render());

    it('un receso programado se elimina tras confirmar; cancelar no llama al backend', () => {
      component.requestRemoval(item('t2'));
      fixture.detectChanges();
      expect(text()).toContain('¿Eliminar estas semanas de receso?');

      removalModal().dismissed.emit();
      expect(admin.deleted).toEqual([]);

      component.requestRemoval(item('t2'));
      removalModal().confirmed.emit();

      expect(admin.deleted).toEqual(['t2']);
      expect(notified).toEqual(['Receso eliminado.']);
      expect(admin.listCalls.length).toBe(2);
      expect(changes.length).toBe(1);
    });

    it('un receso en curso no se elimina: se termina hoy', () => {
      expect(item('t1').removeMode).toBe('trim');

      button('Terminar hoy')!.click();
      fixture.detectChanges();
      expect(text()).toContain('¿Terminar las semanas de receso hoy?');

      removalModal().confirmed.emit();

      expect(admin.deleted).toEqual(['t1']);
      expect(notified).toEqual([
        'Receso terminado. Desde hoy se puede agendar.',
      ]);
    });

    it('no admite otra eliminación mientras procesa y muestra el error si falla', () => {
      const pending = new Subject<void>();
      admin.delete$ = pending;

      component.requestRemoval(item('t2'));
      removalModal().confirmed.emit();
      component.requestRemoval(item('t3'));
      component.confirmRemoval();
      expect(admin.deleted).toEqual(['t2']);

      pending.error({ message: 'No se pudo eliminar' });
      fixture.detectChanges();
      expect(text()).toContain('No se pudo eliminar');
      expect(component.processingId()).toBeNull();
    });
  });

  describe('cierre', () => {
    beforeEach(() => render());

    it('espera la animación de salida y emite el cierre una sola vez', () => {
      component.close();
      component.close();

      vi.advanceTimersByTime(219);
      expect(closed).toBe(0);
      vi.advanceTimersByTime(1);
      expect(closed).toBe(1);
    });

    it('Escape cierra el panel, salvo que haya una confirmación abierta', () => {
      component.requestRemoval(item('t2'));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.closing()).toBe(false);

      component.cancelRemoval();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.closing()).toBe(true);
    });
  });

  it('sin días entre la ventana y el fin del contrato no ofrece el formulario', () => {
    render({ ...DOCTOR, laborEnd: '2027-01-15' });

    expect(text()).toContain(
      'Por ahora no se pueden programar semanas de receso.'
    );
    expect(button('Programar semanas de receso')).toBeUndefined();
  });
});
