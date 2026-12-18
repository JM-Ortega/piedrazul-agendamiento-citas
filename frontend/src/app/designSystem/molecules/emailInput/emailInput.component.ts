import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';
import { LucideMailX } from '@lucide/angular';
import { EmailDomainService } from '../../../core/services/emailDomain.service';
import { InputComponent } from '../../atoms/input/input.component';

/** Máximo de dominios sugeridos que se muestran a la vez. */
export const MAX_DOMAIN_SUGGESTIONS = 4;
/** Parte local que se muestra de ejemplo cuando solo se escribió "@". */
const PLACEHOLDER_LOCAL = 'nombre';

/** Una opción de la lista: un dominio común o el dominio "sin correo". */
export interface EmailSuggestion {
  kind: 'domain' | 'noEmail';
  domain: string;
  /** Correo completo que reemplaza el valor del campo al elegirla. */
  email: string;
  /** Parte ya escrita (en negrita): `juan@gm`. */
  typed: string;
  /** Parte que completa la sugerencia: `ail.com`. */
  rest: string;
}

/**
 * Campo de correo electrónico con sugerencias de dominio.
 *
 * Envuelve el atom `app-input` (type="email") y, al escribir "@", despliega
 * justo debajo una lista con los dominios más usados (`EmailDomainService`),
 * filtrada mientras se teclea. Si el backend entrega `noEmailDomain`, agrega al
 * final la opción destacada "¿Sin correo? @dominio". El componente no decide
 * por rol: solo obedece lo que responde el backend.
 *
 * Se usa como un input normal (`ngModel` / formularios reactivos) y conserva
 * las mismas entradas de validación y mensajes del atom.
 *
 * Accesibilidad: patrón combobox con listbox (`role="combobox"`,
 * `aria-expanded`, `aria-activedescendant`, `role="listbox"` / `role="option"`).
 */
@Component({
  selector: 'app-email-input',
  standalone: true,
  imports: [FormsModule, InputComponent, LucideMailX],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => EmailInputComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block w-full flex-1' },
  templateUrl: './emailInput.component.html',
  styleUrl: './emailInput.component.css',
})
export class EmailInputComponent implements ControlValueAccessor, OnInit {
  private readonly domainService = inject(EmailDomainService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // ── Entradas que se reenvían al atom ───────────────────
  id = input(`app-email-input-${Math.random().toString(36).slice(2, 10)}`);
  placeholder = input<string>();
  autocomplete = input<string>();
  maxLength = input<number>();
  validateEmailFormat = input<boolean>();
  errorMessage = input<string>();
  helperText = input<string>();

  valueChange = output<string | number | boolean | null>();
  inputBlur = output<FocusEvent>();
  inputFocus = output<FocusEvent>();

  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  private readonly focused = signal(false);
  /** `true` tras elegir o pulsar Esc; se reactiva al volver a escribir. */
  private readonly dismissed = signal(false);
  protected readonly activeIndex = signal(0);
  /** Distancia (px) desde el borde superior del host hasta debajo del input. */
  protected readonly anchorTop = signal(0);
  /** Distancia (px) desde el borde inferior del host hasta arriba del input. */
  protected readonly anchorBottom = signal(0);
  /** `true` si abajo no cabe la lista y se abre hacia arriba del campo. */
  protected readonly openUp = signal(false);

  protected readonly listboxId = computed(() => `${this.id()}-listbox`);

  /** Parte local y dominio a medio escribir, o `null` si aún no hay "@". */
  private readonly parts = computed(() => {
    const raw = this.value();
    const at = raw.indexOf('@');
    if (at < 0) return null;
    const typed = raw.slice(at + 1);
    if (typed.includes('@')) return null;
    return { local: raw.slice(0, at), typed };
  });

  /** Opciones visibles: dominios filtrados y, al final, "sin correo". */
  protected readonly suggestions = computed<EmailSuggestion[]>(() => {
    const parts = this.parts();
    if (!parts) return [];

    const typedLower = parts.typed.toLowerCase();
    const local = parts.local || PLACEHOLDER_LOCAL;
    const shownTyped = `${local}@${parts.typed}`;
    const max = this.maxLength();

    const build = (
      kind: EmailSuggestion['kind'],
      domain: string
    ): EmailSuggestion => ({
      kind,
      domain,
      email: `${local}@${domain}`,
      typed: shownTyped,
      rest: domain.slice(parts.typed.length),
    });
    const fits = (s: EmailSuggestion) => !max || s.email.length <= max;
    const matches = (domain: string) =>
      domain.startsWith(typedLower) && domain !== typedLower;

    const items = this.domainService
      .domains()
      .filter(matches)
      .map((domain) => build('domain', domain))
      .filter(fits)
      .slice(0, MAX_DOMAIN_SUGGESTIONS);

    const noEmailDomain = this.domainService.noEmailDomain();
    if (noEmailDomain && matches(noEmailDomain)) {
      const noEmail = build('noEmail', noEmailDomain);
      if (fits(noEmail)) items.push(noEmail);
    }
    return items;
  });

  protected readonly domainOptions = computed(() =>
    this.suggestions().filter((s) => s.kind === 'domain')
  );
  protected readonly noEmailOption = computed(
    () => this.suggestions().find((s) => s.kind === 'noEmail') ?? null
  );

  protected readonly open = computed(
    () => this.focused() && !this.dismissed() && this.suggestions().length > 0
  );

  /** Índice activo, ajustado si la lista se acortó mientras se escribe. */
  protected readonly active = computed(() =>
    Math.min(this.activeIndex(), Math.max(this.suggestions().length - 1, 0))
  );

  protected readonly activeDescendant = computed(() =>
    this.open() ? this.optionId(this.active()) : null
  );

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  ngOnInit(): void {
    // Una sola petición por pantalla: el servicio comparte el resultado.
    this.domainService.ensureLoaded();
  }

  protected optionId(index: number): string {
    return `${this.id()}-option-${index}`;
  }

  // ── Eventos del input ──────────────────────────────────
  protected onValueChange(raw: string | number | boolean | null): void {
    const next = typeof raw === 'string' ? raw : '';
    this.value.set(next);
    this.activeIndex.set(0);
    this.dismissed.set(false);
    this.focused.set(true);
    this.measure();
    this.onChange(next);
    this.valueChange.emit(raw);
  }

  protected onFocus(event: FocusEvent): void {
    this.focused.set(true);
    this.measure();
    this.inputFocus.emit(event);
  }

  protected onBlur(event: FocusEvent): void {
    this.focused.set(false);
    this.onTouched();
    this.inputBlur.emit(event);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.suggestions().length;

    if (!this.open()) {
      // Con la lista cerrada, la flecha abajo la vuelve a abrir.
      if (event.key === 'ArrowDown' && count > 0) {
        event.preventDefault();
        this.measure();
        this.dismissed.set(false);
        this.focused.set(true);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.activeIndex.set((this.active() + 1) % count);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex.set((this.active() + count - 1) % count);
        break;
      case 'Enter':
        // No enviar el formulario: Enter solo completa la sugerencia activa.
        event.preventDefault();
        this.select(this.suggestions()[this.active()]);
        break;
      case 'Escape':
        // Cierra la lista sin cerrar un modal o panel que la contenga.
        event.preventDefault();
        event.stopPropagation();
        this.dismissed.set(true);
        break;
    }
  }

  /** Completa el correo con la sugerencia elegida (clic o Enter). */
  protected select(suggestion: EmailSuggestion | undefined): void {
    if (!suggestion) return;
    this.value.set(suggestion.email);
    this.dismissed.set(true);
    this.onChange(suggestion.email);
    this.valueChange.emit(suggestion.email);
  }

  /** Evita que el clic en una opción le quite el foco al input. */
  protected onOptionMouseDown(
    event: MouseEvent,
    suggestion: EmailSuggestion
  ): void {
    event.preventDefault();
    this.select(suggestion);
  }

  /**
   * Ubica la lista justo debajo del input (no del host), de modo que un
   * mensaje de error o ayuda no la separe del campo. Si abajo no hay espacio
   * suficiente en la ventana y arriba sí cabe más, la abre hacia arriba.
   */
  private measure(): void {
    const hostEl = this.host.nativeElement;
    const inputEl = hostEl.querySelector('input');
    if (!inputEl) return;
    const gap = 6;
    const inputRect = inputEl.getBoundingClientRect();
    const hostRect = hostEl.getBoundingClientRect();
    this.anchorTop.set(inputRect.bottom - hostRect.top + gap);
    this.anchorBottom.set(hostRect.bottom - inputRect.top + gap);

    const domains = this.domainOptions().length;
    const estimatedHeight =
      40 + domains * 34 + (this.noEmailOption() ? (domains ? 10 : 0) + 50 : 0);
    const spaceBelow = window.innerHeight - inputRect.bottom - gap;
    const spaceAbove = inputRect.top - gap;
    this.openUp.set(spaceBelow < estimatedHeight && spaceAbove > spaceBelow);
  }

  // ── ControlValueAccessor ───────────────────────────────
  writeValue(value: unknown): void {
    this.value.set(typeof value === 'string' ? value : '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
