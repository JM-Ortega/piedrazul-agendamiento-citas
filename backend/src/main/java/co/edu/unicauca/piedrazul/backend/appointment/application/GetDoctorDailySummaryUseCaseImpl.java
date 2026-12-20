package co.edu.unicauca.piedrazul.backend.appointment.application;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentState;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DailyAppointmentSummary;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.input.GetDoctorDailySummaryUseCase;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.AppointmentRepository;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

public class GetDoctorDailySummaryUseCaseImpl implements GetDoctorDailySummaryUseCase {

    private final AppointmentRepository appointmentRepository;

    public GetDoctorDailySummaryUseCaseImpl(AppointmentRepository appointmentRepository) {
        this.appointmentRepository = appointmentRepository;
    }

    @Override
    public DailyAppointmentSummary execute(UUID idDoctor, LocalDate date) {
        if (idDoctor == null) {
            throw new IllegalArgumentException("El doctor es obligatorio para el resumen diario");
        }
        if (date == null) {
            throw new IllegalArgumentException("La fecha es obligatoria para el resumen diario");
        }

        Map<AppointmentState, Long> counts = appointmentRepository.countByDoctorAndDateGroupedByState(idDoctor, date);

        long attended = counts.getOrDefault(AppointmentState.ATENDIDA, 0L);
        long pending = counts.getOrDefault(AppointmentState.AGENDADA, 0L);
        long total = counts.values().stream().mapToLong(Long::longValue).sum();

        return new DailyAppointmentSummary(date, attended, pending, total);
    }
}
