package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.output;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DailyAppointmentSummary;

import java.time.LocalDate;

/**
 * Conteo de las citas del doctor en la fecha consultada.
 * attended: ATENDIDA; pending: AGENDADA; total: todos los estados (incluye CANCELADA y NO_ASISTIO).
 */
public record DoctorDailySummaryResponse(LocalDate date, long attended, long pending, long total) {

    public static DoctorDailySummaryResponse from(DailyAppointmentSummary summary) {
        return new DoctorDailySummaryResponse(summary.date(), summary.attended(), summary.pending(), summary.total());
    }
}
