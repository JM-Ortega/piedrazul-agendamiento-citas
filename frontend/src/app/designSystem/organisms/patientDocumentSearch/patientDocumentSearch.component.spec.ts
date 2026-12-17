import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Observable, of, throwError } from 'rxjs';
import { PatientDocumentSearchComponent } from './patientDocumentSearch.component';
import { SearchSuggestionsComponent } from '../searchSuggestions/searchSuggestions.component';
import { Patient } from '../../../shared/models/interfaces/patient.model';

const PATIENT = { id: 'p1', identification: '123456' } as Patient;

/** Monta el buscador, busca el documento y devuelve lo que emitió. */
function searchWith(document: string, response$: Observable<Patient | null>) {
  const lookups: string[] = [];
  const found: Patient[] = [];
  const notFound: string[] = [];
  const fixture = TestBed.createComponent(PatientDocumentSearchComponent);
  fixture.componentRef.setInput('suggestionsFn', () => of([]));
  fixture.componentRef.setInput('exactSearchFn', (doc: string) => {
    lookups.push(doc);
    return response$;
  });
  fixture.componentInstance.resultFound.subscribe((p) => found.push(p));
  fixture.componentInstance.resultNotFound.subscribe((d) => notFound.push(d));
  fixture.detectChanges();

  const searcher = fixture.debugElement.query(
    By.directive(SearchSuggestionsComponent)
  ).componentInstance as SearchSuggestionsComponent<unknown, Patient>;
  searcher.searchQuery.set(document);
  searcher.onSearchExact();
  fixture.detectChanges();

  const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
  return { lookups, found, notFound, text };
}

/** Pruebas de las reglas comunes de la búsqueda de pacientes por documento. */
describe('PatientDocumentSearchComponent', () => {
  it('emite el paciente encontrado', () => {
    const result = searchWith('123456', of(PATIENT));

    expect(result.found).toEqual([PATIENT]);
    expect(result.notFound).toEqual([]);
  });

  it('con PATIENT_NOT_FOUND emite el documento buscado', () => {
    const result = searchWith(
      '999999',
      throwError(() => ({ errorCode: 'PATIENT_NOT_FOUND', message: 'No' }))
    );

    expect(result.notFound).toEqual(['999999']);
  });

  it('con otro error lo muestra y no lo trata como paciente inexistente', () => {
    const result = searchWith(
      '123456',
      throwError(() => ({ errorCode: 'OTRO', message: 'Servidor caído' }))
    );

    expect(result.notFound).toEqual([]);
    expect(result.text).toContain('Servidor caído');
  });

  it('las sugerencias que llegan después de buscar no tapan el resultado', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(PatientDocumentSearchComponent);
    fixture.componentRef.setInput('suggestionsFn', () => of([PATIENT]));
    fixture.componentRef.setInput('exactSearchFn', () => of(PATIENT));
    fixture.detectChanges();
    const searcher = fixture.debugElement.query(
      By.directive(SearchSuggestionsComponent)
    ).componentInstance as SearchSuggestionsComponent<unknown, Patient>;
    const type = (value: string) =>
      searcher.handleInput({ target: { value } } as unknown as Event);

    type('123456');
    searcher.onSearchExact();
    vi.advanceTimersByTime(300);
    expect(searcher.showSuggestions()).toBe(false);

    type('1234567');
    vi.advanceTimersByTime(300);
    expect(searcher.showSuggestions()).toBe(true);
    vi.useRealTimers();
  });

  it('con menos de 6 caracteres no consulta el backend', () => {
    const result = searchWith('12345', of(PATIENT));

    expect(result.lookups).toEqual([]);
    expect(result.text).toContain('al menos 6 caracteres');
  });
});
