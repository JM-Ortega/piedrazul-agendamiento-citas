package co.edu.unicauca.piedrazul.backend.appointment.exception;

import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.api.dto.input.AppointmentRequest;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.ProblemDetail;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.beanvalidation.SpringValidatorAdapter;
import org.springframework.web.bind.MethodArgumentNotValidException;

import java.lang.reflect.Method;

import static org.assertj.core.api.Assertions.assertThat;

class AppointmentValidationMessageTest {

    @Test
    void aOneLetterNameIsExplainedWithoutTechnicalDetails() throws NoSuchMethodException {
        AppointmentRequest request = new AppointmentRequest();
        request.setFirstName("M");

        BeanPropertyBindingResult result = new BeanPropertyBindingResult(request, "request");
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            new SpringValidatorAdapter(factory.getValidator()).validate(request, result);
        }
        // Solo interesa el nombre: los demás obligatorios van vacíos a propósito.
        BeanPropertyBindingResult nameErrors = new BeanPropertyBindingResult(request, "request");
        result.getFieldErrors("firstName").forEach(nameErrors::addError);

        Method method = Object.class.getMethod("equals", Object.class);
        ProblemDetail problem = new AppointmentExceptionHandler().handleValidation(
                new MethodArgumentNotValidException(new MethodParameter(method, 0), nameErrors),
                new MockHttpServletRequest("POST", "/api/appointments"));

        assertThat(problem.getDetail()).isEqualTo(
                "El nombre debe tener entre 2 y 60 caracteres y solo puede contener letras, espacios, apóstrofes o guiones");
    }
}
