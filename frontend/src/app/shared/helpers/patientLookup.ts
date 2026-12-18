import { catchError, map, Observable, of, throwError } from 'rxjs';
import { AppError } from '../models/interfaces/apiError.model';
import { Patient } from '../models/interfaces/patient.model';

/**
 * Indica si un error del backend significa que el paciente no existe.
 *
 * @param err error recibido al buscar un paciente
 * @returns `true` si el código del error es `PATIENT_NOT_FOUND`
 */
export function isPatientNotFound(err: { errorCode?: string }): boolean {
  return err.errorCode === 'PATIENT_NOT_FOUND';
}

/**
 * Verifica si un paciente ya existe a partir de la petición que lo busca.
 * Cualquier error distinto de "no encontrado" se propaga.
 *
 * @param lookup$ petición que busca al paciente por su documento
 * @returns Observable con `true` si el paciente existe o `false` si no
 */
export function patientExists(
  lookup$: Observable<Patient | null>
): Observable<boolean> {
  return lookup$.pipe(
    map((patient) => !!patient),
    catchError((err: AppError) =>
      isPatientNotFound(err) ? of(false) : throwError(() => err)
    )
  );
}
