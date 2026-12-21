import { todayInColombia } from './transformDateLocal';

/** Pruebas de la fecha de hoy en Colombia (UTC-5) cerca de los cambios de día. */
describe('todayInColombia', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-12-20T23:59:00Z', '2026-12-20'], // 6:59 p. m.
    ['2026-12-21T00:30:00Z', '2026-12-20'], // 7:30 p. m.: en UTC ya es 21
    ['2026-12-21T04:59:00Z', '2026-12-20'], // 11:59 p. m.
    ['2026-12-21T05:00:00Z', '2026-12-21'], // medianoche
    ['2027-01-01T04:59:00Z', '2026-12-31'], // fin de año
  ])('a las %s es %s', (instant, expected) => {
    vi.setSystemTime(new Date(instant));
    expect(todayInColombia()).toBe(expected);
  });
});
