import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { SchedulerService } from '../../../core/services/scheduler.service';
import { PageResponse } from '../../../shared/models/dtos/pageResponse.dto';
import { PatientQuickResult } from '../../../shared/models/dtos/patientQuickResult.dto';
import { PatientQuickSearchComponent } from './patientQuickSearch.component';

const PATIENT: PatientQuickResult = {
  id: 'p1',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
};

function page(content: PatientQuickResult[]): PageResponse<PatientQuickResult> {
  return {
    content,
    pageNumber: 0,
    pageSize: 7,
    totalElements: content.length,
    totalPages: 1,
    first: true,
    last: true,
    empty: content.length === 0,
  };
}

class FakeSchedulerService {
  result$: Observable<PageResponse<PatientQuickResult>> = of(page([PATIENT]));
  calls: [string, number, number][] = [];

  searchPatients(term: string, pageNumber: number, size: number) {
    this.calls.push([term, pageNumber, size]);
    return this.result$;
  }
}

/** Pruebas del buscador de pacientes con lista desplegable. */
describe('PatientQuickSearchComponent', () => {
  let fixture: ComponentFixture<PatientQuickSearchComponent>;
  let scheduler: FakeSchedulerService;
  let selected: PatientQuickResult[];
  let cleared: number;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const field = () => el().querySelector('input')!;
  const byLabel = (label: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const type = (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const pressEnter = () => {
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
  };
  /** Espera a que venza el retardo de escritura. */
  const settle = () => {
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    scheduler = new FakeSchedulerService();
    TestBed.configureTestingModule({
      imports: [PatientQuickSearchComponent],
      providers: [{ provide: SchedulerService, useValue: scheduler }],
    });
    fixture = TestBed.createComponent(PatientQuickSearchComponent);
    selected = [];
    cleared = 0;
    fixture.componentInstance.patientSelected.subscribe((p) =>
      selected.push(p)
    );
    fixture.componentInstance.cleared.subscribe(() => cleared++);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('busca al dejar de escribir y emite el paciente elegido', () => {
    fixture.detectChanges();
    type('luis');
    expect(scheduler.calls).toEqual([]);

    settle();
    expect(scheduler.calls).toEqual([['luis', 0, 7]]);

    Array.from(el().querySelectorAll('button'))
      .find((b) => b.textContent!.includes('Luis Paz'))!
      .click();
    expect(selected).toEqual([PATIENT]);
  });

  it('Enter busca de inmediato, sin repetir la consulta al vencer el retardo', () => {
    fixture.detectChanges();
    type('luis');
    pressEnter();
    expect(scheduler.calls.length).toBe(1);
    expect(text()).toContain('Luis Paz');

    settle();
    expect(scheduler.calls.length).toBe(1);
  });

  it('avisa si no hay pacientes, pero no mientras sigue buscando', () => {
    const response = new Subject<PageResponse<PatientQuickResult>>();
    scheduler.result$ = response;
    fixture.detectChanges();
    type('zzz');
    pressEnter();
    expect(text()).not.toContain('No se encontraron pacientes');

    response.next(page([]));
    fixture.detectChanges();
    expect(text()).toContain('No se encontraron pacientes');
  });

  it('si la búsqueda falla lo indica y Enter la repite', () => {
    scheduler.result$ = throwError(() => ({ message: 'Error' }));
    fixture.detectChanges();
    type('luis');
    pressEnter();
    expect(text()).toContain('No se pudo buscar');
    expect(text()).not.toContain('No se encontraron pacientes');

    scheduler.result$ = of(page([PATIENT]));
    pressEnter();
    expect(text()).toContain('Luis Paz');
  });

  it('limpiar vacía el campo, cierra la lista y cancela la búsqueda en curso', () => {
    const response = new Subject<PageResponse<PatientQuickResult>>();
    scheduler.result$ = response;
    fixture.detectChanges();
    type('luis');
    pressEnter();

    byLabel('Limpiar búsqueda').click();
    fixture.detectChanges();

    expect(field().value).toBe('');
    expect(response.observed).toBe(false);
    expect(fixture.componentInstance.showDropdown).toBe(false);
  });

  it('con un paciente elegido lo muestra y permite quitarlo', () => {
    fixture.componentRef.setInput('selectedPatient', PATIENT);
    fixture.detectChanges();
    expect(text()).toContain('Doc: 1061234567');

    byLabel('Quitar filtro de paciente').click();
    expect(cleared).toBe(1);
  });

  it('el campo tiene etiqueta accesible y no toma el foco al aparecer', () => {
    document.body.appendChild(el());
    fixture.detectChanges();
    expect(field().getAttribute('aria-label')).toContain('Buscar paciente');
    expect(document.activeElement).not.toBe(field());
  });
});
