package co.edu.unicauca.piedrazul.backend.patients.application;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;

class EmailMaskerTest {

    @Test
    void showsTheFirstTwoLettersAndTheFullDomainOfAPublicProvider() {
        assertEquals("ju***@gmail.com", EmailMasker.mask("juan.perez1950@gmail.com"));
        assertEquals("ma***@hotmail.com", EmailMasker.mask("maria@hotmail.com"));
        assertEquals("pe***@outlook.com", EmailMasker.mask("pedro_r@outlook.com"));
    }

    @Test
    void showsOnlyTheFirstLetterWhenTheLocalPartIsShort() {
        assertEquals("a***@gmail.com", EmailMasker.mask("a@gmail.com"));
        assertEquals("a***@gmail.com", EmailMasker.mask("an@gmail.com"));
        assertEquals("a***@gmail.com", EmailMasker.mask("ana@gmail.com"));
        assertEquals("ju***@gmail.com", EmailMasker.mask("juan@gmail.com"));
    }

    @Test
    void usesAFixedMaskSoTheLengthIsNotRevealed() {
        assertEquals("ab***@gmail.com", EmailMasker.mask("abcd@gmail.com"));
        assertEquals("ab***@gmail.com", EmailMasker.mask("abcdefghijklmnop@gmail.com"));
    }

    @Test
    void neverShowsTheLastCharactersOfTheLocalPart() {
        String masked = EmailMasker.mask("juan.perez1950@gmail.com");

        assertFalse(masked.contains("perez"));
        assertFalse(masked.contains("1950"));
    }

    @Test
    void masksTheDomainWhenItIsNotAKnownPublicProvider() {
        assertEquals("jp***@u***.edu.co", EmailMasker.mask("jperez@unicauca.edu.co"));
        assertEquals("ca***@c***.com", EmailMasker.mask("carlos@clinicaejemplo.com"));
    }

    @Test
    void aDomainWithoutDotIsStillMasked() {
        assertEquals("an***@l***", EmailMasker.mask("anita@localhost"));
    }

    @Test
    void doesNotTreatALookalikeDomainAsPublic() {
        // Un dominio que solo contiene el de un proveedor no es ese proveedor.
        assertEquals("ju***@g***.com", EmailMasker.mask("juan@gmailx.com"));
        assertEquals("ju***@m***.gmail.com", EmailMasker.mask("juan@mail.gmail.com"));
        assertEquals("ju***@g***.com.co", EmailMasker.mask("juan@gmail.com.co"));
    }

    @Test
    void recognizesAPublicProviderIgnoringCase() {
        assertEquals("ju***@Gmail.com", EmailMasker.mask("juan@Gmail.com"));
    }

    @Test
    void ignoresSurroundingWhitespace() {
        assertEquals("ju***@gmail.com", EmailMasker.mask("  juan@gmail.com "));
    }

    @Test
    void showsNothingWhenThereIsNoUsableAddress() {
        assertNull(EmailMasker.mask(null));
        assertNull(EmailMasker.mask(""));
        assertNull(EmailMasker.mask("   "));
        assertNull(EmailMasker.mask("sin-arroba"));
        assertNull(EmailMasker.mask("@gmail.com"));
        assertNull(EmailMasker.mask("ana@"));
        assertNull(EmailMasker.mask("a@b@c.com"));
        assertNull(EmailMasker.mask("ana@.com"));
    }
}
