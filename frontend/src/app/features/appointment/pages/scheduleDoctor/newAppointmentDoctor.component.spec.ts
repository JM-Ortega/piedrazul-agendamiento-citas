import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NewAppointmentDoctorComponent } from './newAppointmentDoctor.component';

const STORAGE_KEY = 'new_appointment_doctor_state';

/**
 * Pruebas de la página de agendamiento del médico. Fuera de una navegación
 * real `getCurrentNavigation()` es `null`, así que aquí se prueba el respaldo
 * en sessionStorage (el caso de recargar con F5).
 */
describe('NewAppointmentDoctorComponent', () => {
  let navigations: unknown[][];

  function create() {
    TestBed.configureTestingModule({
      imports: [NewAppointmentDoctorComponent],
      providers: [provideRouter([])],
    });
    TestBed.overrideComponent(NewAppointmentDoctorComponent, {
      set: { template: '', imports: [] },
    });

    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];

    const fixture = TestBed.createComponent(NewAppointmentDoctorComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => sessionStorage.clear());

  it('recupera documento, especialidad y médico desde sessionStorage', () => {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        documentNumber: '123456',
        specialty: 'FISIOTERAPIA',
        idDoctor: 'd1',
      })
    );

    const component = create();

    expect(component.patientDocument()).toBe('123456');
    expect(component.prefillSpecialty()).toBe('FISIOTERAPIA');
    expect(component.prefillDoctorId()).toBe('d1');
    expect(navigations.length).toBe(0);
  });

  it('sin datos redirige al dashboard del médico', () => {
    create();
    expect(navigations).toEqual([['/medico']]);
  });

  it('si el JSON guardado está dañado redirige al dashboard', () => {
    sessionStorage.setItem(STORAGE_KEY, '{no es json');
    create();
    expect(navigations).toEqual([['/medico']]);
  });

  it('goToDashboard borra el respaldo de sessionStorage', () => {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ documentNumber: '123456' })
    );
    const component = create();

    component.goToDashboard();

    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(navigations).toEqual([['/medico']]);
  });
});
