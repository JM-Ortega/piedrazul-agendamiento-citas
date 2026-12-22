import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ExportModalComponent } from './exportModal.component';
import { DoctorService } from '../../../../core/services/doctor.service';
import { SchedulerService } from '../../../../core/services/scheduler.service';
import { AppointmentExportRequest } from '../../../../shared/models/dtos/AppointmentExportRequest.dto';
import { AppointmentsPatient } from '../../../../shared/models/dtos/appointments.dto';

const appointment = (
  appointmentState: AppointmentsPatient['appointmentState']
): AppointmentsPatient =>
  ({
    idAppointment: appointmentState,
    appointmentState,
  }) as AppointmentsPatient;

class FakeDoctorService {
  exists$: Observable<boolean> = of(true);
  checks: [string, string][] = [];
  checkExistenceByDoctorAndState(doctorId: string, state: string) {
    this.checks.push([doctorId, state]);
    return this.exists$;
  }
}

class FakeSchedulerService {
  export$: Observable<Blob> = of(new Blob(['datos']));
  exports: AppointmentExportRequest[] = [];
  exportAppointments(payload: AppointmentExportRequest) {
    this.exports.push(payload);
    return this.export$;
  }
}

/**
 * Pruebas del modal con el que el médico exporta sus citas de hoy. La descarga
 * real se intercepta (URL.createObjectURL y el clic en el enlace), igual que en
 * el spec del modal de exportación del agendador.
 */
describe('ExportModalComponent (médico)', () => {
  let fixture: ComponentFixture<ExportModalComponent>;
  let component: ExportModalComponent;
  let doctors: FakeDoctorService;
  let scheduler: FakeSchedulerService;
  let downloads: string[];
  let closed: number;

  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;

  const render = (inputs: Record<string, unknown>) => {
    fixture.componentRef.setInput(
      'todayFormatted',
      'lunes, 4 de enero de 2027'
    );
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };
  const chooseStatus = (status: string) => {
    component.exportStatusFilter.set(status);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-04T15:00:00Z'));
    downloads = [];
    URL.createObjectURL = () => 'blob:fake';
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    };

    doctors = new FakeDoctorService();
    scheduler = new FakeSchedulerService();
    TestBed.configureTestingModule({
      imports: [ExportModalComponent],
      providers: [
        { provide: DoctorService, useValue: doctors },
        { provide: SchedulerService, useValue: scheduler },
      ],
    });
    TestBed.overrideComponent(ExportModalComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(ExportModalComponent);
    component = fixture.componentInstance;
    closed = 0;
    component.closed.subscribe(() => closed++);
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    HTMLAnchorElement.prototype.click = originalClick;
    vi.useRealTimers();
  });

  it('con "todos los estados" solo deja continuar si hay citas de hoy', () => {
    render({ idDoctor: 'd1', appointments: [] });
    component.goToStep2();
    expect(component.currentStep()).toBe(1);

    render({ appointments: [appointment('AGENDADA')] });
    component.goToStep2();
    expect(component.currentStep()).toBe(2);
    expect(doctors.checks).toEqual([]);
  });

  it('con un estado y un médico verifica en el backend si hay citas para exportar', () => {
    doctors.exists$ = of(false);
    render({ idDoctor: 'd1', appointments: [appointment('AGENDADA')] });

    chooseStatus('ATENDIDA');
    component.goToStep2();

    expect(doctors.checks).toEqual([['d1', 'ATENDIDA']]);
    expect(component.hasAvailability()).toBe(false);
    expect(component.currentStep()).toBe(1);
  });

  it('si la verificación falla lo avisa y no deja continuar', () => {
    doctors.exists$ = throwError(() => new Error('500'));
    render({ idDoctor: 'd1', appointments: [appointment('AGENDADA')] });

    chooseStatus('CANCELADA');

    expect(component.availabilityError()).toBe(
      'No se pudo verificar la disponibilidad de citas. Intente nuevamente.'
    );
    expect(component.hasAvailability()).toBe(false);
  });

  it('sin médico revisa el estado entre las citas de hoy recibidas', () => {
    render({
      idDoctor: null,
      appointments: [appointment('AGENDADA'), appointment('ATENDIDA')],
    });

    chooseStatus('ATENDIDA');
    expect(component.hasAvailability()).toBe(true);

    chooseStatus('NO_ASISTIO');
    expect(component.hasAvailability()).toBe(false);
    expect(doctors.checks).toEqual([]);
  });

  it('exporta con el formato, las columnas y el estado elegidos, descarga el archivo y cierra', () => {
    render({ idDoctor: 'd1', appointments: [appointment('ATENDIDA')] });
    chooseStatus('ATENDIDA');
    component.exportFormat.set('csv');
    component.toggleColumn('phone');
    component.toggleColumn('doctorName');

    component.handleExport();

    expect(scheduler.exports).toEqual([
      {
        idDoctor: 'd1',
        format: 'CSV',
        columns: [
          'FECHA_CITA',
          'HORA_CITA',
          'NOMBRE_PACIENTE',
          'DOCUMENTO_IDENTIDAD',
          'ESTADO_CITA',
          'ESPECIALIDAD',
        ],
        state: 'ATENDIDA',
      },
    ]);
    expect(downloads).toEqual(['Citas_2027-01-04.csv']);
    expect(closed).toBe(1);
  });

  it('sin columnas elegidas no exporta', () => {
    render({ idDoctor: 'd1', appointments: [appointment('AGENDADA')] });
    for (const column of component.columnDefs) {
      component.toggleColumn(column.key);
    }

    component.handleExport();

    expect(component.hasSelectedColumns()).toBe(false);
    expect(scheduler.exports).toEqual([]);
  });

  it('nombra el archivo con la fecha local, aunque en UTC ya sea el día siguiente', () => {
    // 02:00 UTC del 5 de enero: en Colombia (UTC-5) todavía es el 4 de enero.
    const now = new Date('2027-01-05T02:00:00Z');
    vi.setSystemTime(now);
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    render({ idDoctor: 'd1', appointments: [appointment('AGENDADA')] });

    component.handleExport();

    expect(downloads).toEqual([`Citas_${localDate}.xlsx`]);
  });

  it('si la exportación falla muestra el error y deja el modal abierto', () => {
    scheduler.export$ = throwError(() => new Error('500'));
    render({ idDoctor: 'd1', appointments: [appointment('AGENDADA')] });

    component.handleExport();

    expect(component.exportError()).toBe(
      'Ocurrió un error al generar el reporte. Intente nuevamente.'
    );
    expect(component.exportingInProgress()).toBe(false);
    expect(downloads).toEqual([]);
    expect(closed).toBe(0);
  });
});
