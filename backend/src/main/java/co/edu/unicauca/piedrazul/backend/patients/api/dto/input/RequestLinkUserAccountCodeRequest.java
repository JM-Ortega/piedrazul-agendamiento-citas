package co.edu.unicauca.piedrazul.backend.patients.api.dto.input;

import co.edu.unicauca.piedrazul.backend.jackson.sanitization.Sanitize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class RequestLinkUserAccountCodeRequest {

    @NotBlank(message = "El número de documento es obligatorio")
    @Size(max = 12, message = "El número de documento debe tener entre 5 y 12 caracteres (letras, números, puntos o guiones)")
    @Pattern(regexp = "^[A-Za-z0-9._-]{5,30}$", message = "El número de documento debe tener entre 5 y 12 caracteres (letras, números, puntos o guiones)")
    @Sanitize
    private String identification;

    public String getIdentification() {
        return identification;
    }

    public void setIdentification(String identification) {
        this.identification = identification;
    }
}
