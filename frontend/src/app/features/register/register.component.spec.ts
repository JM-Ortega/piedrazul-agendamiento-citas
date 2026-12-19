import {
  Component,
  Directive,
  EventEmitter,
  forwardRef,
  Input,
  Output,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import Keycloak from 'keycloak-js';
import { Observable, of, throwError } from 'rxjs';
import { RegisterComponent } from './register.component';
import {
  PatientPublicResponse,
  PatientService,
} from '../../core/services/register.service';
import {
  PatientFormComponent,
  PatientFormData,
} from '../../shared/components/forms/patientForm/patientForm.component';
import { ExistingUserFormComponent } from '../../shared/components/forms/existingUsersForm/existingUserForm.component';

/** Base de los dobles de los formularios hijos: su validez la decide la prueba. */
@Directive()
abstract class StubForm {
  valid = true;
  validateCalls = 0;
  validate(): boolean {
    this.validateCalls++;
    return this.valid;
  }
  clearErrors(): void {
    /* sin uso en las pruebas */
  }
  writeValue(): void {
    /* sin uso en las pruebas */
  }
  registerOnChange(): void {
    /* sin uso en las pruebas */
  }
  registerOnTouched(): void {
    /* sin uso en las pruebas */
  }
}

@Component({
  selector: 'app-patient-data-form',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => StubPatientFormComponent),
      multi: true,
    },
  ],
})
class StubPatientFormComponent extends StubForm {
  @Input() maxBirthDate?: Date;
  @Output() valueChange = new EventEmitter<PatientFormData>();
}

@Component({
  selector: 'app-user-data-form',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => StubExistingUserFormComponent),
      multi: true,
    },
  ],
})
class StubExistingUserFormComponent extends StubForm {
  @Output() valueChange = new EventEmitter<unknown>();
}

const lookup = (
  patientExists: boolean,
  hasUserAccount: boolean,
  hasSystemUser: boolean,
  hasPatientRole: boolean
): PatientPublicResponse => ({
  identificationType: 'CEDULA',
  maskedDocument: '******4567',
  firstName: 'Ana',
  lastName: 'Ruiz',
  patientExists,
  hasUserAccount,
  hasSystemUser,
  hasPatientRole,
});

const FOUND = lookup(true, false, false, false);
const EXISTING_USER = lookup(false, true, true, false);
const NEEDS_ROLE = lookup(true, true, true, false);
const LINKED = lookup(true, true, true, true);
const INCONSISTENT = lookup(true, false, false, true);
const NOT_FOUND = { errorCode: 'PATIENT_NOT_FOUND', message: 'No existe' };

const NEW_PATIENT: PatientFormData = {
  identificationType: 'CEDULA',
  identification: '',
  firstName: 'Ana',
  lastName: 'Ruiz',
  phone: '3001234567',
  sex: 'FEMENINO',
  birthDate: '1990-05-10',
  guardianPhone: '  ',
  email: ' ana.ruiz@correo.com ',
};

class FakePatientService {
  lookup$: Observable<PatientPublicResponse> = of(FOUND);
  create$: Observable<void> = of(undefined);
  requestCode$: Observable<{ maskedEmail: string | null }> = of({
    maskedEmail: null,
  });
  confirm$: Observable<void> = of(undefined);
  loadDocumentTypesCalls = 0;
  lookups: string[] = [];
  calls: { method: string; data: unknown }[] = [];

  loadDocumentTypes() {
    this.loadDocumentTypesCalls++;
  }
  getPublicByDocument(document: string) {
    this.lookups.push(document);
    return this.lookup$;
  }
  createWithUser(data: unknown) {
    this.calls.push({ method: 'crear', data });
    return this.create$;
  }
  requestLinkUserAccountCode(data: unknown) {
    this.calls.push({ method: 'pedir código', data });
    return this.requestCode$;
  }
  confirmLinkUserAccount(data: unknown) {
    this.calls.push({ method: 'confirmar', data });
    return this.confirm$;
  }
}

class FakeKeycloak {
  loginCalls: unknown[] = [];
  login(options: unknown) {
    this.loginCalls.push(options);
    return Promise.resolve();
  }
}

/** Pruebas del registro de pacientes: búsqueda, pasos, envío y login con Keycloak. */
describe('RegisterComponent', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let component: RegisterComponent;
  let patients: FakePatientService;
  let keycloak: FakeKeycloak;
  let navigations: unknown[][];

  const el = (): HTMLElement => fixture.nativeElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    );
  const click = (label: string) => {
    button(label)!.click();
    fixture.detectChanges();
  };
  const stub = <T>(type: new (...args: never[]) => T): T =>
    fixture.debugElement.query((d) => d.componentInstance instanceof type)
      ?.componentInstance as T;
  /** Busca el documento indicado como lo haría el usuario en el paso 1. */
  const search = (document = '1061234567') => {
    component.onDocumentNumberChange(document);
    click('Buscar');
  };
  /** Llega al paso 2 con un paciente del estado indicado. */
  const reachStep2 = (response: PatientPublicResponse) => {
    patients.lookup$ = of(response);
    search();
    click('Continuar');
  };
  const fillPassword = (password = 'clave123', confirm = password) => {
    component.onPasswordChange(password);
    component.onConfirmPasswordChange(confirm);
  };

  beforeEach(() => {
    patients = new FakePatientService();
    keycloak = new FakeKeycloak();
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideRouter([]),
        { provide: PatientService, useValue: patients },
        { provide: Keycloak, useValue: keycloak },
      ],
    });
    TestBed.overrideComponent(RegisterComponent, {
      remove: { imports: [PatientFormComponent, ExistingUserFormComponent] },
      add: {
        imports: [StubPatientFormComponent, StubExistingUserFormComponent],
      },
    });
    const router = TestBed.inject(Router);
    navigations = [];
    router.navigate = ((commands: unknown[]) => {
      navigations.push(commands);
      return Promise.resolve(true);
    }) as Router['navigate'];

    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('paso 1: búsqueda', () => {
    it('carga los tipos de documento y no consulta un documento con caracteres especiales', () => {
      expect(patients.loadDocumentTypesCalls).toBe(1);

      search('106-123');

      expect(patients.lookups).toEqual([]);
      expect(component.errors()['documentNumber']).toContain(
        'Ingresa un documento válido'
      );
    });

    it('según la respuesta decide si pide contraseña, código o ambos', () => {
      const cases: [PatientPublicResponse, boolean, boolean][] = [
        [FOUND, true, true],
        [EXISTING_USER, false, true],
        [NEEDS_ROLE, false, true],
      ];
      for (const [response, password, otp] of cases) {
        patients.lookup$ = of(response);
        search();
        expect([component.requiresPassword(), component.requiresOtp()]).toEqual(
          [password, otp]
        );
        expect(button('Continuar')).toBeDefined();
      }

      patients.lookup$ = throwError(() => NOT_FOUND);
      search();
      expect(component.isNewPatient()).toBe(true);
      expect([component.requiresPassword(), component.requiresOtp()]).toEqual([
        true,
        false,
      ]);
    });

    it('no deja continuar a quien ya tiene cuenta completa ni a un estado inconsistente', () => {
      patients.lookup$ = of(LINKED);
      search();
      expect(text()).toContain('Ya existe una cuenta asociada');
      expect(button('Continuar')).toBeUndefined();

      patients.lookup$ = of(INCONSISTENT);
      search();
      expect(text()).toContain(
        'No fue posible validar tu estado de registro. Por favor contacta a soporte.'
      );
      expect(button('Continuar')).toBeUndefined();
    });

    it('a quien ya tiene cuenta completa le ofrece iniciar sesión con su documento', () => {
      patients.lookup$ = of(LINKED);
      search();

      click('Iniciar sesión');

      expect(keycloak.loginCalls).toEqual([
        {
          loginHint: '1061234567',
          redirectUri: window.location.origin + '/paciente',
        },
      ]);
    });

    it('si la búsqueda falla por otro motivo muestra el error del backend', () => {
      patients.lookup$ = throwError(() => ({
        errorCode: 'SERVER_ERROR',
        message: 'Servicio no disponible',
      }));
      search();

      expect(text()).toContain('Servicio no disponible');
      expect(component.patientStatus()).toBe('idle');
    });

    it('cambiar el documento reinicia el flujo', () => {
      search();
      fillPassword();
      component.onAcceptedPolicyChange(true);

      component.onDocumentNumberChange('999');

      expect(component.patientStatus()).toBe('idle');
      expect(component.foundPatient()).toBeNull();
      expect(component.password()).toBe('');
      expect(component.acceptedPolicy()).toBe(false);
    });

    it('un paciente nuevo solo continúa con su formulario válido y un documento acorde al tipo', () => {
      patients.lookup$ = throwError(() => NOT_FOUND);
      search('ABC123');
      component.onNewPatientFormChange(NEW_PATIENT);
      fixture.detectChanges();

      click('Continuar');
      expect(component.step()).toBe(1);
      expect(component.errors()['documentNumber']).toBe(
        'La cédula solo debe contener números'
      );

      search('1061234567');
      component.onNewPatientFormChange(NEW_PATIENT);
      fixture.detectChanges();
      stub(StubPatientFormComponent).valid = false;
      click('Continuar');
      expect(component.step()).toBe(1);

      stub(StubPatientFormComponent).valid = true;
      click('Continuar');
      expect(component.step()).toBe(2);
    });

    it('un usuario existente valida su formulario reducido antes de continuar', () => {
      patients.lookup$ = of(EXISTING_USER);
      search();
      stub(StubExistingUserFormComponent).valid = false;

      click('Continuar');

      expect(stub(StubExistingUserFormComponent).validateCalls).toBe(1);
      expect(component.step()).toBe(1);
    });
  });

  describe('paso 2', () => {
    it('exige una contraseña de 6+ caracteres con letras y números, que coincida, y aceptar la política', () => {
      reachStep2(FOUND);

      fillPassword('ab1', 'otra');
      click('Continuar');
      expect(component.errors()).toEqual({
        password: 'La contraseña debe tener al menos 6 caracteres',
        confirmPassword: 'Las contraseñas no coinciden',
        acceptedPolicy: 'Debes aceptar la política de tratamiento de datos',
      });

      fillPassword('abcdefg');
      click('Continuar');
      expect(component.errors()['password']).toBe(
        'La contraseña debe contener letras y números'
      );

      component.onAcceptedPolicyChange(true);
      expect(component.errors()['acceptedPolicy']).toBeUndefined();
      expect(patients.calls).toEqual([]);
    });

    it('si no se pide contraseña solo exige aceptar la política', () => {
      reachStep2(NEEDS_ROLE);

      click('Continuar');

      expect(component.errors()).toEqual({
        acceptedPolicy: 'Debes aceptar la política de tratamiento de datos',
      });
    });

    it('la política de tratamiento de datos se abre en una pestaña nueva', () => {
      reachStep2(NEEDS_ROLE);

      const link = el().querySelector<HTMLAnchorElement>(
        'a[href="/politica-tratamiento-datos"]'
      )!;
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener');
    });

    it('un paciente nuevo se crea con sus datos y luego inicia sesión en Keycloak', () => {
      patients.lookup$ = throwError(() => NOT_FOUND);
      search();
      component.onNewPatientFormChange(NEW_PATIENT);
      fixture.detectChanges();
      click('Continuar');
      fillPassword();
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(patients.calls).toEqual([
        {
          method: 'crear',
          data: {
            username: '1061234567',
            password: 'clave123',
            identificationType: 'CEDULA',
            identification: '1061234567',
            firstName: 'Ana',
            lastName: 'Ruiz',
            phone: '3001234567',
            email: 'ana.ruiz@correo.com',
            sex: 'FEMENINO',
            birthDate: '1990-05-10',
            guardianPhone: undefined,
          },
        },
      ]);
      expect(keycloak.loginCalls).toEqual([
        {
          loginHint: '1061234567',
          redirectUri: window.location.origin + '/paciente/agendar',
        },
      ]);
    });

    it('si el registro falla muestra el error, no inicia sesión y permite reintentar', () => {
      patients.create$ = throwError(() => ({
        errorCode: 'CONFLICT',
        message: 'El correo ya está registrado',
      }));
      patients.lookup$ = throwError(() => NOT_FOUND);
      search();
      click('Continuar');
      fillPassword();
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(text()).toContain('El correo ya está registrado');
      expect(keycloak.loginCalls).toEqual([]);
      expect(button('Continuar')!.disabled).toBe(false);
    });

    it('los casos con código lo solicitan y pasan al paso 3 con el aviso', () => {
      reachStep2(FOUND);
      fillPassword();
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(patients.calls).toEqual([
        { method: 'pedir código', data: { identification: '1061234567' } },
      ]);
      expect(component.step()).toBe(3);
      expect(text()).toContain('Hemos recibido tu solicitud.');
    });

    it('indica el correo enmascarado al que se enviará el código', () => {
      patients.requestCode$ = of({ maskedEmail: 'ju***@gmail.com' });
      reachStep2(FOUND);
      fillPassword();
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(component.step()).toBe(3);
      expect(text()).toContain('Hemos recibido tu solicitud.');
      expect(text()).toContain('Enviaremos el código a ju***@gmail.com.');
      expect(text()).toContain('Si no reconoces este correo');
      expect(text()).toContain('comunícate con la clínica');
    });

    it('sin correo que mostrar conserva el aviso genérico', () => {
      patients.requestCode$ = of({ maskedEmail: null });
      reachStep2(FOUND);
      fillPassword();
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(component.step()).toBe(3);
      expect(text()).toContain('Hemos recibido tu solicitud.');
      expect(text()).not.toContain('Enviaremos el código a');
    });

    it('un rechazo conocido al pedir el código muestra el mensaje acordado, no el técnico', () => {
      patients.requestCode$ = throwError(() => ({
        errorCode: 'VERIFICATION_CONTACT_UNUSABLE',
        message: 'SMTP 550 mailbox unavailable',
      }));
      reachStep2(NEEDS_ROLE);
      component.onAcceptedPolicyChange(true);

      click('Continuar');

      expect(text()).toContain(
        'No es posible completar la solicitud con los datos de contacto registrados.'
      );
      expect(text()).not.toContain('SMTP');
      expect(component.step()).toBe(2);
    });
  });

  describe('paso 3: código de verificación', () => {
    /** Llega al paso 3 con el estado indicado. */
    const reachStep3 = (response: PatientPublicResponse) => {
      reachStep2(response);
      if (component.requiresPassword()) fillPassword();
      component.onAcceptedPolicyChange(true);
      click('Continuar');
    };

    it('exige un código de 6 dígitos', () => {
      reachStep3(FOUND);
      component.onVerificationCodeChange('12a456');

      click('Confirmar código');

      expect(component.errors()['verificationCode']).toBe(
        'Ingresa el código de verificación de 6 dígitos'
      );
      expect(patients.calls.map((c) => c.method)).toEqual(['pedir código']);
    });

    it('un paciente existente confirma con su contraseña y luego inicia sesión', () => {
      reachStep3(FOUND);
      component.onVerificationCodeChange('123456');

      click('Confirmar código');

      expect(patients.calls[1]).toEqual({
        method: 'confirmar',
        data: {
          identification: '1061234567',
          code: '123456',
          password: 'clave123',
        },
      });
      expect(keycloak.loginCalls.length).toBe(1);
    });

    it('un usuario existente confirma con sus datos de paciente y sin contraseña', () => {
      reachStep2(EXISTING_USER);
      component.onExistingUsersFormChange({
        sex: 'MASCULINO',
        birthDate: '2015-03-02',
        guardianPhone: ' ',
      });
      component.onAcceptedPolicyChange(true);
      click('Continuar');
      component.onVerificationCodeChange('123456');

      click('Confirmar código');

      expect(patients.calls[1].data).toEqual({
        identification: '1061234567',
        code: '123456',
        password: undefined,
        sex: 'MASCULINO',
        birthDate: '2015-03-02',
        guardianPhone: undefined,
      });
    });

    it('un código inválido o vencido se borra para escribirlo de nuevo', () => {
      patients.confirm$ = throwError(() => ({
        errorCode: 'VERIFICATION_CODE_EXPIRED',
        message: 'El código venció',
      }));
      reachStep3(NEEDS_ROLE);
      component.onVerificationCodeChange('123456');

      click('Confirmar código');

      expect(component.verificationCode()).toBe('');
      expect(text()).toContain('El código venció');
      expect(keycloak.loginCalls).toEqual([]);
    });
    describe('reenvío del código', () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      const resend = () => button('Reenviar código')!;
      /** Avanza el reloj simulado y refresca la vista. */
      const wait = (ms: number) => {
        vi.advanceTimersByTime(ms);
        fixture.detectChanges();
      };

      it('el botón muestra la cuenta regresiva y solo se habilita al terminar el minuto', () => {
        reachStep3(FOUND);

        expect(resend().disabled).toBe(true);
        expect(resend().textContent).toContain('Reenviar código (60 s)');

        wait(59_000);
        expect(resend().textContent).toContain('(1 s)');
        expect(resend().disabled).toBe(true);

        wait(1_000);
        expect(resend().disabled).toBe(false);
        expect(resend().textContent).not.toContain(' s)');
      });

      it('reenviar pide otro código, borra el escrito, reinicia la espera y avisa', () => {
        reachStep3(FOUND);
        wait(60_000);
        patients.requestCode$ = of({ maskedEmail: 'ju***@gmail.com' });
        component.onVerificationCodeChange('111111');

        click('Reenviar código');

        expect(patients.calls.map((c) => c.method)).toEqual([
          'pedir código',
          'pedir código',
        ]);
        expect(component.verificationCode()).toBe('');
        expect(resend().disabled).toBe(true);
        expect(text()).toContain('Enviaremos el código a ju***@gmail.com.');
        expect(text()).toContain('Solicitamos un nuevo código.');
      });

      it('si el reenvío falla muestra el error y permite reintentar de inmediato', () => {
        reachStep3(NEEDS_ROLE);
        wait(60_000);
        patients.requestCode$ = throwError(() => ({
          errorCode: 'VERIFICATION_DELIVERY_UNAVAILABLE',
          message: 'SES caído',
        }));

        click('Reenviar código');

        expect(text()).toContain(
          'El servicio de envío de códigos no está disponible temporalmente.'
        );
        expect(text()).not.toContain('SES');
        expect(resend().disabled).toBe(false);
      });

      it('volver al paso 2 y continuar antes del minuto no pide otro código', () => {
        reachStep3(FOUND);
        wait(20_000);

        click('Atrás');
        fillPassword();
        click('Continuar');

        expect(component.step()).toBe(3);
        expect(patients.calls.map((c) => c.method)).toEqual(['pedir código']);
        expect(resend().textContent).toContain('(40 s)');
      });
    });
  });

  it('Atrás retrocede un paso limpiando las contraseñas y desde el paso 1 vuelve al inicio', () => {
    reachStep2(FOUND);
    fillPassword();
    component.onAcceptedPolicyChange(true);
    click('Continuar');
    expect(component.step()).toBe(3);

    click('Atrás');
    expect(component.step()).toBe(2);

    click('Atrás');
    expect(component.step()).toBe(1);
    expect(component.password()).toBe('');

    click('Volver');
    expect(navigations).toEqual([['/']]);
  });
});
