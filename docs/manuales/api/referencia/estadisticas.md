# Estadísticas

Módulo `statistics`. Indicadores de citas para el panel de administración: citas atendidas por mes,
desglose mensual por doctor y por especialidad, tasa de cancelación o inasistencia y carga de trabajo
de un día.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/statistics` |
| Controlador | `statistics/api/StatisticsController.java` |
| Servicios | `statistics/application/StatisticsService.java`, `statistics/domain/StatisticsAssembler.java`; los conteos los hace `appointment/application/GetAppointmentStatisticsUseCaseImpl.java` |
| Manejador de errores | `statistics/exception/StatisticsExceptionHandler.java` (`module` `statistics`, o el de la excepción de origen) |
| Roles | `ADMIN` en todas las operaciones (anotación de clase) |
| Operaciones | 6 |

## Antes de empezar

- **Meses de 0 a 11.** En todas las respuestas, `month` es `0` para enero y `11` para diciembre.
- **Siempre 12 meses.** Las series mensuales traen los 12 meses del año, con `0` donde no hay datos.
- **Año.** Las operaciones con `year` solo aceptan años de 2023 a 2100. El mes de una cita es el de
  su fecha (`date`), no el de su creación.
- **Falta de rol:** `403` **sin cuerpo** (ver
  [autenticacion.md](../autenticacion.md#respuesta-403-sin-permiso)).
- **Errores de entrada:** este módulo sí responde `400` a los parámetros ausentes o con tipo inválido:

| HTTP | `errorCode` | Condición | `detail` |
| --- | --- | --- | --- |
| `400` | `MISSING_PARAMETER` | Falta un parámetro obligatorio | "El parámetro '{nombre}' es obligatorio" |
| `400` | `INVALID_PARAMETER` | Un parámetro no tiene el tipo esperado (por ejemplo `year=dos`) | "El parámetro '{nombre}' tiene un valor inválido: {valor}" |
| `400` | `INVALID_STATISTICS_YEAR` | `year` fuera de 2023–2100 (`module` `appointment`) | "Año inválido para estadísticas: {year}" |

- **Errores inesperados:** una excepción de negocio con estado 5xx conserva su código, pero `detail`
  es genérico ("Ocurrió un error inesperado en el servidor.").

## DTO de salida comunes

### `MonthlyBreakdownDto`

Desglose mensual por serie (doctores o especialidades).

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `series` | arreglo de cadenas | Nombres de las series, en el orden en que aparecen en `values` |
| `rows` | arreglo de `MonthlyValuesDto` | Los 12 meses |
| `rows[].month` | entero | Mes, de `0` a `11` |
| `rows[].values` | objeto | Conteo de cada serie en ese mes: la clave es el nombre de la serie |

```json
{
  "series": ["FISIOTERAPIA", "QUIROPRAXIA", "TERAPIA_NEURAL"],
  "rows": [
    { "month": 0, "values": { "FISIOTERAPIA": 12, "QUIROPRAXIA": 4, "TERAPIA_NEURAL": 20 } },
    { "month": 1, "values": { "FISIOTERAPIA": 9, "QUIROPRAXIA": 0, "TERAPIA_NEURAL": 17 } }
  ]
}
```

(El ejemplo muestra 2 de los 12 meses.)

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/statistics/years` | `ADMIN` | Años que se pueden consultar |
| `GET` | `/api/statistics/appointments/monthly` | `ADMIN` | Citas atendidas por mes |
| `GET` | `/api/statistics/appointments/by-doctor` | `ADMIN` | Citas por doctor y mes |
| `GET` | `/api/statistics/appointments/by-specialty` | `ADMIN` | Citas por especialidad y mes |
| `GET` | `/api/statistics/appointments/cancellation-rate` | `ADMIN` | Tasa de cancelación o inasistencia |
| `GET` | `/api/statistics/appointments/daily-workload` | `ADMIN` | Carga de trabajo de un día |

---

## Años que se pueden consultar

Devuelve los años con los que se puede filtrar, para poblar un selector.

**`GET /api/statistics/years`**

**Roles:** `ADMIN`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/years" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de enteros. Consultado en 2026:

```json
[2027, 2026, 2025, 2024, 2023]
```

**Errores:** ninguno propio.

**Reglas de negocio** (`StatisticsAssembler.availableYears`): desde el año siguiente al actual hasta
2023, en orden descendente. No depende de que haya citas en esos años.

---

## Citas atendidas por mes

Devuelve el total de citas `ATENDIDA` de cada mes del año.

**`GET /api/statistics/appointments/monthly`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `year` | consulta | entero | Sí | — | Año, de 2023 a 2100 |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/appointments/monthly?year=2026" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de 12 `MonthlyTotalDto` (`month`, `total`).

```json
[
  { "month": 0, "total": 36 },
  { "month": 1, "total": 26 },
  { "month": 2, "total": 0 }
]
```

(El ejemplo muestra 3 de los 12 meses.)

**Errores:** los de `year` descritos en [Antes de empezar](#antes-de-empezar).

**Reglas de negocio:** solo cuenta el estado `ATENDIDA`, de todos los doctores y especialidades.

---

## Citas por doctor y mes

Devuelve, para cada mes, cuántas citas tuvo cada doctor.

**`GET /api/statistics/appointments/by-doctor`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `year` | consulta | entero | Sí | — | Año, de 2023 a 2100 |
| `estado` | consulta | cadena | Sí | — | `AGENDADA` o `ATENDIDA` (se recorta y no distingue mayúsculas) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/appointments/by-doctor?year=2026&estado=ATENDIDA" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `MonthlyBreakdownDto`, con `series` = nombres de los doctores.

```json
{
  "series": ["Carlos Ruiz", "Laura Gómez"],
  "rows": [
    { "month": 0, "values": { "Carlos Ruiz": 14, "Laura Gómez": 22 } }
  ]
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_STATISTICS_STATE` | `estado` no es `AGENDADA` ni `ATENDIDA` ("Estado inválido para estadísticas: {estado}", `module` `appointment`) |

Además, los errores de `year` y de parámetros ausentes de [Antes de empezar](#antes-de-empezar).

**Reglas de negocio** (`GetAppointmentStatisticsUseCaseImpl.getMonthlyBreakdown`, `StatisticsAssembler.byDoctor`)

- **`estado=AGENDADA` cuenta todas las citas, en cualquier estado** (incluidas las canceladas): mide
  el volumen agendado. `estado=ATENDIDA` cuenta solo las atendidas.
- Solo aparecen los doctores con al menos una cita en el año con ese criterio.
- `series` va ordenada alfabéticamente por nombre.

---

## Citas por especialidad y mes

Devuelve, para cada mes, cuántas citas hubo de cada especialidad.

**`GET /api/statistics/appointments/by-specialty`**

**Roles:** `ADMIN`

**Parámetros:** los mismos que [Citas por doctor y mes](#citas-por-doctor-y-mes).

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/appointments/by-specialty?year=2026&estado=AGENDADA" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `MonthlyBreakdownDto`, con `series` = códigos de especialidad
(ver el ejemplo de [DTO de salida comunes](#monthlybreakdowndto)).

**Errores:** los mismos que [Citas por doctor y mes](#citas-por-doctor-y-mes).

**Reglas de negocio**

- Mismo criterio de `estado` que por doctor.
- Las series son los códigos de `SpecialtyCode` (no nombres para mostrar), en orden alfabético, y solo
  las que tienen citas en el año.

---

## Tasa de cancelación o inasistencia

Devuelve el porcentaje y la cantidad de citas canceladas o no asistidas, por mes y del año completo.

**`GET /api/statistics/appointments/cancellation-rate`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `year` | consulta | entero | Sí | — | Año, de 2023 a 2100 |
| `motivo` | consulta | cadena | Sí | — | `CANCELADA` o `NO_ASISTIO` (se recorta y no distingue mayúsculas) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/appointments/cancellation-rate?year=2026&motivo=NO_ASISTIO" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `CancellationRateDto`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `months` | arreglo de `MonthlyRateDto` | Los 12 meses |
| `months[].month` | entero | Mes, de `0` a `11` |
| `months[].rate` | entero | Porcentaje del mes, de 0 a 100 |
| `months[].count` | entero | Citas del mes con ese motivo |
| `yearRate` | entero | Porcentaje del año |
| `yearCount` | entero | Citas del año con ese motivo |

```json
{
  "months": [
    { "month": 0, "rate": 8, "count": 4 },
    { "month": 1, "rate": 0, "count": 0 }
  ],
  "yearRate": 6,
  "yearCount": 31
}
```

(El ejemplo muestra 2 de los 12 meses.)

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_STATISTICS_MOTIVO` | `motivo` no es `CANCELADA` ni `NO_ASISTIO` ("Motivo inválido para estadísticas: {motivo}. Valores permitidos: CANCELADA o NO_ASISTIO") |

Además, los errores de `year` y de parámetros ausentes de [Antes de empezar](#antes-de-empezar).

**Reglas de negocio** (`StatisticsDtoMapper.toCancellationData`, `StatisticsAssembler.cancellationRate`)

- `rate` = `round(count × 100 / total)`, donde `total` es el número de citas del mes **en todos los
  estados**. Si no hay citas, la tasa es `0`.
- `yearRate` se calcula con los totales del año, no como promedio de los meses.
- Las tasas se redondean al entero más cercano.

---

## Carga de trabajo de un día

Devuelve cuántas citas tiene cada doctor en una fecha, con el total del día, el promedio y un nivel de
carga por doctor.

**`GET /api/statistics/appointments/daily-workload`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `date` | consulta | fecha (`yyyy-MM-dd`) | Sí | — | Día consultado |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/statistics/appointments/daily-workload?date=2026-12-02" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `DailyWorkloadDto`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `dayTotal` | entero | Citas del día, sin las canceladas |
| `averagePerDoctor` | número | Promedio por doctor con citas, redondeado a entero (se serializa con decimal, por ejemplo `6.0`) |
| `doctors` | arreglo de `DoctorWorkloadDto` | Un elemento por doctor, ordenado por nombre |
| `doctors[].doctor` | cadena | Nombre del doctor |
| `doctors[].total` | entero | Citas del doctor ese día, sin las canceladas |
| `doctors[].level` | `WorkloadLevel` | `SIN_CITAS`, `NORMAL`, `ALTA` o `SOBRECARGA` |

```json
{
  "dayTotal": 18,
  "averagePerDoctor": 9.0,
  "doctors": [
    { "doctor": "Ana Torres", "total": 0, "level": "SIN_CITAS" },
    { "doctor": "Carlos Ruiz", "total": 6, "level": "NORMAL" },
    { "doctor": "Laura Gómez", "total": 12, "level": "ALTA" }
  ]
}
```

**Errores:** `400` `MISSING_PARAMETER` si falta `date` y `400` `INVALID_PARAMETER` si no tiene
formato `yyyy-MM-dd`.

**Reglas de negocio** (`StatisticsAssembler.dailyWorkload`)

- Cuenta las citas de la fecha en cualquier estado salvo `CANCELADA`.
- Incluye a todos los doctores **activos**, con `0` si no tienen citas, y además a cualquier doctor
  inactivo que tenga citas ese día.
- `averagePerDoctor` = `round(dayTotal / doctores con al menos una cita)`; `0` si nadie tiene citas.
- Nivel de cada doctor, comparando su `total` con el promedio:

| Nivel | Condición |
| --- | --- |
| `SIN_CITAS` | `total` = 0 |
| `SOBRECARGA` | `total` ≥ 2 × promedio |
| `ALTA` | `total` > 1,3 × promedio |
| `NORMAL` | En otro caso |

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/statistics/appointments/cancellation-rate` | Se resume como "Tasa de no asistencia" | Calcula la tasa de `CANCELADA` o de `NO_ASISTIO`, según `motivo` |
| `GET /api/statistics/appointments/by-doctor`, `by-specialty` | `estado` es una cadena libre | Solo admite `AGENDADA` o `ATENDIDA`, y `AGENDADA` cuenta todas las citas |
