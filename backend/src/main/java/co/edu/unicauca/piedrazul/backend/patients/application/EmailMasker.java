package co.edu.unicauca.piedrazul.backend.patients.application;

import java.util.Locale;
import java.util.Set;

/**
 * Oculta un correo para mostrarlo en respuestas públicas, de modo que quien lo recibe lo reconozca
 * sin que la dirección quede expuesta. Sigue el formato habitual de los proveedores de correo
 * ({@code ju***@gmail.com}).
 *
 * <ul>
 *   <li><b>Parte local:</b> se dejan las dos primeras letras y un {@code ***} fijo, sin importar
 *       cuántos caracteres tenía, para no delatar la longitud. Si tiene tres caracteres o menos, solo
 *       se deja la primera.</li>
 *   <li><b>Dominio:</b> completo si es un proveedor público conocido, porque es lo que más ayuda a
 *       reconocer el correo y no identifica a la persona. Cualquier otro dominio (institucional o de
 *       empresa) sí dice algo de quién es, así que se oculta salvo la primera letra del primer tramo:
 *       {@code jperez@unicauca.edu.co} → {@code jp***@u***.edu.co}.</li>
 * </ul>
 */
public final class EmailMasker {

    private static final String HIDDEN = "***";

    /** Proveedores públicos cuyo dominio se muestra completo. Lista cerrada y en minúsculas. */
    private static final Set<String> PUBLIC_PROVIDERS = Set.of(
            "gmail.com", "googlemail.com",
            "hotmail.com", "hotmail.es", "outlook.com", "outlook.es", "live.com", "msn.com",
            "yahoo.com", "yahoo.es", "ymail.com",
            "icloud.com", "me.com",
            "proton.me", "protonmail.com"
    );

    private EmailMasker() {
    }

    /**
     * @return el correo enmascarado, o {@code null} si el valor está vacío o no tiene la forma
     * {@code local@dominio}; en ese caso no se muestra nada, ni siquiera parcialmente
     */
    public static String mask(String email) {
        if (email == null) {
            return null;
        }

        String value = email.trim();
        int at = value.indexOf('@');
        if (at <= 0 || at != value.lastIndexOf('@') || at == value.length() - 1) {
            return null;
        }

        String local = value.substring(0, at);
        String domain = value.substring(at + 1);

        int dot = domain.indexOf('.');
        if (dot == 0) {
            return null;
        }

        return maskLocal(local) + "@" + maskDomain(domain, dot);
    }

    private static String maskLocal(String local) {
        int visible = local.length() <= 3 ? 1 : 2;
        return local.substring(0, visible) + HIDDEN;
    }

    private static String maskDomain(String domain, int firstDot) {
        if (PUBLIC_PROVIDERS.contains(domain.toLowerCase(Locale.ROOT))) {
            return domain;
        }

        String firstLabel = firstDot < 0 ? domain : domain.substring(0, firstDot);
        String rest = firstDot < 0 ? "" : domain.substring(firstDot);
        return firstLabel.charAt(0) + HIDDEN + rest;
    }
}
