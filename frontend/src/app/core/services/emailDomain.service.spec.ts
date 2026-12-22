import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { EmailDomainService } from './emailDomain.service';

@Component({ template: '' })
class EmptyPageComponent {}

const URL = `${environment.apiUrl}/user/email-domains`;

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', component: EmptyPageComponent }]),
    ],
  });
  return {
    service: TestBed.inject(EmailDomainService),
    http: TestBed.inject(HttpTestingController),
    router: TestBed.inject(Router),
  };
}

describe('EmailDomainService', () => {
  it('guarda los dominios y el dominio "sin correo" que responde el backend', () => {
    const { service, http } = setup();

    service.ensureLoaded();
    http.expectOne(URL).flush({
      domains: ['Gmail.com', ' hotmail.com '],
      noEmailDomain: 'piedrazul.invalid',
    });

    expect(service.domains()).toEqual(['gmail.com', 'hotmail.com']);
    expect(service.noEmailDomain()).toBe('piedrazul.invalid');
  });

  it('deja noEmailDomain en null cuando el backend lo envía nulo', () => {
    const { service, http } = setup();

    service.ensureLoaded();
    http.expectOne(URL).flush({ domains: ['gmail.com'], noEmailDomain: null });

    expect(service.noEmailDomain()).toBeNull();
  });

  it('consulta una sola vez aunque varios campos lo pidan en la misma pantalla', () => {
    const { service, http } = setup();

    service.ensureLoaded();
    service.ensureLoaded();
    service.ensureLoaded();

    http.expectOne(URL).flush({ domains: [], noEmailDomain: null });
    service.ensureLoaded();
    http.expectNone(URL);
  });

  it('vuelve a consultar al cambiar de pantalla', async () => {
    const { service, http, router } = setup();
    service.ensureLoaded();
    http.expectOne(URL).flush({ domains: ['gmail.com'], noEmailDomain: null });

    await router.navigateByUrl('/otra-pantalla');
    service.ensureLoaded();

    http
      .expectOne(URL)
      .flush({ domains: ['gmail.com'], noEmailDomain: 'piedrazul.invalid' });
    expect(service.noEmailDomain()).toBe('piedrazul.invalid');
  });

  it('si la consulta falla, no sugiere nada y no lanza error', () => {
    const { service, http } = setup();

    service.ensureLoaded();
    http.expectOne(URL).flush('error', { status: 500, statusText: 'Error' });

    expect(service.domains()).toEqual([]);
    expect(service.noEmailDomain()).toBeNull();
  });
});
