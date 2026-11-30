# Descansos

Módulo `doctors`, controlador `DoctorTimeOffController`. Administra los periodos de descanso de los
doctores (vacaciones, licencias, ausencias): días en los que el doctor no atiende y que dejan de
ofrecerse para agendar.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/doctor/time-off` |
| Controlador | `doctors/api/DoctorTimeOffController.java` |
| Servicio | `doctors/application/TimeOffService.java` |
| Manejador de errores | `doctors/api/DoctorExceptionHandler.java` (`module` `doctors`); lo que no atiende pasa a `shared/GlobalErrorAdvice.java` (`module` `global`) |
| Roles | `ADMIN` en todas las operaciones (anotación de clase) |
| Operaciones | 3 |

## Antes de empezar

- **Fechas inclusivas.** `startDate` y `endDate` son el primer y el último día de descanso, ambos
  incluidos.
- **Efecto en el agendamiento.** Los días cubiertos por un descanso no se ofrecen como fechas
  disponibles, y agendar una cita en uno de ellos responde `409` `DOCTOR_ON_TIME_OFF` (ver
  [citas.md](citas.md) y [doctores.md](doctores.md#cómo-se-calculan-las-fechas-y-franjas-disponibles)).
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED` (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de entrada:** un UUID inválido en la ruta o un JSON mal formado responden `500`
  `INTERNAL_ERROR` con `module` `global`.
- **Auditoría:** cada creación, eliminación o recorte exitoso se audita (`DESCANSO_CREADO`,
  `DESCANSO_ELIMINADO`, `DESCANSO_RECORTADO`) con el rango antes y después del cambio.
- "Hoy" se evalúa con la zona horaria de la JVM (ver [convenciones.md](../convenciones.md#zona-horaria)).

### Estado de un descanso

El estado no se guarda: se calcula con la fecha de hoy en cada respuesta (`DoctorTimeOff.statusOn`).

| `status` | Condición | Qué permite `DELETE` |
| --- | --- | --- |
| `PROGRAMADO` | `startDate` es hoy o posterior | Eliminarlo |
| `EN_CURSO` | `startDate` es anterior a hoy y `endDate` es hoy o posterior | Recortarlo: `endDate` pasa a ayer |
| `FINALIZADO` | `endDate` es anterior a hoy | Nada: se conserva como historial |

Un descanso que empieza hoy cuenta como `PROGRAMADO`, no como `EN_CURSO`.

## DTO de salida comunes

### `TimeOffResponse`

`doctors/api/dtos/output/TimeOffResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id del descanso |
| `doctorId` | UUID | Id de la persona del doctor |
| `startDate` | fecha (`yyyy-MM-dd`) | Primer día de descanso |
| `endDate` | fecha (`yyyy-MM-dd`) | Último día de descanso. Si se recortó, es el último día que sí descansó |
| `reason` | cadena o `null` | Motivo, si se indicó |
| `status` | `TimeOffStatus` | `PROGRAMADO`, `EN_CURSO` o `FINALIZADO`, calculado con la fecha de hoy |

```json
{
  "id": "6d0b3f8e-4a2c-4e71-b9d5-1c8e7f2a0b46",
  "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
  "startDate": "2027-01-11",
  "endDate": "2027-01-15",
  "reason": "Vacaciones",
  "status": "PROGRAMADO"
}
```

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `POST` | `/api/doctor/time-off` | `ADMIN` | Registrar un descanso |
| `GET` | `/api/doctor/time-off/{doctorId}` | `ADMIN` | Historial de descansos de un doctor |
| `DELETE` | `/api/doctor/time-off/{timeOffId}` | `ADMIN` | Eliminar o recortar un descanso |

---

## Registrar un descanso

Crea un periodo de descanso para un doctor activo.

**`POST /api/doctor/time-off`**

**Roles:** `ADMIN`

**Parámetros:** ninguno.

**Cuerpo** (`CreateTimeOffRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `doctorId` | UUID | Obligatorio ("El doctor es requerido") |
| `startDate` | fecha (`yyyy-MM-dd`) | Obligatorio ("La fecha de inicio del descanso es requerida"). Posterior al último día de la ventana de agendamiento del doctor |
| `endDate` | fecha (`yyyy-MM-dd`) | Obligatorio ("La fecha de fin del descanso es requerida"). No anterior a `startDate` ni posterior a `laborEnd` del doctor |
| `reason` | cadena | Opcional. Máximo 255 caracteres ("El motivo no puede superar los 255 caracteres"). `@Sanitize` |

**Ejemplo**

Para un doctor con `bookingWindowWeeks` = 4, consultado el 2026-11-30, el último día agendable es el
2026-12-28; el descanso debe empezar después.

```bash
curl -X POST "http://localhost:8080/api/doctor/time-off" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "startDate": "2027-01-11",
    "endDate": "2027-01-15",
    "reason": "Vacaciones"
  }'
```

**Respuesta exitosa:** `201 Created`, `TimeOffResponse` (ver el ejemplo de
[DTO de salida comunes](#timeoffresponse)).

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falta un campo obligatorio o `reason` supera 255 caracteres; `detail` reúne todos los mensajes separados por `"; "` |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe ("Doctor no encontrado") |
| `409` | `DATE_CONFLICT` | `endDate` es anterior a `startDate` |
| `409` | `TIME_OFF_INACTIVE_DOCTOR` | El doctor está inactivo ("No se pueden registrar descansos a un doctor inactivo") |
| `409` | `TIME_OFF_WITHIN_BOOKING_WINDOW` | `startDate` no es posterior a hoy + `bookingWindowWeeks` semanas. El `detail` indica el último día agendable |
| `409` | `TIME_OFF_EXCEEDS_LABOR_END` | `endDate` es posterior a `laborEnd`. El `detail` indica esa fecha |
| `409` | `DOCTOR_SCHEDULED_APPOINTMENTS` | El doctor tiene citas `AGENDADA` en el rango. El `detail` indica cuántas y sus fechas ("El doctor tiene 2 cita(s) agendada(s) en esas fechas: 2027-01-12, 2027-01-14") |
| `409` | `TIME_OFF_OVERLAP` | El rango se cruza con otro descanso del doctor, incluidos los finalizados ("El rango se cruza con otro descanso del doctor") |

**Reglas de negocio** (`TimeOffService.create`)

- Las validaciones se aplican en el orden de la tabla de errores; el `detail` describe la primera que
  falla.
- **Fuera de la ventana de agendamiento.** El descanso solo puede empezar después del último día en
  que ya se puede agendar con el doctor (hoy + `bookingWindowWeeks` semanas). Así no se invalidan
  fechas que ya se están ofreciendo a los pacientes. Para bloquear días dentro de la ventana hay que
  hacerlo de otra forma (por ejemplo, ajustando el horario; ver [horarios.md](horarios.md)).
- Solo las citas `AGENDADA` impiden el descanso; las canceladas, atendidas o no asistidas no.
- **Concurrencia.** La creación bloquea la fila del doctor, de modo que dos descansos simultáneos no
  pueden superar a la vez la comprobación de solapamiento.

---

## Historial de descansos de un doctor

Devuelve todos los descansos del doctor, del inicio más reciente al más antiguo.

**`GET /api/doctor/time-off/{doctorId}`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/time-off/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `TimeOffResponse` ordenado por `startDate` descendente.
Puede estar vacío.

```json
[
  {
    "id": "6d0b3f8e-4a2c-4e71-b9d5-1c8e7f2a0b46",
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "startDate": "2027-01-11",
    "endDate": "2027-01-15",
    "reason": "Vacaciones",
    "status": "PROGRAMADO"
  },
  {
    "id": "0e5a9c27-8f3b-4d16-a2e4-7b9c1d0f6e53",
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "startDate": "2026-09-14",
    "endDate": "2026-09-18",
    "reason": null,
    "status": "FINALIZADO"
  }
]
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |

**Reglas de negocio:** sin paginación; incluye los descansos finalizados y los recortados.

---

## Eliminar o recortar un descanso

Libera los días de un descanso que aún no ha terminado: lo elimina si no ha empezado o lo recorta si
está en curso.

**`DELETE /api/doctor/time-off/{timeOffId}`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `timeOffId` | ruta | UUID | Sí | — | Id del descanso |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X DELETE "http://localhost:8080/api/doctor/time-off/6d0b3f8e-4a2c-4e71-b9d5-1c8e7f2a0b46" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`, tanto si se eliminó como si se recortó.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `TIME_OFF_NOT_FOUND` | El descanso no existe ("Descanso no encontrado") |
| `409` | `TIME_OFF_ALREADY_ENDED` | El descanso ya terminó ("El descanso ya terminó y se conserva como historial") |

**Reglas de negocio** (`TimeOffService.delete`)

- **`PROGRAMADO`** (empieza hoy o después): se elimina. Se audita como `DESCANSO_ELIMINADO`.
- **`EN_CURSO`** (empezó antes de hoy): `endDate` pasa a ayer, de modo que hoy y los días siguientes
  quedan libres y los días ya descansados se conservan. Se audita como `DESCANSO_RECORTADO`.
- **`FINALIZADO`**: no se puede modificar.
- La respuesta no indica qué se hizo; consulte el historial si necesita saberlo.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/doctor/time-off/{doctorId}` | Describe `PROGRAMADO` como "aún no empieza" | Un descanso que empieza hoy también es `PROGRAMADO`; `EN_CURSO` aplica desde el día siguiente al inicio |
| `GET` y `DELETE` | `400` si el identificador no es válido | `500` `INTERNAL_ERROR` (`module` `global`) |

La especificación coincide con el código en el resto: códigos de `POST` (`400`, `404`, `409`) y
`DELETE` (`404`, `409`).
