import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { SchedulerCreatePatientComponent } from './schedulerCreatePatient.component';
import { CreatePatientFormComponent } from '../../components/createPatientForm/createPatientForm.component';
import { NuevaCitaService } from '../../../appointment/services/nuevaCita.service';
import { SearchSuggestionsComponent } from '../../../../designSystem/organisms/searchSuggestions/searchSuggestions.component';
import { Patient } from '../../../../shared/models/interfaces/patient.model';

const PATIENT: Patient = {
  id: 'p1',
  identificationType: 'CEDULA',
  identification: '1061234567',
  firstName: 'Luis',
  lastName: 'Paz',
  phone: '3001234567',
  sex: 'MASCULINO',
  birthDate: '1986-01-01',
};

@Component({ selector: 'app-create-patient-form', template: '' })
class StubFormComponent {
  documentNumber = input('');
  goBack = output<void>();
  created = output<void>();
  documentAlreadyExists = output<string>();
}

class FakeNuevaCitaService {
  lookup$: Observable<Patient | null> = of(PATIENT);
  lookups: string[] = [];
  getPatientByDocument(document: string) {
    this.lookups.push(document);
    return this.lookup$;
  }
  getPatientSuggestionsByDocument() {
    return of([]);
  }
}

/** Pruebas de la página para crear pacientes: búsqueda, aviso y formulario. */
describe('SchedulerCreatePatientComponent', () => {
  let fixture: ComponentFixture<SchedulerCreatePatientComponent>;
  let cita: FakeNuevaCitaService;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const searcher = () =>
    fixture.debugElement.query(By.directive(SearchSuggestionsComponent))
      ?.componentInstance as SearchSuggestionsComponent<unknown, Patient>;
  const form = () =>
    fixture.debugElement.query(By.directive(StubFormComponent))
      ?.componentInstance as StubFormComponent | undefined;
  const search = (document: string) => {
    searcher().searchQuery.set(document);
    searcher().onSearchExact();
    fixture.detectChanges();
  };
  const searchMissing = () => {
    cita.lookup$ = throwError(() => ({ errorCode: 'PATIENT_NOT_FOUND' }));
    search('999999');
  };

  beforeEach(() => {
    cita = new FakeNuevaCitaService();
    TestBed.configureTestingModule({
      imports: [SchedulerCreatePatientComponent],
      providers: [
        provideRouter([]),
        { provide: NuevaCitaService, useValue: cita },
      ],
    });
    TestBed.overrideComponent(SchedulerCreatePatientComponent, {
      remove: { imports: [CreatePatientFormComponent] },
      add: { imports: [StubFormComponent] },
    });
    fixture = TestBed.createComponent(SchedulerCreatePatientComponent);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  it('si el paciente existe avisa, muestra sus datos y no abre el formulario', () => {
    search('1061234567');

    expect(text()).toContain('Este paciente ya existe en el sistema');
    expect(text()).toContain('Luis Paz');
    expect(form()).toBeUndefined();
  });

  it('al volver a escribir quita el aviso', () => {
    search('1061234567');
    searcher().queryChanged.emit('10');
    fixture.detectChanges();

    expect(text()).not.toContain('Este paciente ya existe');
  });

  it('si no existe abre el formulario con el documento buscado', () => {
    searchMissing();

    expect(form()!.documentNumber()).toBe('999999');
    expect(searcher()).toBeUndefined();
  });

  it('"Buscar de nuevo" vuelve a la búsqueda', () => {
    searchMissing();
    form()!.goBack.emit();
    fixture.detectChanges();

    expect(form()).toBeUndefined();
    expect(searcher().searchQuery()).toBe('');
  });

  it('si el documento corregido ya existe vuelve a la búsqueda y muestra a ese paciente', () => {
    searchMissing();
    cita.lookup$ = of(PATIENT);
    form()!.documentAlreadyExists.emit('1061234567');
    fixture.detectChanges();

    expect(form()).toBeUndefined();
    expect(cita.lookups.at(-1)).toBe('1061234567');
    expect(searcher().searchQuery()).toBe('1061234567');
    expect(text()).toContain('Este paciente ya existe en el sistema');
    expect(text()).toContain('Luis Paz');
  });

  it('al crear el paciente vuelve a la búsqueda y muestra el éxito 3 segundos', () => {
    vi.useFakeTimers();
    searchMissing();
    form()!.created.emit();
    fixture.detectChanges();

    expect(searcher()).toBeDefined();
    expect(text()).toContain('El paciente fue creado exitosamente');

    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(text()).not.toContain('creado exitosamente');
  });
});
