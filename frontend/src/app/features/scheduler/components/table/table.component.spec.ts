import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppointmentTableComponent } from './table.component';
import { AppointmentsPatient } from '../../../../shared/models/dtos/appointments.dto';
import {
  APPOINTMENT_STATUS_CLASSES,
  APPOINTMENT_STATUS_LABELS,
} from '../../../../shared/helpers/appointmentStatus';

const APT = {
  idAppointment: 'c1',
  documentNumber: '123456',
  patientFirstName: 'Carlos',
  patientLastName: 'Pérez',
  doctorName: 'Dra. Ana Ruiz',
  specialty: 'TERAPIA_NEURAL',
} as AppointmentsPatient;

/** Botón falso: solo necesita su posición en pantalla. */
function trigger(top: number, bottom: number, right = 600): HTMLElement {
  return {
    getBoundingClientRect: () => ({ top, bottom, right }) as DOMRect,
  } as HTMLElement;
}

/** Pruebas de la tabla de citas del agendador y su menú de acciones. */
describe('AppointmentTableComponent', () => {
  let fixture: ComponentFixture<AppointmentTableComponent>;
  let component: AppointmentTableComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AppointmentTableComponent] });
    TestBed.overrideComponent(AppointmentTableComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(AppointmentTableComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('estados', () => {
    it('statusLabel / statusColor usan los mapas compartidos', () => {
      const [state] = Object.keys(APPOINTMENT_STATUS_LABELS);
      if (!state) return; // sin estados configurados no hay nada que comparar
      expect(component.statusLabel(state)).toBe(
        APPOINTMENT_STATUS_LABELS[
          state as keyof typeof APPOINTMENT_STATUS_LABELS
        ]
      );
      expect(component.statusColor(state)).toBe(
        APPOINTMENT_STATUS_CLASSES[
          state as keyof typeof APPOINTMENT_STATUS_CLASSES
        ] ?? ''
      );
    });

    it('un estado desconocido muestra el código tal cual y sin color', () => {
      expect(component.statusLabel('ESTADO_RARO')).toBe('ESTADO_RARO');
      expect(component.statusColor('ESTADO_RARO')).toBe('');
    });
  });

  describe('menú de acciones', () => {
    it('abre el menú debajo del botón si hay espacio', () => {
      component.toggleActions('c1', trigger(100, 130));

      expect(component.openActionsId()).toBe('c1');
      const pos = component.menuPosition();
      expect(pos.top).toBe(138); // bottom + 8 de separación
      expect(pos.bottom).toBeNull();
      expect(pos.left).toBe(600 - 176);
    });

    it('lo abre hacia arriba si el botón está cerca del borde inferior', () => {
      const h = window.innerHeight;
      component.toggleActions('c1', trigger(h - 40, h - 10));

      const pos = component.menuPosition();
      expect(pos.top).toBeNull();
      expect(pos.bottom).toBe(40 + 8);
    });

    it('no deja que el menú se salga por la izquierda', () => {
      component.toggleActions('c1', trigger(100, 130, 50));
      expect(component.menuPosition().left).toBe(8);
    });

    it('volver a pulsar el mismo botón cierra el menú', () => {
      component.toggleActions('c1', trigger(100, 130));
      component.toggleActions('c1', trigger(100, 130));
      expect(component.openActionsId()).toBeNull();
    });

    it('CANCELAR emite el id de la cita y cierra el menú', () => {
      const ids: string[] = [];
      component.cancelRequested.subscribe((id) => ids.push(id));
      component.openActionsId.set('c1');

      component.selectAction(APT, 'CANCELAR');

      expect(ids).toEqual(['c1']);
      expect(component.openActionsId()).toBeNull();
    });

    it('REAGENDAR emite la cita completa', () => {
      const apts: AppointmentsPatient[] = [];
      component.rescheduleRequested.subscribe((a) => apts.push(a));

      component.selectAction(APT, 'REAGENDAR');

      expect(apts).toEqual([APT]);
    });
  });

  describe('cierre automático', () => {
    beforeEach(() => component.openActionsId.set('c1'));

    it('un clic fuera del menú lo cierra', () => {
      const outside = document.createElement('div');
      component.onDocumentClick({ target: outside } as unknown as MouseEvent);
      expect(component.openActionsId()).toBeNull();
    });

    it('un clic dentro del menú no lo cierra', () => {
      const menu = document.createElement('div');
      menu.setAttribute('data-appointment-actions', '');
      const option = document.createElement('button');
      menu.appendChild(option);

      component.onDocumentClick({ target: option } as unknown as MouseEvent);

      expect(component.openActionsId()).toBe('c1');
    });

    it('hacer scroll, redimensionar o pulsar Escape lo cierra', () => {
      component.onViewportChange();
      expect(component.openActionsId()).toBeNull();
    });

    it('el listener de documento escucha clics reales', () => {
      document.body.click();
      expect(component.openActionsId()).toBeNull();
    });
  });
});
