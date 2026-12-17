package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.internal;

import java.time.LocalTime;
import java.util.UUID;

public record SchedulerAppointmentSummary(
        UUID idDoctor,
        String doctorName,
        String patientName,
        LocalTime startTime
) {}
