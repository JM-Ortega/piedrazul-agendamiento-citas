package co.edu.unicauca.piedrazul.backend.appointment.domain.model;

import java.time.LocalDate;

/**
 * Resumen de las citas de un día.
 *
 * @param attended citas en estado ATENDIDA
 * @param pending  citas en estado AGENDADA (por atender)
 * @param total    citas del día en cualquier estado, incluidas CANCELADA y NO_ASISTIO
 */
public record DailyAppointmentSummary(LocalDate date, long attended, long pending, long total) {
}
