import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { KEYCLOAK_EVENT_SIGNAL, KeycloakEventType } from 'keycloak-angular';
import { AppHealthService } from './core/services/app-health.service';
import { NavbarComponent } from './shared/components/navbar/navbar.component';
import { ConfirmModalComponent } from './designSystem/organisms/confirmModal/confirmModal.component';
import { HelpWidgetComponent } from './designSystem/organisms/helpWidget/helpWidget.component';
import { AppService } from './core/services/app.service';
import { SessionInactivityService } from './core/services/sessionInactivity.service';

type BootstrapState = 'loading' | 'ready' | 'keycloak-error' | 'backend-error';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    NavbarComponent,
    ConfirmModalComponent,
    HelpWidgetComponent,
  ],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.component.css',
})
export class AppComponent {
  title = 'GestionDeCitas';

  private keycloakEvent = inject(KEYCLOAK_EVENT_SIGNAL);
  private appHealth = inject(AppHealthService);
  private appService = inject(AppService);
  private inactivity = inject(SessionInactivityService);

  readonly sessionExpired = this.inactivity.expired;

  onSessionExpiredAccepted(): void {
    this.appService.logout();
  }

  /** Se activa a los 30s si Keycloak aún no ha respondido (Ready ni error). */
  private timedOut = signal(false);

  /** True una vez que la app llegó a 'ready' por primera vez. A partir de
   * ahí, eventos de refresh de token (éxito o error puntual) ya no deben
   * tumbar toda la UI — eso lo maneja errorInterceptor en la próxima
   * petición HTTP que falle con 401. */
  private hasBeenReady = signal(false);

  /**
   * Aviso de backend no disponible sobre la UI ya inicializada. El contenido
   * enrutado NO se destruye (conserva la entrada del usuario): solo queda
   * inerte bajo el aviso, y se retira cuando la sonda de salud confirma el backend.
   */
  readonly backendOverlay = computed(
    () => this.hasBeenReady() && this.appHealth.backendUnreachable()
  );

  bootstrapState = computed<BootstrapState>(() => {
    const event = this.keycloakEvent();

    if (this.hasBeenReady()) return 'ready';

    if (
      event.type === KeycloakEventType.AuthError ||
      event.type === KeycloakEventType.AuthRefreshError
    ) {
      return 'keycloak-error';
    }

    if (event.type !== KeycloakEventType.Ready) {
      return this.timedOut() ? 'keycloak-error' : 'loading';
    }

    return this.appHealth.backendUnreachable() ? 'backend-error' : 'ready';
  });

  private readonly KEYCLOAK_TIMEOUT_MS = 30000;

  constructor() {
    effect(() => {
      if (this.keycloakEvent().type === KeycloakEventType.Ready) {
        this.hasBeenReady.set(true);
      }
    });

    setTimeout(() => {
      this.timedOut.set(true);
    }, this.KEYCLOAK_TIMEOUT_MS);
  }

  /** Error de autenticación inicial: no hay estado que conservar, se recarga. */
  retry(): void {
    window.location.reload();
  }

  /** Backend no disponible: sondea de inmediato, sin recargar la página. */
  retryBackend(): void {
    this.appHealth.probeNow();
  }

  /** Cierre de sesión voluntario, disponible también bajo el aviso. */
  logout(): void {
    this.appService.logout();
  }
}
