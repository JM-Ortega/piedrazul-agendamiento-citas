package co.edu.unicauca.piedrazul.backend.user.api.dto.input;

import co.edu.unicauca.piedrazul.backend.jackson.normalization.NormalizeName;
import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import co.edu.unicauca.piedrazul.backend.jackson.validation.ValidDocument;
import co.edu.unicauca.piedrazul.backend.shared.enums.IdentificationType;
import jakarta.validation.constraints.*;

@ValidDocument(
        documentField = "identification",
        typeField = "identificationType"
)
public record CreateSystemUserRequest(
        @NotBlank(message = "La identificación es obligatoria")
        @Size(min = 4, max = 50, message = "El número de documento debe tener entre 4 y 50 caracteres (letras, números, puntos o guiones)")
        @Pattern(regexp = "^[A-Za-z0-9._-]{4,50}$*", message = "El número de documento debe tener entre 4 y 50 caracteres (letras, números, puntos o guiones)")
        @Sanitize
        String identification,

        @NotNull(message = "El tipo de documento es obligatorio")
        IdentificationType identificationType,

        @NotBlank(message = "El nombre es obligatorio")
        @Size(min = 2, max = 60, message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
        @Pattern(regexp = "^[\\p{L} '-]{2,60}$*", message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
        @Sanitize
        @NormalizeName
        String firstName,

        @NotBlank(message = "El apellido es obligatorio")
        @Size(min = 2, max = 60, message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
        @Pattern(regexp = "^[\\p{L} '-]{2,60}$*", message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
        @Sanitize
        @NormalizeName
        String lastName,

        @NotBlank(message = "El correo es obligatorio")
        @Email(message = "El correo no tiene un formato válido")
        @Size(max = 120, message = "El correo no puede superar los 120 caracteres")
        @Sanitize
        String email,

        // Número Colombiano
        @Pattern(regexp = "^[0-9]{10}$*", message = "El teléfono debe tener 10 dígitos")
        @NotBlank(message = "El teléfono es obligatorio")
        @Sanitize
        String phone,

        @NotBlank(message = "La contraseña es obligatoria")
        @Size(min = 6, max = 100, message = "La contraseña debe tener entre 6 y 100 caracteres")
        String password
) {
}