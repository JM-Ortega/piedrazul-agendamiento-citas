package co.edu.unicauca.piedrazul.backend.user.api;

import co.edu.unicauca.piedrazul.backend.user.api.dto.output.EmailDomainsResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.authentication.TestingAuthenticationToken;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class EmailDomainControllerTest {

    private final EmailDomainController controller =
            new EmailDomainController(List.of("gmail.com", "hotmail.com"), "piedrazul.invalid");

    @Test
    void anonymousCallersGetTheDomainsWithoutThePlaceholder() {
        EmailDomainsResponse response = controller.findEmailDomains(null);

        assertThat(response.domains()).containsExactly("gmail.com", "hotmail.com");
        assertThat(response.noEmailDomain()).isNull();
    }

    @Test
    void patientsDoNotGetThePlaceholder() {
        assertThat(controller.findEmailDomains(withRole("ROLE_PATIENT")).noEmailDomain()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"ROLE_ADMIN", "ROLE_SCHEDULER", "ROLE_DOCTOR"})
    void staffGetThePlaceholder(String role) {
        assertThat(controller.findEmailDomains(withRole(role)).noEmailDomain()).isEqualTo("piedrazul.invalid");
    }

    private static TestingAuthenticationToken withRole(String role) {
        return new TestingAuthenticationToken("user", null, role);
    }
}
