package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api;

import co.edu.unicauca.piedrazul.backend.appointment.application.AppointmentSchedulingService;
import co.edu.unicauca.piedrazul.backend.appointment.application.scheduling.AutonomousPatientResolutionStrategy;
import co.edu.unicauca.piedrazul.backend.appointment.application.scheduling.ManualPatientResolutionStrategy;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.DailyAppointmentSummary;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.input.*;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.DoctorConfigConsultPort;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.PatientConsultPort;
import co.edu.unicauca.piedrazul.backend.appointment.exception.AppointmentExceptionHandler;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.mappers.CitaDtoMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code GET /api/appointments/doctor-daily-summary}: el doctor sale siempre del token (se ignora
 * cualquier idDoctor de la query) y la fecha llega tal cual del query string.
 */
class AppointmentControllerDailySummaryWebMvcTest {

    private static final UUID DOCTOR_USER_ID = UUID.fromString("22222222-0000-0000-0000-000000000002");
    private static final UUID OWN_DOCTOR_ID = UUID.fromString("33333333-0000-0000-0000-000000000003");
    private static final UUID OTHER_DOCTOR_ID = UUID.fromString("44444444-0000-0000-0000-000000000004");
    private static final LocalDate DATE = LocalDate.of(2043, 9, 15);

    private GetDoctorDailySummaryUseCase getDoctorDailySummaryUseCase;
    private DoctorConfigConsultPort doctorConfigConsultPort;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        getDoctorDailySummaryUseCase = mock(GetDoctorDailySummaryUseCase.class);
        doctorConfigConsultPort = mock(DoctorConfigConsultPort.class);

        AppointmentController controller = new AppointmentController(
                mock(ListAppointmentsUseCase.class),
                mock(CitaDtoMapper.class),
                mock(IsNewPatientUseCase.class),
                mock(UpdateAppointmentStatusUseCase.class),
                mock(CancelAppointmentUseCase.class),
                mock(GetAppointmentStatesUseCase.class),
                mock(UpdateAutonomousSchedulingUseCase.class),
                mock(GetAutonomousSchedulingContidionUseCase.class),
                mock(RegisterUnscheduledAttentionUseCase.class),
                mock(GetDoctorDailyAgendaUseCase.class),
                mock(CountScheduledAppointmentsUseCase.class),
                mock(CheckExistenceByDocAndStateUseCase.class),
                mock(AppointmentSchedulingService.class),
                mock(ManualPatientResolutionStrategy.class),
                mock(AutonomousPatientResolutionStrategy.class),
                mock(PatientConsultPort.class),
                doctorConfigConsultPort,
                mock(RescheduleAppointmentUseCase.class),
                getDoctorDailySummaryUseCase);

        Jwt jwt = Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject(DOCTOR_USER_ID.toString())
                .build();

        // Standalone no instala Spring Security: se resuelve @AuthenticationPrincipal Jwt a mano.
        HandlerMethodArgumentResolver jwtResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                        && Jwt.class.equals(parameter.getParameterType());
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                    NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                return jwt;
            }
        };
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomArgumentResolvers(jwtResolver)
                .setControllerAdvice(new AppointmentExceptionHandler())
                .build();
    }

    @Test
    void returnsTheSummaryOfTheTokenDoctorForTheRequestedDate() throws Exception {
        when(doctorConfigConsultPort.findByUserId(DOCTOR_USER_ID)).thenReturn(Optional.of(OWN_DOCTOR_ID));
        when(getDoctorDailySummaryUseCase.execute(OWN_DOCTOR_ID, DATE))
                .thenReturn(new DailyAppointmentSummary(DATE, 3, 5, 10));

        mockMvc.perform(get("/api/appointments/doctor-daily-summary").param("date", "2043-09-15"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2043-09-15"))
                .andExpect(jsonPath("$.attended").value(3))
                .andExpect(jsonPath("$.pending").value(5))
                .andExpect(jsonPath("$.total").value(10));
    }

    @Test
    void anIdDoctorInTheQueryIsIgnored() throws Exception {
        when(doctorConfigConsultPort.findByUserId(DOCTOR_USER_ID)).thenReturn(Optional.of(OWN_DOCTOR_ID));
        when(getDoctorDailySummaryUseCase.execute(any(), any()))
                .thenReturn(new DailyAppointmentSummary(DATE, 0, 0, 0));

        mockMvc.perform(get("/api/appointments/doctor-daily-summary")
                        .param("date", "2043-09-15").param("idDoctor", OTHER_DOCTOR_ID.toString()))
                .andExpect(status().isOk());

        verify(getDoctorDailySummaryUseCase).execute(OWN_DOCTOR_ID, DATE);
    }

    @Test
    void aTokenWithoutDoctorConfigurationIsABadRequest() throws Exception {
        when(doctorConfigConsultPort.findByUserId(DOCTOR_USER_ID)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/appointments/doctor-daily-summary").param("date", "2043-09-15"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("DOCTOR_BAD_CONFIG"));

        verifyNoInteractions(getDoctorDailySummaryUseCase);
    }

    @Test
    void aMissingDateIsABadRequest() throws Exception {
        mockMvc.perform(get("/api/appointments/doctor-daily-summary"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MISSING_PARAMETER"))
                .andExpect(jsonPath("$.detail").value("El parámetro 'date' es obligatorio"));

        verifyNoInteractions(getDoctorDailySummaryUseCase);
    }

    @Test
    void aMalformedDateIsABadRequestThatDoesNotEchoTheValue() throws Exception {
        mockMvc.perform(get("/api/appointments/doctor-daily-summary").param("date", "15-09-2043"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("INVALID_PARAMETER"))
                .andExpect(jsonPath("$.detail").value("El parámetro 'date' tiene un formato inválido"));

        verifyNoInteractions(getDoctorDailySummaryUseCase);
    }

    @Test
    void aMalformedPathIdInAnotherAppointmentEndpointIsAlsoABadRequest() throws Exception {
        mockMvc.perform(get("/api/appointments/not-a-uuid/is-new-patient"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("INVALID_PARAMETER"));
    }
}
