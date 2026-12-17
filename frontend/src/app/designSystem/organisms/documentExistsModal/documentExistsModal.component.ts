import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { LucideAlertCircle } from '@lucide/angular';
import { ConfirmModalComponent } from '../confirmModal/confirmModal.component';

/**
 * Aviso de que el documento que se quiere registrar ya pertenece a un
 * paciente. Al aceptar se vuelve a la búsqueda; al cancelar se sigue en el
 * formulario.
 */
@Component({
  selector: 'app-document-exists-modal',
  standalone: true,
  imports: [LucideAlertCircle, ConfirmModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './documentExistsModal.component.html',
})
export class DocumentExistsModalComponent {
  visible = input.required<boolean>();
  documentNumber = input.required<string>();

  confirmed = output<void>();
  dismissed = output<void>();
}
