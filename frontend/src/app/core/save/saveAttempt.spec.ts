import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  classifySaveError,
  newCorrelationId,
  SAVE_ATTEMPT,
  SaveAttemptHandle,
  SaveAttemptRunner,
  SaveNotSentError,
  SaveUnconfirmedError,
  TrackedRequestOptions,
} from './saveAttempt';

const CANONICAL_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const { preDispatchBackstopMs, pendingOutcomeNoticeMs } =
  environment.reliability.save;

const appError = (status: number, errorCode: string) => ({
  status,
  errorCode,
  message: 'DETALLE CRUDO DEL BACKEND p-123',
});

/** Doble de una petición: expone el intento y permite resolverla a mano. */
function fakeRequest<T = void>() {
  const response = new Subject<T>();
  let handle: SaveAttemptHandle | null = null;
  const dispatched: number[] = [];
  const send = (options: TrackedRequestOptions): Observable<T> => {
    handle = options.context!.get(SAVE_ATTEMPT)!;
    return response;
  };
  return {
    send,
    response,
    handle: () => handle!,
    /** Como el interceptor: solo despacha si el intento sigue vigente. */
    dispatchIfCurrent: () => {
      if (handle!.isCurrent()) {
        handle!.markDispatching();
        dispatched.push(dispatched.length + 1);
        return true;
      }
      return false;
    },
    dispatched,
  };
}

describe('SaveAttemptRunner', () => {
  let runner: SaveAttemptRunner;
  beforeEach(() => {
    vi.useFakeTimers();
    runner = new SaveAttemptRunner();
  });
  afterEach(() => {
    runner.ngOnDestroy();
    vi.useRealTimers();
  });

  it('guarda una vez: pasa de preparando a en vuelo y a guardado, y avisa una sola vez', () => {
    const req = fakeRequest();
    const saved = vi.fn();

    runner.start({ expectedStatuses: [200], send: req.send, onSaved: saved });
    expect(runner.outcome()).toBe('PREPARING');
    expect(runner.busy()).toBe(true);

    req.dispatchIfCurrent();
    expect(runner.outcome()).toBe('IN_FLIGHT');

    req.response.next();
    req.response.complete();
    expect(runner.outcome()).toBe('SAVED');
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('la petición lleva un UUID canónico de correlación y el estado esperado', () => {
    const req = fakeRequest();
    runner.start({ expectedStatuses: [201], send: req.send, onSaved: vi.fn() });

    expect(req.handle().correlationId).toMatch(CANONICAL_UUID);
    expect(runner.correlationId()).toBe(req.handle().correlationId);
    expect(req.handle().expectedStatuses).toEqual([201]);
    expect(newCorrelationId()).toMatch(CANONICAL_UUID);
    expect(newCorrelationId()).not.toBe(newCorrelationId());
  });

  describe('doble acción', () => {
    it('un segundo start síncrono no crea otra petición', () => {
      const send = vi.fn((o: TrackedRequestOptions) => fakeRequest().send(o));
      const spec = { expectedStatuses: [200], send, onSaved: vi.fn() };

      runner.start(spec);
      runner.start(spec);
      runner.start(spec);

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('con una respuesta síncrona tampoco se puede repetir tras guardar', () => {
      const send = vi.fn(() => of(undefined));
      const spec = { expectedStatuses: [200], send, onSaved: vi.fn() };

      runner.start(spec);
      runner.start(spec);

      expect(runner.outcome()).toBe('SAVED');
      expect(send).toHaveBeenCalledTimes(1);
      expect(spec.onSaved).toHaveBeenCalledTimes(1);
    });
  });

  describe('antes del envío (NOT_SENT)', () => {
    it('vencido el plazo previo se descarta y el intento viejo NUNCA despacha después', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });

      vi.advanceTimersByTime(preDispatchBackstopMs);

      expect(runner.outcome()).toBe('NOT_SENT');
      expect(runner.failure()?.kind).toBe('NOT_SENT');
      expect(runner.canSave()).toBe(true);
      // la renovación termina tarde y el interceptor intenta despachar
      expect(req.dispatchIfCurrent()).toBe(false);
      expect(req.dispatched).toEqual([]);
      expect(runner.outcome()).toBe('NOT_SENT');
    });

    it('un reintento tras NOT_SENT es un intento nuevo y el viejo sigue sin poder despachar', () => {
      const first = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: first.send,
        onSaved: vi.fn(),
      });
      vi.advanceTimersByTime(preDispatchBackstopMs);

      const second = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: second.send,
        onSaved: vi.fn(),
      });

      expect(second.handle()).not.toBe(first.handle());
      expect(first.dispatchIfCurrent()).toBe(false);
      expect(second.dispatchIfCurrent()).toBe(true);
      expect(first.dispatched).toEqual([]);
    });

    it('el plazo previo no corta una petición ya despachada', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });
      req.dispatchIfCurrent();

      vi.advanceTimersByTime(preDispatchBackstopMs + 1000);

      expect(runner.outcome()).toBe('IN_FLIGHT');
    });

    it('el error de no enviado del interceptor deja reintentar y conserva el motivo', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });

      req.response.error(new SaveNotSentError('TOKEN_RENEWAL_FAILED'));

      expect(runner.outcome()).toBe('NOT_SENT');
      expect(runner.failure()?.message).toContain('No se registró nada');
      expect(runner.canSave()).toBe(true);
    });
  });

  describe('después del envío', () => {
    it('perder la respuesta es UNCERTAIN: no se ofrece repetir y no hay reintento automático', () => {
      const send = vi.fn(fakeRequest().send);
      const req = fakeRequest();
      const spec = {
        expectedStatuses: [200],
        send: (o: TrackedRequestOptions) => (send(o), req.send(o)),
        onSaved: vi.fn(),
      };
      runner.start(spec);
      req.dispatchIfCurrent();

      req.response.error(appError(0, 'NETWORK_ERROR'));

      expect(runner.outcome()).toBe('UNCERTAIN');
      expect(runner.canSave()).toBe(false);
      expect(runner.failure()?.message).toContain('NO vuelva a guardar');
      runner.start(spec); // intento de repetir
      vi.advanceTimersByTime(120_000);
      expect(send).toHaveBeenCalledTimes(1);
      expect(spec.onSaved).not.toHaveBeenCalled();
    });

    it('el aviso de confirmación tardía aparece a los 30 s sin cortar la petición', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });
      req.dispatchIfCurrent();

      vi.advanceTimersByTime(pendingOutcomeNoticeMs - 1);
      expect(runner.pendingNotice()).toBe(false);
      vi.advanceTimersByTime(1);

      expect(runner.pendingNotice()).toBe(true);
      expect(runner.outcome()).toBe('IN_FLIGHT');
      expect(runner.canSave()).toBe(false);
    });

    it('un éxito confirmado tardío actualiza el intento activo', () => {
      const req = fakeRequest();
      const saved = vi.fn();
      runner.start({ expectedStatuses: [200], send: req.send, onSaved: saved });
      req.dispatchIfCurrent();
      vi.advanceTimersByTime(pendingOutcomeNoticeMs + 5000);
      expect(runner.pendingNotice()).toBe(true);

      req.response.next();

      expect(runner.outcome()).toBe('SAVED');
      expect(runner.pendingNotice()).toBe(false);
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('guardado es terminal: ni un error posterior ni otro start lo revierten', () => {
      const req = fakeRequest();
      const spec = {
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      };
      runner.start(spec);
      req.dispatchIfCurrent();
      req.response.next();

      req.response.error(appError(500, 'INTERNAL_ERROR'));
      runner.start(spec);

      expect(runner.outcome()).toBe('SAVED');
      expect(runner.canSave()).toBe(false);
      expect(spec.onSaved).toHaveBeenCalledTimes(1);
    });

    it('completar sin confirmar un éxito (respuesta que no cumple el contrato) es UNCERTAIN', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });
      req.dispatchIfCurrent();

      req.response.error(new SaveUnconfirmedError());

      expect(runner.outcome()).toBe('UNCERTAIN');
    });

    it('un fallo "no enviado" tras el despacho no se afirma: queda UNCERTAIN', () => {
      const req = fakeRequest();
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });
      req.dispatchIfCurrent();

      req.response.error(new SaveNotSentError('ABANDONED'));

      expect(runner.outcome()).toBe('UNCERTAIN');
    });
  });

  describe('destrucción del componente', () => {
    it('cancela, libera temporizadores y las continuaciones tardías no hacen nada', () => {
      const req = fakeRequest();
      const saved = vi.fn();
      runner.start({ expectedStatuses: [200], send: req.send, onSaved: saved });

      runner.ngOnDestroy();

      expect(req.response.observed).toBe(false); // se canceló la suscripción
      expect(req.dispatchIfCurrent()).toBe(false);
      req.response.next();
      vi.advanceTimersByTime(120_000);
      expect(saved).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('un intento nuevo tras destruir no arranca', () => {
      runner.ngOnDestroy();
      const send = vi.fn(() => of(undefined));

      runner.start({ expectedStatuses: [200], send, onSaved: vi.fn() });

      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('salir con un resultado desconocido', () => {
    it('lo es en vuelo o incierto, no antes de despachar ni tras guardar', () => {
      const req = fakeRequest();
      expect(runner.hasUnknownOutcome()).toBe(false);
      runner.start({
        expectedStatuses: [200],
        send: req.send,
        onSaved: vi.fn(),
      });
      expect(runner.hasUnknownOutcome()).toBe(false);
      req.dispatchIfCurrent();
      expect(runner.hasUnknownOutcome()).toBe(true);
      req.response.error(appError(502, 'UNKNOWN_ERROR'));
      expect(runner.hasUnknownOutcome()).toBe(true);
    });
  });
});

describe('classifySaveError — contrato real del backend (develop 1f41eb40)', () => {
  const kind = (e: unknown) => classifySaveError(e).kind;

  it.each([
    [
      '400 VALIDATION_ERROR (validación previa al controlador)',
      appError(400, 'VALIDATION_ERROR'),
    ],
    ['401 sin cuerpo (cadena de seguridad)', appError(401, 'UNAUTHORIZED')],
    ['403 ACCESS_DENIED (@PreAuthorize)', appError(403, 'ACCESS_DENIED')],
  ])('REJECTED: %s', (_name, error) => {
    expect(kind(error)).toBe('REJECTED');
  });

  it.each([
    [
      '500 INTERNAL_ERROR (incluye el conflicto de estado por cita ya atendida)',
      appError(500, 'INTERNAL_ERROR'),
    ],
    ['500 sin cuerpo del backend', appError(500, 'SERVER_ERROR')],
    ['502/503/504 de un intermediario', appError(503, 'SERVER_ERROR')],
    ['429', appError(429, 'UNKNOWN_ERROR')],
    ['404 no verificado como sin efectos', appError(404, 'RESOURCE_NOT_FOUND')],
    ['400 distinto de VALIDATION_ERROR', appError(400, 'INVALID_ARGUMENT')],
    ['403 de un intermediario con otro código', appError(403, 'UNKNOWN_ERROR')],
    [
      '403 de cuerpo vacío (forma REAL observada; sin atribución al backend): no se afirma que no se registró',
      appError(403, 'FORBIDDEN'),
    ],
    [
      '403 de negocio de otro endpoint (APPOINTMENT_ACCESS_DENIED)',
      appError(403, 'APPOINTMENT_ACCESS_DENIED'),
    ],
    ['respuesta perdida (status 0)', appError(0, 'NETWORK_ERROR')],
    ['2xx ilegible (HTML intermedio)', appError(200, 'UNKNOWN_ERROR')],
    [
      'cancelación posterior al despacho',
      new DOMException('abort', 'AbortError'),
    ],
    ['error desconocido', new Error('x')],
  ])('UNCERTAIN: %s', (_name, error) => {
    expect(kind(error)).toBe('UNCERTAIN');
  });

  describe('reintento permitido por resultado (la sesión la exige el interceptor y la interfaz)', () => {
    const retry = (e: unknown) => classifySaveError(e).canRetry;

    it.each([
      [
        '400 VALIDATION_ERROR: corregir y reintentar',
        appError(400, 'VALIDATION_ERROR'),
        true,
      ],
      [
        '401: solo tras recuperar la autenticación',
        appError(401, 'UNAUTHORIZED'),
        true,
      ],
      [
        '403 ACCESS_DENIED: terminal para el formulario',
        appError(403, 'ACCESS_DENIED'),
        false,
      ],
      [
        '403 de cuerpo vacío (forma real): terminal para el formulario',
        appError(403, 'FORBIDDEN'),
        false,
      ],
      ['500: incierto, nunca', appError(500, 'INTERNAL_ERROR'), false],
      [
        'pérdida de respuesta: incierto, nunca',
        appError(0, 'NETWORK_ERROR'),
        false,
      ],
      [
        'NOT_SENT por red/renovación: permitido',
        new SaveNotSentError('TOKEN_RENEWAL_FAILED'),
        true,
      ],
      [
        'NOT_SENT sin conexión: permitido',
        new SaveNotSentError('OFFLINE'),
        true,
      ],
      [
        'NOT_SENT por plazo previo: permitido',
        new SaveNotSentError('PRE_DISPATCH_TIMEOUT'),
        true,
      ],
      [
        'NOT_SENT sin sesión: tras recuperar la sesión',
        new SaveNotSentError('NOT_AUTHENTICATED'),
        true,
      ],
      [
        'NOT_SENT sesión terminada: tras iniciar sesión',
        new SaveNotSentError('SESSION_ENDED'),
        true,
      ],
      [
        'NOT_SENT inactividad: tras iniciar sesión',
        new SaveNotSentError('SESSION_EXPIRED'),
        true,
      ],
      [
        'NOT_SENT token inválido: tras recuperar',
        new SaveNotSentError('TOKEN_INVALID'),
        true,
      ],
      [
        'NOT_SENT identidad distinta: nunca desde este formulario',
        new SaveNotSentError('SESSION_CHANGED'),
        false,
      ],
    ])('%s', (_name, error, expected) => {
      expect(retry(error)).toBe(expected);
    });

    it('un 403 sin atribución no afirma que no se registró nada ni qué hacer según el flujo', () => {
      const f = classifySaveError(appError(403, 'FORBIDDEN'));
      expect(f.message).not.toMatch(/no se registr/i);
      expect(f.message).toContain('no podemos confirmar');
      expect(f.message).toContain('NO vuelva a guardar');
      expect(f.message).not.toContain('Mis citas');
      expect(f.canRetry).toBe(false);
    });

    it('un resultado incierto es neutro respecto al flujo: no afirma éxito ni fallo ni un riesgo que no aplica a todos', () => {
      const f = classifySaveError(appError(500, 'INTERNAL_ERROR'));
      expect(f.kind).toBe('UNCERTAIN');
      expect(f.message).toContain('No pudimos confirmar');
      expect(f.message).toContain('NO vuelva a guardar desde esta pantalla');
      expect(f.message).toContain('cópielo antes de salir');
      expect(f.message).not.toMatch(/duplic|Mis citas|se registró\b/i);
    });

    it('una sesión terminada pide iniciar sesión en vez de «reintente»', () => {
      const f = classifySaveError(new SaveNotSentError('SESSION_ENDED'));
      expect(f.needsLogin).toBe(true);
      expect(f.message).toContain('Inicie sesión de nuevo');
      expect(f.message).not.toContain('puede intentarlo de nuevo');
    });
  });

  it('NOT_SENT solo con el error de no enviado del interceptor', () => {
    expect(kind(new SaveNotSentError('OFFLINE'))).toBe('NOT_SENT');
  });

  it('nunca expone texto crudo del backend ni identificadores', () => {
    const all = [
      appError(400, 'VALIDATION_ERROR'),
      appError(401, 'UNAUTHORIZED'),
      appError(403, 'ACCESS_DENIED'),
      appError(500, 'INTERNAL_ERROR'),
    ].map((e) => classifySaveError(e).message);

    for (const message of all) {
      expect(message).not.toContain('DETALLE CRUDO');
      expect(message).not.toContain('p-123');
    }
  });

  it('pide iniciar sesión solo cuando la sesión es el problema', () => {
    expect(classifySaveError(appError(401, 'UNAUTHORIZED')).needsLogin).toBe(
      true
    );
    expect(
      classifySaveError(new SaveNotSentError('SESSION_EXPIRED')).needsLogin
    ).toBe(true);
    expect(
      classifySaveError(new SaveNotSentError('TOKEN_RENEWAL_FAILED')).needsLogin
    ).toBe(false);
    expect(classifySaveError(appError(500, 'INTERNAL_ERROR')).needsLogin).toBe(
      false
    );
  });
});

describe('SaveAttemptRunner — política de reintento aplicada en la ruta de ejecución', () => {
  let runner: SaveAttemptRunner;
  beforeEach(() => {
    vi.useFakeTimers();
    runner = new SaveAttemptRunner();
  });
  afterEach(() => {
    runner.ngOnDestroy();
    vi.useRealTimers();
  });

  /** Un intento que falla con el error indicado; devuelve cuántas veces se envió. */
  const failWith = (error: unknown) => {
    let sends = 0;
    const started = runner.start({
      expectedStatuses: [200],
      send: () => {
        sends++;
        return throwError(() => error);
      },
      onSaved: vi.fn(),
    });
    return { started, sends: () => sends };
  };
  const attempt = () => {
    let sends = 0;
    const started = runner.start({
      expectedStatuses: [200],
      send: () => {
        sends++;
        return NEVER;
      },
      onSaved: vi.fn(),
    });
    return { started, sends: () => sends };
  };

  it.each([
    ['ACCESS_DENIED', 'REJECTED'],
    ['FORBIDDEN', 'UNCERTAIN'],
  ])(
    '403 %s: terminal (%s); ni la interfaz ni start() permiten otro envío',
    (code, expected) => {
      failWith(appError(403, code));
      expect(runner.outcome()).toBe(expected);
      expect(runner.canSave()).toBe(false);
      expect(runner.showSaveAction()).toBe(false);

      const again = attempt();
      expect(again.started).toBe(false);
      expect(again.sends()).toBe(0);
    }
  );

  it('400 VALIDATION_ERROR: se puede corregir y reintentar', () => {
    failWith(appError(400, 'VALIDATION_ERROR'));
    expect(runner.canSave()).toBe(true);
    expect(runner.showSaveAction()).toBe(true);
    const again = attempt();
    expect(again.started).toBe(true);
    expect(again.sends()).toBe(1);
  });

  it('un fallo de sesión (401, sesión terminada) no es terminal para el ejecutor: la sesión la exige el interceptor y la interfaz', () => {
    failWith(appError(401, 'UNAUTHORIZED'));
    expect(runner.canSave()).toBe(true);
    runner.ngOnDestroy();

    runner = new SaveAttemptRunner();
    failWith(new SaveNotSentError('SESSION_ENDED'));
    expect(runner.failure()?.needsLogin).toBe(true);
    expect(runner.canSave()).toBe(true);
  });

  it('UNCERTAIN y SAVED: ninguna mutación más', () => {
    failWith(appError(500, 'INTERNAL_ERROR'));
    expect(runner.canSave()).toBe(false);
    expect(attempt().started).toBe(false);

    const saved = new SaveAttemptRunner();
    saved.start({
      expectedStatuses: [200],
      send: () => of(null),
      onSaved: vi.fn(),
    });
    expect(saved.outcome()).toBe('SAVED');
    expect(saved.canSave()).toBe(false);
    saved.ngOnDestroy();
  });

  it('una identidad distinta a la del intento es terminal para el formulario', () => {
    failWith(new SaveNotSentError('SESSION_CHANGED'));
    expect(runner.canSave()).toBe(false);
    expect(runner.showSaveAction()).toBe(false);
    expect(attempt().started).toBe(false);
  });
});
