package co.edu.unicauca.piedrazul.backend.patients.api.dto.input;

import co.edu.unicauca.piedrazul.backend.jackson.normalization.NormalizeName;
import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import co.edu.unicauca.piedrazul.backend.jackson.validation.ValidDocument;
import co.edu.unicauca.piedrazul.backend.patients.api.PatientSex;
import co.edu.unicauca.piedrazul.backend.patients.domain.PatientEmailPolicy;
import co.edu.unicauca.piedrazul.backend.shared.enums.IdentificationType;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

@ValidDocument(
        documentField = "identification",
        typeField = "identificationType"
)
public class CreatePatientWithUserRequest {

    @NotBlank(message = "El usuario es obligatorio")
    @Size(min = 4, max = 50, message = "El usuario debe tener entre 4 y 50 caracteres (letras, números, puntos o guiones)")
    @Pattern(regexp = "^[A-Za-z0-9._-]{4,50}$", message = "El usuario debe tener entre 4 y 50 caracteres (letras, números, puntos o guiones)")
    @Sanitize
    private String username;

    @NotNull(message = "El tipo de documento es obligatorio")
    private IdentificationType identificationType;

    @NotBlank(message = "El número de documento es obligatorio")
    @Size(max = 20, message = "El número de documento no puede superar los 20 caracteres")
    @Sanitize
    private String identification;

    @NotBlank(message = "El nombre es obligatorio")
    @Size(min = 2, max = 60, message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Pattern(regexp = "^[\\p{L} '-]{2,60}$", message = "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Sanitize
    @NormalizeName
    private String firstName;

    @NotBlank(message = "El apellido es obligatorio")
    @Size(min = 2, max = 60, message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Pattern(regexp = "^[\\p{L} '-]{2,60}$", message = "El apellido debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones")
    @Sanitize
    @NormalizeName
    private String lastName;

    // Número Colombiano
    @Pattern(regexp = "^[0-9]{10}$", message = "El teléfono debe tener 10 dígitos")
    @NotBlank(message = "El teléfono es obligatorio")
    @Sanitize
    private String phone;

    @Email(message = "El correo no tiene un formato válido")
    @Pattern(regexp = PatientEmailPolicy.REAL_EMAIL_REGEX, flags = Pattern.Flag.CASE_INSENSITIVE,
            message = PatientEmailPolicy.REAL_EMAIL_MESSAGE)
    @Size(max = 120, message = "El correo no puede superar los 120 caracteres")
    @Sanitize
    private String email;

    @NotNull(message = "El sexo es obligatorio")
    private PatientSex sex;

    @NotNull(message = "La fecha de nacimiento es obligatoria")
    private LocalDate birthDate;

    // Número Colombiano
    @Pattern(regexp = "^[0-9]{10}$", message = "El teléfono del acudiente debe tener 10 dígitos")
    @Sanitize
    private String guardianPhone;

    @NotBlank(message = "La contraseña es obligatoria")
    @Size(min = 6, max = 100, message = "La contraseña debe tener entre 6 y 100 caracteres")
    private String password;

    public String getUsername() {
        return username;
    }

    public IdentificationType getIdentificationType() {
        return identificationType;
    }

    public String getIdentification() {
        return identification;
    }

    public String getFirstName() {
        return firstName;
    }

    public String getLastName() {
        return lastName;
    }

    public String getPhone() {
        return phone;
    }

    public String getEmail() {
        return email;
    }

    public PatientSex getSex() {
        return sex;
    }

    public LocalDate getBirthDate() {
        return birthDate;
    }

    public String getGuardianPhone() {
        return guardianPhone;
    }

    public String getPassword() {
        return password;
    }
}
