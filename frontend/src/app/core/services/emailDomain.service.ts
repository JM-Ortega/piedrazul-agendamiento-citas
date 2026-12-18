import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Respuesta de `GET /api/user/email-domains`. */
export interface EmailDomainsResponse {
  /** Dominios más usados, en orden de preferencia. */
  domains: string[];
  /**
   * Dominio de relleno para quien no tiene correo (`piedrazul.invalid`).
   * El backend lo envía solo si quien consulta puede usarlo; si no, `null`.
   * El frontend NO decide por rol: solo obedece este valor.
   */
  noEmailDomain: string | null;
}

/**
 * Dominios de correo sugeridos para los campos de correo electrónico.
 *
 * Consulta el endpoint una sola vez por pantalla: todos los campos de correo
 * que convivan en la misma vista comparten la misma petición. Al iniciar una navegación
 * la caché se marca como vencida y la siguiente consulta la renueva
 * (así `noEmailDomain` siempre refleja la sesión actual).
 */
@Injectable({ providedIn: 'root' })
export class EmailDomainService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly url = `${environment.apiUrl}/user/email-domains`;

  private readonly _domains = signal<string[]>([]);
  private readonly _noEmailDomain = signal<string | null>(null);

  /** Dominios sugeridos (vacío mientras carga o si la consulta falló). */
  readonly domains = this._domains.asReadonly();
  /** Dominio "sin correo", o `null` si el backend no lo habilita. */
  readonly noEmailDomain = this._noEmailDomain.asReadonly();

  private requested = false;

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => (this.requested = false));
  }

  /** Carga los dominios si aún no se pidieron en esta pantalla. */
  ensureLoaded(): void {
    if (this.requested) return;
    this.requested = true;

    this.http.get<EmailDomainsResponse>(this.url).subscribe({
      next: (response) => {
        this._domains.set(
          (response?.domains ?? []).map((d) => d.trim().toLowerCase())
        );
        this._noEmailDomain.set(response?.noEmailDomain?.trim() || null);
      },
      // Las sugerencias son una ayuda opcional: si falla, el campo sigue
      // funcionando como un input de correo normal.
      error: () => {
        this._domains.set([]);
        this._noEmailDomain.set(null);
      },
    });
  }
}
