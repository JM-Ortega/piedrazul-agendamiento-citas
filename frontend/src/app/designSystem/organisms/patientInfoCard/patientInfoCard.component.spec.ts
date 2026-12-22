import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PatientInfoCardComponent } from './patientInfoCard.component';
import { PatientEditPanelComponent } from '../patientEditPanel/patientEditPanel.component';
import { DoctorService } from '../../../core/services/doctor.service';
import { PatientService } from '../../../core/services/register.service';
import { Patient } from '../../../shared/models/interfaces/patient.model';

/** Nacido el 1 de enero de hace 30 años: la edad es siempre 30. */
const BIRTH_YEAR = new Date().getFullYear() - 30;

const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'TARJETA_IDENTIDAD',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: `${BIRTH_YEAR}-01-01`,
};

class FakePatientService {
  documentTypes = signal<string[]>([]);
  sexOptions = signal<string[]>([]);
  loadDocumentTypes(): void {
    /* sin uso en las pruebas */
  }
  loadSexOptions(): void {
    /* sin uso en las pruebas */
  }
}

/** Pruebas de la tarjeta con los datos del paciente en el control médico. */
describe('PatientInfoCardComponent', () => {
  let fixture: ComponentFixture<PatientInfoCardComponent>;
  let component: PatientInfoCardComponent;
  let saved: Patient[];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const editButton = () =>
    el().querySelector<HTMLButtonElement>(
      'button[appTooltip="Editar paciente"]'
    );
  const editPanel = () =>
    fixture.debugElement.query(By.directive(PatientEditPanelComponent))
      ?.componentInstance as PatientEditPanelComponent | undefined;
  const expand = () => {
    button('Ver más información')!.click();
    fixture.detectChanges();
  };
  const startEditing = () => {
    expand();
    editButton()!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PatientInfoCardComponent],
      providers: [
        { provide: DoctorService, useValue: {} },
        { provide: PatientService, useValue: new FakePatientService() },
      ],
    });
    fixture = TestBed.createComponent(PatientInfoCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('patient', PATIENT);
    saved = [];
    component.saved.subscribe((p) => saved.push(p));
    fixture.detectChanges();
  });

  it('muestra el nombre y despliega los datos en solo lectura con valores legibles', () => {
    expect(text()).toContain('Luis Paz');
    expect(text()).not.toContain('Fecha de Nacimiento');
    expect(editButton()).toBeNull();

    expand();

    expect(text()).toContain('Tarjeta Identidad 1061234567');
    expect(text()).toContain(`01/01/${BIRTH_YEAR}`);
    expect(text()).toContain('30 años');
    expect(text()).toContain('Masculino');
    expect(text()).toContain('Correo Electrónico No registra');
    expect(text()).toContain('Teléfono Acudiente No registra');
    expect(button('Ocultar información')).toBeDefined();
  });

  it('con expanded muestra los datos y el botón de editar desde el inicio', () => {
    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();

    expect(text()).toContain('Fecha de Nacimiento');
    expect(editButton()).not.toBeNull();
  });

  it('sin fecha de nacimiento muestra "No registra" en la fecha y en la edad', () => {
    fixture.componentRef.setInput('patient', { ...PATIENT, birthDate: '' });
    expand();

    expect(text()).toContain('Fecha de Nacimiento No registra');
    expect(text()).toContain('Edad No registra');
    expect(text()).not.toContain('años');
  });

  it('al editar muestra el panel de edición y bloquea el botón de desplegar', () => {
    startEditing();

    expect(editPanel()).toBeDefined();
    expect(editPanel()!.patient).toEqual(PATIENT);
    expect(editButton()).toBeNull();
    expect(button('Ocultar información')!.disabled).toBe(true);
  });

  it('al guardar cierra la edición y reenvía el paciente; al cancelar vuelve sin emitir', () => {
    const updated = { ...PATIENT, phone: '3109876543' };

    startEditing();
    editPanel()!.saved.emit(updated);
    fixture.detectChanges();
    expect(saved).toEqual([updated]);
    expect(editPanel()).toBeUndefined();

    editButton()!.click();
    fixture.detectChanges();
    editPanel()!.cancelled.emit();
    fixture.detectChanges();
    expect(saved.length).toBe(1);
    expect(component.isEditingPatient()).toBe(false);
    expect(text()).toContain('Fecha de Nacimiento');
  });
});
