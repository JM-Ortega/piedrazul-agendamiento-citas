import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { Observable } from 'rxjs';
import { isPatientNotFound } from '../../../shared/helpers/patientLookup';
import { Patient } from '../../../shared/models/interfaces/patient.model';
import { SearchSuggestionsComponent } from '../searchSuggestions/searchSuggestions.component';

const MIN_SUGGESTION_CHARS = 3;
const MIN_DOC_LENGTH = 6;
const MAX_DOC_LENGTH = 20;

type DocumentSuggestion = Pick<
  Patient,
  'identification' | 'firstName' | 'lastName'
>;

/**
 * Buscador de pacientes por número de documento, con autocompletado. Reúne
 * las reglas comunes de esa búsqueda (longitudes, textos y cómo se reconoce
 * un paciente inexistente).
 */
@Component({
  selector: 'app-patient-document-search',
  standalone: true,
  imports: [SearchSuggestionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patientDocumentSearch.component.html',
})
export class PatientDocumentSearchComponent {
  suggestionsFn =
    input.required<(query: string) => Observable<DocumentSuggestion[]>>();
  exactSearchFn =
    input.required<(query: string) => Observable<Patient | null>>();
  prefillDocument = input('');

  resultFound = output<Patient>();
  resultNotFound = output<string>();
  queryChanged = output<string>();

  readonly minSuggestionChars = MIN_SUGGESTION_CHARS;
  readonly minDocLength = MIN_DOC_LENGTH;
  readonly maxDocLength = MAX_DOC_LENGTH;
  readonly minLengthErrorMessage = `El documento debe tener al menos ${MIN_DOC_LENGTH} caracteres alfanuméricos.`;

  /**
   * Obtiene el texto que queda en el buscador al elegir una sugerencia.
   *
   * @param s paciente sugerido
   * @returns Número de documento del paciente
   */
  suggestionToQuery = (s: DocumentSuggestion) => s.identification;

  /** Distingue "el paciente no existe" de cualquier otro error del backend. */
  isNotFoundError = isPatientNotFound;
}
