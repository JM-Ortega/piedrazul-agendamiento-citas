import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminModalsComponent } from './adminModals.component';
import { Doctor } from '../../../../../shared/models/interfaces/doctor.model';

const DOCTOR = { id: 'd1', name: 'Dra. Ana Ruiz', status: true } as Doctor;

/** Pruebas de los modales de confirmar habilitación y de error al guardar. */
describe('AdminModalsComponent', () => {
  let fixture: ComponentFixture<AdminModalsComponent>;
  let events: string[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AdminModalsComponent] });
    fixture = TestBed.createComponent(AdminModalsComponent);
    const c = fixture.componentInstance;
    events = [];
    c.confirmToggle.subscribe(() => events.push('confirmar'));
    c.closeToggleModal.subscribe(() => events.push('cerrar'));
    c.closeErrorModal.subscribe(() => events.push('cerrar-error'));
  });

  it('el modal de cambio de estado solo aparece con un médico y propone la acción contraria', () => {
    render({ showConfirmModal: true });
    expect(el().querySelector('[role="dialog"]')).toBeNull();

    render({ doctorToToggle: DOCTOR });
    expect(text()).toContain('desea deshabilitar a Dra. Ana Ruiz');
    expect(button('Sí, Deshabilitar')).toBeDefined();

    render({ doctorToToggle: { ...DOCTOR, status: false } });
    expect(text()).toContain('desea habilitar a Dra. Ana Ruiz');

    button('Sí, Habilitar')!.click();
    button('Cancelar')!.click();
    expect(events).toEqual(['confirmar', 'cerrar']);
  });

  it('el modal de error muestra el mensaje y "Entendido" lo cierra', () => {
    render({
      showErrorModal: true,
      errorGuardado: 'El médico tiene citas agendadas.',
    });

    expect(text()).toContain('El médico tiene citas agendadas.');
    expect(button('Cancelar')).toBeUndefined();

    button('Entendido')!.click();
    expect(events).toEqual(['cerrar-error']);
  });
});
