import { Directive, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BaseChartDirective } from 'ng2-charts';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AdminStatisticsComponent } from './adminStatistics.component';
import { StatisticsService } from '../../service/statistics.service';
import {
  CancellationStats,
  DailyWorkload,
  MonthlyBreakdown,
  MonthlyTotalStat,
} from '../../../../shared/models/dtos/statistics.dto';
import { SERIES_COLORS } from '../../../../shared/helpers/statisticsCharts';

/** Sustituye a la directiva de ng2-charts: recibe los datos pero no dibuja nada. */
// Debe usar el mismo selector que ng2-charts para reemplazarla en la plantilla.
// eslint-disable-next-line @angular-eslint/directive-selector
@Directive({ selector: 'canvas[baseChart]' })
class StubChartDirective {
  @Input() type?: string;
  @Input() data: unknown;
  @Input() options: unknown;
  @Input() plugins: unknown;
}

const CURRENT_YEAR = new Date().getFullYear();
/** Año pasado: el rango de "últimos 6 meses" es siempre julio a diciembre. */
const PAST_YEAR = CURRENT_YEAR - 1;

const MONTHLY: MonthlyTotalStat[] = Array.from({ length: 12 }, (_, m) => ({
  month: m,
  total: m + 1,
}));

class FakeStatisticsService {
  years$: Observable<number[]> = of([PAST_YEAR, PAST_YEAR - 1]);
  monthly$: Observable<MonthlyTotalStat[]> = of(MONTHLY);
  doctor$: Observable<MonthlyBreakdown> = of({ series: [], rows: [] });
  specialty$: Observable<MonthlyBreakdown> = of({ series: [], rows: [] });
  cancel$: Observable<CancellationStats> = of({
    months: [],
    yearRate: 0,
    yearCount: 0,
  });
  workload$: Observable<DailyWorkload> = of({
    dayTotal: 0,
    averagePerDoctor: 0,
    doctors: [],
  });
  calls: string[] = [];

  getAvailableYears() {
    return this.years$;
  }
  getMonthlyTotals(year: number) {
    this.calls.push(`mensual ${year}`);
    return this.monthly$;
  }
  getMonthlyByDoctor(year: number, estado: string) {
    this.calls.push(`médico ${year} ${estado}`);
    return this.doctor$;
  }
  getMonthlyBySpecialty(year: number, estado: string) {
    this.calls.push(`especialidad ${year} ${estado}`);
    return this.specialty$;
  }
  getCancellationRate(year: number, motivo: string) {
    this.calls.push(`no asistencia ${year} ${motivo}`);
    return this.cancel$;
  }
  getDailyWorkload(date: string) {
    this.calls.push(`carga ${date}`);
    return this.workload$;
  }
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Pruebas del panel de estadísticas: filtros, consultas y transformación de datos. */
describe('AdminStatisticsComponent', () => {
  let fixture: ComponentFixture<AdminStatisticsComponent>;
  let component: AdminStatisticsComponent;
  let stats: FakeStatisticsService;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const init = () => {
    fixture.detectChanges();
    stats.calls = [];
  };

  beforeEach(() => {
    stats = new FakeStatisticsService();
    TestBed.configureTestingModule({
      imports: [AdminStatisticsComponent],
      providers: [{ provide: StatisticsService, useValue: stats }],
    });
    TestBed.overrideComponent(AdminStatisticsComponent, {
      remove: { imports: [BaseChartDirective] },
      add: { imports: [StubChartDirective] },
    });
    fixture = TestBed.createComponent(AdminStatisticsComponent);
    component = fixture.componentInstance;
  });

  describe('carga inicial', () => {
    it('sin el año actual usa el más reciente y consulta todas las secciones con los filtros por defecto', () => {
      fixture.detectChanges();

      expect(component.yearOptions().map((o) => o.value)).toEqual([
        String(PAST_YEAR),
        String(PAST_YEAR - 1),
      ]);
      expect(stats.calls).toEqual([
        `carga ${todayIso()}`,
        `mensual ${PAST_YEAR}`,
        `médico ${PAST_YEAR} AGENDADA`,
        `especialidad ${PAST_YEAR} AGENDADA`,
        `no asistencia ${PAST_YEAR} CANCELADA`,
      ]);
    });

    it('si el año actual está disponible lo prefiere', () => {
      stats.years$ = of([PAST_YEAR, CURRENT_YEAR]);
      fixture.detectChanges();

      expect(component.monthlyYear()).toBe(CURRENT_YEAR);
      expect(stats.calls).toContain(`mensual ${CURRENT_YEAR}`);
    });

    it('si no cargan los años muestra el error y no consulta las secciones', () => {
      stats.years$ = throwError(() => new Error('500'));
      fixture.detectChanges();

      expect(text()).toContain('No se pudieron cargar las estadísticas.');
      expect(stats.calls).toEqual([]);
    });

    it('si falla una sección muestra el error general', () => {
      stats.cancel$ = throwError(() => new Error('500'));
      fixture.detectChanges();

      expect(text()).toContain('No se pudieron cargar las estadísticas.');
    });
  });

  describe('citas por mes', () => {
    it('el rango de meses filtra en el cliente sin volver a consultar', () => {
      init();

      expect(component.monthlyChart().labels).toEqual([
        'Jul',
        'Ago',
        'Sep',
        'Oct',
        'Nov',
        'Dic',
      ]);
      expect(component.monthlyChart().datasets[0].data).toEqual([
        7, 8, 9, 10, 11, 12,
      ]);

      component.onMonthlyPresetChange('3');
      expect(component.monthlyChart().labels).toEqual(['Oct', 'Nov', 'Dic']);

      component.onMonthlyPresetChange('all');
      expect(component.monthlyChart().labels!.length).toBe(12);
      expect(stats.calls).toEqual([]);
    });

    it('el año elegido solo se consulta al pulsar Filtrar, y solo si cambió', () => {
      init();
      expect(component.monthlyDirty()).toBe(false);

      component.onMonthlyYearChange('');
      component.onMonthlyYearChange(String(PAST_YEAR - 1));
      expect(component.monthlyDirty()).toBe(true);
      expect(stats.calls).toEqual([]);

      component.applyMonthlyFilters();
      expect(stats.calls).toEqual([`mensual ${PAST_YEAR - 1}`]);
      expect(component.monthlyDirty()).toBe(false);
    });
  });

  describe('citas por médico y por especialidad', () => {
    it('año y estado se aplican juntos al filtrar y cambian el subtítulo', () => {
      init();
      expect(component.doctorSubtitle()).toContain('todas las citas');

      component.onDoctorEstadoChange('ATENDIDA');
      component.onDoctorYearChange(String(PAST_YEAR - 1));
      expect(component.doctorSubtitle()).toContain('todas las citas');

      component.applyDoctorFilters();

      expect(stats.calls).toEqual([`médico ${PAST_YEAR - 1} ATENDIDA`]);
      expect(component.doctorSubtitle()).toBe('Mes a mes · citas atendidas');
    });

    it('solo grafica las series con citas en el rango y completa los meses sin valor con 0', () => {
      stats.doctor$ = of<MonthlyBreakdown>({
        series: ['Dra. Ana', 'Dr. Luis', 'Dr. Juan'],
        rows: [
          { month: 6, values: { 'Dra. Ana': 2 } },
          { month: 7, values: { 'Dr. Luis': 1, 'Dra. Ana': 3 } },
          { month: 2, values: { 'Dr. Juan': 5 } },
        ],
      });
      init();

      const { legend, chart } = component.doctorChart();
      expect(legend).toEqual([
        { name: 'Dra. Ana', color: SERIES_COLORS[0] },
        { name: 'Dr. Luis', color: SERIES_COLORS[1] },
      ]);
      expect(chart.labels).toEqual(['Jul', 'Ago']);
      expect(chart.datasets.map((d) => d.data)).toEqual([
        [2, 3],
        [0, 1],
      ]);
    });

    it('sin datos en el rango lo indica con el año aplicado', () => {
      init();
      fixture.detectChanges();

      expect(text()).toContain(`Sin datos para ${PAST_YEAR}`);
    });
  });

  it('la no asistencia consulta al instante al cambiar motivo o año y muestra el total anual', () => {
    stats.cancel$ = of({
      months: [{ month: 0, rate: 50, count: 1 }],
      yearRate: 12.5,
      yearCount: 1,
    });
    init();
    fixture.detectChanges();

    expect(text()).toContain('12.5%');
    expect(text()).toContain('= 1 cita');
    expect(component.cancelChart().datasets[0].data).toEqual([50]);

    component.onCancelMotivoChange('');
    component.onCancelMotivoChange('NO_ASISTIO');
    component.onCancelYearChange(String(PAST_YEAR - 1));

    expect(stats.calls).toEqual([
      `no asistencia ${PAST_YEAR} NO_ASISTIO`,
      `no asistencia ${PAST_YEAR - 1} NO_ASISTIO`,
    ]);
  });

  describe('carga de trabajo diaria', () => {
    it('colorea cada médico según su nivel y muestra total y promedio', () => {
      stats.workload$ = of({
        dayTotal: 9,
        averagePerDoctor: 3,
        doctors: [
          { doctor: 'Dra. Ana', total: 6, level: 'SOBRECARGA' },
          { doctor: 'Dr. Luis', total: 3, level: 'NORMAL' },
          { doctor: 'Dr. Juan', total: 0, level: 'SIN_CITAS' },
        ],
      });
      init();
      fixture.detectChanges();

      const dataset = component.workloadChart().datasets[0];
      expect(component.workloadChart().labels).toEqual([
        'Dra. Ana',
        'Dr. Luis',
        'Dr. Juan',
      ]);
      expect(dataset.data).toEqual([6, 3, 0]);
      expect(dataset.backgroundColor).toEqual([
        '#dc2626',
        '#215c98',
        '#e2e8f0',
      ]);
      expect(text()).toContain('9 citas');
      expect(text()).not.toContain('Sin citas para esta fecha');
    });

    it('sin citas muestra el estado vacío', () => {
      init();
      fixture.detectChanges();

      expect(text()).toContain('Sin citas para esta fecha');
    });

    it('solo filtra con una fecha completa y distinta de la aplicada', () => {
      init();

      component.onWorkloadDateChange(null);
      expect(component.workloadDirty()).toBe(false);
      component.applyWorkloadFilters();
      expect(stats.calls).toEqual([]);

      component.onWorkloadDateChange(new Date(2026, 0, 15));
      expect(component.workloadDirty()).toBe(true);
      component.applyWorkloadFilters();
      expect(stats.calls).toEqual(['carga 2026-01-15']);
    });
  });

  it('refrescar consulta con los filtros aplicados y descarta la respuesta anterior pendiente', () => {
    const firstMonthly = new Subject<MonthlyTotalStat[]>();
    stats.monthly$ = firstMonthly;
    init();
    component.onDoctorEstadoChange('ATENDIDA');

    stats.monthly$ = of(MONTHLY);
    component.refresh();
    firstMonthly.next([{ month: 6, total: 99 }]);

    expect(stats.calls).toContain(`médico ${PAST_YEAR} AGENDADA`);
    expect(firstMonthly.observed).toBe(false);
    expect(component.monthlyChart().datasets[0].data).toEqual([
      7, 8, 9, 10, 11, 12,
    ]);
  });
});
