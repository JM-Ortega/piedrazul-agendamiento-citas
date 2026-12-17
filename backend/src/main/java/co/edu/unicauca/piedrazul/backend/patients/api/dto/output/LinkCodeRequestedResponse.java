package co.edu.unicauca.piedrazul.backend.patients.api.dto.output;

/**
 * Respuesta a una solicitud de código aceptada.
 *
 * @param maskedEmail correo al que se encoló el envío, enmascarado ({@code ju***@gmail.com}); es
 *                    {@code null} cuando la persona no tiene un correo que mostrar. Nunca se devuelve
 *                    la dirección completa.
 */
public record LinkCodeRequestedResponse(String maskedEmail) {
}
