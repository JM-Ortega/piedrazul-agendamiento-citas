import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { SchedulerPatientsComponent } from './schedulerPatients.component';
import { PatientBrowserComponent } from '../../../../designSystem/organisms/patientBrowser/patientBrowser.component';

@Component({ selector: 'app-patient-browser', template: '' })
class StubBrowserComponent {
  infoExpanded = input(false);
}

/** Pruebas de la vista de pacientes del agendador. */
describe('SchedulerPatientsComponent', () => {
  const render = () => {
    TestBed.configureTestingModule({
      imports: [SchedulerPatientsComponent],
      providers: [provideRouter([])],
    });
    TestBed.overrideComponent(SchedulerPatientsComponent, {
      remove: { imports: [PatientBrowserComponent] },
      add: { imports: [StubBrowserComponent] },
    });
    const fixture = TestBed.createComponent(SchedulerPatientsComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('muestra los datos del paciente ya desplegados', () => {
    const browser = render().debugElement.query(
      By.directive(StubBrowserComponent)
    ).componentInstance as StubBrowserComponent;

    expect(browser.infoExpanded()).toBe(true);
  });

  it('"Crear Paciente" lleva a la página de creación', () => {
    const fixture = render();
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();

    expect(navigate).toHaveBeenCalledWith(['/agendador/pacientes/crear']);
  });
});
