import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreateUserRolesComponent } from './createUserRoles.component';

/** Pruebas del selector de roles del formulario de creación de usuarios. */
describe('CreateUserRolesComponent', () => {
  let fixture: ComponentFixture<CreateUserRolesComponent>;

  const el = (): HTMLElement => fixture.nativeElement;
  const roleButton = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label)
    )!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CreateUserRolesComponent] });
    fixture = TestBed.createComponent(CreateUserRolesComponent);
  });

  it('marca solo los roles seleccionados y muestra el error de roles', () => {
    fixture.componentRef.setInput('selectedRoles', ['scheduler']);
    fixture.componentRef.setInput(
      'errorRoles',
      'Debe seleccionar al menos un rol.'
    );
    fixture.detectChanges();

    expect(roleButton('Agendador').getAttribute('aria-pressed')).toBe('true');
    expect(roleButton('Agendador').textContent).toContain('✓');
    expect(roleButton('Médico').getAttribute('aria-pressed')).toBe('false');
    expect(roleButton('Médico').textContent).not.toContain('✓');
    expect(el().textContent).toContain('Debe seleccionar al menos un rol.');
  });

  it('al hacer clic en un rol emite cuál se quiere alternar', () => {
    const toggled: string[] = [];
    fixture.componentInstance.roleToggled.subscribe((r) => toggled.push(r));
    fixture.detectChanges();

    roleButton('Médico').click();
    roleButton('Agendador').click();

    expect(toggled).toEqual(['doctor', 'scheduler']);
  });
});
