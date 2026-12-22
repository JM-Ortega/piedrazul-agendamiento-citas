import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { EmailInputComponent } from './emailInput.component';

const URL = `${environment.apiUrl}/user/email-domains`;
const DOMAINS = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'yahoo.com',
  'icloud.com',
  'live.com',
];

@Component({
  imports: [FormsModule, EmailInputComponent],
  template: `
    <app-email-input
      id="email"
      [(ngModel)]="email"
      [maxLength]="max()"
      [errorMessage]="error()"
      (inputBlur)="blurs = blurs + 1"
    >
      <svg suffix data-testid="suffix-icon"></svg>
    </app-email-input>
  `,
})
class HostComponent {
  email = '';
  max = signal<number | undefined>(undefined);
  error = signal<string | undefined>(undefined);
  blurs = 0;
}

/** Monta el campo respondiendo a `GET /api/user/email-domains` con `noEmailDomain`. */
async function setup(noEmailDomain: string | null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  const fixture: ComponentFixture<HostComponent> =
    TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  TestBed.inject(HttpTestingController)
    .expectOne(URL)
    .flush({ domains: DOMAINS, noEmailDomain });
  await fixture.whenStable();
  fixture.detectChanges();

  const root: HTMLElement = fixture.nativeElement;
  const input = () => root.querySelector('input') as HTMLInputElement;

  const type = (text: string) => {
    input().dispatchEvent(new Event('focus'));
    input().value = text;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    input().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  /** ngModel escribe el valor al input en una microtarea: espera y repinta. */
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const options = () =>
    Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'));
  const optionTexts = () =>
    options().map((o) => o.textContent!.replace(/\s+/g, ' ').trim());

  return {
    fixture,
    host: fixture.componentInstance,
    root,
    input,
    type,
    press,
    settle,
    options,
    optionTexts,
  };
}

describe('EmailInputComponent', () => {
  describe('con noEmailDomain (personal administrativo)', () => {
    it('al escribir "@" muestra el encabezado y los dominios disponibles', async () => {
      const { root, type, optionTexts } = await setup('piedrazul.invalid');

      type('juan@');

      expect(root.textContent).toContain('¿Tal vez quisiste decir…?');
      expect(optionTexts().slice(0, 4)).toEqual([
        'juan@gmail.com',
        'juan@hotmail.com',
        'juan@outlook.com',
        'juan@yahoo.com',
      ]);
    });

    it('agrega al final, separada, la opción "¿Sin correo? @piedrazul.invalid"', async () => {
      const { root, type, options, optionTexts } =
        await setup('piedrazul.invalid');

      type('juan@');

      const all = optionTexts();
      expect(all).toHaveLength(5);
      expect(all[4]).toContain('¿Sin correo? @piedrazul.invalid');
      expect(all[4]).toContain('Usar juan@piedrazul.invalid');
      expect(options()[4].previousElementSibling?.getAttribute('role')).toBe(
        'presentation'
      );
      expect(root.querySelectorAll('[role="listbox"]')).toHaveLength(1);
    });

    it('limita los dominios a 4', async () => {
      const { optionTexts, type } = await setup('piedrazul.invalid');

      type('juan@');

      expect(
        optionTexts().filter((t) => !t.includes('Sin correo'))
      ).toHaveLength(4);
    });

    it('filtra mientras se teclea y muestra en negrita lo ya escrito', async () => {
      const { root, type, optionTexts } = await setup('piedrazul.invalid');

      type('juan@h');

      expect(optionTexts()).toEqual(['juan@hotmail.com']);
      expect(root.querySelector('[role="option"] b')!.textContent).toBe(
        'juan@h'
      );
    });

    it('muestra solo "sin correo" cuando lo escrito es prefijo de ese dominio', async () => {
      const { type, optionTexts } = await setup('piedrazul.invalid');

      type('juan@pie');

      const all = optionTexts();
      expect(all).toHaveLength(1);
      expect(all[0]).toContain('¿Sin correo?');
    });

    it('elegir "sin correo" completa con el dominio de relleno', async () => {
      const { host, input, type, press, settle } =
        await setup('piedrazul.invalid');

      type('juan@pie');
      press('Enter');
      await settle();

      expect(input().value).toBe('juan@piedrazul.invalid');
      expect(host.email).toBe('juan@piedrazul.invalid');
    });
  });

  describe('sin noEmailDomain (paciente o sin sesión)', () => {
    it('no dibuja la opción "¿Sin correo?"', async () => {
      const { root, type, optionTexts } = await setup(null);

      type('juan@');

      expect(optionTexts()).toHaveLength(4);
      expect(root.textContent).not.toContain('Sin correo');
      expect(root.textContent).not.toContain('piedrazul.invalid');
    });

    it('si lo escrito solo coincide con ese dominio, no abre la lista', async () => {
      const { root, type } = await setup(null);

      type('juan@pie');

      expect(root.querySelector('[role="listbox"]')).toBeNull();
    });
  });

  describe('comportamiento común', () => {
    it('no muestra la lista sin "@" ni con dominios que no coinciden', async () => {
      const { root, type } = await setup('piedrazul.invalid');

      type('juan');
      expect(root.querySelector('[role="listbox"]')).toBeNull();

      type('juan@zzz');
      expect(root.querySelector('[role="listbox"]')).toBeNull();
    });

    it('no ofrece un dominio que ya está completo', async () => {
      const { root, type } = await setup(null);

      type('juan@gmail.com');

      expect(root.querySelector('[role="listbox"]')).toBeNull();
    });

    it('con "@" solo usa un nombre de ejemplo para la parte local', async () => {
      const { type, optionTexts } = await setup(null);

      type('@g');

      expect(optionTexts()).toEqual(['nombre@gmail.com']);
    });

    it('flecha abajo + Enter completa el correo y actualiza el modelo', async () => {
      const { host, input, root, type, press, settle } = await setup(null);

      type('juan@');
      press('ArrowDown');
      press('ArrowDown');
      press('Enter');
      await settle();

      expect(input().value).toBe('juan@outlook.com');
      expect(host.email).toBe('juan@outlook.com');
      expect(root.querySelector('[role="listbox"]')).toBeNull();
    });

    it('las flechas dan la vuelta y Enter no envía el formulario', async () => {
      const { input, type, press, settle } = await setup(null);

      type('juan@');
      press('ArrowUp');
      const enter = press('Enter');
      await settle();

      expect(input().value).toBe('juan@yahoo.com');
      expect(enter.defaultPrevented).toBe(true);
    });

    it('elegir con clic completa el correo sin quitar el foco', async () => {
      const { host, fixture, options, type, input, settle } = await setup(null);

      type('juan@');
      const mousedown = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      options()[1].dispatchEvent(mousedown);
      fixture.detectChanges();
      await settle();

      expect(mousedown.defaultPrevented).toBe(true);
      expect(host.email).toBe('juan@hotmail.com');
      expect(input().value).toBe('juan@hotmail.com');
    });

    it('Esc cierra la lista y la flecha abajo la vuelve a abrir', async () => {
      const { root, type, press } = await setup(null);
      type('juan@');

      const esc = press('Escape');
      expect(esc.defaultPrevented).toBe(true);
      expect(root.querySelector('[role="listbox"]')).toBeNull();

      press('ArrowDown');
      expect(root.querySelector('[role="listbox"]')).not.toBeNull();
    });

    it('al salir del campo cierra la lista y avisa el blur', async () => {
      const { root, host, fixture, input, type } = await setup(null);
      type('juan@');

      input().dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(root.querySelector('[role="listbox"]')).toBeNull();
      expect(host.blurs).toBe(1);
    });

    it('descarta sugerencias que superen maxLength', async () => {
      const { host, fixture, type, optionTexts } = await setup(null);
      host.max.set(15);
      fixture.detectChanges();

      type('juan@');

      // hotmail.com y outlook.com (16 caracteres) no caben; el resto sí.
      expect(optionTexts()).toEqual([
        'juan@gmail.com',
        'juan@yahoo.com',
        'juan@icloud.com',
        'juan@live.com',
      ]);
    });

    it('reenvía el mensaje de error y proyecta el ícono suffix en el input', async () => {
      const { host, fixture, root } = await setup(null);
      host.error.set('Correo inválido');
      fixture.detectChanges();

      expect(root.textContent).toContain('Correo inválido');
      expect(
        root.querySelector('app-input [data-testid="suffix-icon"]')
      ).not.toBeNull();
    });
  });

  describe('accesibilidad', () => {
    it('el input es un combobox y solo el input lleva ese rol', async () => {
      const { root, input } = await setup(null);

      expect(input().getAttribute('role')).toBe('combobox');
      expect(input().type).toBe('email');
      expect(input().getAttribute('aria-autocomplete')).toBe('list');
      expect(input().getAttribute('aria-haspopup')).toBe('listbox');
      expect(root.querySelectorAll('[role="combobox"]')).toHaveLength(1);
    });

    it('aria-expanded y aria-activedescendant siguen a la lista y a la opción activa', async () => {
      const { input, options, type, press, fixture } = await setup(null);
      expect(input().getAttribute('aria-expanded')).toBe('false');
      expect(input().getAttribute('aria-activedescendant')).toBeNull();

      type('juan@');
      expect(input().getAttribute('aria-expanded')).toBe('true');
      expect(input().getAttribute('aria-activedescendant')).toBe(
        options()[0].id
      );

      press('ArrowDown');
      fixture.detectChanges();
      expect(input().getAttribute('aria-activedescendant')).toBe(
        options()[1].id
      );
      expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
        'false',
        'true',
        'false',
        'false',
      ]);
    });

    it('la lista es un listbox enlazado por aria-controls y con opciones', async () => {
      const { root, input, type } = await setup(null);

      type('juan@');

      const listbox = root.querySelector('[role="listbox"]')!;
      expect(input().getAttribute('aria-controls')).toBe(listbox.id);
      expect(listbox.getAttribute('aria-label')).toBe('Sugerencias de correo');
      expect(listbox.querySelectorAll('[role="option"]').length).toBe(4);
    });
  });
});
