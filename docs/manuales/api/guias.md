# Guías prácticas

Flujos de punta a punta con las peticiones en el orden en que se hacen. Cada paso enlaza a la
referencia de la operación, donde están todos los campos, errores y reglas.

| Guía | Rol que la ejecuta |
| --- | --- |
| [1. Agendar una cita](#1-agendar-una-cita) | `SCHEDULER` (manual) o `PATIENT` (autónomo) |
| [2. Reagendar una cita](#2-reagendar-una-cita) | `SCHEDULER` o `DOCTOR` |
| [3. Atender una cita y registrar el control médico](#3-atender-una-cita-y-registrar-el-control-médico) | `DOCTOR` |
| [4. Exportar la agenda del día](#4-exportar-la-agenda-del-día) | `SCHEDULER` o `DOCTOR` |

## Preparación

Los ejemplos usan la API local (`http://localhost:8080`) y un token de acceso en la variable `TOKEN`,
obtenido como se explica en [primeros-pasos.md](primeros-pasos.md). Cada guía indica el rol que debe
tener la cuenta del token.

```bash
API=http://localhost:8080
TOKEN=eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

El token de acceso dura 5 minutos: si una petición responde `401`, obtenga uno nuevo.

Los ids y nombres de los ejemplos son ficticios. Reemplácelos por los que devuelva su API en cada
paso.

---

## 1. Agendar una cita

Hay dos variantes según quién agenda:

- **Manual:** el agendador (`SCHEDULER`) agenda en nombre de un paciente, identificado por su
  documento. Si el paciente no existe, se registra en el mismo paso.
- **Autónoma:** el propio paciente (`PATIENT`) agenda para sí mismo, con más restricciones.

### 1A. Agendamiento manual (agendador)

**Paso 1. Ver doctores con disponibilidad.**
[Referencia](referencia/doctores.md#especialidades-con-doctores-disponibles)

```bash
curl "$API/api/doctor/specialties-with-active-doctors?schedulingOrigin=MANUAL" \
  -H "Authorization: Bearer $TOKEN"
```

```json
[
  {
    "specialty": ["TERAPIA_NEURAL", "FISIOTERAPIA"],
    "id": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "name": "Laura Gómez",
    "availableDates": ["2026-12-02", "2026-12-04", "2026-12-07"]
  }
]
```

Elija un doctor (`id`), una de sus especialidades y una fecha de `availableDates`.

**Paso 2. Ver las franjas libres del doctor en la fecha.**
[Referencia](referencia/doctores.md#franjas-libres-de-un-doctor-en-una-fecha)

```bash
curl "$API/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/available-slots?date=2026-12-02" \
  -H "Authorization: Bearer $TOKEN"
```

```json
["08:00:00", "08:30:00", "09:30:00", "10:00:00"]
```

Elija una hora. Para la fecha de hoy, la lista incluye horas que ya pasaron: descártelas en el
cliente.

**Paso 3 (opcional). Consultar si el paciente ya está registrado.**
[Referencia](referencia/pacientes.md#paciente-por-documento)

```bash
curl "$API/api/patients/document/1061234567" -H "Authorization: Bearer $TOKEN"
```

- `200`: el paciente existe. Sus datos registrados se usarán en la cita; los que envíe en el paso 4
  no los sobrescriben.
- `404` `PATIENT_NOT_FOUND`: el paciente se registrará con los datos del paso 4.

**Paso 4. Agendar.**
[Referencia](referencia/citas.md#agendar-una-cita)

```bash
curl -X POST "$API/api/appointments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-02",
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

Respuesta: `201 Created` sin cuerpo.

Envíe siempre `documentType`, `documentNumber`, `firstName`, `lastName`, `phone`, `gender` y
`birthDate`, aunque el paciente ya exista. Si falta `documentNumber`, `firstName` o `phone`, la
respuesta es `400`; si falta `documentType`, `lastName`, `gender` o `birthDate`, es `500`. Para un
menor de edad, incluya también `guardianPhone`.

Errores más frecuentes en este paso:

| HTTP | `errorCode` | Qué hacer |
| --- | --- | --- |
| `409` | `SLOT_CONFLICT` | Otra persona tomó la franja: vuelva al paso 2 |
| `409` | `PATIENT_TIME_CONFLICT` | El paciente ya tiene una cita a esa hora: elija otra |
| `409` | `DOCTOR_ON_TIME_OFF` | El doctor está de descanso ese día: elija otra fecha |
| `400` | `INVALID_PATIENT_DATA` | Datos del paciente incoherentes (por ejemplo, menor sin `guardianPhone`) |

**Paso 5. Obtener el id de la cita creada.**
[Referencia](referencia/citas.md#listar-y-filtrar-citas)

La respuesta del paso 4 no incluye el id. Búsquelo filtrando por el paciente y la fecha. El
`idPatient` es el `id` del paso 3, o se obtiene consultando de nuevo el documento:

```bash
curl "$API/api/appointments?idPatient=5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81&date=2026-12-02" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "content": [
    {
      "idAppointment": "7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90",
      "date": "2026-12-02",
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
  "pageSize": 5,
  "totalElements": 1,
  "totalPages": 1,
  "first": true,
  "last": true,
  "empty": false
}
```

### 1B. Agendamiento autónomo (paciente)

**Paso 1. Comprobar que el agendamiento autónomo está activo.**
[Referencia](referencia/citas.md#consultar-el-estado-del-agendamiento-autónomo)

```bash
curl "$API/api/appointments/config/autonomous-scheduling" -H "Authorization: Bearer $TOKEN"
```

Si responde `false`, el paciente no puede agendar por su cuenta: debe comunicarse con la clínica.

**Paso 2. Obtener el id del paciente.**
[Referencia](referencia/pacientes.md#mi-perfil)

```bash
curl "$API/api/patients/me" -H "Authorization: Bearer $TOKEN"
```

Guarde el `id` de la respuesta.

**Paso 3. Ver doctores con disponibilidad.**

```bash
curl "$API/api/doctor/specialties-with-active-doctors?schedulingOrigin=AUTONOMO" \
  -H "Authorization: Bearer $TOKEN"
```

Con origen `AUTONOMO` solo aparecen los doctores de terapia neural y con esa única especialidad.

**Paso 4. Ver las franjas libres**, igual que en el paso 2 de la variante manual.

**Paso 5. Agendar.**

```bash
curl -X POST "$API/api/appointments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-04",
    "startTime": "09:00",
    "schedulingOrigin": "AUTONOMO",
    "patientId": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81"
  }'
```

Respuesta: `201 Created`. El `patientId` es obligatorio, aunque el backend agenda siempre para el
paciente del token.

Restricciones propias del agendamiento autónomo:

| HTTP | `errorCode` | Regla |
| --- | --- | --- |
| `409` | `AUTOMOUS_SCHEDULING_DISABLED` | El agendamiento autónomo está desactivado |
| `409` | `FIRST_APPOINTMENT_GENERAL_MEDICINE` | La primera cita de un paciente nuevo debe ser de `TERAPIA_NEURAL` |
| `409` | `PATIENT_SPECIALTY_CONFLICT` | Ya tiene una cita `AGENDADA` en esa especialidad |
| `409` | `ONE_APPOINTMENT_PER_MONTH` | Ya tiene una cita autónoma en el mes en curso |

**Paso 6. Ver la cita.** El paciente lista sus citas sin filtros: el backend aplica su propio id.

```bash
curl "$API/api/appointments?sortDirection=DESC" -H "Authorization: Bearer $TOKEN"
```

---

## 2. Reagendar una cita

Mueve una cita `AGENDADA` a otra fecha, hora o doctor. La cita original queda `CANCELADA` y se crea
una nueva para el mismo paciente, en una sola operación.

**Rol:** `SCHEDULER` (cualquier cita) o `DOCTOR` (solo sus citas).

**Paso 1. Localizar la cita.**
[Referencia](referencia/citas.md#listar-y-filtrar-citas)

```bash
curl "$API/api/appointments?idPatient=5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81&state=AGENDADA" \
  -H "Authorization: Bearer $TOKEN"
```

Guarde el `idAppointment` y la `specialty`.

**Paso 2. Elegir la nueva fecha y hora**, con los pasos 1 y 2 de la
[guía de agendamiento manual](#1a-agendamiento-manual-agendador). Puede ser otro doctor.

**Paso 3. Reagendar.**
[Referencia](referencia/citas.md#reagendar-una-cita)

```bash
curl -X POST "$API/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/reschedule" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctorId": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "specialty": "TERAPIA_NEURAL",
    "date": "2026-12-04",
    "startTime": "10:00"
  }'
```

Respuesta: `201 Created`, con el id de la cita cancelada y la cita nueva:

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

Si la cita nueva no se puede agendar (por ejemplo, `409` `SLOT_CONFLICT`), la original no se cancela:
elija otra franja y repita el paso 3.

| HTTP | `errorCode` | Causa |
| --- | --- | --- |
| `409` | `CANCEL_NOT_ALOWED` | La cita original no está `AGENDADA` o su fecha ya pasó |
| `403` | `APPOINTMENT_ACCESS_DENIED` | Un doctor intenta reagendar una cita de otro doctor |

---

## 3. Atender una cita y registrar el control médico

El doctor revisa su agenda del día, consulta los datos y el historial del paciente, marca la cita como
atendida con su control médico y, si hace falta, lo corrige el mismo día.

**Rol:** `DOCTOR`.

**Paso 1. Consultar la agenda del día.**
[Referencia](referencia/citas.md#agenda-diaria-del-doctor)

```bash
curl "$API/api/appointments/doctor-daily-agenda?date=2026-11-30&size=20" \
  -H "Authorization: Bearer $TOKEN"
```

Las citas `AGENDADA` aparecen primero, ordenadas por hora. Guarde el `idAppointment` de la cita que va
a atender.

**Paso 2. Ver los datos del paciente de la cita.**
[Referencia](referencia/pacientes.md#paciente-de-una-cita)

```bash
curl "$API/api/patients/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/patient-attended" \
  -H "Authorization: Bearer $TOKEN"
```

Guarde el `id` del paciente.

**Paso 3. Consultar el historial de controles del paciente.**
[Referencia](referencia/controles-medicos.md#historial-de-controles-de-un-paciente)

```bash
curl "$API/api/medical-check-up/patient/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81?size=5" \
  -H "Authorization: Bearer $TOKEN"
```

Esta consulta queda en la auditoría como `CONTROL_MEDICO_CONSULTADO`.

**Paso 4. Marcar la cita como atendida con el control médico.**
[Referencia](referencia/citas.md#marcar-una-cita-como-atendida)

```bash
curl -X PUT "$API/api/appointments/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/mark-as-attended" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "description": "Paciente con buena evolución. Control en un mes." }'
```

Respuesta: `200 OK` sin cuerpo. La cita pasa a `ATENDIDA` y el control queda registrado con la fecha
de hoy.

- La descripción admite hasta 700 caracteres; una más larga responde `500` y la cita no cambia.
- Si la cita ya no está `AGENDADA`, la respuesta es `500` `INTERNAL_ERROR` con el motivo en `detail`.
- Si el paciente no se presentó, use en su lugar `PUT /api/appointments/{appointmentId}/mark-as-unassisted`.

**Paso 5 (opcional). Corregir el control el mismo día.**

Obtenga el id del control (`idClinicalHistory`) consultando de nuevo el historial (paso 3): el control
recién creado es el primero. Luego:
[Referencia](referencia/controles-medicos.md#editar-la-descripción-de-un-control-del-día)

```bash
curl -X POST "$API/api/medical-check-up/updateCheckup/1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "description": "Paciente con buena evolución. Se ajusta la frecuencia: control en tres semanas." }'
```

A partir del día siguiente el control ya no se puede editar (`422` `MEDICAL_CHECKUP_NOT_EDITABLE`).

---

## 4. Exportar la agenda del día

Hay dos reportes:

- **Agenda consolidada** de todos los doctores en una fecha (cualquier fecha).
- **Citas de hoy de un doctor**, con columnas elegidas (solo el día actual).

**Rol:** `SCHEDULER` o `DOCTOR`. El formato de los archivos está en [exportacion.md](exportacion.md).

### 4A. Agenda consolidada

**Paso 1 (opcional). Saber si la agenda todavía puede cambiar.**
[Referencia](referencia/reportes.md#saber-si-quedan-franjas-libres-en-una-fecha)

```bash
curl "$API/api/reports/scheduler/availability?date=2026-11-30" -H "Authorization: Bearer $TOKEN"
```

```json
{ "hasAvailabilitySlots": true }
```

Con `true`, el archivo incluirá una advertencia de que la agenda puede cambiar.

**Paso 2. Exportar.**
[Referencia](referencia/reportes.md#exportar-la-agenda-de-todos-los-doctores-en-una-fecha)

```bash
curl -X POST "$API/api/reports/scheduler/export" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "date": "2026-11-30", "format": "EXCEL" }' \
  --fail --output agenda-2026-11-30.xlsx
```

Respuesta: `200 OK` con el archivo. Si no hay citas `AGENDADA`, `ATENDIDA` ni `NO_ASISTIO` en la
fecha, la respuesta es `404` `NO_APPOINTMENTS_TODAY` en JSON (con `--fail`, `curl` no la guarda como
archivo).

### 4B. Citas de hoy de un doctor

**Paso 1. Obtener el id del doctor.** Un doctor usa su propio perfil
([referencia](referencia/doctores.md#datos-del-doctor-autenticado)); un agendador, la lista de
doctores ([referencia](referencia/doctores.md#lista-simple-de-doctores)).

```bash
curl "$API/api/doctor/me" -H "Authorization: Bearer $TOKEN"
```

**Paso 2. Exportar.**
[Referencia](referencia/reportes.md#exportar-las-citas-de-hoy-de-un-doctor)

```bash
curl -X POST "$API/api/reports/appointments/export" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "idDoctor": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "format": "PDF",
    "columns": ["HORA_CITA", "NOMBRE_PACIENTE", "DOCUMENTO_IDENTIDAD", "ESPECIALIDAD", "ESTADO_CITA"],
    "state": "AGENDADA"
  }' \
  --fail --output citas-hoy.pdf
```

- Las columnas salen en el orden en que se envían; con `PDF`, envíe al menos una.
- Sin `state` se incluyen las citas de todos los estados.
- Si el doctor no tiene citas hoy con ese filtro, la respuesta es `404` `NO_APPOINTMENTS_TODAY`.

### Descargar desde el frontend

La cabecera `Content-Disposition` es de tipo `form-data`, no `attachment` (ver
[exportacion.md](exportacion.md#cabeceras-de-la-respuesta)): el navegador no inicia la descarga por sí
solo. Pida la respuesta como `Blob`, compruebe el estado HTTP y guarde el archivo con el nombre del
parámetro `filename`.
