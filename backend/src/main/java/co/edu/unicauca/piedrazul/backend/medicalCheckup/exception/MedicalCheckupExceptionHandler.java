package co.edu.unicauca.piedrazul.backend.medicalCheckup.exception;

import co.edu.unicauca.piedrazul.backend.medicalCheckup.api.MedicalCheckupController;
import co.edu.unicauca.piedrazul.backend.shared.BaseExceptionHandler;
import co.edu.unicauca.piedrazul.backend.shared.BusinessException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authorization.AuthorizationDeniedException;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;

import java.util.Objects;
import java.util.stream.Collectors;

@RestControllerAdvice(basePackageClasses = MedicalCheckupController.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
@Slf4j
public class MedicalCheckupExceptionHandler extends BaseExceptionHandler {

    /**
     * Este controlador valida también parámetros de método ({@code @PathVariable @NotNull}), por lo que
     * Spring reporta el cuerpo inválido como {@link HandlerMethodValidationException} y no como
     * {@code MethodArgumentNotValidException}. Mismo contrato 400 {@code VALIDATION_ERROR} del resto.
     */
    @ExceptionHandler(HandlerMethodValidationException.class)
    public ProblemDetail handleValidation(HandlerMethodValidationException ex, HttpServletRequest request) {
        log.warn("Error de validación en el módulo clinicalHistory");

        String detail = ex.getAllErrors().stream()
                .map(MessageSourceResolvable::getDefaultMessage)
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.joining("; "));
        if (detail.isBlank()) {
            detail = "La solicitud contiene errores de validación";
        }

        return buildProblem(HttpStatus.BAD_REQUEST, "Error de validación", detail,
                "clinicalHistory", "VALIDATION_ERROR", request);
    }

    @ExceptionHandler(RuntimeException.class)
    public ProblemDetail handleBusiness(RuntimeException ex, HttpServletRequest request) {

        if (ex instanceof AuthorizationDeniedException e) throw e;
        if (ex instanceof AccessDeniedException e) throw e;

        if (!(ex instanceof BusinessException be)) {
            return buildUnexpectedProblem(log, ex, "clinicalHistory", request);
        }

        log.warn("Error de negocio en el módulo clinicalHistory [{}]: {}",
                ex.getClass().getSimpleName(), ex.getMessage());

        return buildProblem(be.getStatus(), spanishTitle(be.getStatus()), ex.getMessage(),
                be.getModule(), be.getErrorCode(), request);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {

        log.warn("Mal envío de datos en el módulo clinicalHistory [{}]: {}",
                ex.getClass().getSimpleName(), ex.getMessage());

        return buildProblem(HttpStatus.BAD_REQUEST, "Solicitud inválida", ex.getMessage(),
                "clinicalHistory", "INVALID_ARGUMENT", request);
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleUnexpected(Exception ex, HttpServletRequest request) {

        if (ex instanceof AuthorizationDeniedException e) throw e;
        if (ex instanceof AccessDeniedException e) throw e;

        logUnexpected(log, "Excepción no controlada en el módulo clinicalHistory", ex, request);

        return buildProblem(HttpStatus.INTERNAL_SERVER_ERROR, "Error interno del servidor",
                "Ocurrió un error inesperado en el servidor.", "clinicalHistory",
                "INTERNAL_SERVER_ERROR", request);
    }
}