package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.input;

import co.edu.unicauca.piedrazul.backend.jackson.normalization.NormalizeName;
import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import co.edu.unicauca.piedrazul.backend.jackson.validation.ValidDocument;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DocumentType;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.Gender;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.SchedulingOrigin;
import co.edu.unicauca.piedrazul.backend.shared.enums.SpecialtyCode;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

@Setter
@Getter
@ValidDocument(
        documentField = "documentNumber",
        typeField = "documentType"
)
public class AppointmentRequest {
    @NotNull(message = "El médico es obligatorio")
    private UUID doctorId;

    @NotNull(message = "La especialidad es obligatoria")
    private SpecialtyCode specialty;

    @NotNull(message = "La fecha es obligatoria")
    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate date;

    @NotNull(message = "La hora es obligatoria")
    private LocalTime startTime;

    @NotNull(message = "El origen es obligatorio")
    private SchedulingOrigin schedulingOrigin;

    // Solo obligatorio en agendamiento autónomo
    private UUID patientId;

    // Solo obligatorios en agendamiento manual
    private DocumentType documentType;

    @Size(max = 20, message = "El número de documento no puede superar los 20 caracteres")
    @Sanitize
    private String documentNumber;

    @Size(min = 2, max = 60, message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Pattern(regexp = "^[\\p{L} '-]{2,60}$", message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @NormalizeName
    private String firstName;

    @Size(min = 2, max = 60, message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Pattern(regexp = "^[\\p{L} '-]{2,60}$", message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @NormalizeName
    private String lastName;

    @Pattern(regexp = "^[0-9]{7,15}$", message = "El teléfono debe tener entre 7 y 15 dígitos")
    @Sanitize
    private String phone;

    private Gender gender;

    private LocalDate birthDate; // opcional

    @Email(message = "El correo no tiene un formato válido")
    @Size(max = 120, message = "El correo no puede superar los 120 caracteres")
    @Sanitize
    private String email;

    @Pattern(regexp = "^[0-9]{7,15}$", message = "El teléfono del acudiente debe tener entre 7 y 15 dígitos")
    @Sanitize
    private String guardianPhone; // opcional, para pacientes menores de edad

    // Se valida dependiendo del tipo de agendamiento
    public void validate() {
        if (schedulingOrigin == SchedulingOrigin.AUTONOMO
                && patientId == null) {
            throw new IllegalArgumentException(
                    "El id del paciente es obligatorio para agendamiento autónomo"
            );
        }
        if (schedulingOrigin == SchedulingOrigin.MANUAL
                && (isBlank(documentNumber) || isBlank(firstName) || isBlank(phone))) {
            throw new IllegalArgumentException(
                    "El numero de documento, nombre completo y teléfono son obligatorios para agendamiento manual"
            );
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
