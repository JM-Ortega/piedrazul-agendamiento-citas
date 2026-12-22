# Reportes

Módulo `report`. Genera archivos descargables (CSV, Excel o PDF) con las citas del día de un doctor
o con la agenda consolidada de todos los doctores en una fecha, y consulta si quedan franjas libres
en una fecha.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/reports` |
| Controlador | `report/api/ReportController.java` |
| Servicio | `report/application/ReportService.java` |
| Generadores | `report/domain/CsvExporter.java`, `ExcelExporter.java`, `PdfExporter.java` |
| Manejador de errores | `report/exception/ReportExceptionHandler.java` (`module` `Report`, con mayúscula inicial) |
| Roles | `SCHEDULER` o `DOCTOR` en todas las operaciones (anotación de clase) |
| Operaciones | 3 |

El formato de los archivos (cabeceras HTTP, nombre del archivo y contenido de cada formato) está en
[exportacion.md](../exportacion.md).

## Antes de empezar

- **Falta de rol:** `403` **sin cuerpo** (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de validación:** este módulo no tiene manejador de validación. Un cuerpo que no cumple
  las anotaciones responde `500` `INTERNAL_SERVER_ERROR`, no `400` (ver
  [convenciones.md](../convenciones.md#casos-en-que-el-estado-no-corresponde-al-error)).
- **Errores de entrada:** un parámetro obligatorio ausente responde `500` `INTERNAL_SERVER_ERROR`; un
  parámetro con tipo inválido o un JSON mal formado (por ejemplo, un `format` inexistente), `500`
  `INTERNAL_ERROR`.
- **Respuesta binaria.** Las exportaciones responden `200 OK` con el archivo en el cuerpo, no con
  JSON. Los errores sí son `ProblemDetail` en JSON: compruebe el código HTTP antes de guardar el
  cuerpo como archivo.
- "Hoy" se evalúa con la zona horaria de la JVM (ver [convenciones.md](../convenciones.md#zona-horaria)).

## DTO de salida comunes

### `AvailabilityResponseDto`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `hasAvailabilitySlots` | booleano | `true` si algún doctor activo tiene al menos una franja libre en la fecha |

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/reports/scheduler/availability` | `SCHEDULER`, `DOCTOR` | Saber si quedan franjas libres en una fecha |
| `POST` | `/api/reports/appointments/export` | `SCHEDULER`, `DOCTOR` | Exportar las citas de hoy de un doctor |
| `POST` | `/api/reports/scheduler/export` | `SCHEDULER`, `DOCTOR` | Exportar la agenda de todos los doctores en una fecha |

---

## Saber si quedan franjas libres en una fecha

Indica si en una fecha queda alguna franja libre con algún doctor activo. El frontend lo usa para
advertir que una agenda exportada todavía puede cambiar.

**`GET /api/reports/scheduler/availability`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `date` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Fecha consultada |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/reports/scheduler/availability?date=2026-12-02" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `AvailabilityResponseDto`.

```json
{ "hasAvailabilitySlots": true }
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `date` |
| `500` | `INTERNAL_ERROR` | `date` no tiene formato `yyyy-MM-dd` |

**Reglas de negocio** (`AppointmentExternalServiceImpl.hasAvailableSlots`)

- Una fecha anterior a hoy responde `false`.
- Para hoy o una fecha futura, responde `true` si la fecha figura entre las fechas disponibles de
  algún doctor activo, calculadas como se describe en
  [doctores.md](doctores.md#cómo-se-calculan-las-fechas-y-franjas-disponibles). Por eso, una fecha
  fuera de la ventana de agendamiento de todos los doctores responde `false`.

---

## Exportar las citas de hoy de un doctor

Genera un archivo con las citas **del día actual** de un doctor, con las columnas elegidas.

**`POST /api/reports/appointments/export`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros:** ninguno.

**Cuerpo** (`ExportRequestDto`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `idDoctor` | UUID | Obligatorio ("El id del medico es obligatorio"). Id de la persona del doctor |
| `format` | `ExportFormat` | Obligatorio ("Debe elegir el formato de exportacion"): `CSV`, `EXCEL` o `PDF` |
| `columns` | arreglo de `ReportColumn` | Obligatorio ("Debe seleccionar al menos una columna para exportar"). Una lista vacía pasa la validación. Valores en [exportacion.md](../exportacion.md#columnas-del-reporte-de-un-doctor) |
| `state` | `AppointmentStateFilter` | Opcional: `AGENDADA`, `REPROGRAMADA`, `CANCELADA`, `NO_ASISTIO` o `ATENDIDA`. Sin él se exportan todos los estados |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/reports/appointments/export" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "idDoctor": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
    "format": "EXCEL",
    "columns": ["HORA_CITA", "NOMBRE_PACIENTE", "DOCUMENTO_IDENTIDAD", "ESPECIALIDAD", "ESTADO_CITA"],
    "state": "AGENDADA"
  }' \
  --output citas.xlsx
```

**Respuesta exitosa:** `200 OK`, el archivo en el cuerpo.

| Cabecera | Valor |
| --- | --- |
| `Content-Type` | Según `format` (ver [exportacion.md](../exportacion.md#cabeceras-de-la-respuesta)) |
| `Content-Disposition` | `form-data; name="attachment"; filename="citas-{fecha de hoy}{extensión}"` |
| `Content-Length` | Tamaño del archivo en bytes |

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `idDoctor`, `format` o `columns` (validación sin manejador propio) |
| `500` | `INTERNAL_ERROR` | `format`, `state` o una columna no son valores válidos del enum |
| `404` | `NO_APPOINTMENTS_TODAY` | El doctor no tiene citas hoy con el filtro de estado indicado ("No hay citas registradas para el día {hoy}"). También si el doctor no existe |

**Reglas de negocio** (`ReportService.export`)

- **Siempre es el día actual.** No hay parámetro de fecha: el reporte contiene las citas de hoy.
- **Cualquier doctor.** Un usuario `DOCTOR` puede exportar las citas de otro doctor: no se compara
  `idDoctor` con el token.
- Las columnas aparecen en el orden en que llegan en `columns`.
- El orden de las filas no está garantizado (la consulta no ordena).
- Una lista de columnas vacía genera un CSV o un Excel sin columnas, pero con `format` = `PDF`
  responde `500` `INTERNAL_ERROR` (ver
  [exportacion.md](../exportacion.md#lista-de-columnas-vacía)).

---

## Exportar la agenda de todos los doctores en una fecha

Genera un archivo con la agenda consolidada de una fecha: una columna por doctor y, debajo, sus
pacientes en orden de hora.

**`POST /api/reports/scheduler/export`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros:** ninguno.

**Cuerpo** (`SchedulerRequestDto`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `date` | fecha (`yyyy-MM-dd`) | Obligatorio ("La fecha es obligatoria"). Puede ser pasada, presente o futura |
| `format` | `ExportFormat` | Obligatorio ("El formato de exportacion es obligatorio"): `CSV`, `EXCEL` o `PDF` |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/reports/scheduler/export" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "date": "2026-12-02", "format": "PDF" }' \
  --output agenda.pdf
```

**Respuesta exitosa:** `200 OK`, el archivo en el cuerpo.

| Cabecera | Valor |
| --- | --- |
| `Content-Type` | Según `format` (ver [exportacion.md](../exportacion.md#cabeceras-de-la-respuesta)) |
| `Content-Disposition` | `form-data; name="attachment"; filename="agenda-{date}{extensión}"` |
| `Content-Length` | Tamaño del archivo en bytes |

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_SERVER_ERROR` | Falta `date` o `format` (validación sin manejador propio) |
| `500` | `INTERNAL_ERROR` | `date` mal formada o `format` inexistente |
| `404` | `NO_APPOINTMENTS_TODAY` | No hay citas `AGENDADA`, `ATENDIDA` ni `NO_ASISTIO` en la fecha ("No hay citas registradas para el día {date}") |

**Reglas de negocio** (`ReportService.exportScheduler`)

- Incluye las citas en estado `AGENDADA`, `ATENDIDA` o `NO_ASISTIO`; las canceladas y reprogramadas
  no aparecen.
- Agrupa por doctor; dentro de cada doctor, los pacientes van ordenados por hora de la cita. El orden
  de las columnas de doctores no está garantizado.
- Solo aparecen los doctores con al menos una cita ese día.
- **Advertencia.** Si en la fecha todavía queda alguna franja libre (la misma comprobación que
  [Saber si quedan franjas libres](#saber-si-quedan-franjas-libres-en-una-fecha)), el archivo incluye
  un aviso de que la agenda puede cambiar. Para fechas pasadas nunca aparece.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| Las tres | `400` para datos o fechas inválidos | `500` (`INTERNAL_SERVER_ERROR` o `INTERNAL_ERROR`) |
| Exportaciones | No declaran `404` | `404` `NO_APPOINTMENTS_TODAY` si no hay citas |
| Exportaciones | Respuesta `*/*` sin tipo concreto | Archivo con el `Content-Type` del formato pedido |
| `POST /api/reports/appointments/export` | Se describe como "histórico de citas" | Solo exporta las citas del día actual |
| `GET /api/reports/scheduler/availability` | Se describe como "métricas de disponibilidad y ocupación" | Devuelve un único booleano |
