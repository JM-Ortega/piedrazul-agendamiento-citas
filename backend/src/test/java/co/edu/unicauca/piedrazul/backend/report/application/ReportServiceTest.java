package co.edu.unicauca.piedrazul.backend.report.application;

import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.internal.AppointmentSummary;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.internal.SchedulerAppointmentSummary;
import co.edu.unicauca.piedrazul.backend.report.domain.CsvExporter;
import co.edu.unicauca.piedrazul.backend.report.domain.ExcelExporter;
import co.edu.unicauca.piedrazul.backend.report.domain.PdfExporter;
import co.edu.unicauca.piedrazul.backend.report.dtos.ExportFormat;
import co.edu.unicauca.piedrazul.backend.report.dtos.ExportRequestDto;
import co.edu.unicauca.piedrazul.backend.report.dtos.ReportColumn;
import co.edu.unicauca.piedrazul.backend.report.dtos.SchedulerRequestDto;
import co.edu.unicauca.piedrazul.backend.report.exception.NoAppointmentsTodayException;
import co.edu.unicauca.piedrazul.backend.report.integration.AppointmentDataClient;
import co.edu.unicauca.piedrazul.backend.report.integration.DoctorDataClient;
import co.edu.unicauca.piedrazul.backend.report.integration.PatientDataClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReportServiceTest {

    private static final UUID DOCTOR_A = UUID.randomUUID();
    private static final UUID DOCTOR_B = UUID.randomUUID();

    @Mock
    private AppointmentDataClient appointmentDataClient;
    @Mock
    private PatientDataClient patientDataClient;
    @Mock
    private DoctorDataClient doctorDataClient;

    private ReportService service;

    @BeforeEach
    void setUp() {
        service = new ReportService(appointmentDataClient, patientDataClient, doctorDataClient,
                new CsvExporter(), new ExcelExporter(), new PdfExporter());
    }

    @Nested
    class ExportSchedulerTests {

        @Test
        void shouldExportPastDateWhenAppointmentsAreNotAgendada() {
            // El cliente ya entrega las citas ATENDIDA / NO_ASISTIO de una fecha pasada
            LocalDate pastDate = LocalDate.now().minusDays(10);
            when(appointmentDataClient.getAllAppointmentsByDate(pastDate)).thenReturn(List.of(
                    new SchedulerAppointmentSummary(DOCTOR_A, "Dra. Prueba", "Carlos Gomez", LocalTime.of(9, 0)),
                    new SchedulerAppointmentSummary(DOCTOR_A, "Dra. Prueba", "Ana Perez", LocalTime.of(8, 0))));
            when(appointmentDataClient.hasAvailableSlots(pastDate)).thenReturn(false);
            when(doctorDataClient.getDoctorFirstNames(anyCollection())).thenReturn(Map.of());

            byte[] file = service.exportScheduler(new SchedulerRequestDto(pastDate, ExportFormat.CSV));

            String content = new String(file, StandardCharsets.UTF_8);
            assertThat(content).contains("Dra. Prueba");
            // Los pacientes salen ordenados por hora de inicio
            assertThat(content.indexOf("Ana Perez")).isPositive()
                    .isLessThan(content.indexOf("Carlos Gomez"));
        }

        @Test
        void shouldThrowNoAppointmentsExceptionWhenThereAreNoAppointments() {
            LocalDate date = LocalDate.now().minusDays(1);
            when(appointmentDataClient.getAllAppointmentsByDate(date)).thenReturn(List.of());

            assertThatThrownBy(() -> service.exportScheduler(new SchedulerRequestDto(date, ExportFormat.CSV)))
                    .isInstanceOf(NoAppointmentsTodayException.class)
                    .hasMessage("No hay citas registradas para el día " + date);
        }

        @Test
        void shouldShowOnlyFirstNamesAndKeepDoctorsWithSameFirstNameApart() {
            LocalDate date = LocalDate.now();
            when(appointmentDataClient.getAllAppointmentsByDate(date)).thenReturn(List.of(
                    new SchedulerAppointmentSummary(DOCTOR_A, "Juan Carlos Pérez Gómez", "Ana Perez", LocalTime.of(8, 0)),
                    new SchedulerAppointmentSummary(DOCTOR_B, "Juan Carlos Ruiz Díaz", "Luis Mora", LocalTime.of(8, 0))));
            when(appointmentDataClient.hasAvailableSlots(date)).thenReturn(false);
            when(doctorDataClient.getDoctorFirstNames(Set.of(DOCTOR_A, DOCTOR_B)))
                    .thenReturn(Map.of(DOCTOR_A, "Juan Carlos", DOCTOR_B, "Juan Carlos"));

            String csv = new String(service.exportScheduler(new SchedulerRequestDto(date, ExportFormat.CSV)),
                    StandardCharsets.UTF_8);

            // Una columna por doctor aunque compartan nombre de pila, y sin apellidos
            assertThat(csv).contains("Juan Carlos,Juan Carlos")
                    .contains("Ana Perez,Luis Mora")
                    .doesNotContain("Pérez Gómez", "Ruiz Díaz");
        }

        @Test
        void shouldFallBackToFullNameWhenFirstNameIsUnavailable() {
            LocalDate date = LocalDate.now();
            when(appointmentDataClient.getAllAppointmentsByDate(date)).thenReturn(List.of(
                    new SchedulerAppointmentSummary(DOCTOR_A, "Juan Carlos Pérez Gómez", "Ana Perez", LocalTime.of(8, 0))));
            when(appointmentDataClient.hasAvailableSlots(date)).thenReturn(false);
            when(doctorDataClient.getDoctorFirstNames(Set.of(DOCTOR_A))).thenReturn(Map.of());

            String csv = new String(service.exportScheduler(new SchedulerRequestDto(date, ExportFormat.CSV)),
                    StandardCharsets.UTF_8);

            assertThat(csv).contains("Juan Carlos Pérez Gómez");
        }
    }

    @Nested
    class ExportDoctorNameTests {

        @Test
        void shouldUseOnlyFirstNameInDailyReport() {
            when(appointmentDataClient.getAppointmentForDoctorsToday(DOCTOR_A, null))
                    .thenReturn(List.of(summary("Juan Carlos Pérez Gómez")));
            when(doctorDataClient.getDoctorFirstNames(Set.of(DOCTOR_A))).thenReturn(Map.of(DOCTOR_A, "Juan Carlos"));

            String csv = new String(service.export(request()), StandardCharsets.UTF_8);

            assertThat(csv).contains("Dr(a). Juan Carlos |").doesNotContain("Pérez Gómez");
        }

        @Test
        void shouldFallBackToFullNameWhenFirstNameIsUnavailable() {
            when(appointmentDataClient.getAppointmentForDoctorsToday(DOCTOR_A, null))
                    .thenReturn(List.of(summary("Juan Carlos Pérez Gómez")));
            when(doctorDataClient.getDoctorFirstNames(Set.of(DOCTOR_A))).thenReturn(Map.of());

            String csv = new String(service.export(request()), StandardCharsets.UTF_8);

            assertThat(csv).contains("Dr(a). Juan Carlos Pérez Gómez");
        }

        @Test
        void shouldNotPrintNullWhenNoNameIsAvailable() {
            when(appointmentDataClient.getAppointmentForDoctorsToday(DOCTOR_A, null))
                    .thenReturn(List.of(summary(null)));
            when(doctorDataClient.getDoctorFirstNames(Set.of(DOCTOR_A))).thenReturn(Map.of());

            String csv = new String(service.export(request()), StandardCharsets.UTF_8);

            assertThat(csv).doesNotContain("null");
        }

        private AppointmentSummary summary(String doctorName) {
            // idPatient nulo: el servicio no consulta el módulo de pacientes
            return new AppointmentSummary(UUID.randomUUID(), null, "Ana Perez", "123", "300",
                    DOCTOR_A, doctorName, LocalDate.now(), LocalTime.of(8, 0), "FISIOTERAPIA", "AGENDADA");
        }

        private ExportRequestDto request() {
            return new ExportRequestDto(DOCTOR_A, ExportFormat.CSV,
                    List.of(ReportColumn.NOMBRE_PACIENTE, ReportColumn.NOMBRE_MEDICO), null);
        }
    }

    @Nested
    class DisplayDoctorNameTests {

        @Test
        void shouldPreferTrimmedFirstName() {
            assertThat(ReportService.displayDoctorName("  Juan Carlos ", "Juan Carlos Pérez Gómez"))
                    .isEqualTo("Juan Carlos");
        }

        @Test
        void shouldUseFullNameWhenFirstNameIsNullOrBlank() {
            assertThat(ReportService.displayDoctorName(null, "Juan Carlos Pérez Gómez"))
                    .isEqualTo("Juan Carlos Pérez Gómez");
            assertThat(ReportService.displayDoctorName("   ", "Juan Carlos Pérez Gómez"))
                    .isEqualTo("Juan Carlos Pérez Gómez");
        }

        @Test
        void shouldReturnEmptyWhenNothingIsAvailable() {
            assertThat(ReportService.displayDoctorName(null, null)).isEmpty();
        }
    }
}
