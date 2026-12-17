package co.edu.unicauca.piedrazul.backend.appointment.eligibility;

import java.util.Optional;
import java.util.UUID;

/**
 * Contacto vigente del paciente de una cita, para avisos que se envían mucho después de
 * generarse: entre agendar y recordar, la ficha pudo corregirse.
 */
public interface AppointmentPatientContact {

    /**
     * Correo que tiene hoy la ficha del paciente de la cita, leído de nuevo en cada llamada. Vacío
     * si la ficha no existe o no tiene correo. No valida que sea entregable.
     *
     * @throws IllegalArgumentException si la cita no existe
     */
    Optional<String> currentEmail(UUID appointmentId);
}
