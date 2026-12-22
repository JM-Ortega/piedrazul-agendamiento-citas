package co.edu.unicauca.piedrazul.backend.medicalCheckup.api.dto.intput;

import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import jakarta.validation.constraints.Size;

/**
 * {@code @Sanitize} actúa al deserializar, así que {@code @Size} valida el valor ya saneado, que es el
 * que se persiste en {@code clinical_history.description} (VARCHAR(700)).
 */
public record CheckupUpdateRequest(
        @Sanitize
        @Size(max = 700, message = "La observación no puede superar los 700 caracteres una vez procesada. Acórtela e intente de nuevo.")
        String description
) {}
