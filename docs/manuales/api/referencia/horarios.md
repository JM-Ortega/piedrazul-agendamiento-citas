# Horarios

Módulo `doctors`, controlador `ScheduleController`. Administra el horario semanal de atención de cada
doctor: un rango de horas por día de la semana, de lunes a viernes.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/doctor/schedules` |
| Controlador | `doctors/api/ScheduleController.java` |
| Servicio | `doctors/application/ScheduleService.java` |
| Manejador de errores | `doctors/api/DoctorExceptionHandler.java` (`module` `doctors`); lo que no atiende pasa a `shared/GlobalErrorAdvice.java` (`module` `global`) |
| Operaciones | 4 |

## Antes de empezar

- **Un horario por día.** Cada doctor tiene como máximo un horario por día de la semana (restricción
  única `uq_schedule_doctor_workday` sobre `doctor_id` y `workday`). Crear y modificar se hacen con
  la misma operación.
- **Días admitidos:** `LUNES`, `MARTES`, `MIERCOLES`, `JUEVES`, `VIERNES` (enum `Workday`). No hay
  horarios de fin de semana.
- **Roles.** La clase exige `ADMIN`, pero las dos consultas declaran sus propios roles y lo
  reemplazan: `ADMIN` **no** puede consultar los horarios con `GET /api/doctor/schedules/{doctorId}`.
  Para ver los días con horario, `ADMIN` usa `workdays` de `GET /api/doctor/detailed` (ver
  [doctores.md](doctores.md)).
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED` (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de entrada:** un UUID inválido, un `workday` que no es del enum o un JSON mal formado
  responden `500` `INTERNAL_ERROR` con `module` `global`.
- `doctorId` es el id de la persona del doctor.

### Relación con las franjas de cita

El horario delimita cuándo atiende el doctor. Las franjas que se ofrecen a los pacientes se generan
dentro de él, cada `appointmentInterval` minutos, siempre que la cita completa termine dentro del
horario (ver [doctores.md](doctores.md#cómo-se-calculan-las-fechas-y-franjas-disponibles)).

## DTO de salida comunes

### `ScheduleResponse`

`doctors/api/dtos/output/ScheduleResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `idSchedule` | UUID | Id del horario |
| `idDoctor` | UUID | Id de la persona del doctor |
| `startTime` | hora (`HH:mm:ss`) | Hora de inicio de la jornada |
| `endTime` | hora (`HH:mm:ss`) | Hora de fin de la jornada |
| `workday` | `Workday` | Día de la semana |

```json
{
  "idSchedule": "9e3c5a17-2d4b-4f68-8c01-7a6b5d4e3f21",
  "idDoctor": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
  "startTime": "07:00:00",
  "endTime": "12:00:00",
  "workday": "LUNES"
}
```

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `PUT` | `/api/doctor/schedules/{doctorId}` | `ADMIN` | Crear o modificar el horario de un día |
| `DELETE` | `/api/doctor/schedules/{doctorId}/{workday}` | `ADMIN` | Eliminar el horario de un día |
| `GET` | `/api/doctor/schedules/{doctorId}` | `SCHEDULER`, `PATIENT` | Consultar los horarios de un doctor |
| `GET` | `/api/doctor/schedules/{doctorId}/available-intervals/{workday}` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Horas de inicio posibles en un día |

---

## Crear o modificar el horario de un día

Si el doctor no tiene horario el día indicado, lo crea; si ya lo tiene, cambia sus horas.

**`PUT /api/doctor/schedules/{doctorId}`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo** (`ScheduleRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `startTime` | hora (`HH:mm`) | Obligatorio ("El horario debe tener una hora inicial"). Al crear, no antes de `06:00` |
| `endTime` | hora (`HH:mm`) | Obligatorio ("El horario debe tener una hora final"). Posterior a `startTime`. Al crear, no después de `13:00` |
| `workday` | `Workday` | Obligatorio ("El horario debe tener un dia asignado") |

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/doctor/schedules/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "startTime": "07:00", "endTime": "12:00", "workday": "LUNES" }'
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falta un campo; `detail` reúne todos los mensajes separados por `"; "` |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe ("Doctor no encontrado") |
| `400` | `DOCTOR_VALIDATION_ERROR` | `endTime` no es posterior a `startTime` ("La hora final debe ser posterior a la inicial") |
| `400` | `DOCTOR_VALIDATION_ERROR` | Al crear, el horario empieza antes de 06:00 o termina después de 13:00 ("El horario de de los doctores va de 6AM a 1PM") |

**Reglas de negocio** (`Doctor.updateSchedule`, `Schedule.updateHours`)

- **Crear** (no hay horario ese día): exige `endTime` > `startTime` y que la jornada quede dentro de
  06:00–13:00.
- **Modificar** (ya hay horario ese día): solo exige `endTime` > `startTime`. El límite de
  06:00–13:00 **no** se comprueba, así que un horario existente puede ampliarse fuera de ese rango.
  Las citas, en cambio, siempre deben empezar entre 06:00 y 13:00 (ver [citas.md](citas.md)).
- No comprueba que el intervalo de citas del doctor quepa en el nuevo horario, aunque la
  especificación OpenAPI lo menciona. Si no cabe, ese día no tendrá franjas.
- No revisa las citas ya agendadas que queden fuera del nuevo horario: siguen vigentes.

---

## Eliminar el horario de un día

Quita el horario del doctor para un día de la semana.

**`DELETE /api/doctor/schedules/{doctorId}/{workday}`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |
| `workday` | ruta | `Workday` | Sí | — | Día cuyo horario se elimina |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X DELETE "http://localhost:8080/api/doctor/schedules/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/VIERNES" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`, también si el doctor no tenía horario ese día.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `500` | `INTERNAL_ERROR` (`module` `global`) | `workday` no es un valor de `Workday` (la especificación OpenAPI anuncia `400`) |

**Reglas de negocio** (`ScheduleService.deleteScheduleByWorkday`)

- Es idempotente: si no hay horario ese día, no cambia nada.
- No revisa las citas ya agendadas ese día de la semana: siguen vigentes.
- Si se elimina el último horario, el doctor sigue activo, pero no tendrá franjas y no podrá volver a
  activarse si se desactiva (la activación exige al menos un horario; ver
  [doctores.md](doctores.md#activar-un-doctor)).

---

## Consultar los horarios de un doctor

Devuelve los horarios semanales del doctor.

**`GET /api/doctor/schedules/{doctorId}`**

**Roles:** `SCHEDULER`, `PATIENT`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/schedules/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `ScheduleResponse`. Puede estar vacío.

```json
[
  {
    "idSchedule": "9e3c5a17-2d4b-4f68-8c01-7a6b5d4e3f21",
    "idDoctor": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "startTime": "07:00:00",
    "endTime": "12:00:00",
    "workday": "LUNES"
  },
  {
    "idSchedule": "2a7d9f40-6b1e-4c35-9e82-0f4c3b6a5d18",
    "idDoctor": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "startTime": "08:00:00",
    "endTime": "11:30:00",
    "workday": "MIERCOLES"
  }
]
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `500` | `INTERNAL_ERROR` (`module` `global`) | `doctorId` no es un UUID (la especificación OpenAPI anuncia `400`) |

**Reglas de negocio**

- El orden de los elementos no está garantizado (los horarios se guardan en un conjunto); ordene por
  `workday` en el cliente si lo necesita.
- Devuelve los horarios de cualquier doctor, esté activo o no.

---

## Horas de inicio posibles en un día

Devuelve las horas de inicio de cita que permite el horario del doctor en un día de la semana, según
la duración de sus citas. No tiene en cuenta las citas ya agendadas: para eso está
`GET /api/doctor/{doctorId}/available-slots` (ver [doctores.md](doctores.md)).

**`GET /api/doctor/schedules/{doctorId}/available-intervals/{workday}`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |
| `workday` | ruta | `Workday` | Sí | — | Día de la semana |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/schedules/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/available-intervals/LUNES" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `AvailableIntervalsResponse`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `workday` | cadena | Día consultado |
| `availableSlots` | arreglo de horas (`HH:mm:ss`) | Horas de inicio posibles, en orden |

Con horario 07:00–09:00 e intervalo de 30 minutos:

```json
{
  "workday": "LUNES",
  "availableSlots": ["07:00:00", "07:30:00", "08:00:00", "08:30:00"]
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `400` | `DOCTOR_SCHEDULE_VALIDATION_ERROR` | El intervalo de citas del doctor no es mayor que cero ("El intervalo entre citas médicas debe ser mayor que 0") |
| `404` | `DOCTOR_SCHEDULE_NOT_FOUND` | El doctor no tiene horario ese día ("El doctor no trabaja el {workday}") |
| `400` | `DOCTOR_SCHEDULE_VALIDATION_ERROR` | El horario guardado tiene inicio igual o posterior al fin ("Rango de horario inválido para el {workday}") |
| `500` | `INTERNAL_ERROR` (`module` `global`) | `workday` no es un valor de `Workday` o `doctorId` no es un UUID (la especificación OpenAPI anuncia `400`) |

**Reglas de negocio** (`ScheduleService.getAvailableIntervalsByWorkday`)

- Las horas empiezan en `startTime` y avanzan de `appointmentInterval` en `appointmentInterval`
  minutos; una hora se incluye solo si la cita completa termina a más tardar en `endTime`.
- Si el intervalo es mayor que la jornada, la lista sale vacía.
- El error `409` `DOCTOR_SCHEDULE_CONFLICT` (más de un horario el mismo día) está en el código, pero
  la restricción única de la base de datos impide que ocurra.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `PUT /api/doctor/schedules/{doctorId}` | `400` si "la duración de las citas no cabe" o "la jornada se sale de 6:00 a 13:00" | La duración no se valida, y el rango 06:00–13:00 solo se valida al crear |
| `GET /api/doctor/schedules/{doctorId}` | `400` si el id no es válido | `500` `INTERNAL_ERROR` |
| `DELETE` y `available-intervals` | `400` si el día no es válido | `500` `INTERNAL_ERROR` |
| `GET /api/doctor/schedules/{doctorId}` | No refleja que `ADMIN` no tiene acceso | `403` para `ADMIN` |
