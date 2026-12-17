import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ClinicalHistoryListComponent } from './clinicalHistoryList.component';
import { MedicalRecord } from '../../../../shared/models/dtos/medicalRecord.dto';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';

const RECORDS: MedicalRecord[] = [
  {
    idClinicalHistory: 'c1',
    appointmentId: 'a1',
    attendedAt: '2026-11-02',
    doctorName: 'Dra. Ana Ruiz',
    description: 'Control médico de seguimiento sin novedades.',
  },
  {
    idClinicalHistory: 'c2',
    appointmentId: 'a2',
    attendedAt: '2026-10-05',
    doctorName: 'Dr. Luis Paz',
    description: 'Primer control médico.',
  },
];

/** Pruebas de la lista paginada de controles médicos de un paciente. */
describe('ClinicalHistoryListComponent', () => {
  let fixture: ComponentFixture<ClinicalHistoryListComponent>;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ClinicalHistoryListComponent] });
    fixture = TestBed.createComponent(ClinicalHistoryListComponent);
  });

  it('muestra cada control médico con su fecha, médico y descripción', () => {
    render({ records: RECORDS });

    expect(text()).toContain('Historial de controles médicos');
    expect(text()).toContain('Fecha: 2026-11-02');
    expect(text()).toContain('Médico: Dra. Ana Ruiz');
    expect(text()).toContain('Control médico de seguimiento sin novedades.');
    expect(text()).toContain('Primer control médico.');
    expect(text()).not.toContain('Sin controles médicos registrados.');
  });

  it('sin controles médicos muestra el estado vacío y, si está cargando, lo indica', () => {
    render({ records: [] });
    expect(text()).toContain('Sin controles médicos registrados.');
    expect(text()).not.toContain('Cargando...');

    render({ records: RECORDS, loading: true });
    expect(text()).toContain('Cargando...');
  });

  it('mientras carga sin controles médicos no muestra el estado vacío', () => {
    render({ records: [], loading: true });

    expect(text()).toContain('Cargando...');
    const emptyState = (fixture.nativeElement as HTMLElement).querySelector(
      'div.bg-blue-50'
    );
    expect(emptyState).toBeNull();
  });

  it('al cambiar de página emite la página pedida', () => {
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((p) => pages.push(p));
    render({ records: RECORDS });

    fixture.debugElement
      .query(By.directive(PaginationComponent))
      .componentInstance.pageChange.emit(2);

    expect(pages).toEqual([2]);
  });
});
