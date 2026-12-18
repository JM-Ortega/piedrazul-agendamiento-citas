package co.edu.unicauca.piedrazul.backend.patients.domain;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PatientEmailPolicyTest {

    @ParameterizedTest
    @ValueSource(strings = {"a@piedrazul.invalid", "a@PIEDRAZUL.Invalid", "a@invalid", "a@x.invalid."})
    void rejectsInvalidDomains(String email) {
        assertFalse(PatientEmailPolicy.isAllowedForSelfService(email));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"ana@gmail.com", "invalid@gmail.com", "ana@invalid.com"})
    void acceptsRealOrMissingEmails(String email) {
        assertTrue(PatientEmailPolicy.isAllowedForSelfService(email));
    }
}
