package co.edu.unicauca.piedrazul.backend.notifications.application;

import co.edu.unicauca.piedrazul.backend.appointment.application.AppointmentEligibilityService;
import co.edu.unicauca.piedrazul.backend.appointment.application.AppointmentPatientContactService;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.Appointment;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentState;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentTime;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.SchedulingOrigin;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.AppointmentRepository;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.mappers.AppointmentMapper;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence.AppointmentJpaRepository;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence.AppointmentRepositoryImpl;
import co.edu.unicauca.piedrazul.backend.doctors.domain.Doctor;
import co.edu.unicauca.piedrazul.backend.doctors.infrastructure.persistence.DoctorRepository;
import co.edu.unicauca.piedrazul.backend.notifications.application.DispatchTestSupport.StubProvider;
import co.edu.unicauca.piedrazul.backend.notifications.application.template.TemplateRenderer;
import co.edu.unicauca.piedrazul.backend.notifications.domain.model.*;
import co.edu.unicauca.piedrazul.backend.notifications.domain.policy.ChannelFallbackPolicy;
import co.edu.unicauca.piedrazul.backend.notifications.domain.policy.RetryPolicy;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.ClaimedSchedule;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.DeliveryOutcome;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.NotificationAttemptRepository;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.NotificationDispatchStore;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.NotificationRepository;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.NotificationScheduleRepository;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.mappers.NotificationAttemptMapper;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.mappers.NotificationMapper;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.mappers.NotificationScheduleMapper;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.persistence.adapter.NotificationAttemptRepositoryAdapter;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.persistence.adapter.NotificationDispatchStoreAdapter;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.persistence.adapter.NotificationRepositoryAdapter;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.persistence.adapter.NotificationScheduleRepositoryAdapter;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.scheduler.ScheduleClaimService;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.template.InMemoryNotificationTemplateProvider;
import co.edu.unicauca.piedrazul.backend.patients.api.PatientSex;
import co.edu.unicauca.piedrazul.backend.patients.api.dto.internal.UpdatePatientCommand;
import co.edu.unicauca.piedrazul.backend.patients.application.PatientService;
import co.edu.unicauca.piedrazul.backend.patients.application.PatientUpdateFinalizer;
import co.edu.unicauca.piedrazul.backend.patients.application.PatientUpdateService;
import co.edu.unicauca.piedrazul.backend.patients.domain.Patient;
import co.edu.unicauca.piedrazul.backend.patients.domain.Sex;
import co.edu.unicauca.piedrazul.backend.patients.infrastructure.persistence.PatientRepository;
import co.edu.unicauca.piedrazul.backend.shared.audit.SecurityContextExtractor;
import co.edu.unicauca.piedrazul.backend.shared.enums.IdentificationType;
import co.edu.unicauca.piedrazul.backend.shared.enums.SpecialtyCode;
import co.edu.unicauca.piedrazul.backend.support.PostgresIntegrationSupport;
import co.edu.unicauca.piedrazul.backend.user.UserAccountProvisioningApi;
import co.edu.unicauca.piedrazul.backend.user.api.dto.internal.PersonSummary;
import co.edu.unicauca.piedrazul.backend.user.application.KeycloakUserService;
import co.edu.unicauca.piedrazul.backend.user.application.PersonExternalServiceImp;
import co.edu.unicauca.piedrazul.backend.verification.VerificationModuleApi;
import co.edu.unicauca.piedrazul.backend.patients.application.PatientLinkFinalizer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static co.edu.unicauca.piedrazul.backend.notifications.application.DispatchTestSupport.outcome;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * El motivo del cambio, de punta a punta: un recordatorio pendiente con el correo original, el
 * correo del paciente corregido por la edición real de pacientes y el despacho leyéndolo por la
 * búsqueda real del módulo de pacientes. Solo se sustituyen las dependencias ajenas a esa
 * propiedad (cuentas, verificación, proveedor de correo). Datos exclusivamente sintéticos.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({
        NotificationDispatchStoreAdapter.class,
        NotificationRepositoryAdapter.class,
        NotificationScheduleRepositoryAdapter.class,
        NotificationAttemptRepositoryAdapter.class,
        NotificationMapper.class,
        NotificationScheduleMapper.class,
        NotificationAttemptMapper.class,
        ScheduleClaimService.class,
        AppointmentMapper.class,
        AppointmentEligibilityService.class,
        AppointmentPatientContactService.class,
        PatientService.class,
        PatientUpdateService.class,
        PatientUpdateFinalizer.class,
        PersonExternalServiceImp.class,
        SecurityContextExtractor.class,
        AppointmentReminderPatientUpdateIT.TestBeans.class
})
// Sin transacción envolvente del test: aquí se comprueban fronteras reales.
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AppointmentReminderPatientUpdateIT extends PostgresIntegrationSupport {

    private static final Instant LONG_AGO = Instant.parse("2000-01-01T00:00:00Z");
    private static final LocalDate ADULT = LocalDate.now().minusYears(30);
    private static final String ORIGINAL = "original@example.test";
    private static final String CORRECTED = "corregido@example.test";

    @TestConfiguration
    static class TestBeans {
        @Bean
        AppointmentRepository appointmentRepository(AppointmentJpaRepository jpaRepository, AppointmentMapper mapper) {
            return new AppointmentRepositoryImpl(jpaRepository, mapper);
        }
    }

    // Sin participación en la propiedad bajo prueba: cuentas de acceso (el servicio de Keycloak es también el UserModuleApi), verificación y vínculos.
    @MockitoBean
    private KeycloakUserService keycloakUserService;
    @MockitoBean
    private UserAccountProvisioningApi userAccountProvisioningApi;
    @MockitoBean
    private VerificationModuleApi verificationModuleApi;
    @MockitoBean
    private PatientLinkFinalizer patientLinkFinalizer;

    @Autowired
    private PatientUpdateService patientUpdateService;
    @Autowired
    private PersonExternalServiceImp personExternalService;
    @Autowired
    private co.edu.unicauca.piedrazul.backend.appointment.eligibility.AppointmentEligibility eligibility;
    @Autowired
    private co.edu.unicauca.piedrazul.backend.appointment.eligibility.AppointmentPatientContact patientContact;
    @Autowired
    private AppointmentRepository appointmentRepository;
    @Autowired
    private PatientRepository patientRepository;
    @Autowired
    private DoctorRepository doctorRepository;
    @Autowired
    private NotificationDispatchStore store;
    @Autowired
    private NotificationRepository notificationRepository;
    @Autowired
    private NotificationScheduleRepository scheduleRepository;
    @Autowired
    private NotificationAttemptRepository attemptRepository;
    @Autowired
    private ScheduleClaimService claimService;
    @Autowired
    private PlatformTransactionManager transactionManager;
    @Autowired
    private JdbcTemplate jdbc;

    private PersonSummary patient;
    private Appointment appointment;
    private String document;

    @BeforeEach
    void seed() {
        // La base se comparte entre clases: nada activo de otras pruebas entra en el reclamo.
        jdbc.update("UPDATE piedrazul.notification_attempts SET status = 'CANCELLED' WHERE status = 'PROCESSING'");
        jdbc.update("""
                UPDATE piedrazul.notification_schedule SET status = 'CANCELLED', cancelled_at = now()
                WHERE status IN ('PENDING', 'PROCESSING')""");

        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        document = "4" + String.valueOf(System.nanoTime()).substring(0, 9);

        patient = tx.execute(status -> {
            PersonSummary created = personExternalService.createPerson(
                    IdentificationType.CEDULA, document, "Ana", "Ruiz", "3001234567", ORIGINAL, null);
            patientRepository.save(new Patient(created.id(), Sex.FEMENINO, ADULT, null));
            return created;
        });

        UUID doctor = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO piedrazul.person (id, identification_type, identification, first_name, last_name, phone, email)
                VALUES (?, 'CEDULA', ?, 'Sintético', 'Prueba', '+570000000000', 'medico@example.test')""",
                doctor, "doc-" + doctor);
        doctorRepository.save(new Doctor(doctor, LocalDate.now(), LocalDate.now().plusYears(1), 4, true, 30));

        appointment = appointmentRepository.save(Appointment.reconstruct(null, doctor, patient.id(),
                SpecialtyCode.FISIOTERAPIA, AppointmentState.AGENDADA, LocalDate.now().plusDays(30),
                AppointmentTime.withoutBusinessHoursRestriction(LocalTime.of(8, 0)), SchedulingOrigin.MANUAL));
    }

    @Test
    void aReminderQueuedWithTheOriginalAddressIsDeliveredToTheOneCorrectedByThePatientUpdate() {
        Notification reminder = seedReminderWithOriginalAddress();
        assertThat(recordedEmail(reminder)).isEqualTo(ORIGINAL);

        // La edición real del paciente (la misma que usa la aplicación) corrige el correo y confirma.
        patientUpdateService.updatePatient(patient.id(), new UpdatePatientCommand(
                IdentificationType.CEDULA, document, "Ana", "Ruiz", "3001234567", CORRECTED,
                PatientSex.FEMENINO, ADULT, null));
        assertThat(jdbc.queryForObject("SELECT email FROM piedrazul.person WHERE id = ?",
                String.class, patient.id())).isEqualTo(CORRECTED);

        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        dispatcher(email).dispatch(claim());

        assertThat(email.addresses).containsExactly(CORRECTED);
        assertThat(recordedEmail(reminder)).isEqualTo(CORRECTED);
        assertThat(jdbc.queryForObject("SELECT status FROM piedrazul.notification WHERE id = ?",
                String.class, reminder.getId())).isEqualTo("ACCEPTED");
        assertThat(jdbc.queryForObject("SELECT status FROM piedrazul.notification_schedule WHERE notification_id = ?",
                String.class, reminder.getId())).isEqualTo("SENT");
        assertThat(jdbc.queryForList("SELECT status FROM piedrazul.notification_attempts WHERE notification_id = ?",
                String.class, reminder.getId())).containsExactly("ACCEPTED");
    }

    private Notification seedReminderWithOriginalAddress() {
        Instant now = Instant.now();
        Notification notification = Notification.create(
                NotificationType.APPOINTMENT_REMINDER_2_DAYS,
                new AggregateReference(AggregateType.APPOINTMENT, appointment.getIdAppointment()),
                new RecipientSnapshot(patient.id(), "Ana Ruiz", "+570000000000", ORIGINAL,
                        Locale.forLanguageTag("es-CO"), null),
                new ChannelPreference(List.of(NotificationChannel.EMAIL)),
                Map.of("patientName", "Ana Ruiz", "doctorName", "Dra. Sintética",
                        "date", "2026-01-10", "time", "08:00"),
                now
        );
        notificationRepository.save(notification);
        scheduleRepository.save(NotificationSchedule.create(notification.getId(), LONG_AGO, now));
        return notification;
    }

    private ClaimedSchedule claim() {
        List<ClaimedSchedule> claimed = claimService.claimDueSchedules(Instant.now(), 1);
        assertThat(claimed).singleElement();
        return claimed.get(0);
    }

    private String recordedEmail(Notification notification) {
        return jdbc.queryForObject("SELECT recipient_email FROM piedrazul.notification WHERE id = ?",
                String.class, notification.getId());
    }

    private NotificationDispatcherService dispatcher(StubProvider provider) {
        return new NotificationDispatcherService(
                store,
                new ProviderRegistry(List.of(provider)),
                new TemplateRenderer(new InMemoryNotificationTemplateProvider()),
                new RetryPolicy(),
                new ChannelFallbackPolicy(),
                new RecipientEmailPolicy(DispatchTestSupport.VALIDATOR),
                eligibility,
                patientContact,
                false,
                Clock.systemUTC()
        );
    }
}
