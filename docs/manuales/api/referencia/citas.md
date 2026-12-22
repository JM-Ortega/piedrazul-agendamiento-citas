# Citas

Módulo `appointment`. Agenda, consulta, cancela, reagenda y cambia el estado de las citas médicas, y
administra el interruptor global del agendamiento autónomo de los pacientes.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/appointments` |
| Controlador | `appointment/infrastructure/api/AppointmentController.java` |
| Manejador de errores | `appointment/exception/AppointmentExceptionHandler.java` (`module` `appointment`) |
| Operaciones | 14 |

## Antes de empezar

- Todas las operaciones exigen token (ver [autenticacion.md](../autenticacion.md)). Las tablas de
  errores no repiten el `401` por falta de token.
- **Falta de rol:** en este módulo la respuesta es `403` **sin cuerpo**, no un `ProblemDetail`
  (ver [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Transiciones de estado no permitidas** (cancelar una cita atendida, marcar una cancelada): la
  respuesta es `500` con `errorCode` `INTERNAL_ERROR` y el motivo en `detail`, no `409` (ver
  [convenciones.md](../convenciones.md#casos-en-que-el-estado-no-corresponde-al-error)).
- **Cita inexistente:** las operaciones sobre `{appointmentId}` responden `400` `INVALID_ARGUMENT`
  con `detail` `"Cita con ID: {id}no encontrada"` (sin espacio antes de `no`), no `404`.
- **Parámetros mal formados:** un UUID inválido en la ruta, un parámetro con tipo inválido o un
  JSON mal formado responden `500` `INTERNAL_ERROR`; un parámetro obligatorio ausente, `500`
  `INTERNAL_SERVER_ERROR`.
- "Hoy" y "ahora" se evalúan con la zona horaria de la JVM (ver
  [convenciones.md](../convenciones.md#zona-horaria)).

### Ciclo de vida de una cita

```text
                 ┌──► ATENDIDA     (mark-as-attended)
  AGENDADA ──────┼──► NO_ASISTIO   (mark-as-unassisted)
                 └──► CANCELADA    (cancel, o reschedule sobre la cita original)

  Atención sin cita (unscheduled): nace directamente en ATENDIDA.
```

Solo una cita `AGENDADA` puede cambiar de estado. El reagendamiento deja la cita original en
`CANCELADA`, no en `REPROGRAMADA`: ninguna operación de la API asigna `REPROGRAMADA`.

Una cita ocupa la franja del doctor y la hora del paciente mientras está `AGENDADA` o `ATENDIDA`;
las citas `CANCELADA`, `NO_ASISTIO` y `REPROGRAMADA` la liberan (`AppointmentState.isBussy`).

### Orígenes de agendamiento

| `schedulingOrigin` | Quién | Cómo se identifica al paciente |
| --- | --- | --- |
| `MANUAL` | `SCHEDULER` o `DOCTOR`, en nombre del paciente | Por número de documento; si no existe, se registra con los datos del cuerpo |
| `AUTONOMO` | El propio paciente (`PATIENT`) | Por el token; un `SCHEDULER` o `DOCTOR` que use este origen debe enviar `patientId` |
| `SIN_CITA` | Lo asigna `POST /api/appointments/unscheduled` | No debe enviarse en `POST /api/appointments` (ver reglas de esa operación) |

## DTO de salida comunes

### `AppointmentResponse`

`appointment/infrastructure/api/dto/output/AppointmentResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `idAppointment` | UUID | Identificador de la cita |
| `date` | fecha (`yyyy-MM-dd`) | Fecha de la cita |
| `startTime` | hora (`HH:mm:ss`) | Hora de inicio |
| `appointmentState` | `AppointmentState` | Estado actual |
| `doctorName` | cadena | Nombre del doctor |
| `specialty` | `SpecialtyCode` | Especialidad de la cita |
| `patientFirstName` | cadena | Nombres del paciente |
| `patientLastName` | cadena | Apellidos del paciente |
| `documentNumber` | cadena | Número de documento del paciente |

```json
{
  "idAppointment": "7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90",
  "date": "2026-12-03",
  "startTime": "08:30:00",
  "appointmentState": "AGENDADA",
  "doctorName": "Laura Gómez",
  "specialty": "TERAPIA_NEURAL",
  "patientFirstName": "María José",
  "patientLastName": "Pérez Ruiz",
  "documentNumber": "1061234567"
}
```

### `PageResponse<AppointmentResponse>`

Página con la estructura descrita en
[convenciones.md](../convenciones.md#paginación), con elementos `AppointmentResponse` en `content`.

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `PUT` | `/api/appointments/config/autonomous-scheduling` | `ADMIN` | Activar o desactivar el agendamiento autónomo |
| `GET` | `/api/appointments/config/autonomous-scheduling` | `ADMIN`, `SCHEDULER`, `PATIENT`, `DOCTOR` | Consultar si el agendamiento autónomo está activo |
| `GET` | `/api/appointments` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Listar y filtrar citas |
| `GET` | `/api/appointments/doctor-daily-agenda` | `DOCTOR` | Agenda del día del doctor autenticado |
| `GET` | `/api/appointments/{patientId}/is-new-patient` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Saber si un paciente es nuevo |
| `POST` | `/api/appointments` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Agendar una cita |
| `POST` | `/api/appointments/unscheduled` | `DOCTOR` | Registrar una atención sin cita |
| `PUT` | `/api/appointments/{appointmentId}/mark-as-attended` | `DOCTOR` | Marcar como atendida |
| `PUT` | `/api/appointments/{appointmentId}/mark-as-unassisted` | `DOCTOR` | Marcar como no asistida |
| `PUT` | `/api/appointments/{appointmentId}/cancel` | `SCHEDULER`, `PATIENT` | Cancelar una cita |
| `POST` | `/api/appointments/{appointmentId}/reschedule` | `SCHEDULER`, `DOCTOR` | Reagendar una cita |
| `GET` | `/api/appointments/list-all-states` | `SCHEDULER`, `DOCTOR` | Listar los estados posibles |
| `GET` | `/api/appointments/countScheduledAppointments` | `SCHEDULER` | Contar las citas agendadas de un día |
| `GET` | `/api/appointments/checkExistenceByDoctorAndState` | `DOCTOR` | Saber si un doctor tiene citas en un estado |

---

## Activar o desactivar el agendamiento autónomo

Activa o desactiva, para todo el sistema, la posibilidad de que los pacientes agenden citas por su
cuenta (origen `AUTONOMO`).

**`PUT /api/appointments/config/autonomous-scheduling`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `enabled` | consulta | booleano | Sí | — | `true` para activar, `false` para desactivar |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/appointments/config/autonomous-scheduling?enabled=false" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK` sin cuerpo.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `enabled` |
| `500` | `INTERNAL_ERROR` | `enabled` no es booleano |
| `500` | `INTERNAL_ERROR` | No existe la fila de configuración (id `1`) en la base de datos |

**Reglas de negocio**

- El valor se guarda en la fila de configuración con id `1`; no se crea si falta.
- Desactivarlo no afecta a las citas ya agendadas: solo rechaza nuevos agendamientos `AUTONOMO`
  con `409` `AUTOMOUS_SCHEDULING_DISABLED`.

---

## Consultar el estado del agendamiento autónomo

Indica si los pacientes pueden agendar por su cuenta en este momento.

**`GET /api/appointments/config/autonomous-scheduling`**

**Roles:** `ADMIN`, `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/config/autonomous-scheduling" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, booleano.

```json
true
```

**Errores:** ninguno propio.

**Reglas de negocio**

- Si no existe la fila de configuración, responde `true`
  (`AppointmentConfigRepositoryImpl.isAutonomousSchedulingEnabled`).

---

## Listar y filtrar citas

Devuelve una página de citas filtradas. Lo que cada usuario puede ver depende de su rol.

**`GET /api/appointments`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros** (de consulta, ligados a `ListAppointmentFiltersRequest`)

| Nombre | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- |
| `idDoctor` | UUID | No | — | Citas de este doctor |
| `idPatient` | UUID | No | — | Citas de este paciente |
| `date` | fecha | No | — | Citas de exactamente este día |
| `dateTo` | fecha | No | — | Citas de este día y anteriores (límite superior inclusivo) |
| `state` | `AppointmentState` | No | — | Citas en este estado |
| `page` | entero | No | `0` | Página, desde 0. Un negativo pasa a `0` |
| `size` | entero | No | `5` | Tamaño de página. Se limita a 1–100 |
| `sortBy` | cadena | No | `date` | `date`, `appointmentState`, `idDoctor` o `idPatient`. Otro valor pasa a `date` |
| `sortDirection` | cadena | No | `ASC` | `ASC` ordena ascendente; cualquier otro valor, descendente |

Todos los filtros se combinan con `AND`.

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments?state=AGENDADA&dateTo=2026-12-31&sortDirection=DESC&page=0&size=10" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<AppointmentResponse>`.

```json
{
  "content": [
    {
      "idAppointment": "7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90",
      "date": "2026-12-03",
      "startTime": "08:30:00",
      "appointmentState": "AGENDADA",
      "doctorName": "Laura Gómez",
      "specialty": "TERAPIA_NEURAL",
      "patientFirstName": "María José",
      "patientLastName": "Pérez Ruiz",
      "documentNumber": "1061234567"
    }
  ],
  "pageNumber": 0,
  "pageSize": 10,
  "totalElements": 1,
  "totalPages": 1,
  "first": true,
  "last": true,
  "empty": false
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Un parámetro no se puede convertir a su tipo (por ejemplo `state=PENDIENTE`) |
| `400` | `DOCTOR_BAD_CONFIG` | Usuario `DOCTOR` sin `idPatient` cuya cuenta no está asociada a un doctor |
| `404` | `PATIENT_NOT_FOUND` | Usuario `PATIENT` cuya cuenta no está asociada a un paciente |

**Reglas de negocio**

- **`SCHEDULER`**: ve todas las citas, con los filtros recibidos. Si el usuario tiene también
  `DOCTOR` o `PATIENT`, prevalece `SCHEDULER`.
- **`DOCTOR` sin `idPatient`**: se ignora el `idDoctor` recibido y se usa el del doctor autenticado.
- **`DOCTOR` con `idPatient`**: ve las citas de ese paciente con cualquier doctor.
- **`PATIENT`**: se ignora el `idPatient` recibido y se usa el del paciente autenticado.
- **Orden:** el criterio de `sortBy` va primero y se desempata por `date`, `startTime` e
  `idAppointment`, siempre ascendentes. Con `sortBy=date&sortDirection=DESC`, los días van del más
  reciente al más antiguo y, dentro de cada día, por hora ascendente.

---

## Agenda diaria del doctor

Devuelve las citas de un día del doctor autenticado, en orden de atención.

**`GET /api/appointments/doctor-daily-agenda`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `date` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Día de la agenda |
| `page` | consulta | entero | No | `0` | Página, desde 0. Un negativo pasa a `0` |
| `size` | consulta | entero | No | `5` | Tamaño de página. Se limita a 1–100 |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/doctor-daily-agenda?date=2026-12-03&size=20" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<AppointmentResponse>` (ver el ejemplo de
[Listar y filtrar citas](#listar-y-filtrar-citas)).

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `DOCTOR_BAD_CONFIG` | La cuenta no está asociada a un doctor (`detail` `"Doctor no encontrado"`). La especificación OpenAPI anuncia `404` |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `date` |
| `500` | `INTERNAL_ERROR` | `date` no tiene formato `yyyy-MM-dd` |

**Reglas de negocio**

- El doctor se toma del token; no se puede consultar la agenda de otro doctor.
- Incluye las citas de todos los estados, ordenadas por prioridad de estado: `AGENDADA`,
  `ATENDIDA`, `NO_ASISTIO`, `CANCELADA` y por último cualquier otro; dentro de cada estado, por hora
  de inicio y por id.

---

## Saber si un paciente es nuevo

Indica si un paciente todavía no ha sido atendido nunca. El frontend lo usa para orientar la
primera cita hacia terapia neural.

**`GET /api/appointments/{patientId}/is-new-patient`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `patientId` | ruta | UUID | Sí | — | Id del paciente (id de la persona) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81/is-new-patient" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, booleano.

```json
true
```

**Errores:** ninguno propio. Aunque la especificación OpenAPI declara `404`, un paciente inexistente
responde `200` con `true`.

**Reglas de negocio**

- Es nuevo (`true`) si el paciente no existe o no tiene ninguna cita `ATENDIDA`
  (`IsNewPatientUseCaseImpl`).
- No comprueba que un `PATIENT` consulte su propio id.

---

## Agendar una cita

Crea una cita en estado `AGENDADA`, de forma manual (personal de la clínica) o autónoma (el propio
paciente).

**`POST /api/appointments`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`. Solo `SCHEDULER` y `DOCTOR` pueden usar el origen
`MANUAL`.

**Parámetros:** ninguno.

**Cuerpo** (`AppointmentRequest`, `Content-Type: application/json`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `doctorId` | UUID | Obligatorio ("El médico es obligatorio") |
| `specialty` | `SpecialtyCode` | Obligatorio ("La especialidad es obligatoria") |
| `date` | fecha (`yyyy-MM-dd`) | Obligatorio ("La fecha es obligatoria") |
| `startTime` | hora (`HH:mm`) | Obligatorio ("La hora es obligatoria"). Entre `06:00` y `13:00` inclusive |
| `schedulingOrigin` | `SchedulingOrigin` | Obligatorio ("El origen es obligatorio"). `MANUAL` o `AUTONOMO` |
| `patientId` | UUID | Obligatorio si el origen es `AUTONOMO` |
| `documentType` | `DocumentType` | Obligatorio si el origen es `MANUAL`. Se valida junto con `documentNumber` (`@ValidDocument`) |
| `documentNumber` | cadena | Obligatorio si el origen es `MANUAL`. Máximo 20 caracteres; patrón según `documentType` (ver [convenciones.md](../convenciones.md#transformaciones-de-la-entrada)). `@Sanitize` |
| `firstName` | cadena | Obligatorio si el origen es `MANUAL`. 2 a 60 caracteres: letras, espacio, `'` y `-`. `@NormalizeName` |
| `lastName` | cadena | Obligatorio si el origen es `MANUAL` (ver reglas). Mismas reglas que `firstName` |
| `phone` | cadena | Obligatorio si el origen es `MANUAL`. 7 a 15 dígitos. `@Sanitize` |
| `gender` | `Gender` | Obligatorio si el origen es `MANUAL` (ver reglas) |
| `birthDate` | fecha (`yyyy-MM-dd`) | Obligatorio si el origen es `MANUAL` (ver reglas) |
| `email` | cadena | Opcional. Formato de correo, máximo 120 caracteres. `@Sanitize` |
| `guardianPhone` | cadena | Opcional; obligatorio para menores de edad. 7 a 15 dígitos. `@Sanitize` |

**Ejemplo: agendamiento manual (agendador o doctor)**

```bash
curl -X POST "http://localhost:8080/api/appointments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-03",
    "startTime": "08:30",
    "schedulingOrigin": "MANUAL",
    "documentType": "CEDULA",
    "documentNumber": "1061234567",
    "firstName": "María José",
    "lastName": "Pérez Ruiz",
    "phone": "3001234567",
    "gender": "FEMENINO",
    "birthDate": "1990-04-15",
    "email": "maria.perez@example.com"
  }'
```

**Ejemplo: agendamiento autónomo (paciente)**

```bash
curl -X POST "http://localhost:8080/api/appointments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-03",
    "startTime": "09:00",
    "schedulingOrigin": "AUTONOMO",
    "patientId": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81"
  }'
```

**Respuesta exitosa:** `201 Created` sin cuerpo ni cabecera `Location`. Para conocer el id de la
cita creada, consulte `GET /api/appointments`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo; `detail` trae solo el primer error, como `campo: mensaje` |
| `403` | `APPOINTMENT_ACCESS_DENIED` | Origen `MANUAL` y el usuario no tiene `SCHEDULER` ni `DOCTOR` ("Los pacientes no pueden agendar citas de forma manual") |
| `400` | `INVALID_ARGUMENT` | Origen `AUTONOMO` sin `patientId`; origen `MANUAL` sin `documentNumber`, `firstName` o `phone`; `startTime` fuera de 06:00–13:00 ("Piedrazul atiende entre 6:00 am y 1:00 pm") |
| `500` | `INTERNAL_ERROR` | Origen `MANUAL` sin `documentType`, `lastName`, `gender` o `birthDate` |
| `404` | `PATIENT_NOT_FOUND` | `PATIENT` cuya cuenta no está asociada a un paciente, o `patientId` inexistente |
| `409` | `AUTOMOUS_SCHEDULING_DISABLED` | Origen `AUTONOMO` con el agendamiento autónomo desactivado |
| `409` | `DOCTOR_ON_TIME_OFF` | La fecha cae dentro de un descanso del doctor |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe (`module` `doctors`) |
| `400` | `INVALID_PATIENT_DATA` | Origen `MANUAL` que registra al paciente: fecha de nacimiento futura, menor sin `guardianPhone`, menor con `CEDULA` o adulto con `TARJETA_IDENTIDAD` o `REGISTRO_NACIMIENTO` (`module` `patients`) |
| `400` | `INVALID_PHONE`, `INVALID_EMAIL`, `GUARDIAN_REQUIRED`, `INCONSISTENT_PATIENT_INFO`, `INVALID_DOCUMENT`, `INVALID_PERSON_NAME`, `INVALID_BIRTH_DATE`, `INVALID_PATIENT_INFO` | Los datos del paciente no superan las validaciones del dominio de citas (`PatientInfo`) |
| `409` | `FIRST_APPOINTMENT_GENERAL_MEDICINE` | Origen `AUTONOMO`, paciente nuevo y especialidad distinta de `TERAPIA_NEURAL` |
| `409` | `PATIENT_SPECIALTY_CONFLICT` | Origen `AUTONOMO` y el paciente ya tiene una cita `AGENDADA` en esa especialidad |
| `409` | `PATIENT_TIME_CONFLICT` | El paciente ya tiene una cita `AGENDADA` o `ATENDIDA` el mismo día a la misma hora |
| `409` | `ONE_APPOINTMENT_PER_MONTH` | Origen `AUTONOMO` y el paciente ya tiene una cita autónoma `AGENDADA` o `ATENDIDA` en el mes en curso |
| `409` | `SLOT_CONFLICT` | La hora choca con otra cita del doctor ese día (ver reglas). El `detail` incluye la representación interna del objeto de hora, no la hora legible |

**Reglas de negocio** (`AppointmentController.scheduleAppointment`, `AppointmentSchedulingService`)

- **Paciente en el origen `AUTONOMO`.** Si el usuario tiene `PATIENT`, la cita es siempre para sí
  mismo: `patientId` debe enviarse (lo exige la validación) pero se reemplaza por el del token. Un
  `SCHEDULER` o `DOCTOR` que use `AUTONOMO` agenda para el `patientId` del cuerpo, con todas las
  reglas del origen autónomo.
- **Paciente en el origen `MANUAL`.** Se busca por número de documento. Si la persona ya es
  paciente, se usan sus datos registrados y los del cuerpo no los sobrescriben. Si la persona
  existe sin registro de paciente (por ejemplo, con cuenta de otro rol), se le crea el registro. Si
  no existe, se registra la persona y el paciente. El agendamiento nunca crea cuentas de usuario.
- **Campos obligatorios del origen `MANUAL`.** `documentNumber`, `firstName` y `phone` responden
  `400` si faltan; `documentType`, `lastName`, `gender` y `birthDate` también son obligatorios,
  pero si faltan la respuesta es `500` `INTERNAL_ERROR` (`PatientSchedulingContext.manual`).
- **Reglas que solo aplican al origen `AUTONOMO`:** agendamiento autónomo activo, primera cita de un
  paciente nuevo en `TERAPIA_NEURAL`, una sola cita `AGENDADA` por especialidad y una sola cita
  autónoma al mes (mes calendario de la fecha actual, no de la fecha de la cita).
- **Reglas de ambos orígenes:** doctor sin descanso en la fecha, paciente sin otra cita a la misma
  hora y franja libre del doctor.
- **Franja libre.** Una cita choca con otra del mismo doctor y día si la diferencia entre sus horas
  de inicio es menor que el intervalo de citas del doctor (`appointmentInterval`). Solo cuentan las
  citas `AGENDADA` y `ATENDIDA`.
- **Concurrencia.** El agendamiento bloquea la agenda del doctor y luego la del paciente (bloqueos
  de transacción en PostgreSQL), de modo que dos peticiones simultáneas no reservan la misma franja.
- **Lo que no se comprueba:** que la fecha sea futura, que sea un día laboral del doctor o esté
  dentro de su horario, que el doctor esté activo o que tenga la especialidad solicitada. El
  frontend obtiene las franjas válidas de `GET /api/doctor/{doctorId}/available-slots` (ver
  [doctores.md](doctores.md)).
- **`schedulingOrigin` = `SIN_CITA`.** No tiene rama en el controlador: la respuesta es `201` y no se
  crea ninguna cita. No envíe este valor.
- **Efectos.** La cita se crea en `AGENDADA` y se publican los eventos de auditoría y de
  notificación de cita agendada.
- **Auditoría.** La cita creada se audita como `CITA_AGENDADA` con resultado `EXITOSO` y la cita
  como objeto afectado; un intento rechazado por falta de rol, con resultado `DENEGADO`.

---

## Registrar una atención sin cita

Registra una atención inmediata, sin cita previa, del doctor autenticado. Opcionalmente registra
también el control médico.

**`POST /api/appointments/unscheduled`**

**Roles:** `DOCTOR`

**Parámetros:** ninguno.

**Cuerpo** (`RegisterUnscheduledAttentionRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `documentType` | `DocumentType` | Obligatorio ("El tipo de documento es obligatorio") |
| `documentNumber` | cadena | Obligatorio, no vacío ("El número de documento es obligatorio"). `@Sanitize` |
| `firstName` | cadena | Obligatorio, no vacío ("El nombre es obligatorio"). `@NormalizeName` |
| `lastName` | cadena | Obligatorio, no vacío ("El apellido es obligatorio"). `@NormalizeName` |
| `phone` | cadena | Obligatorio, no vacío ("El teléfono es obligatorio"). `@Sanitize` |
| `gender` | `Gender` | Obligatorio en la práctica (ver reglas) |
| `birthDate` | fecha (`yyyy-MM-dd`) | Obligatorio en la práctica (ver reglas) |
| `email` | cadena | Opcional. `@Sanitize` |
| `guardianPhone` | cadena | Opcional; obligatorio para menores de edad. `@Sanitize` |
| `specialty` | `SpecialtyCode` | Obligatorio ("La especialidad de atención es obligatoria") |
| `medicalCheckup` | cadena | Opcional. Descripción del control médico, hasta 700 caracteres (límite de la base de datos, sin validación previa). `@Sanitize` |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/appointments/unscheduled" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "documentType": "CEDULA",
    "documentNumber": "1061234567",
    "firstName": "María José",
    "lastName": "Pérez Ruiz",
    "phone": "3001234567",
    "gender": "FEMENINO",
    "birthDate": "1990-04-15",
    "specialty": "FISIOTERAPIA",
    "medicalCheckup": "Dolor lumbar leve. Se indican ejercicios de estiramiento."
  }'
```

**Respuesta exitosa:** `201 Created` sin cuerpo.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `400` | `DOCTOR_BAD_CONFIG` | La cuenta no está asociada a un doctor |
| `500` | `INTERNAL_ERROR` | Falta `gender` o `birthDate` |
| `500` | `INTERNAL_ERROR` | `medicalCheckup` de más de 700 caracteres (límite de la columna `clinical_history.description`); no se crea ni la cita ni el control |
| `400` | `INVALID_PATIENT_DATA` y códigos de `PatientInfo` | Los datos del paciente no son coherentes (mismos casos que en [Agendar una cita](#agendar-una-cita)) |

**Reglas de negocio** (`RegisterUnscheduledAttentionUseCaseImpl`)

- El paciente se resuelve igual que en el agendamiento `MANUAL`: por documento, registrándolo si no
  existe.
- La cita se crea con fecha de hoy, hora actual (sin la restricción de 06:00–13:00), estado
  `ATENDIDA` y origen `SIN_CITA`.
- Si `medicalCheckup` no está vacío, se registra el control médico con la fecha de hoy y el nombre
  del doctor autenticado.
- No se comprueba que el doctor tenga la especialidad indicada ni que la franja esté libre.
- **Auditoría.** Si se registra el control médico, se audita como `CONTROL_MEDICO_CREADO`
  (`EXITOSO`); la cita sin control no genera registro. Un intento rechazado por falta de rol se audita
  como `CONTROL_MEDICO_CREADO` (`DENEGADO`).

---

## Marcar una cita como atendida

Pasa una cita `AGENDADA` a `ATENDIDA` y, opcionalmente, registra su control médico.

**`PUT /api/appointments/{appointmentId}/mark-as-attended`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `appointmentId` | ruta | UUID | Sí | — | Id de la cita |

**Cuerpo** (opcional, `ClinicalHistoryDescription`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `description` | cadena | Opcional. Descripción del control médico, hasta 700 caracteres (límite de la base de datos, sin validación previa). `@Sanitize` |

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/mark-as-attended" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "description": "Paciente con buena evolución. Control en un mes." }'
```

**Respuesta exitosa:** `200 OK` sin cuerpo.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_ARGUMENT` | La cita no existe. La especificación OpenAPI anuncia `404` |
| `500` | `INTERNAL_ERROR` | La cita no está `AGENDADA` (`detail` `"Solo se puede cambiar el estado de citas agendadas"`) |
| `409` | `CLINICAL_HISTORY_ALREADY_EXISTS` | Se envió `description` y la cita ya tiene control médico (`module` `clinicalHistory`) |
| `500` | `INTERNAL_ERROR` | `description` de más de 700 caracteres (límite de la columna `clinical_history.description`); la cita no cambia de estado |

**Reglas de negocio** (`UpdateAppointmentStatusUseCaseImpl.markAsAttended`)

- Si `description` no está vacía, se registra el control médico con la fecha de hoy y el nombre del
  doctor de la cita. El control se puede editar después (ver
  [controles-medicos.md](controles-medicos.md)).
- Cambio de estado y control médico ocurren en la misma transacción: si falla el control, la cita no
  cambia de estado.
- No se comprueba que la cita pertenezca al doctor autenticado.
- **Auditoría.** Si se registra el control médico, se audita como `CONTROL_MEDICO_CREADO`
  (`EXITOSO`); el cambio de estado por sí solo no genera registro. Un intento rechazado por falta de
  rol se audita como `CONTROL_MEDICO_CREADO` (`DENEGADO`), con la cita como objeto afectado.

---

## Marcar una cita como no asistida

Pasa una cita `AGENDADA` a `NO_ASISTIO` cuando el paciente no se presenta.

**`PUT /api/appointments/{appointmentId}/mark-as-unassisted`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `appointmentId` | ruta | UUID | Sí | — | Id de la cita |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/mark-as-unassisted" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK` sin cuerpo.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_ARGUMENT` | La cita no existe. La especificación OpenAPI anuncia `404` |
| `500` | `INTERNAL_ERROR` | La cita no está `AGENDADA` (`detail` `"Solo se puede cambiar el estado de citas agendadas"`) |

**Reglas de negocio**

- No se comprueba que la cita pertenezca al doctor autenticado.
- La cita libera la franja del doctor y la hora del paciente.

---

## Cancelar una cita

Pasa una cita `AGENDADA` a `CANCELADA`.

**`PUT /api/appointments/{appointmentId}/cancel`**

**Roles:** `SCHEDULER`, `PATIENT`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `appointmentId` | ruta | UUID | Sí | — | Id de la cita |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/cancel" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PATIENT_NOT_FOUND` | Usuario `PATIENT` cuya cuenta no está asociada a un paciente |
| `400` | `INVALID_ARGUMENT` | La cita no existe. La especificación OpenAPI anuncia `404` |
| `403` | `APPOINTMENT_ACCESS_DENIED` | Usuario `PATIENT` y la cita es de otro paciente |
| `409` | `CANCEL_NOT_ALOWED` | La fecha de la cita es anterior a hoy ("No se puede cancelar una cita de una fecha pasada") |
| `500` | `INTERNAL_ERROR` | La cita no está `AGENDADA` (`detail` `"Solo las citas AGENDADAS pueden cancelarse. Estado actual: {estado}"`) |

**Reglas de negocio** (`CancelAppointmentUseCaseImpl`)

- Las comprobaciones se hacen en este orden: pertenencia (solo `PATIENT`), fecha y estado.
- Una cita de hoy se puede cancelar aunque su hora ya haya pasado, si sigue `AGENDADA`.
- Un usuario con `PATIENT` siempre cancela como paciente, aunque también tenga `SCHEDULER`.
- La cancelación del agendador genera un aviso al paciente; la del propio paciente, no.
- La cita libera la franja del doctor y la hora del paciente.

---

## Reagendar una cita

Cancela una cita y agenda otra para el mismo paciente en una sola operación.

**`POST /api/appointments/{appointmentId}/reschedule`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `appointmentId` | ruta | UUID | Sí | — | Id de la cita original |

**Cuerpo** (`RescheduleAppointmentRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `doctorId` | UUID | Obligatorio ("El médico es obligatorio"). Puede ser distinto del de la cita original |
| `specialty` | `SpecialtyCode` | Obligatorio ("La especialidad es obligatoria") |
| `date` | fecha (`yyyy-MM-dd`) | Obligatorio ("La fecha es obligatoria") |
| `startTime` | hora (`HH:mm`) | Obligatorio ("La hora es obligatoria"). Entre `06:00` y `13:00` inclusive |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/reschedule" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-04",
    "startTime": "10:00"
  }'
```

**Respuesta exitosa:** `201 Created`, `RescheduleAppointmentResponse`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `cancelledAppointmentId` | UUID | Id de la cita original, ahora `CANCELADA` |
| `appointment` | `AppointmentResponse` | La cita nueva, en `AGENDADA` |

```json
{
  "cancelledAppointmentId": "7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90",
  "appointment": {
    "idAppointment": "e8f4a0c2-1b7d-4e3a-9c56-2d8f0a1b3c47",
    "date": "2026-12-04",
    "startTime": "10:00:00",
    "appointmentState": "AGENDADA",
    "doctorName": "Laura Gómez",
    "specialty": "TERAPIA_NEURAL",
    "patientFirstName": "María José",
    "patientLastName": "Pérez Ruiz",
    "documentNumber": "1061234567"
  }
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `400` | `INVALID_ARGUMENT` | `startTime` fuera de 06:00–13:00, o la cita original no existe |
| `400` | `DOCTOR_BAD_CONFIG` | Usuario sin `SCHEDULER` cuya cuenta no está asociada a un doctor |
| `403` | `APPOINTMENT_ACCESS_DENIED` | Usuario `DOCTOR` sin `SCHEDULER` y la cita original es de otro doctor ("El médico solo puede reagendar sus propias citas") |
| `409` | `CANCEL_NOT_ALOWED` | La cita original no está `AGENDADA` ("Solo se pueden reagendar citas AGENDADAS. Estado actual: {estado}") o su fecha ya pasó |
| `409` | `DOCTOR_ON_TIME_OFF` | La nueva fecha cae en un descanso del doctor |
| `404` | `DOCTOR_NOT_FOUND` | El doctor de la cita nueva no existe (`module` `doctors`) |
| `409` | `PATIENT_TIME_CONFLICT` | El paciente ya tiene otra cita activa a esa fecha y hora |
| `409` | `SLOT_CONFLICT` | La hora choca con otra cita del doctor |

**Reglas de negocio** (`RescheduleAppointmentUseCaseImpl`)

- **Atomicidad.** Cancelar la original y agendar la nueva ocurren en una sola transacción: si la
  nueva no se puede agendar, la original sigue `AGENDADA`.
- **Paciente.** La cita nueva es siempre para el paciente de la original; el cuerpo no lo incluye.
- **Origen.** La cita nueva es `MANUAL`: no aplican las reglas del origen autónomo (primera cita en
  terapia neural, una por especialidad, una al mes).
- **Permisos.** Un `SCHEDULER` puede reagendar cualquier cita. Un `DOCTOR` sin `SCHEDULER` solo las
  suyas, aunque puede asignar la nueva a otro doctor.
- **Estado de la original.** Queda `CANCELADA`, no `REPROGRAMADA`.
- **Avisos.** Se genera un único aviso de reagendamiento; la cancelación interna no genera el suyo.
- **Auditoría.** La cita nueva se audita como `CITA_AGENDADA` (`EXITOSO`); la cancelación de la
  original no genera registro propio. Un intento rechazado por falta de rol se audita como
  `CITA_AGENDADA` (`DENEGADO`) con la cita original como objeto afectado.

---

## Listar los estados de cita

Devuelve todos los valores de `AppointmentState`, para poblar filtros.

**`GET /api/appointments/list-all-states`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/list-all-states" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `AppointmentState`.

```json
["AGENDADA", "ATENDIDA", "CANCELADA", "NO_ASISTIO", "REPROGRAMADA"]
```

**Errores:** ninguno propio.

**Reglas de negocio:** incluye `REPROGRAMADA`, aunque ninguna operación asigna ese estado.

---

## Contar las citas agendadas de un día

Devuelve cuántas citas `AGENDADA` hay en una fecha, de todos los doctores.

**`GET /api/appointments/countScheduledAppointments`**

**Roles:** `SCHEDULER`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `date` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Día a contar |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/countScheduledAppointments?date=2026-12-03" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, número entero.

```json
12
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `date` |
| `500` | `INTERNAL_ERROR` | `date` no tiene formato `yyyy-MM-dd` |

**Reglas de negocio:** solo cuenta el estado `AGENDADA`
(`CountScheduledAppointmentsUseCaseImpl`).

---

## Saber si un doctor tiene citas en un estado

Indica si existe al menos una cita del doctor indicado en el estado indicado, en cualquier fecha.

**`GET /api/appointments/checkExistenceByDoctorAndState`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `idDoctor` | consulta | UUID | Sí | — | Id del doctor |
| `state` | consulta | `AppointmentState` | Sí | — | Estado buscado |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/appointments/checkExistenceByDoctorAndState?idDoctor=c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81&state=AGENDADA" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, booleano.

```json
true
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `idDoctor` o `state` |
| `500` | `INTERNAL_ERROR` | `idDoctor` no es un UUID o `state` no es un `AppointmentState` |

**Reglas de negocio**

- El doctor se toma del parámetro, no del token: un doctor puede consultar a cualquier otro.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/appointments` | Un único parámetro de consulta obligatorio `request` de tipo objeto | Nueve parámetros de consulta independientes y opcionales (tabla de la operación) |
| `GET /api/appointments/doctor-daily-agenda` | `404` si el doctor no existe | `400` `DOCTOR_BAD_CONFIG` |
| `GET /api/appointments/{patientId}/is-new-patient` | `404` si el paciente no existe | `200` con `true` |
| `mark-as-attended`, `mark-as-unassisted`, `cancel` | `404` si la cita no existe | `400` `INVALID_ARGUMENT` |
| `POST /api/appointments` | `schedulingOrigin` admite `SIN_CITA` | `SIN_CITA` responde `201` sin crear la cita |
| Todas | No reflejan las restricciones de rol ni los `500` de transiciones de estado | Ver cada operación |
