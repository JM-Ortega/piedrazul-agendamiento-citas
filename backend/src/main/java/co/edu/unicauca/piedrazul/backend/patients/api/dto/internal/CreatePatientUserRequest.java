package co.edu.unicauca.piedrazul.backend.patients.api.dto.internal;

import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import co.edu.unicauca.piedrazul.backend.patients.api.PatientSex;
import jakarta.validation.constraints.*;

import java.time.LocalDate;


public record CreatePatientUserRequest(
        @NotNull(message = "El sexo es obligatorio")
        PatientSex sex,

        @NotNull(message = "La fecha de nacimiento es obligatoria")
        LocalDate birthDate,

        // Número Colombiano
        @Pattern(regexp = "^[0-9]{10}$", message = "El teléfono del acudiente debe tener 10 dígitos")
        @Sanitize
        String guardianPhone

) {
}
