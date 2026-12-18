package co.edu.unicauca.piedrazul.backend.patients.domain;

import java.util.regex.Pattern;

/**
 * Un paciente no puede ponerse a sí mismo un correo {@code .invalid}: nunca recibe
 * mensajes. El personal sí puede usarlo para quien no tiene correo.
 */
public final class PatientEmailPolicy {

    public static final String REAL_EMAIL_REGEX = "^(?!.*[@.]invalid\\.?$).*$";
    public static final String REAL_EMAIL_MESSAGE =
            "Ingresa un correo real; los correos .invalid no reciben mensajes";

    private static final Pattern REAL_EMAIL = Pattern.compile(REAL_EMAIL_REGEX, Pattern.CASE_INSENSITIVE);

    private PatientEmailPolicy() {
    }

    public static boolean isAllowedForSelfService(String email) {
        return email == null || REAL_EMAIL.matcher(email).matches();
    }
}
