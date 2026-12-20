package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentState;

public interface DailyStateCountView {
    AppointmentState getState();
    Long getTotal();
}
