package co.edu.unicauca.piedrazul.backend.user.api;

import co.edu.unicauca.piedrazul.backend.user.api.dto.output.EmailDomainsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;

@Tag(name = "Usuarios", description = "Operaciones de administración sobre usuarios del sistema")
@RestController
@RequestMapping("/api/user")
public class EmailDomainController {

    private static final Set<String> STAFF_ROLES = Set.of("ROLE_ADMIN", "ROLE_SCHEDULER", "ROLE_DOCTOR");

    private final List<String> commonDomains;
    private final String noEmailDomain;

    public EmailDomainController(@Value("${app.email.common-domains}") List<String> commonDomains,
                                 @Value("${app.email.no-email-domain}") String noEmailDomain) {
        this.commonDomains = List.copyOf(commonDomains);
        this.noEmailDomain = noEmailDomain;
    }

    @GetMapping("/email-domains")
    @Operation(summary = "Consultar los dominios de correo más usados",
            description = "Endpoint público. Devuelve los dominios más usados para sugerirlos al escribir un correo. "
                    + "noEmailDomain es el dominio de relleno para quien no tiene correo y solo llega al personal "
                    + "(administrador, agendador o doctor); para los demás es null.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Dominios obtenidos correctamente")
    })
    public EmailDomainsResponse findEmailDomains(Authentication authentication) {
        boolean staff = authentication != null && authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(STAFF_ROLES::contains);
        return new EmailDomainsResponse(commonDomains, staff ? noEmailDomain : null);
    }
}
