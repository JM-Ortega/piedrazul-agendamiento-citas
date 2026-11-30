# Controles médicos

Módulo `medicalCheckup`. Consulta el historial de controles médicos de un paciente y permite corregir
la descripción de un control el mismo día en que se registró.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/medical-check-up` |
| Controlador | `medicalCheckup/api/MedicalCheckupController.java` |
| Manejador de errores | `medicalCheckup/exception/MedicalCheckupExceptionHandler.java` (`module` `clinicalHistory`) |
| Roles | `DOCTOR` en todas las operaciones (anotación de clase) |
| Operaciones | 2 |

## Antes de empezar

- Los controles médicos **no se crean en este módulo**. Se crean desde citas, al marcar una cita
  como atendida con descripción (`PUT /api/appointments/{appointmentId}/mark-as-attended`) o al
  registrar una atención sin cita con `medicalCheckup` (`POST /api/appointments/unscheduled`). Ver
  [citas.md](citas.md).
- Cada cita tiene como máximo un control médico.
- **Falta de rol:** `403` **sin cuerpo** (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de entrada:** este módulo no tiene manejador de validación. Un UUID inválido en la ruta
  o un JSON mal formado responden `500` `INTERNAL_ERROR` (ver
  [convenciones.md](../convenciones.md#casos-en-que-el-estado-no-corresponde-al-error)).
- **Longitud de la descripción:** la columna `clinical_history.description` admite 700 caracteres
  (migración `V003__medical__checkup__adjustment.sql`). Ningún DTO lo valida: una descripción más
  larga falla al guardar y responde `500` `INTERNAL_ERROR`.
- **Auditoría:** las dos operaciones registran todas las llamadas, no solo las denegadas
  (`CONTROL_MEDICO_CONSULTADO` y `CONTROL_MEDICO_MODIFICADO`).

## DTO de salida comunes

### `MedicalCheckupResponse`

`medicalCheckup/api/dto/output/MedicalCheckupResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `idClinicalHistory` | UUID | Id del control médico. Es el `idCheckUp` que usa la edición |
| `attendedAt` | fecha (`yyyy-MM-dd`) | Fecha de la atención |
| `doctorName` | cadena | Nombre del doctor, guardado al registrar el control |
| `description` | cadena | Hallazgos y observaciones, hasta 700 caracteres |

```json
{
  "idClinicalHistory": "1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19",
  "attendedAt": "2026-11-30",
  "doctorName": "Laura Gómez",
  "description": "Paciente con buena evolución. Control en un mes."
}
```

El registro no expone el id de la cita ni el del paciente.

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/medical-check-up/patient/{idPatient}` | `DOCTOR` | Historial de controles de un paciente |
| `POST` | `/api/medical-check-up/updateCheckup/{idCheckUp}` | `DOCTOR` | Editar la descripción de un control del día |

---

## Historial de controles de un paciente

Devuelve una página con los controles médicos de un paciente, del más reciente al más antiguo por
defecto.

**`GET /api/medical-check-up/patient/{idPatient}`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `idPatient` | ruta | UUID | Sí | — | Id del paciente (id de la persona) |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `5` | Tamaño de página |
| `sort` | consulta | cadena | No | `attendedAt,desc` | Orden, como `propiedad,asc\|desc`. Propiedades de la entidad `MedicalCheckup`: `attendedAt`, `description`, `id`, `idAppointment` |

La paginación es la de `Pageable` de Spring Data (ver
[convenciones.md](../convenciones.md#parámetros-de-paginación)).

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/medical-check-up/patient/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81?page=0&size=5" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<MedicalCheckupResponse>`.

```json
{
  "content": [
    {
      "idClinicalHistory": "1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19",
      "attendedAt": "2026-11-30",
      "doctorName": "Laura Gómez",
      "description": "Paciente con buena evolución. Control en un mes."
    },
    {
      "idClinicalHistory": "4b8e2d61-0c7a-4f3e-9b15-6a2c8d4e0f73",
      "attendedAt": "2026-10-28",
      "doctorName": "Laura Gómez",
      "description": "Primera sesión de terapia neural. Sin reacciones adversas."
    }
  ],
  "pageNumber": 0,
  "pageSize": 5,
  "totalElements": 2,
  "totalPages": 1,
  "first": true,
  "last": true,
  "empty": false
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_ERROR` | `idPatient` no es un UUID (la especificación OpenAPI anuncia `400`), o `sort` usa una propiedad inexistente |

**Reglas de negocio** (`MedicalCheckupExternalServiceImpl.getHistoryByPatient`)

- No comprueba que el paciente exista: un id sin controles devuelve una página vacía.
- Cualquier doctor puede consultar el historial de cualquier paciente; no se exige que lo haya
  atendido.
- Cada consulta se audita (`CONTROL_MEDICO_CONSULTADO`), con el id del paciente como objeto
  afectado.

---

## Editar la descripción de un control del día

Reemplaza la descripción de un control médico registrado hoy y devuelve el control actualizado.

**`POST /api/medical-check-up/updateCheckup/{idCheckUp}`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `idCheckUp` | ruta | UUID | Sí | — | Id del control (`idClinicalHistory`) |

**Cuerpo** (`CheckupUpdateRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `description` | cadena | Obligatorio y no vacío (lo comprueba el dominio, no Bean Validation). Hasta 700 caracteres (límite de la base de datos). `@Sanitize` |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/medical-check-up/updateCheckup/1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "description": "Paciente con buena evolución. Se ajusta la frecuencia: control en tres semanas." }'
```

**Respuesta exitosa:** `200 OK`, `MedicalCheckupResponse` con la descripción nueva.

```json
{
  "idClinicalHistory": "1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19",
  "attendedAt": "2026-11-30",
  "doctorName": "Laura Gómez",
  "description": "Paciente con buena evolución. Se ajusta la frecuencia: control en tres semanas."
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `MEDICAL_CHECK_UP_NOT_FOUND` | No existe el control (`detail` `"No existe un control medico para el id: {id}"`) |
| `422` | `MEDICAL_CHECKUP_NOT_EDITABLE` | El control no es de hoy (`detail` `"Solo se puede editar una historia clínica del día actual"`; `title` `Unprocessable Entity`) |
| `400` | `INVALID_ARGUMENT` | `description` nula, vacía o solo con espacios (`detail` `"La descripción no puede estar vacía"`) |
| `500` | `INTERNAL_ERROR` | `description` de más de 700 caracteres, `idCheckUp` no es un UUID o el cuerpo falta o no es JSON válido |

**Reglas de negocio** (`MedicalCheckupExternalServiceImpl.updateCheckUp`, `MedicalCheckup.updateDescription`)

- Las comprobaciones se hacen en este orden: existencia, fecha y descripción.
- **Solo el día de la atención.** `attendedAt` debe ser igual a la fecha actual de la JVM (ver
  [convenciones.md](../convenciones.md#zona-horaria)); desde el día siguiente el control es de solo
  lectura.
- Solo cambia `description`. La fecha y el nombre del doctor no se pueden modificar.
- No comprueba que el doctor autenticado sea quien registró el control.
- Cada edición se audita (`CONTROL_MEDICO_MODIFICADO`), con el id del control como objeto afectado.
- Usa `POST`, aunque la operación reemplaza un campo de un recurso existente.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/medical-check-up/patient/{idPatient}` | `400` si el id del paciente es inválido | `500` `INTERNAL_ERROR` |
| `POST /api/medical-check-up/updateCheckup/{idCheckUp}` | No declara `422` | `422` `MEDICAL_CHECKUP_NOT_EDITABLE` si el control no es de hoy |
| Ambas | No reflejan el límite de 700 caracteres de `description` | Una descripción más larga responde `500` |
