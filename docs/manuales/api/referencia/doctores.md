# Doctores

Módulo `doctors`, controlador `DoctorController`. Consulta de doctores y de su disponibilidad para
agendar, y administración de su configuración: especialidades, periodo laboral, intervalo de citas,
ventana de agendamiento y activación.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/doctor` |
| Controlador | `doctors/api/DoctorController.java` |
| Manejador de errores | `doctors/api/DoctorExceptionHandler.java` (`module` `doctors`); lo que no atiende pasa a `shared/GlobalErrorAdvice.java` (`module` `global`) |
| Operaciones | 10 |

Los horarios semanales y los descansos del doctor tienen su propia referencia:
[horarios.md](horarios.md) y [descansos.md](descansos.md).

## Antes de empezar

- **Identificador del doctor.** `doctorId` es el id de la **persona** del doctor (UUID), el mismo
  que aparece como `id` en las respuestas. No es el id de la cuenta de Keycloak.
- **Alta de doctores.** Este controlador no crea doctores. Un doctor se crea al registrar un
  usuario con rol `DOCTOR` mediante `POST /api/user/users` (ver [usuarios.md](usuarios.md)).
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED` (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de entrada:** un UUID inválido en la ruta, un parámetro ausente o con tipo inválido, o un
  JSON mal formado responden `500` `INTERNAL_ERROR` con `module` `global`.
- **Excepciones de otros módulos:** si una operación de este controlador recibe una excepción de
  negocio de otro módulo (citas o usuarios), responde `500` `INTERNAL_ERROR` con `module` `global` y
  se pierde el código original (ver
  [convenciones.md](../convenciones.md#casos-en-que-el-estado-no-corresponde-al-error)). Las tablas
  de errores lo indican en cada caso.
- **Errores de validación** del dominio del doctor: `400` `DOCTOR_VALIDATION_ERROR`; conflictos de
  fechas: `409` `DATE_CONFLICT`.

### Configuración de un doctor

| Propiedad | Significado |
| --- | --- |
| `laborStart`, `laborEnd` | Periodo laboral: primer y último día en que el doctor puede atender |
| `appointmentInterval` | Duración de cada cita en minutos. Define la separación entre franjas |
| `bookingWindowWeeks` | Ventana de agendamiento: cuántas semanas hacia adelante, desde hoy, se ofrecen franjas |
| Horarios | Franjas semanales por día (`LUNES` a `VIERNES`); ver [horarios.md](horarios.md) |
| Especialidades | Subconjunto de `FISIOTERAPIA`, `TERAPIA_NEURAL`, `QUIROPRAXIA` |
| `status` | `true` si el doctor está activo y se ofrece para agendar |

### Cómo se calculan las fechas y franjas disponibles

`DoctorExternalServiceImpl.workingSchedule` y `SlotTimeService`:

1. Rango de fechas: desde **hoy** hasta hoy + `bookingWindowWeeks` semanas, recortado a `laborEnd`.
   Si hoy es anterior a `laborStart`, no hay fechas.
2. Se conservan los días que tienen horario, y se quitan los **festivos de Colombia** (biblioteca
   Jollyday, calendario `co`) y los días cubiertos por un **descanso** del doctor.
3. En cada día se generan franjas desde el inicio de cada horario, cada `appointmentInterval`
   minutos, mientras la cita termine dentro del horario. Ejemplo: horario 08:00–10:00 con intervalo
   de 30 minutos produce `08:00`, `08:30`, `09:00` y `09:30`.
4. Se descartan las franjas que chocan con una cita `AGENDADA` o `ATENDIDA` del doctor (diferencia
   menor que el intervalo).
5. Una fecha sin franjas libres no se ofrece.

Las franjas del día actual incluyen las horas que ya pasaron: no se filtra por la hora actual.

## DTO de salida comunes

### `DoctorDetailedResponse`

`doctors/api/dtos/output/DoctorDetailedResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la persona del doctor |
| `name` | cadena | Nombre completo (nombres y apellidos) |
| `specialty` | arreglo de cadenas | Códigos de especialidad (`SpecialtyCode`) |
| `appointmentInterval` | entero | Duración de la cita, en minutos |
| `bookingWindowWeeks` | entero | Ventana de agendamiento, en semanas |
| `workdays` | arreglo de enteros | Días con horario: `1` = lunes … `5` = viernes, sin repetidos y ordenados |
| `laborStart` | fecha | Inicio del periodo laboral |
| `laborEnd` | fecha | Fin del periodo laboral |
| `status` | booleano | `true` si está activo |

```json
{
  "id": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
  "name": "Laura Gómez",
  "specialty": ["TERAPIA_NEURAL", "FISIOTERAPIA"],
  "appointmentInterval": 30,
  "bookingWindowWeeks": 4,
  "workdays": [1, 3, 5],
  "laborStart": "2026-01-12",
  "laborEnd": "2027-06-30",
  "status": true
}
```

### `DoctorShortResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la persona del doctor |
| `name` | cadena | Nombre completo |
| `specialties` | arreglo de cadenas | Códigos de especialidad |

### `DoctorAvailableResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `specialty` | arreglo de cadenas | Especialidades ofrecidas (ver reglas de [especialidades con doctores disponibles](#especialidades-con-doctores-disponibles)) |
| `id` | UUID | Id de la persona del doctor |
| `name` | cadena | Nombre completo |
| `availableDates` | arreglo de fechas | Fechas con al menos una franja libre, en orden |

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/doctor/me` | `DOCTOR` | Datos del doctor autenticado |
| `GET` | `/api/doctor/specialties-with-active-doctors` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Doctores con disponibilidad y sus fechas libres |
| `GET` | `/api/doctor/{doctorId}/available-slots` | `SCHEDULER`, `PATIENT`, `DOCTOR` | Franjas libres de un doctor en una fecha |
| `GET` | `/api/doctor` | `SCHEDULER` | Lista simple de todos los doctores |
| `GET` | `/api/doctor/detailed` | `ADMIN` | Lista paginada con la configuración de cada doctor |
| `PUT` | `/api/doctor/{doctorId}/specialties` | `ADMIN` | Reemplazar las especialidades |
| `GET` | `/api/doctor/all-specialties` | `ADMIN` | Catálogo de especialidades |
| `PUT` | `/api/doctor/{doctorId}/enable` | `ADMIN` | Activar un doctor |
| `PUT` | `/api/doctor/{doctorId}/update-info` | `ADMIN` | Cambiar periodo laboral, intervalo y ventana |
| `PUT` | `/api/doctor/{doctorId}/disable` | `ADMIN` | Desactivar un doctor |

---

## Datos del doctor autenticado

Devuelve la configuración del doctor asociado a la cuenta del token.

**`GET /api/doctor/me`**

**Roles:** `DOCTOR`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/me" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `DoctorDetailedResponse` (ver el ejemplo de
[DTO de salida comunes](#doctordetailedresponse)).

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | La cuenta no está asociada a un doctor ("Doctor no encontrado para el usuario autenticado") |

**Reglas de negocio:** el doctor se resuelve a partir del claim `sub` del token (cuenta → persona →
doctor).

---

## Especialidades con doctores disponibles

Devuelve los doctores activos que tienen al menos una franja libre, con sus especialidades y las
fechas disponibles. Es el primer paso del flujo de agendamiento en el frontend.

**`GET /api/doctor/specialties-with-active-doctors`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `schedulingOrigin` | consulta | `SchedulingOrigin` | Sí | — | `MANUAL` ofrece todas las especialidades; cualquier otro valor restringe a terapia neural |
| `patientId` | consulta | UUID | No | — | Se acepta pero no se usa (se conserva por compatibilidad) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/specialties-with-active-doctors?schedulingOrigin=MANUAL" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `DoctorAvailableResponse`.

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

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `NO_ACTIVE_DOCTORS` | No hay ningún doctor activo ("No hay médicos activos disponibles") |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Ningún doctor candidato tiene franjas libres en su ventana. La excepción es `NO_AVAILABLE_DOCTORS` del módulo de citas, que este manejador no atiende |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falta `schedulingOrigin` o no es un valor válido |

**Reglas de negocio** (`DoctorService.getSpecialtiesWithActiveDoctors`)

- Solo doctores con `status` = `true`.
- **Origen `MANUAL`:** todos los doctores activos con todas sus especialidades.
- **Cualquier otro origen** (`AUTONOMO`, `SIN_CITA`): solo los doctores que tienen `TERAPIA_NEURAL`,
  y en la respuesta `specialty` contiene únicamente `TERAPIA_NEURAL` aunque tengan otras.
- Se excluyen los doctores sin fechas disponibles (por ejemplo, con un descanso que cubre toda su
  ventana). Las fechas se calculan como se describe en
  [Cómo se calculan las fechas y franjas](#cómo-se-calculan-las-fechas-y-franjas-disponibles).
- Si después de filtrar no queda ningún doctor con fechas, la respuesta es un arreglo vacío, salvo el
  caso de `500` descrito en errores.

---

## Franjas libres de un doctor en una fecha

Devuelve las horas de inicio disponibles de un doctor en una fecha.

**`GET /api/doctor/{doctorId}/available-slots`**

**Roles:** `SCHEDULER`, `PATIENT`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |
| `date` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Fecha consultada |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/available-slots?date=2026-12-02" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de horas (`HH:mm:ss`), en orden.

```json
["08:00:00", "08:30:00", "09:30:00", "10:00:00"]
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_ERROR` (`module` `global`) | El doctor no existe (la especificación OpenAPI anuncia `404`) |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falta `date`, `date` no tiene formato `yyyy-MM-dd` o `doctorId` no es un UUID (la especificación anuncia `400`) |

**Reglas de negocio** (`GetAvailableDatesAndSlotsUseCaseImpl.getAvailableSlots`)

- Devuelve un arreglo vacío si la fecha no está dentro del rango disponible del doctor: fuera de la
  ventana o del periodo laboral, día sin horario, festivo o día de descanso.
- No comprueba que el doctor esté activo.
- Para la fecha de hoy incluye las horas que ya pasaron.

---

## Lista simple de doctores

Devuelve todos los doctores registrados, activos e inactivos, con su nombre y especialidades. Se usa
para filtrar listados de citas.

**`GET /api/doctor`**

**Roles:** `SCHEDULER`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `DoctorShortResponse`. Puede estar vacío.

```json
[
  {
    "id": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "name": "Laura Gómez",
    "specialties": ["TERAPIA_NEURAL", "FISIOTERAPIA"]
  }
]
```

**Errores:** ninguno propio.

**Reglas de negocio:** sin paginación ni orden garantizado; la respuesta no indica si cada doctor
está activo.

---

## Lista paginada de doctores con su configuración

Devuelve una página de doctores con toda su configuración, con búsqueda opcional.

**`GET /api/doctor/detailed`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `search` | consulta | cadena | No | — | Texto a buscar en el nombre completo o el número de identificación |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `9` | Tamaño de página |
| `sort` | consulta | cadena | No | `name,asc` | Orden (`propiedad,asc\|desc`). `name` ordena por nombre; otra propiedad debe existir en la entidad `Doctor` (por ejemplo `laborEnd`) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/detailed?search=gomez&page=0&size=9" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<DoctorDetailedResponse>` (estructura en
[convenciones.md](../convenciones.md#paginación)).

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_ERROR` (`module` `global`) | `sort` por una propiedad que no existe en la entidad `Doctor` |

**Reglas de negocio** (`DoctorService.findAllDoctorsDetailed`)

- **Con `search`:** filtra por nombre completo o identificación de la persona. Se ignora `sort`; el
  orden es el que devuelve la búsqueda de personas.
- **Sin `search`, orden por `name`:** ordena por nombre sin distinguir mayúsculas. Para ello carga
  todos los doctores y pagina en memoria.
- **Sin `search`, otro orden:** el orden y la paginación los resuelve la base de datos.
- Incluye doctores activos e inactivos.

---

## Reemplazar las especialidades de un doctor

Sustituye el conjunto de especialidades del doctor por las enviadas.

**`PUT /api/doctor/{doctorId}/specialties`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo:** arreglo JSON de `SpecialtyCode`.

| Elemento | Tipo | Validaciones |
| --- | --- | --- |
| (cada elemento) | `SpecialtyCode` | `FISIOTERAPIA`, `TERAPIA_NEURAL` o `QUIROPRAXIA`. Sin validaciones de Bean Validation; se admiten repetidos y la lista vacía |

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/specialties" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '["TERAPIA_NEURAL", "QUIROPRAXIA"]'
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe ("Doctor no encontrado: {doctorId}") |
| `400` | `INVALID_ARGUMENT` | Alguna especialidad no está en la tabla de catálogo ("Alguna especialidad enviada no existe en el catálogo") |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Un elemento no es un `SpecialtyCode` válido o el cuerpo no es un arreglo JSON |

**Reglas de negocio** (`DoctorService.changeSpecialties`)

- Quita las especialidades que no vienen y agrega las nuevas.
- Una lista vacía deja al doctor sin especialidades. El doctor sigue activo, pero no podrá volver a
  activarse si se desactiva (ver [Activar un doctor](#activar-un-doctor)).
- No revisa las citas ya agendadas en una especialidad que se quita.

---

## Catálogo de especialidades

Devuelve todos los códigos de especialidad.

**`GET /api/doctor/all-specialties`**

**Roles:** `ADMIN`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/doctor/all-specialties" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `SpecialtyCode`.

```json
["FISIOTERAPIA", "TERAPIA_NEURAL", "QUIROPRAXIA"]
```

**Errores:** ninguno propio.

**Reglas de negocio:** devuelve los valores del enum `SpecialtyCode`, no la tabla de catálogo.

---

## Activar un doctor

Activa un doctor para que se ofrezca en el agendamiento y le asegura el rol `DOCTOR` en Keycloak.

**`PUT /api/doctor/{doctorId}/enable`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/enable" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `400` | `DOCTOR_VALIDATION_ERROR` | Falta `laborStart` o `laborEnd`, `bookingWindowWeeks` o `appointmentInterval` no son mayores que cero, no tiene horarios o no tiene especialidades |
| `409` | `DATE_CONFLICT` | `laborEnd` es anterior a `laborStart` o anterior a hoy |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falla la asignación del rol en Keycloak (excepción del módulo de usuarios) |

**Reglas de negocio** (`Doctor.activate`, `DoctorService.enableDoctor`)

- Requisitos para activar, en este orden: `laborStart` y `laborEnd` definidos, `laborEnd` no
  anterior a `laborStart` ni a hoy, ventana mayor que cero, intervalo mayor que cero, al menos un
  horario y al menos una especialidad. El `detail` indica el primero que falla.
- Activar un doctor ya activo vuelve a validar y a asegurar el rol; no es un error.
- **Auditoría:** si la cuenta no tenía el rol `DOCTOR`, su asignación se audita como `ROL_ASIGNADO`
  (`EXITOSO`, objeto `Usuario`). Un intento rechazado por falta de rol se audita como `ROL_ASIGNADO`
  (`DENEGADO`, objeto `Doctor`).

---

## Cambiar periodo laboral, intervalo y ventana

Actualiza a la vez el periodo laboral, la duración de las citas y la ventana de agendamiento.

**`PUT /api/doctor/{doctorId}/update-info`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |
| `laborStart` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Inicio del periodo laboral |
| `laborEnd` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Fin del periodo laboral |
| `appointmentInterval` | consulta | entero | Sí | — | Duración de la cita, en minutos. Mayor que cero |
| `bookingWindowWeeks` | consulta | entero | Sí | — | Ventana de agendamiento, en semanas. Mayor que cero |

**Cuerpo:** ninguno. Los datos viajan como parámetros de consulta.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/update-info?laborStart=2026-01-12&laborEnd=2027-06-30&appointmentInterval=30&bookingWindowWeeks=4" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `409` | `DATE_CONFLICT` | `laborEnd` es anterior a `laborStart` ("La fecha de finalización no puede ser anterior a la fecha de inicio") |
| `400` | `DOCTOR_VALIDATION_ERROR` | `bookingWindowWeeks` ≤ 0, `appointmentInterval` ≤ 0, o el intervalo no cabe en ninguno de los horarios del doctor |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falta un parámetro o tiene tipo inválido |

**Reglas de negocio** (`Doctor.updateInfo`)

- Las validaciones se aplican en este orden: fechas, ventana, intervalo y compatibilidad con los
  horarios.
- El intervalo debe caber en **al menos uno** de los horarios existentes (duración del horario ≥
  intervalo). El mensaje dice "algunos o todos los horarios", pero basta con que quepa en uno. Si el
  doctor no tiene horarios, no se comprueba.
- No exige que `laborEnd` sea futura (sí lo exige la activación) ni revisa las citas ya agendadas
  fuera del nuevo periodo.
- Un doctor activo sigue activo aunque la nueva configuración no le permita activarse.

---

## Desactivar un doctor

Desactiva un doctor, que deja de ofrecerse para agendar, y le revoca el rol `DOCTOR` en Keycloak.

**`PUT /api/doctor/{doctorId}/disable`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `doctorId` | ruta | UUID | Sí | — | Id de la persona del doctor |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/doctor/c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81/disable" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `DOCTOR_NOT_FOUND` | El doctor no existe |
| `409` | `DOCTOR_SCHEDULED_APPOINTMENTS` | El doctor tiene alguna cita `AGENDADA` ("No es posible deshabilitar el doctor porque aun tiene citas agendadas") |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falla la revocación del rol en Keycloak (excepción del módulo de usuarios) |

**Reglas de negocio** (`DoctorService.disableDoctor`)

- Cuenta cualquier cita `AGENDADA` del doctor, también las de fechas pasadas que nadie marcó como
  atendidas o no asistidas. Hay que cerrarlas o cancelarlas antes de desactivar.
- Al perder el rol `DOCTOR`, la cuenta deja de poder usar las operaciones de ese rol.
- **Auditoría:** si la cuenta tenía el rol `DOCTOR`, su revocación se audita como `ROL_REVOCADO`
  (`EXITOSO`, objeto `Usuario`). Un intento rechazado por falta de rol se audita como `ROL_REVOCADO`
  (`DENEGADO`, objeto `Doctor`).

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/doctor/{doctorId}/available-slots` | `400` por parámetros inválidos y `404` si el doctor no existe | `500` `INTERNAL_ERROR` (`module` `global`) en ambos casos |
| `GET /api/doctor/specialties-with-active-doctors` | No declara errores | `404` `NO_ACTIVE_DOCTORS` o `500` si ningún doctor tiene franjas |
| `PUT /api/doctor/{doctorId}/specialties` | No declara `400` | `400` `INVALID_ARGUMENT` si una especialidad no está en el catálogo |
| `PUT /api/doctor/{doctorId}/disable` | Su descripción dice que la desactivación "solo se realiza si el doctor aun tiene citas" | Es al revés: se rechaza con `409` si tiene citas `AGENDADA` |
| `PUT /api/doctor/{doctorId}/update-info` | Describe solo el cambio del periodo laboral | También cambia el intervalo y la ventana de agendamiento |
