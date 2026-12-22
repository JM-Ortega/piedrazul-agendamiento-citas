package co.edu.unicauca.piedrazul.backend.medicalCheckup.api;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.AppointmentState;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DocumentType;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.Gender;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.SchedulingOrigin;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.DoctorConfigConsultPort;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.PatientConsultPort;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.input.AppointmentRequest;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence.AppointmentJpaRepository;
import co.edu.unicauca.piedrazul.backend.doctors.config.DoctorDataInitializer;
import co.edu.unicauca.piedrazul.backend.doctors.domain.Doctor;
import co.edu.unicauca.piedrazul.backend.doctors.infrastructure.persistence.DoctorRepository;
import co.edu.unicauca.piedrazul.backend.medicalCheckup.domain.MedicalCheckup;
import co.edu.unicauca.piedrazul.backend.medicalCheckup.infrastructure.persistence.MedicalCheckupRepository;
import co.edu.unicauca.piedrazul.backend.patients.infrastructure.persistence.PatientDataInitializer;
import co.edu.unicauca.piedrazul.backend.shared.enums.IdentificationType;
import co.edu.unicauca.piedrazul.backend.shared.enums.SpecialtyCode;
import co.edu.unicauca.piedrazul.backend.support.PostgresIntegrationSupport;
import co.edu.unicauca.piedrazul.backend.user.PersonExternalService;
import co.edu.unicauca.piedrazul.backend.user.api.dto.internal.PersonSummary;
import co.edu.unicauca.piedrazul.backend.user.application.KeycloakUserService;
import co.edu.unicauca.piedrazul.backend.verification.application.VerificationCodeSender;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * La observación de una atención (atención programada, sin cita y edición de un control) debe
 * cumplir el contrato de {@code clinical_history.description} (VARCHAR(700)) <b>sobre el valor
 * que realmente se persiste</b>, es decir, el ya saneado. Una observación que lo supera se
 * rechaza con 400 {@code VALIDATION_ERROR} <i>antes</i> de tocar la persistencia: sin cambio de
 * estado de la cita, sin cita nueva, sin paciente nuevo y sin control creado ni modificado.
 *
 * <p>HTTP + seguridad + PostgreSQL reales (Flyway). Solo datos sintéticos.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(AttendanceObservationLengthIT.TestSecurityBeans.class)
class AttendanceObservationLengthIT extends PostgresIntegrationSupport {

    private static final int LIMIT = 700;
    private static final String LINK = "<a href=\"http://x.co\">ver</a>"; // 29 → 44 al sanear

    @TestConfiguration
    static class TestSecurityBeans {
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                throw new UnsupportedOperationException("No se decodifica JWT real en este test");
            };
        }
    }

    @MockitoBean
    private DoctorConfigConsultPort doctorConfigConsultPort;
    @MockitoBean
    private PatientConsultPort patientConsultPort;
    @MockitoBean
    private KeycloakUserService keycloakUserService;
    @MockitoBean
    private VerificationCodeSender verificationCodeSender;
    @MockitoBean
    private DoctorDataInitializer doctorDataInitializer;
    @MockitoBean
    private PatientDataInitializer patientDataInitializer;

    @Autowired
    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    @Autowired
    private AppointmentJpaRepository appointmentJpaRepository;
    @Autowired
    private MedicalCheckupRepository medicalCheckupRepository;
    @Autowired
    private PersonExternalService personExternalService;
    @Autowired
    private DoctorRepository doctorRepository;
    @Autowired
    private JdbcTemplate jdbc;

    private final AtomicLong documentSequence = new AtomicLong(System.nanoTime());

    // ---- fixtures ----

    private String uniqueDocument() {
        return String.valueOf(1_000_000_000L + (Math.abs(documentSequence.incrementAndGet()) % 900_000_000L));
    }

    private UUID newDoctor() {
        PersonSummary person = personExternalService.createPerson(
                IdentificationType.CEDULA, uniqueDocument(), "Doc", "Tor", "3000000001", null, null);
        doctorRepository.save(new Doctor(person.id(), LocalDate.now(), LocalDate.now().plusYears(1), 4, true, 30));
        return person.id();
    }

    private JwtRequestPostProcessor doctorJwt(UUID subject) {
        return jwt()
                .jwt(builder -> builder
                        .subject(subject.toString())
                        .claim("realm_access", Map.of("roles", List.of("DOCTOR"))))
                .authorities(new SimpleGrantedAuthority("ROLE_DOCTOR"));
    }

    private JwtRequestPostProcessor schedulerJwt() {
        return jwt()
                .jwt(builder -> builder
                        .subject(UUID.randomUUID().toString())
                        .claim("realm_access", Map.of("roles", List.of("SCHEDULER"))))
                .authorities(new SimpleGrantedAuthority("ROLE_SCHEDULER"));
    }

    /** Un médico autenticado y una cita AGENDADA suya. */
    private record Scheduled(UUID doctorUser, UUID doctorId, UUID appointmentId) {}

    private Scheduled newScheduledAppointment() throws Exception {
        UUID doctorUser = UUID.randomUUID();
        UUID doctorId = newDoctor();
        when(doctorConfigConsultPort.getIntervalMinutesByDoctor(doctorId)).thenReturn(30);
        when(doctorConfigConsultPort.getDoctorName(doctorId)).thenReturn("Dra. Prueba");
        when(doctorConfigConsultPort.findByUserId(doctorUser)).thenReturn(Optional.of(doctorId));

        AppointmentRequest request = new AppointmentRequest();
        request.setDoctorId(doctorId);
        request.setSpecialty(SpecialtyCode.FISIOTERAPIA);
        request.setDate(LocalDate.now().plusDays(1));
        request.setStartTime(LocalTime.of(9, 0));
        request.setSchedulingOrigin(SchedulingOrigin.MANUAL);
        request.setDocumentType(DocumentType.CEDULA);
        request.setDocumentNumber(uniqueDocument());
        request.setFirstName("Ana");
        request.setLastName("Ruiz");
        request.setPhone("3001234567");
        request.setGender(Gender.FEMENINO);
        request.setBirthDate(LocalDate.of(1990, 6, 15));

        mockMvc.perform(post("/api/appointments")
                        .with(schedulerJwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated());

        UUID appointmentId = appointmentJpaRepository
                .findByIdDoctorAndDate(doctorId, request.getDate()).getFirst().getIdAppointment();
        return new Scheduled(doctorUser, doctorId, appointmentId);
    }

    private ResultActions markAttended(Scheduled s, String jsonBody) throws Exception {
        var req = put("/api/appointments/{id}/mark-as-attended", s.appointmentId())
                .with(doctorJwt(s.doctorUser()));
        if (jsonBody != null) {
            req = req.contentType(MediaType.APPLICATION_JSON).content(jsonBody);
        }
        return mockMvc.perform(req);
    }

    private ResultActions updateCheckup(UUID doctorUser, UUID checkupId, String jsonBody) throws Exception {
        return mockMvc.perform(post("/api/medical-check-up/updateCheckup/{id}", checkupId)
                .with(doctorJwt(doctorUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody));
    }

    private ResultActions registerUnscheduled(UUID doctorUser, String document, Object description) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("documentType", "CEDULA");
        body.put("documentNumber", document);
        body.put("firstName", "Luis");
        body.put("lastName", "Perez");
        body.put("phone", "3001234567");
        body.put("gender", "MASCULINO");
        body.put("birthDate", "1985-03-02");
        body.put("specialty", "FISIOTERAPIA");
        body.put("medicalCheckup", description);
        return mockMvc.perform(post("/api/appointments/unscheduled")
                .with(doctorJwt(doctorUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private String json(String description) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("description", description);
        return objectMapper.writeValueAsString(body);
    }

    private static String repeat(String unit, int times) {
        return unit.repeat(times);
    }

    /** Texto con enlaces cuya longitud cruda es ≤ 700 pero cuyo valor saneado supera 700. */
    private static String inflatingText() {
        String text = repeat(LINK, 23); // 23 × 29 = 667 crudos → 23 × 44 = 1012 saneados
        assertThat(text.length()).isLessThanOrEqualTo(LIMIT);
        return text;
    }

    private int checkupCount() {
        return jdbc.queryForObject("select count(*) from piedrazul.clinical_history", Integer.class);
    }

    private long defaultDescriptionCount() {
        return medicalCheckupRepository.findAll().stream()
                .filter(c -> c.getDescription().equals(MedicalCheckup.DEFAULT_DESCRIPTION)).count();
    }

    private int appointmentCount() {
        return jdbc.queryForObject("select count(*) from piedrazul.appointment", Integer.class);
    }

    private int personCount(String document) {
        return jdbc.queryForObject("select count(*) from piedrazul.person where identification = ?",
                Integer.class, document);
    }

    private AppointmentState stateOf(UUID appointmentId) {
        return appointmentJpaRepository.findById(appointmentId).orElseThrow().getAppointmentState();
    }

    private void assertValidationRejection(ResultActions result) throws Exception {
        result.andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("700")));
    }

    // ================= atención programada =================

    @Test
    void scheduledAttendanceAcceptsADescriptionOfExactlyTheLimit() throws Exception {
        Scheduled s = newScheduledAppointment();
        String text = repeat("a", LIMIT);

        markAttended(s, json(text)).andExpect(status().isOk());

        assertThat(stateOf(s.appointmentId())).isEqualTo(AppointmentState.ATENDIDA);
        assertThat(medicalCheckupRepository.findAll())
                .filteredOn(c -> c.getIdAppointment().equals(s.appointmentId()))
                .singleElement().extracting(MedicalCheckup::getDescription).isEqualTo(text);
    }

    @Test
    void scheduledAttendanceAcceptsOrdinaryTextWithSpecialCharactersAtTheLimit() throws Exception {
        Scheduled s = newScheduledAppointment();
        String unit = "Dolor > 5 & < 7 \"ok\" 'x' ñ á ";
        String text = (unit.repeat(LIMIT / unit.length() + 1)).substring(0, LIMIT);

        markAttended(s, json(text)).andExpect(status().isOk());

        assertThat(medicalCheckupRepository.findAll())
                .filteredOn(c -> c.getIdAppointment().equals(s.appointmentId()))
                .singleElement().extracting(MedicalCheckup::getDescription).isEqualTo(text);
    }

    @Test
    void scheduledAttendanceRejectsARawDescriptionOverTheLimitWithoutAnyEffect() throws Exception {
        Scheduled s = newScheduledAppointment();
        int checkups = checkupCount();

        assertValidationRejection(markAttended(s, json(repeat("a", LIMIT + 1))));

        assertThat(stateOf(s.appointmentId())).isEqualTo(AppointmentState.AGENDADA);
        assertThat(checkupCount()).isEqualTo(checkups);
        // la cita sigue siendo atendible: un guardado corregido funciona
        markAttended(s, json("corregido")).andExpect(status().isOk());
        assertThat(stateOf(s.appointmentId())).isEqualTo(AppointmentState.ATENDIDA);
    }

    @Test
    void scheduledAttendanceRejectsADescriptionThatOnlyExceedsTheLimitAfterSanitizing() throws Exception {
        Scheduled s = newScheduledAppointment();
        int checkups = checkupCount();

        assertValidationRejection(markAttended(s, json(inflatingText())));

        assertThat(stateOf(s.appointmentId())).isEqualTo(AppointmentState.AGENDADA);
        assertThat(checkupCount()).isEqualTo(checkups);
    }

    @Test
    void scheduledAttendanceKeepsBlankNullAndAbsentBodySemantics() throws Exception {
        for (String body : new String[]{json("   "), json(null), json(""), null}) {
            Scheduled s = newScheduledAppointment();
            markAttended(s, body).andExpect(status().isOk());
            assertThat(medicalCheckupRepository.findAll())
                    .filteredOn(c -> c.getIdAppointment().equals(s.appointmentId()))
                    .singleElement().extracting(MedicalCheckup::getDescription)
                    .isEqualTo(MedicalCheckup.DEFAULT_DESCRIPTION);
        }
    }

    // ================= atención sin cita =================

    @Test
    void unscheduledAttendanceAcceptsADescriptionOfExactlyTheLimit() throws Exception {
        Scheduled s = newScheduledAppointment();
        String document = uniqueDocument();
        String text = repeat("b", LIMIT);

        registerUnscheduled(s.doctorUser(), document, text).andExpect(status().isCreated());

        assertThat(personCount(document)).isEqualTo(1);
        assertThat(medicalCheckupRepository.findAll())
                .filteredOn(c -> c.getDescription().equals(text)).hasSize(1);
    }

    @Test
    void unscheduledAttendanceRejectsOverLimitRawAndSanitizedExpansionWithoutPartialRecords() throws Exception {
        Scheduled s = newScheduledAppointment();
        for (String text : new String[]{repeat("b", LIMIT + 1), inflatingText()}) {
            String document = uniqueDocument();
            int appointments = appointmentCount();
            int checkups = checkupCount();

            assertValidationRejection(registerUnscheduled(s.doctorUser(), document, text));

            assertThat(appointmentCount()).isEqualTo(appointments);
            assertThat(checkupCount()).isEqualTo(checkups);
            assertThat(personCount(document)).isZero();
        }
    }

    @Test
    void unscheduledAttendanceKeepsBlankAndNullSemantics() throws Exception {
        Scheduled s = newScheduledAppointment();
        long defaults = defaultDescriptionCount();
        for (Object description : new Object[]{"   ", null, ""}) {
            int checkups = checkupCount();
            registerUnscheduled(s.doctorUser(), uniqueDocument(), description).andExpect(status().isCreated());
            assertThat(checkupCount()).isEqualTo(checkups + 1);
        }
        assertThat(defaultDescriptionCount()).isEqualTo(defaults + 3);
    }

    // ================= edición de un control =================

    private UUID attendedWith(Scheduled s, String description) throws Exception {
        markAttended(s, json(description)).andExpect(status().isOk());
        return medicalCheckupRepository.findAll().stream()
                .filter(c -> c.getIdAppointment().equals(s.appointmentId()))
                .findFirst().orElseThrow().getId();
    }

    @Test
    void editAcceptsADescriptionOfExactlyTheLimitAndKeepsBlankSemantics() throws Exception {
        Scheduled s = newScheduledAppointment();
        UUID checkupId = attendedWith(s, "inicial");
        String text = repeat("c", LIMIT);

        updateCheckup(s.doctorUser(), checkupId, json(text)).andExpect(status().isOk());
        assertThat(medicalCheckupRepository.findById(checkupId).orElseThrow().getDescription()).isEqualTo(text);

        updateCheckup(s.doctorUser(), checkupId, json("  ")).andExpect(status().isOk());
        assertThat(medicalCheckupRepository.findById(checkupId).orElseThrow().getDescription())
                .isEqualTo(MedicalCheckup.DEFAULT_DESCRIPTION);
    }

    @Test
    void editRejectsOverLimitRawAndSanitizedExpansionAndPreservesThePreviousObservation() throws Exception {
        Scheduled s = newScheduledAppointment();
        UUID checkupId = attendedWith(s, "observación original");

        for (String text : new String[]{repeat("c", LIMIT + 1), inflatingText()}) {
            assertValidationRejection(updateCheckup(s.doctorUser(), checkupId, json(text)));
            assertThat(medicalCheckupRepository.findById(checkupId).orElseThrow().getDescription())
                    .isEqualTo("observación original");
        }
    }
}
