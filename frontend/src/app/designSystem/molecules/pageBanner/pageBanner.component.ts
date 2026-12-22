import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { ButtonComponent } from '../../atoms/button/button.component';

/**
 * Encabezado azul de una página: título, descripción y un botón de acción.
 * Los íconos se proyectan con los atributos `icon` y `actionIcon`.
 */
@Component({
  selector: 'app-page-banner',
  standalone: true,
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './pageBanner.component.html',
})
export class PageBannerComponent {
  heading = input.required<string>();
  description = input.required<string>();
  actionLabel = input.required<string>();

  /** Se emite al pulsar el botón de acción. */
  action = output<void>();
}
