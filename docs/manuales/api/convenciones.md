# Convenciones de la API

Referencia de las reglas comunes a todas las operaciones: formato de los datos, fechas y horas,
paginación, formato de error y códigos HTTP. La referencia de cada módulo solo documenta lo que se
aparta de estas convenciones.

## Formato de los datos

| Aspecto | Convención |
| --- | --- |
| Formato | JSON con codificación UTF-8, salvo las exportaciones (ver [exportacion.md](exportacion.md)) |
| Cabecera de la petición | `Content-Type: application/json` en toda petición con cuerpo |
| Nombres de campo | `camelCase`, tal como se declaran en los DTO de Java. No hay estrategia de nombres configurada |
| Identificadores | UUID como cadena (`"3f6c2a9e-8b1d-4c7e-9a52-1d0e7b4f6a21"`), salvo donde la referencia indique otra cosa (por ejemplo, número de documento en la ruta) |
| Enumeraciones | Cadena con el nombre exacto de la constante, en mayúsculas (`"AGENDADA"`) |
| Campos nulos | Se serializan como `null`: no hay configuración que los omita |
| Respuesta sin contenido | `204 No Content`, sin cuerpo |

El backend no configura Jackson (no hay propiedades `spring.jackson.*`, ni `@JsonFormat` en los DTO):
usa los valores por defecto de Spring Boot 4.0.10 con Jackson 3.

### Transformaciones de la entrada

Algunos campos de los cuerpos JSON se transforman al deserializarlos, antes de validarlos. Cada
referencia indica qué campos las llevan.

| Anotación | Efecto | Implementación |
| --- | --- | --- |
| `@Sanitize` | Elimina el HTML que no admite `Safelist.basic()` de Jsoup; el resto del texto (`&`, `<`) queda tal como se escribió | `jackson/sanitization/Sanitizer.java` |
| `@NormalizeName` | Recorta, colapsa los espacios internos y pone en mayúscula la inicial de cada palabra (`"  maría   PÉREZ "` → `"María Pérez"`) | `jackson/normalization/NameNormalizer.java` |
| `@ValidDocument` | Validación de clase sobre el par número/tipo de documento: si viene uno, exige el otro, y aplica el patrón del tipo (tabla siguiente) | `jackson/validation/ValidDocumentValidator.java` |

| Tipo de documento | Patrón del número |
| --- | --- |
| `CEDULA` | 6 a 10 dígitos |
| `CEDULA_EXTRANJERIA` | 6 a 10 dígitos |
| `TARJETA_IDENTIDAD` | 10 a 11 dígitos |
| `REGISTRO_NACIMIENTO` | 8 a 20 dígitos |
| `PASAPORTE` | 6 a 9 caracteres alfanuméricos |

### Enumeraciones comunes

| Enum | Valores | Dónde aparece |
| --- | --- | --- |
| `AppointmentState` | `AGENDADA`, `ATENDIDA`, `CANCELADA`, `NO_ASISTIO`, `REPROGRAMADA` | Citas, reportes |
| `SchedulingOrigin` | `MANUAL`, `AUTONOMO`, `SIN_CITA` | Citas |
| `IdentificationType` / `DocumentType` | `CEDULA`, `TARJETA_IDENTIDAD`, `REGISTRO_NACIMIENTO`, `PASAPORTE`, `CEDULA_EXTRANJERIA` | Pacientes, usuarios, citas |
| `PatientSex` / `Gender` | `MASCULINO`, `FEMENINO`, `OTRO` | Pacientes, citas |
| `SpecialtyCode` | `FISIOTERAPIA`, `TERAPIA_NEURAL`, `QUIROPRAXIA` | Doctores, citas, estadísticas |
| `Workday` | `LUNES`, `MARTES`, `MIERCOLES`, `JUEVES`, `VIERNES` | Horarios |
| `TimeOffStatus` | `PROGRAMADO`, `EN_CURSO`, `FINALIZADO` | Descansos |
| `AuditOutcome` | `EXITOSO`, `FALLIDO`, `DENEGADO` | Auditoría |
| `ExportFormat` | `CSV`, `EXCEL`, `PDF` | Reportes |
| `WorkloadLevel` | `NORMAL`, `ALTA`, `SOBRECARGA`, `SIN_CITAS` | Estadísticas |

Las enumeraciones propias de un solo módulo (por ejemplo `AuditAction` o las columnas de los
reportes) se documentan en su referencia.

## Fechas y horas

| Tipo Java | Formato JSON | Ejemplo |
| --- | --- | --- |
| `LocalDate` | `yyyy-MM-dd` | `"2026-12-03"` |
| `LocalTime` (salida) | `HH:mm:ss` | `"08:30:00"` |
| `LocalTime` (entrada) | `HH:mm` o `HH:mm:ss` | `"08:30"` |
| `Instant` | ISO-8601 en UTC, con sufijo `Z` | `"2026-11-30T14:05:12.481Z"` |

La salida `HH:mm:ss` de las horas la fija la prueba `DoctorControllerWebMvcTest` (`"08:00:00"`).

**Parámetros de consulta.** Envíe las fechas siempre como `yyyy-MM-dd`. Algunas rutas lo declaran
explícitamente con `@DateTimeFormat(iso = DATE)`; otras (`date` y `dateTo` de `GET /api/appointments`,
`date` de `GET /api/doctor/{doctorId}/available-slots` y de `GET /api/reports/scheduler/availability`)
dependen de la conversión por defecto de Spring, que también admite ISO. Es el formato que envía
el frontend.

**Horario de atención.** Las horas de cita deben estar entre `06:00` y `13:00`, ambas incluidas
(`appointment/domain/model/AppointmentTime.java`).

### Zona horaria

| Elemento | Zona | Fuente |
| --- | --- | --- |
| Fechas y horas de negocio (`LocalDate`, `LocalTime`) | Sin zona: se interpretan como hora local de la clínica | DTO |
| "Hoy" y "ahora" en las reglas de negocio (`LocalDate.now()`, `LocalTime.now()`) | Zona por defecto de la JVM | Código de los servicios |
| Rango `from`/`to` de la auditoría y notificaciones | `app.timezone` = `APP_TIMEZONE` (por defecto `America/Bogota`) | `application.yaml` |
| Marcas de tiempo (`Instant`) | UTC | `timestamp` de errores y auditoría |

En el despliegue con Docker Compose, la zona de la JVM se fija con `TZ: ${APP_TIMEZONE}`
(`infra/compose/backend.yml`), de modo que coincide con `America/Bogota`. En desarrollo local la JVM
usa la zona del equipo: si no es la de Colombia, las comparaciones con "hoy" pueden desplazarse un
día.

## Paginación

Las listas paginadas devuelven un `PageResponse` con esta estructura (`shared/pagination/PageResponse.java`
y, para citas, `appointment/infrastructure/api/dto/output/PageResponse.java`, con los mismos campos):

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `content` | array | Elementos de la página |
| `pageNumber` | entero | Página actual, empezando en `0` |
| `pageSize` | entero | Tamaño de página aplicado |
| `totalElements` | entero largo | Total de elementos que cumplen los filtros |
| `totalPages` | entero | Total de páginas |
| `first` | booleano | `true` si es la primera página |
| `last` | booleano | `true` si es la última página |
| `empty` | booleano | `true` si `content` está vacío |

Ejemplo:

```json
{
  "content": [
    { "id": "3f6c2a9e-8b1d-4c7e-9a52-1d0e7b4f6a21", "...": "..." }
  ],
  "pageNumber": 0,
  "pageSize": 5,
  "totalElements": 12,
  "totalPages": 3,
  "first": true,
  "last": false,
  "empty": false
}
```

En citas y auditoría, `first` y `last` se calculan como `pageNumber == 0` y
`pageNumber >= totalPages - 1`. Con un resultado vacío (`totalPages` = `0`), ambos son `true`.

### Parámetros de paginación

Hay tres estilos según la ruta:

| Estilo | Parámetros | Rutas |
| --- | --- | --- |
| `Pageable` de Spring Data | `page` (desde 0), `size`, `sort=campo,asc\|desc` | `GET /api/doctor/detailed`, `GET /api/patients`, `GET /api/user/system-users`, `GET /api/user/system-doctors`, `GET /api/user/patients`, `GET /api/medical-check-up/patient/{idPatient}` |
| Propios con orden | `page`, `size`, `sortBy`, `sortDirection` | `GET /api/appointments` |
| Propios sin orden | `page`, `size` | `GET /api/appointments/doctor-daily-agenda`, `GET /api/audit` |

**Estilo `Pageable`.** Los valores por defecto los fija `@PageableDefault` en cada ruta (por ejemplo,
`size` 10 en `GET /api/patients`). No todas las rutas respetan `sort`: algunas imponen su propio
orden (por ejemplo, `GET /api/patients` siempre ordena por nombre); cada referencia indica los campos
de orden admitidos. No hay configuración `spring.data.web.pageable.*`, así que el tamaño máximo es el
de Spring Data (2000).

**Estilos propios.** Los valores fuera de rango se corrigen en lugar de rechazarse:

| Ruta | `page` | `size` | Orden |
| --- | --- | --- | --- |
| `GET /api/appointments` | Por defecto `0`; un negativo pasa a `0` | Por defecto `5`; se limita a 1–100 | `sortBy`: `date` (por defecto), `appointmentState`, `idDoctor`, `idPatient`; otro valor pasa a `date`. `sortDirection`: `ASC` (por defecto) o `DESC`; cualquier valor distinto de `ASC` ordena descendente |
| `GET /api/appointments/doctor-daily-agenda` | Por defecto `0`; un negativo pasa a `0` | Por defecto `5`; se limita a 1–100 | Fijo |
| `GET /api/audit` | Por defecto `0` | Por defecto `20`; fuera de 1–200 se usa `50` | Fijo: del más reciente al más antiguo |

Ejemplos:

```bash
# Pageable
curl "http://localhost:8080/api/patients?page=1&size=20&search=perez" -H "Authorization: Bearer $TOKEN"

# Propios con orden
curl "http://localhost:8080/api/appointments?page=0&size=10&sortBy=date&sortDirection=DESC" -H "Authorization: Bearer $TOKEN"
```

## Formato de error

Los errores que atiende un manejador del backend se devuelven como `ProblemDetail`
([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)), con `Content-Type: application/problem+json`.
Los construye `shared/BaseExceptionHandler.java`.

| Campo | Tipo | Contenido |
| --- | --- | --- |
| `type` | URI | `https://piedrazul/errors/{module}/{errorCode}`, con `errorCode` en minúsculas y `_` cambiado por `-`. Es un identificador, no una URL navegable |
| `title` | cadena | Título en español según el estado (ver tabla de códigos) o fijado por el manejador |
| `status` | entero | Código HTTP |
| `detail` | cadena | Mensaje para el usuario. En errores de negocio, el mensaje de la excepción; en errores inesperados, un texto genérico |
| `instance` | URI | Ruta de la petición, sin parámetros de consulta |
| `errorCode` | cadena | Código de error estable, para que el cliente decida qué hacer |
| `module` | cadena | Módulo que originó el error |
| `timestamp` | cadena (`Instant`) | Momento del error en UTC |

Ejemplo (el paciente ya tiene una cita a esa hora):

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json
X-Correlation-Id: 0b8e6f2a-4c1d-4e9b-8f3a-7d2c5e1b9a60

{
  "type": "https://piedrazul/errors/appointment/patient-time-conflict",
  "title": "Conflicto",
  "status": 409,
  "detail": "El paciente ya tiene una cita activa para la fecha 2026-12-03 a las 08:30",
  "instance": "/api/appointments",
  "errorCode": "PATIENT_TIME_CONFLICT",
  "module": "appointment",
  "timestamp": "2026-11-30T14:05:12.481Z"
}
```

El cliente debe decidir por `status` y `errorCode`, y mostrar `detail` al usuario: los textos de
`detail` pueden cambiar sin aviso, los `errorCode` no deberían.

Valores de `module`: `appointment`, `clinicalHistory` (controles médicos), `doctors`, `patients`,
`user`, `audit`, `Report`, `statistics`, `verification`, `security` y `global`. Un error puede
llevar el `module` de otro módulo cuando la excepción de negocio se originó allí; por ejemplo, la
vinculación de cuentas de pacientes devuelve errores con `module` `verification`.

### Errores de validación

Cuando el cuerpo no cumple las anotaciones de Bean Validation, la respuesta es `400` con `errorCode`
`VALIDATION_ERROR` y `title` `"Error de validación"`. El `detail` cambia según el módulo:

| Módulos | `detail` |
| --- | --- |
| Citas, pacientes | Solo el primer error, como `campo: mensaje` (por ejemplo `"date: La fecha es obligatoria"`) |
| Doctores, horarios, descansos, usuarios | Todos los mensajes, sin el nombre del campo, separados por `"; "` |
| Controles médicos, reportes | No hay manejador de validación: la respuesta es `500` (ver [casos conocidos](#casos-en-que-el-estado-no-corresponde-al-error)) |

### Otros formatos de error

Hay respuestas de error que no son `ProblemDetail`:

| Caso | Respuesta |
| --- | --- |
| Sin token o con un token inválido | `401` con `Content-Type: application/json` y el cuerpo `{"error":"no autorizado"}` |
| Falta de rol en citas, controles médicos, reportes y estadísticas | `403` sin cuerpo, con cabecera `WWW-Authenticate` |
| Falta de rol en `/actuator/**` | `403` sin cuerpo |

El detalle está en [autenticacion.md](autenticacion.md).

## Códigos HTTP

| Código | `title` | Cuándo se usa |
| --- | --- | --- |
| `200 OK` | — | Consulta o acción con cuerpo de respuesta |
| `201 Created` | — | Creación de un recurso (por ejemplo, agendar una cita). Cada referencia indica qué operaciones lo devuelven |
| `204 No Content` | — | Acción sin cuerpo de respuesta (por ejemplo, cancelar una cita o asignar un rol) |
| `400 Bad Request` | `Solicitud inválida` o `Error de validación` | Validación de campos (`VALIDATION_ERROR`), argumento inválido (`INVALID_ARGUMENT`) o regla de negocio sobre los datos de entrada |
| `401 Unauthorized` | — | Sin token o con un token no válido. No es `ProblemDetail` |
| `403 Forbidden` | `Prohibido` | Rol insuficiente (`ACCESS_DENIED`) o recurso de otro usuario (por ejemplo `APPOINTMENT_ACCESS_DENIED`) |
| `404 Not Found` | `No encontrado` o `Recurso no encontrado` | Recurso inexistente (por ejemplo `PATIENT_NOT_FOUND`) o ruta inexistente (`RESOURCE_NOT_FOUND`, `module` `global`) |
| `405 Method Not Allowed` | `Método HTTP no permitido` | Método no admitido por la ruta (`METHOD_NOT_ALLOWED`, `module` `global`) |
| `409 Conflict` | `Conflicto` | Conflicto con el estado actual: horario ocupado, duplicados, cuenta ya vinculada, estado inválido (`INVALID_STATE` en pacientes) |
| `422 Unprocessable Entity` | `Unprocessable Entity` | Control médico que ya no se puede editar (`MEDICAL_CHECKUP_NOT_EDITABLE`) |
| `429 Too Many Requests` | `Demasiadas solicitudes` | Límite de solicitudes o de intentos de código de verificación (`VERIFICATION_CODE_REQUEST_LIMIT`, `VERIFICATION_CODE_BLOCKED`) |
| `500 Internal Server Error` | `Error interno del servidor` | Error inesperado (`INTERNAL_ERROR` o `INTERNAL_SERVER_ERROR`) y los casos de la sección siguiente |
| `502 Bad Gateway` | `Bad Gateway` | Fallo al operar con Keycloak (`KEYCLOAK_EXCEPTION`) |
| `503 Service Unavailable` | `Servicio no disponible` | No hay transporte configurado para enviar códigos de verificación (`VERIFICATION_DELIVERY_UNAVAILABLE`) |

Los estados `422` y `502` no tienen traducción en `BaseExceptionHandler.spanishTitle`, así que su
`title` es la frase estándar en inglés de `HttpStatus`.

En los errores inesperados, `detail` es genérico (`"Ocurrió un error inesperado en el servidor."` o
`"Error interno del servidor"`) y nunca incluye el mensaje interno de la excepción. Use
`X-Correlation-Id` para localizar el error en los registros.

## Casos en que el estado no corresponde al error

El estado HTTP no siempre describe la causa real. Estos casos están en el código actual; un cliente
no debe interpretar todo `500` como un fallo del servidor.

| Caso | Respuesta real | Respuesta esperable | Módulos afectados |
| --- | --- | --- | --- |
| Cambio de estado de una cita no permitido (cancelar una cita ya atendida, marcar como atendida o no asistida una cita cancelada) | `500`, `errorCode` `INTERNAL_ERROR`, con el motivo en `detail` (por ejemplo `"Solo las citas AGENDADAS pueden cancelarse. Estado actual: ATENDIDA"`) | `409` | Citas. `AppointmentStateConflictException` declara 500 a propósito |
| JSON mal formado o con un valor que no se puede convertir (fecha inválida, enum inexistente) | `500`, `errorCode` `INTERNAL_ERROR` | `400` | Todos salvo auditoría y estadísticas |
| Parámetro de ruta o de consulta con tipo inválido (un UUID mal formado, por ejemplo) | `500`, `errorCode` `INTERNAL_ERROR` | `400` | Todos salvo auditoría (`INVALID_AUDIT_PARAMETER`) y estadísticas (`INVALID_PARAMETER`) |
| Falta un parámetro de consulta obligatorio | `500` | `400` | Todos salvo estadísticas (`MISSING_PARAMETER`) |
| Cuerpo que no cumple las validaciones | `500`, `errorCode` `INTERNAL_SERVER_ERROR` | `400` `VALIDATION_ERROR` | Controles médicos, reportes |
| Excepción de negocio de otro módulo en una ruta de doctores, horarios, descansos o usuarios (por ejemplo `DATE_CONFLICT` al crear un usuario) | `500`, `errorCode` `INTERNAL_ERROR`, `module` `global`; se pierde el código de negocio | El estado y el código de la excepción | Doctores, horarios, descansos, usuarios |
| Doctor autenticado sin registro de doctor asociado al consultar su agenda diaria | `400`, `errorCode` `DOCTOR_BAD_CONFIG` | `404` (es lo que anuncia la especificación OpenAPI) | Citas (`GET /api/appointments/doctor-daily-agenda`) |

Los cuatro primeros casos los fijan las pruebas `ErrorDiagnosticsBoundaryTest`. Cuando un caso
afecta a una operación concreta, su referencia lo repite en la tabla de errores.
