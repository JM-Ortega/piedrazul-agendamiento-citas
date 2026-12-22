import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { DoctorUnscheduledAttentionComponent } from './doctorUnscheduledAttention.component';
import { DoctorService } from '../../../../../core/services/doctor.service';
import {
  UnscheduledAttendanceStart,
  UnscheduledPatientSearchComponent,
} from '../unscheduledPatientSearch/unscheduledPatientSearch.component';
import { UnscheduledPatientRegisterComponent } from '../unscheduledPatientRegister/unscheduledPatientRegister.component';
import { SelectOption } from '../../../../../designSystem/atoms/select/select.component';
import { Patient } from '../../../../../shared/models/interfaces/patient.model';

@Component({ selector: 'app-unscheduled-patient-search', template: '' })
class StubSearchComponent {
  @Input() prefillDocument = '';
  @Input() specialtyOptions: SelectOption[] = [];
  @Output() found = new EventEmitter<UnscheduledAttendanceStart>();
  @Output() notFound = new EventEmitter<string>();
}

@Component({ selector: 'app-unscheduled-patient-register', template: '' })
class StubRegisterComponent {
  @Input() prefillDocument = '';
  @Input() specialtyOptions: SelectOption[] = [];
  @Output() goBack = new EventEmitter<void>();
  @Output() advance = new EventEmitter<void>();
  @Output() documentAlreadyExists = new EventEmitter<string>();
}

/** Pruebas del flujo de atención sin cita: búsqueda, registro y navegación. */
describe('DoctorUnscheduledAttentionComponent', () => {
  let fixture: ComponentFixture<DoctorUnscheduledAttentionComponent>;
  let navigations: { commands: unknown[]; extras: unknown }[];

  const searchStep = () =>
    fixture.debugElement.query(By.directive(StubSearchComponent))
      ?.componentInstance as StubSearchComponent | undefined;
  const registerStep = () =>
    fixture.debugElement.query(By.directive(StubRegisterComponent))
      ?.componentInstance as StubRegisterComponent | undefined;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DoctorUnscheduledAttentionComponent],
      providers: [
        provideRouter([]),
        {
          provide: DoctorService,
          useValue: {
            getMe: () => of({ specialty: ['TERAPIA_NEURAL', 'QUIROPRAXIA'] }),
          },
        },
      ],
    });
    TestBed.overrideComponent(DoctorUnscheduledAttentionComponent, {
      remove: {
        imports: [
          UnscheduledPatientSearchComponent,
          UnscheduledPatientRegisterComponent,
        ],
      },
      add: { imports: [StubSearchComponent, StubRegisterComponent] },
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[], extras: unknown) => {
      navigations.push({ commands, extras });
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(DoctorUnscheduledAttentionComponent);
    fixture.detectChanges();
  });

  it('empieza en la búsqueda con las especialidades del médico como tipos de atención', () => {
    expect(registerStep()).toBeUndefined();
    expect(searchStep()!.specialtyOptions).toEqual([
      { value: 'TERAPIA_NEURAL', label: 'Terapia Neural' },
      { value: 'QUIROPRAXIA', label: 'Quiropraxia' },
    ]);
  });

  it('con el paciente encontrado va al control médico sin cita con su documento y tipo de atención', () => {
    searchStep()!.found.emit({
      patient: { identification: '1061234567' } as Patient,
      specialty: 'QUIROPRAXIA',
    });

    expect(navigations).toEqual([
      {
        commands: ['/medico/control-medico/sin-cita'],
        extras: {
          state: { documentNumber: '1061234567', specialty: 'QUIROPRAXIA' },
        },
      },
    ]);
  });

  it('si no existe pasa al registro con el documento; "Buscar de nuevo" vuelve sin él', () => {
    searchStep()!.notFound.emit('111222');
    fixture.detectChanges();

    expect(searchStep()).toBeUndefined();
    expect(registerStep()!.prefillDocument).toBe('111222');

    registerStep()!.goBack.emit();
    fixture.detectChanges();
    expect(searchStep()!.prefillDocument).toBe('');
  });

  it('si el documento ya existía vuelve a buscarlo, y al guardar la atención va al inicio del médico', () => {
    searchStep()!.notFound.emit('111222');
    fixture.detectChanges();
    registerStep()!.documentAlreadyExists.emit('333444');
    fixture.detectChanges();
    expect(searchStep()!.prefillDocument).toBe('333444');

    searchStep()!.notFound.emit('555666');
    fixture.detectChanges();
    registerStep()!.advance.emit();
    expect(navigations).toEqual([{ commands: ['/medico'], extras: undefined }]);
  });
});
