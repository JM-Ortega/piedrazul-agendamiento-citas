import { Observable, of, throwError } from 'rxjs';
import { patientExists } from './patientLookup';
import { Patient } from '../models/interfaces/patient.model';

/** Ejecuta la verificación y devuelve lo que emitió o el error que propagó. */
function check(lookup$: Observable<Patient | null>): unknown {
  let result: unknown;
  patientExists(lookup$).subscribe({
    next: (exists) => (result = exists),
    error: (err) => (result = err),
  });
  return result;
}

/** Pruebas de la verificación de existencia de un paciente. */
describe('patientExists', () => {
  it('es true si la búsqueda devuelve un paciente', () => {
    expect(check(of({ id: 'p1' } as Patient))).toBe(true);
  });

  it('es false si no hay paciente o el backend responde PATIENT_NOT_FOUND', () => {
    expect(check(of(null))).toBe(false);
    expect(check(throwError(() => ({ errorCode: 'PATIENT_NOT_FOUND' })))).toBe(
      false
    );
  });

  it('propaga los demás errores', () => {
    const error = { errorCode: 'SERVER_ERROR', message: 'Caído' };
    expect(check(throwError(() => error))).toBe(error);
  });
});
