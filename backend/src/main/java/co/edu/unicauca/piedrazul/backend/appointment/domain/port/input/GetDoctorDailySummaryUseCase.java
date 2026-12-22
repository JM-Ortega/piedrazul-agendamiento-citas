package co.edu.unicauca.piedrazul.backend.appointment.domain.port.input;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DailyAppointmentSummary;

import java.time.LocalDate;
import java.util.UUID;

public interface GetDoctorDailySummaryUseCase {
    /**
     * Cuenta las citas del doctor en la fecha: atendidas (ATENDIDA), por atender (AGENDADA)
     * y total (todos los estados).
     *
     * @throws IllegalArgumentException si idDoctor o date son null
     */
    DailyAppointmentSummary execute(UUID idDoctor, LocalDate date);
}
