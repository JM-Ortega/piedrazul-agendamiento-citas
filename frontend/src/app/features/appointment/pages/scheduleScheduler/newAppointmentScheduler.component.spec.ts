import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { NewAppointmentSchedulerComponent } from './newAppointmentScheduler.component';
import { RescheduleNavigationState } from '../../models/types/rescheduleNavigation.type';

/** Pruebas de la página del agendador: nueva cita vs. reagendamiento. */
describe('NewAppointmentSchedulerComponent', () => {
  let navigations: { commands: unknown[]; extras?: unknown }[];

  const RESCHEDULE: RescheduleNavigationState = {
    appointmentId: 'cita-1',
    documentNumber: '123456',
    patientName: 'Carlos Pérez',
    doctorName: 'Dra. Ana Ruiz',
    specialty: 'TERAPIA_NEURAL',
    returnTo: '/agendador/historial-citas',
  };

  /** Crea el componente simulando la URL con o sin `?reagendar=<id>`. */
  function create(queryParams: Record<string, string>) {
    TestBed.configureTestingModule({
      imports: [NewAppointmentSchedulerComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(queryParams) },
          },
        },
      ],
    });
    TestBed.overrideComponent(NewAppointmentSchedulerComponent, {
      set: { template: '', imports: [] },
    });

    // Se reemplaza router.navigate para registrar a dónde navega, sin navegar de verdad.
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras?: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    const fixture = TestBed.createComponent(NewAppointmentSchedulerComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => history.replaceState(null, ''));

  it('sin ?reagendar es una cita nueva y "volver" va a /agendador', () => {
    const component = create({});

    expect(component.reschedule).toBeNull();
    expect(component.rescheduleMissing).toBe(false);

    component.goToScheduler();
    expect(navigations[0].commands).toEqual(['/agendador']);
  });

  it('con ?reagendar y datos en history.state entra en modo reagendamiento', () => {
    history.replaceState({ reschedule: RESCHEDULE }, '');
    const component = create({ reagendar: 'cita-1' });

    expect(component.reschedule?.patientName).toBe('Carlos Pérez');
    expect(component.rescheduleMissing).toBe(false);

    component.goToScheduler();
    expect(navigations[0].commands).toEqual(['/agendador/historial-citas']);
  });

  it('con ?reagendar pero sin datos (F5 o enlace directo) redirige al historial', () => {
    const component = create({ reagendar: 'cita-1' });

    expect(component.rescheduleMissing).toBe(true);
    expect(navigations[0].commands).toEqual(['/agendador/historial-citas']);
    expect(navigations[0].extras).toEqual({ replaceUrl: true });
  });

  it('ignora datos de otra cita distinta a la del query param', () => {
    history.replaceState(
      { reschedule: { ...RESCHEDULE, appointmentId: 'otra' } },
      ''
    );
    const component = create({ reagendar: 'cita-1' });

    expect(component.reschedule).toBeNull();
    expect(component.rescheduleMissing).toBe(true);
  });
});
