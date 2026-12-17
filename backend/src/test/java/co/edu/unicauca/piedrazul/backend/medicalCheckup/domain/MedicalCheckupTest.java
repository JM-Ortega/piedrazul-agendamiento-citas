package co.edu.unicauca.piedrazul.backend.medicalCheckup.domain;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class MedicalCheckupTest {

    private MedicalCheckup checkupWith(String description) {
        return new MedicalCheckup(UUID.randomUUID(), UUID.randomUUID(), LocalDate.now(), "Dra. Prueba", description);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void shouldUseDefaultDescriptionWhenCreatedWithoutObservation(String description) {
        assertThat(checkupWith(description).getDescription()).isEqualTo(MedicalCheckup.DEFAULT_DESCRIPTION);
    }

    @Test
    void shouldKeepObservationWhenProvided() {
        assertThat(checkupWith("Paciente estable").getDescription()).isEqualTo("Paciente estable");
    }

    @Test
    void shouldReplaceDefaultDescriptionWhenObservationIsEditedLater() {
        MedicalCheckup checkup = checkupWith(null);

        checkup.updateDescription("Observación registrada después");

        assertThat(checkup.getDescription()).isEqualTo("Observación registrada después");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void shouldUseDefaultDescriptionWhenObservationIsClearedOnEdit(String description) {
        MedicalCheckup checkup = checkupWith("Paciente estable");

        checkup.updateDescription(description);

        assertThat(checkup.getDescription()).isEqualTo(MedicalCheckup.DEFAULT_DESCRIPTION);
    }
}
