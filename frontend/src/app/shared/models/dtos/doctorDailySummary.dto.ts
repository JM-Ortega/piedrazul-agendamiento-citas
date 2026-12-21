/** Resumen de las citas del doctor autenticado en una fecha. */
export interface DoctorDailySummary {
  /** Fecha consultada, formato `yyyy-MM-dd`. */
  date: string;
  /** Citas en estado ATENDIDA. */
  attended: number;
  /** Citas en estado AGENDADA. */
  pending: number;
  /**
   * Citas en cualquier estado. También cuenta CANCELADA y NO_ASISTIO, así que
   * puede ser mayor que `attended + pending`.
   */
  total: number;
}
