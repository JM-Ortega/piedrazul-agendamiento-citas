package co.edu.unicauca.piedrazul.backend.user.api.dto.output;

import java.util.List;

/**
 * @param domains       dominios de correo más usados
 * @param noEmailDomain dominio de relleno para quien no tiene correo; nulo si quien consulta no puede usarlo
 */
public record EmailDomainsResponse(List<String> domains, String noEmailDomain) {
}
