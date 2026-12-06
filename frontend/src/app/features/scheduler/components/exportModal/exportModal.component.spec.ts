import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { SchedulerExportModalComponent } from './exportModal.component';
import { SchedulerService } from '../../../../core/services/scheduler.service';
import { AppointmentExportRequest } from '../../../../shared/models/dtos/AppointmentExportRequest.dto';
import { AppError } from '../../../../shared/models/interfaces/apiError.model';

class FakeSchedulerService {
  availability$: Observable<{ hasAvailabilitySlots: boolean }> = of({
    hasAvailabilitySlots: false,
  });
  export$: Observable<Blob> = of(new Blob(['datos']));
  availabilityCalls: string[] = [];
  exportCalls: AppointmentExportRequest[] = [];

  checkSchedulerAvailability(date: string) {
    this.availabilityCalls.push(date);
    return this.availability$;
  }
  exportScheduler(payload: AppointmentExportRequest) {
    this.exportCalls.push(payload);
    return this.export$;
  }
}

/**
 * Pruebas del modal de exportación de la agenda. La descarga real del archivo
 * se intercepta (URL.createObjectURL y el clic en el enlace) para no bajar
 * nada durante los tests.
 */
describe('SchedulerExportModalComponent', () => {
  let fixture: ComponentFixture<SchedulerExportModalComponent>;
  let component: SchedulerExportModalComponent;
  let scheduler: FakeSchedulerService;
  let downloads: string[];

  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;

  beforeEach(() => {
    downloads = [];
    URL.createObjectURL = () => 'blob:fake';
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    };

    scheduler = new FakeSchedulerService();
    TestBed.configureTestingModule({
      imports: [SchedulerExportModalComponent],
      providers: [{ provide: SchedulerService, useValue: scheduler }],
    });
    TestBed.overrideComponent(SchedulerExportModalComponent, {
      set: { template: '', imports: [] },
    });

    fixture = TestBed.createComponent(SchedulerExportModalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    HTMLAnchorElement.prototype.click = originalClick;
  });

  it('open reinicia el formulario con Excel por defecto', () => {
    component.selectedDate.set(new Date(2026, 11, 10));
    component.exportFormat.set('pdf');
    component.exportError.set('viejo');

    component.open();

    expect(component.showExportModal()).toBe(true);
    expect(component.selectedDate()).toBeNull();
    expect(component.exportFormat()).toBe('excel');
    expect(component.exportError()).toBeNull();
  });

  it('sin fecha muestra el error de fecha requerida y no llama al backend', () => {
    component.handleExportClick();

    expect(component.dateRequiredError()).toBe(true);
    expect(scheduler.availabilityCalls.length).toBe(0);
  });

  it('onDateChange guarda la fecha y limpia errores', () => {
    component.dateRequiredError.set(true);
    component.onDateChange(new Date(2026, 11, 10));

    expect(component.selectedDate()?.getDate()).toBe(10);
    expect(component.dateRequiredError()).toBe(false);
  });

  it('sin horarios disponibles exporta directo y descarga agenda-<fecha>.xlsx', () => {
    let exported = false;
    component.exported.subscribe(() => (exported = true));
    component.open();
    component.onDateChange(new Date(2026, 11, 10));

    component.handleExportClick();

    expect(scheduler.availabilityCalls).toEqual(['2026-12-10']);
    expect(scheduler.exportCalls).toEqual([
      { date: '2026-12-10', format: 'EXCEL' },
    ]);
    expect(downloads).toEqual(['agenda-2026-12-10.xlsx']);
    expect(component.showExportModal()).toBe(false);
    expect(component.isExporting()).toBe(false);
    expect(exported).toBe(true);
  });

  it('usa el formato y la extensión elegidos (PDF y CSV)', () => {
    component.onDateChange(new Date(2026, 11, 10));

    component.exportFormat.set('pdf');
    component.handleExportClick();
    component.exportFormat.set('csv');
    component.handleExportClick();

    expect(scheduler.exportCalls.map((c) => c.format)).toEqual(['PDF', 'CSV']);
    expect(downloads).toEqual([
      'agenda-2026-12-10.pdf',
      'agenda-2026-12-10.csv',
    ]);
  });

  it('si aún hay horarios disponibles muestra la advertencia y no exporta', () => {
    scheduler.availability$ = of({ hasAvailabilitySlots: true });
    component.onDateChange(new Date(2026, 11, 10));

    component.handleExportClick();

    expect(component.showAvailabilityWarning()).toBe(true);
    expect(scheduler.exportCalls.length).toBe(0);
  });

  it('confirmar la advertencia exporta de todas formas', () => {
    scheduler.availability$ = of({ hasAvailabilitySlots: true });
    component.onDateChange(new Date(2026, 11, 10));
    component.handleExportClick();

    component.confirmExportDespiteAvailability();

    expect(component.showAvailabilityWarning()).toBe(false);
    expect(scheduler.exportCalls.length).toBe(1);
  });

  it('descartar la advertencia no exporta', () => {
    component.showAvailabilityWarning.set(true);
    component.dismissAvailabilityWarning();

    expect(component.showAvailabilityWarning()).toBe(false);
    expect(scheduler.exportCalls.length).toBe(0);
  });

  it('si falla la consulta de disponibilidad, exporta igual', () => {
    scheduler.availability$ = throwError(() => new Error('500'));
    component.onDateChange(new Date(2026, 11, 10));

    component.handleExportClick();

    expect(component.isCheckingAvailability()).toBe(false);
    expect(scheduler.exportCalls.length).toBe(1);
  });

  it('si falla la exportación muestra el error y deja el modal abierto', () => {
    scheduler.export$ = throwError(
      () => ({ message: 'Sin citas ese día' }) as AppError
    );
    component.open();
    component.onDateChange(new Date(2026, 11, 10));

    component.handleExportClick();

    expect(component.exportError()).toBe('Sin citas ese día');
    expect(component.isExporting()).toBe(false);
    expect(component.showExportModal()).toBe(true);
    expect(downloads.length).toBe(0);
  });

  it('closeExportModal cierra y limpia errores', () => {
    component.open();
    component.exportError.set('x');
    component.closeExportModal();

    expect(component.showExportModal()).toBe(false);
    expect(component.exportError()).toBeNull();
  });

  it('exportColors cambia según el formato', () => {
    expect(component.exportColors().header).toBe('bg-green-700');
    component.exportFormat.set('pdf');
    expect(component.exportColors().header).toBe('bg-red-700');
    component.exportFormat.set('csv');
    expect(component.exportColors().header).toBe('bg-orange-700');
  });

  it('formatSelectedDate queda vacío sin fecha', () => {
    expect(component.formatSelectedDate()).toBe('');
    component.onDateChange(new Date(2026, 11, 10));
    expect(component.formatSelectedDate()).not.toBe('');
  });
});
