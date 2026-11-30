# Exportación de reportes

Referencia de los archivos que generan las dos operaciones de exportación del módulo de reportes:
cabeceras HTTP, nombre del archivo y contenido de cada formato. Los parámetros, errores y reglas de
negocio de las operaciones están en [referencia/reportes.md](referencia/reportes.md).

| Operación | Contenido | Generadores |
| --- | --- | --- |
| `POST /api/reports/appointments/export` | Citas de hoy de un doctor, con columnas elegidas | `report/domain/CsvExporter.java`, `ExcelExporter.java`, `PdfExporter.java` (método `export`) |
| `POST /api/reports/scheduler/export` | Agenda de todos los doctores en una fecha | Los mismos generadores (método `exportScheduler`) |

## Formatos

El formato se elige con el campo `format` del cuerpo (`ExportFormat`):

| `format` | Biblioteca | Archivo |
| --- | --- | --- |
| `CSV` | Apache Commons CSV (`CSVFormat.DEFAULT`) | Texto separado por comas |
| `EXCEL` | Apache POI (`XSSFWorkbook`) | Libro de Excel `.xlsx` con una hoja |
| `PDF` | OpenPDF (`com.lowagie.text`) | Documento A4 vertical |

## Cabeceras de la respuesta

Las dos operaciones responden `200 OK` con el archivo como cuerpo y estas cabeceras
(`report/api/ReportController.java`):

| `format` | `Content-Type` | Extensión |
| --- | --- | --- |
| `EXCEL` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `.xlsx` |
| `PDF` | `application/pdf` | `.pdf` |
| `CSV` | `text/csv; charset=UTF-8` | `.csv` |

| Cabecera | Valor |
| --- | --- |
| `Content-Disposition` | `form-data; name="attachment"; filename="{nombre}"` |
| `Content-Length` | Tamaño del archivo en bytes |

`Content-Disposition` se arma con `HttpHeaders.setContentDispositionFormData("attachment", nombre)`,
que produce el tipo `form-data`, no `attachment`. Los navegadores no lo tratan como descarga: el
frontend debe leer el cuerpo como `Blob` y guardarlo con el nombre de archivo. Para obtener el
nombre, lea el parámetro `filename` de la cabecera.

### Nombre del archivo

| Operación | Nombre | Ejemplo |
| --- | --- | --- |
| `POST /api/reports/appointments/export` | `citas-{fecha de hoy}{extensión}` | `citas-2026-11-30.xlsx` |
| `POST /api/reports/scheduler/export` | `agenda-{date de la petición}{extensión}` | `agenda-2026-12-02.pdf` |

Las fechas van en formato `yyyy-MM-dd`. "Hoy" es la fecha de la JVM del backend (ver
[convenciones.md](convenciones.md#zona-horaria)).

### Ejemplo de descarga

```bash
curl -X POST "http://localhost:8080/api/reports/scheduler/export" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "date": "2026-12-02", "format": "CSV" }' \
  -D cabeceras.txt \
  --output agenda-2026-12-02.csv
```

Si la petición falla, el cuerpo es un `ProblemDetail` en JSON, no un archivo: compruebe el código
HTTP antes de guardar el cuerpo. Con `curl`, añada `--fail` para no escribir el error en el archivo.

## Valores en los archivos

En los tres formatos, todos los valores se escriben como texto:

| Dato | Formato | Ejemplo |
| --- | --- | --- |
| Fecha | `yyyy-MM-dd` | `2026-11-30` |
| Hora | `HH:mm`, con segundos solo si no son cero (`LocalTime.toString`) | `08:30` |
| Especialidad | Código de `SpecialtyCode` | `TERAPIA_NEURAL` |
| Estado de la cita | Código de `AppointmentState` | `AGENDADA` |
| Valor ausente | Cadena vacía | |

Las horas de los archivos no llevan segundos cuando son cero, a diferencia de las respuestas JSON de la
API, que usan `HH:mm:ss`.

## Reporte de las citas de un doctor

`POST /api/reports/appointments/export`.

### Columnas del reporte de un doctor

Las columnas se eligen en el campo `columns` (`ReportColumn`) y aparecen **en el orden en que se
envían**. El encabezado de cada columna es su etiqueta (`report/dtos/ReportColumn.java`,
`report/util/ReportRowMapper.java`):

| `ReportColumn` | Encabezado | Contenido |
| --- | --- | --- |
| `FECHA_CITA` | Fecha de la Cita | Fecha de la cita |
| `HORA_CITA` | Hora de la cita | Hora de inicio |
| `NOMBRE_PACIENTE` | Nombre del paciente | Nombres y apellidos del paciente |
| `DOCUMENTO_IDENTIDAD` | Documento | Número de documento del paciente |
| `TELEFONO_PACIENTE` | Telefono del paciente | Celular del paciente |
| `NOMBRE_MEDICO` | Nombre del Médico | Nombre del doctor del reporte (igual en todas las filas) |
| `ESPECIALIDAD` | Especialidad | Especialidad de la cita |
| `ESTADO_CITA` | Estado de la Cita | Estado de la cita |

Los encabezados se escriben tal como están en el código, con sus mayúsculas y sin tilde en
"Telefono".

Hay una fila por cita. El orden de las filas no está garantizado.

### CSV

```text
Dr(a). Laura Gómez | Total citas: 2 | Fecha: 2026-11-30
Hora de la cita,Nombre del paciente,Documento,Estado de la Cita
08:00,María José Pérez Ruiz,1061234567,AGENDADA
08:30,Santiago Muñoz Rivera,1061987654,AGENDADA
```

- Codificación UTF-8 **con BOM** (`EF BB BF`) al inicio, para que Excel reconozca los acentos.
- Formato `CSVFormat.DEFAULT`: separador coma, fin de línea `CRLF`, y comillas dobles solo en los
  valores que lo necesitan (por ejemplo, un nombre que contenga una coma).
- Fila 1: título `Dr(a). {doctor} | Total citas: {n} | Fecha: {hoy}`, en una sola celda.
- Fila 2: encabezados de las columnas elegidas.
- Desde la fila 3: una fila por cita.

### Excel

- Una hoja llamada **"Citas del día"**.
- Fila 1: título `Dr(a). {doctor}  |  Total citas: {n}  |  Fecha: {hoy}` (separadores con dos
  espacios), en negrita sobre fondo verde claro, con las celdas combinadas a lo ancho de las columnas.
- Fila 2: encabezados en negrita, texto blanco sobre fondo verde, centrados.
- Desde la fila 3: una fila por cita, con bordes finos.
- El ancho de las columnas se ajusta al contenido.

### PDF

- Página A4 vertical, con márgenes de 30 pt a los lados, 40 pt arriba y 30 pt abajo.
- Título centrado **"Reporte de Citas Diarias"** (Helvetica negrita, 14 pt).
- Subtítulo centrado `Dr(a). {doctor}   |   Fecha: {hoy}   |   Total citas: {n}`.
- Tabla a todo el ancho: encabezados en blanco sobre verde oscuro y filas con fondo alterno blanco y
  gris claro (Helvetica 8 pt). El ancho de cada columna se asigna según el tipo de dato.
- Pie alineado a la derecha: `Generado automáticamente  •  Total de registros: {n}`.

### Lista de columnas vacía

`columns` vacío pasa la validación:

| `format` | Resultado |
| --- | --- |
| `CSV` | Archivo con el título, una línea de encabezados vacía y una línea vacía por cita |
| `EXCEL` | Archivo con el título y filas sin celdas |
| `PDF` | Error `500` `INTERNAL_ERROR`: una tabla de cero columnas no se puede crear |

## Agenda de todos los doctores en una fecha

`POST /api/reports/scheduler/export`. No tiene columnas elegibles: hay **una columna por doctor**,
encabezada con su nombre, y debajo los nombres de sus pacientes en orden de hora de la cita. Cuando un
doctor tiene menos citas que otro, sus celdas sobrantes quedan vacías. El orden de las columnas de
doctores no está garantizado.

Incluye las citas `AGENDADA`, `ATENDIDA` y `NO_ASISTIO` de la fecha. Los nombres de paciente son
"nombres apellidos"; la hora no aparece en el archivo.

### Advertencia de agenda abierta

Si en la fecha aún queda alguna franja libre con algún doctor activo, el archivo incluye este aviso:

```text
⚠ ADVERTENCIA: Aún existen horarios disponibles para esta fecha. Este documento puede estar sujeto a desactualizaciones.
```

Para fechas pasadas nunca aparece (ver
[reportes.md](referencia/reportes.md#saber-si-quedan-franjas-libres-en-una-fecha)).

### CSV

```text
⚠ ADVERTENCIA: Aún existen horarios disponibles para esta fecha. Este documento puede estar sujeto a desactualizaciones.

Laura Gómez,Carlos Ruiz
María José Pérez Ruiz,Andrés Castillo Mora
Santiago Muñoz Rivera,
```

- UTF-8 con BOM, `CSVFormat.DEFAULT`.
- Si aplica: la advertencia y una línea en blanco.
- Una fila con los nombres de los doctores.
- Una fila por posición: en la fila *i*, el *i*-ésimo paciente de cada doctor.
- **No tiene título** con la fecha ni totales: a diferencia de Excel y PDF, el CSV solo identifica la
  fecha por el nombre del archivo.

### Excel

- Una hoja llamada **"Agenda {date}"** (por ejemplo, "Agenda 2026-12-02").
- Si aplica: fila con la advertencia (negrita, rojo oscuro sobre amarillo claro, combinada a lo
  ancho) y una fila en blanco.
- Fila de título `Agenda de Citas por Médico  |  Fecha: {date}  |  Total médicos: {m}  |  Total citas: {n}`,
  combinada a lo ancho.
- Una fila en blanco.
- Fila de encabezados con los nombres de los doctores (texto blanco sobre verde).
- Filas con los pacientes, con bordes finos.
- El ancho de las columnas se ajusta al contenido.

### PDF

- Página A4 vertical.
- Título centrado **"Agenda de Citas por Médico"**.
- Si aplica: la advertencia, centrada, en rojo.
- Subtítulo centrado `Fecha: {date}   |   Total médicos: {m}   |   Total citas: {n}`.
- Tabla a todo el ancho con una columna por doctor (encabezados en Helvetica negrita 13 pt) y filas
  alternas blanco y gris claro.
- Pie alineado a la derecha: `Generado automáticamente  •  Total de registros: {n}`, donde `n` es
  el total de citas.

El PDF usa la fuente estándar Helvetica, que no incluye el símbolo `⚠`; es posible que no se vea en
el aviso [VERIFICAR].
