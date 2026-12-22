package co.edu.unicauca.piedrazul.backend.appointment.application;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentState;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DailyAppointmentSummary;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.AppointmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GetDoctorDailySummaryUseCaseImplTest {

    private static final UUID DOCTOR_ID = UUID.fromString("11111111-0000-0000-0000-000000000001");
    private static final LocalDate DATE = LocalDate.of(2043, 9, 15);

    @Mock
    private AppointmentRepository appointmentRepository;

    private GetDoctorDailySummaryUseCaseImpl useCase;

    @BeforeEach
    void setUp() {
        useCase = new GetDoctorDailySummaryUseCaseImpl(appointmentRepository);
    }

    @Test
    void totalCountsEveryStateIncludingCancelledAndUnassisted() {
        when(appointmentRepository.countByDoctorAndDateGroupedByState(DOCTOR_ID, DATE)).thenReturn(Map.of(
                AppointmentState.ATENDIDA, 3L,
                AppointmentState.AGENDADA, 5L,
                AppointmentState.CANCELADA, 1L,
                AppointmentState.NO_ASISTIO, 1L));

        DailyAppointmentSummary summary = useCase.execute(DOCTOR_ID, DATE);

        assertThat(summary).isEqualTo(new DailyAppointmentSummary(DATE, 3, 5, 10));
    }

    @Test
    void statesWithoutAppointmentsCountAsZero() {
        when(appointmentRepository.countByDoctorAndDateGroupedByState(DOCTOR_ID, DATE))
                .thenReturn(Map.of(AppointmentState.CANCELADA, 2L));

        DailyAppointmentSummary summary = useCase.execute(DOCTOR_ID, DATE);

        assertThat(summary).isEqualTo(new DailyAppointmentSummary(DATE, 0, 0, 2));
    }

    @Test
    void aDayWithoutAppointmentsReturnsAllZeros() {
        when(appointmentRepository.countByDoctorAndDateGroupedByState(DOCTOR_ID, DATE)).thenReturn(Map.of());

        assertThat(useCase.execute(DOCTOR_ID, DATE)).isEqualTo(new DailyAppointmentSummary(DATE, 0, 0, 0));
    }

    @Test
    void aNullDateIsRejectedWithoutQuerying() {
        assertThatThrownBy(() -> useCase.execute(DOCTOR_ID, null)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(appointmentRepository);
    }

    @Test
    void aNullDoctorIsRejectedWithoutQuerying() {
        assertThatThrownBy(() -> useCase.execute(null, DATE)).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(appointmentRepository);
    }
}
