import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PatientAppointmentsTableComponent } from './patientAppointmentsTable.component';
import { AppointmentsPatient } from '../../../../shared/models/dtos/appointments.dto';
import { PaginationComponent } from '../../../../designSystem/molecules/pagination/pagination.component';

const appointment = (
  idAppointment: string,
  appointmentState: AppointmentsPatient['appointmentState']
): AppointmentsPatient => ({
  idAppointment,
  date: '2026-11-02',
  startTime: '07:30:00',
  appointmentState,
  doctorName: 'Dra. Ana Ruiz',
  specialty: 'TERAPIA_NEURAL',
  patientFirstName: 'Luis',
  patientLastName: 'Paz',
  documentNumber: '1061234567',
});

const PAGINATION = {
  pageNumber: 0,
  pageSize: 5,
  totalElements: 12,
  totalPages: 3,
  first: true,
  last: false,
};

/** Pruebas de la tabla con el historial de citas de un paciente. */
describe('PatientAppointmentsTableComponent', () => {
  let fixture: ComponentFixture<PatientAppointmentsTableComponent>;

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const rows = () => Array.from(el().querySelectorAll('tbody tr'));
  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PatientAppointmentsTableComponent],
    });
    fixture = TestBed.createComponent(PatientAppointmentsTableComponent);
  });

  it('muestra cada cita con fecha corta, hora sin segundos, especialidad legible y su estado', () => {
    render({
      appointments: [
        appointment('a1', 'ATENDIDA'),
        appointment('a2', 'CANCELADA'),
      ],
      pagination: PAGINATION,
    });

    const [first, second] = rows();
    const firstText = first.textContent!.replace(/\s+/g, ' ');
    expect(firstText).toContain(
      fixture.componentInstance.formatDate('2026-11-02')
    );
    expect(firstText).toContain('07:30');
    expect(firstText).not.toContain('07:30:00');
    expect(firstText).toContain('Dra. Ana Ruiz');
    expect(firstText).toContain('Terapia Neural');
    expect(firstText).toContain('Atendida');
    expect(second.textContent).toContain('Cancelada');
    expect(second.classList).toContain('opacity-60');
    expect(text()).toContain('Historial de citas 12');
  });

  it('distingue la carga inicial, la lista vacía y la recarga con datos', () => {
    render({ appointments: [], loading: true });
    expect(el().querySelectorAll('.animate-pulse').length).toBe(5);
    expect(text()).not.toContain('no tiene citas registradas');

    render({ appointments: [], loading: false });
    expect(text()).toContain('Este paciente no tiene citas registradas.');

    render({ appointments: [appointment('a1', 'AGENDADA')], loading: true });
    expect(rows().length).toBe(1);
    expect(el().querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('al cambiar de página emite la página pedida', () => {
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((p) => pages.push(p));
    render({
      appointments: [appointment('a1', 'AGENDADA')],
      pagination: PAGINATION,
    });

    fixture.debugElement
      .query(By.directive(PaginationComponent))
      .componentInstance.pageChange.emit(1);

    expect(pages).toEqual([1]);
  });
});
