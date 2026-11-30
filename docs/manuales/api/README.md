# Manual de la API REST del backend de Piedra Azul

Este manual describe la API REST que expone el backend de Piedra Azul (Spring Boot): cómo
autenticarse, qué convenciones siguen las peticiones y respuestas, y el contrato de cada
operación con sus reglas de negocio y errores.

## Público

- **Desarrolladores del frontend** que consumen la API desde la SPA en Angular.
- **Desarrolladores del backend** que mantienen o amplían los controladores y necesitan conocer
  el contrato vigente.

Se da por hecho que el lector conoce HTTP, JSON y los conceptos básicos de OAuth 2.0 / OpenID
Connect.

## Alcance

El manual cubre las **68 operaciones** publicadas bajo `/api/**` por 11 controladores, agrupadas en
**10 módulos**:

| Módulo | Prefijo | Controlador | Operaciones | Referencia |
| --- | --- | --- | --- | --- |
| Citas | `/api/appointments` | `AppointmentController` | 14 | [citas.md](referencia/citas.md) |
| Controles médicos | `/api/medical-check-up` | `MedicalCheckupController` | 2 | [controles-medicos.md](referencia/controles-medicos.md) |
| Doctores | `/api/doctor` | `DoctorController` | 10 | [doctores.md](referencia/doctores.md) |
| Horarios | `/api/doctor/schedules` | `ScheduleController` | 4 | [horarios.md](referencia/horarios.md) |
| Descansos | `/api/doctor/time-off` | `DoctorTimeOffController` | 3 | [descansos.md](referencia/descansos.md) |
| Pacientes | `/api/patients` | `PatientController` | 16 | [pacientes.md](referencia/pacientes.md) |
| Usuarios | `/api/user` | `UserController` | 8 | [usuarios.md](referencia/usuarios.md) |
| Auditoría | `/api/audit`, `/api/audit/catalog/filters` | `AuditController`, `AuditFilterCatalogController` | 2 | [auditoria.md](referencia/auditoria.md) |
| Reportes | `/api/reports` | `ReportController` | 3 | [reportes.md](referencia/reportes.md) |
| Estadísticas | `/api/statistics` | `StatisticsController` | 6 | [estadisticas.md](referencia/estadisticas.md) |

Quedan fuera del alcance los endpoints de Actuator (`/actuator/**`), la especificación OpenAPI y
Swagger UI, salvo las menciones necesarias para usarlos, y la API de administración de Keycloak,
que el backend usa internamente.

### URL base

| Entorno | URL base de la API | Emisor de tokens (Keycloak) | Fuente |
| --- | --- | --- | --- |
| Desarrollo local | `http://localhost:8080` | `http://localhost:8180/realms/piedrazul` | `application.yaml`, [`environment.development.ts`](../../../frontend/src/environments/environment.development.ts) |
| Producción | `https://api.piedrazul.org` | `https://auth.piedrazul.org/realms/piedrazul` | [`environment.ts`](../../../frontend/src/environments/environment.ts), `infra/ansible/inventories/prod` (`base_domain`, `api_public_domain`, `kc_hostname`) |

El backend no define *context path*: todas las rutas de negocio empiezan por `/api/`. El dominio
de producción es el que declaran el repositorio y la configuración del frontend; no equivale a una
comprobación del entorno en vivo.

## Versión que describe este manual

El manual describe el backend del commit `5f38ea1b` (rama `develop`).

Si el código cambia, el manual debe actualizarse en el mismo cambio: el código es la fuente de
verdad y, ante cualquier discrepancia, prevalece sobre este documento.

## Especificación OpenAPI y Swagger UI

El backend genera la especificación con Springdoc. Solo está disponible con un perfil activo que
cumpla `dev & !prod` (`application.yaml`, sección `springdoc`): con `prod` activo, sin perfil o con
otro perfil, ni la especificación ni la interfaz existen.

Con el perfil `dev`, sin autenticación:

| Recurso | Ruta |
| --- | --- |
| Swagger UI | `http://localhost:8080/swagger-ui.html` |
| Especificación JSON | `http://localhost:8080/v3/api-docs` |
| Especificación YAML | `http://localhost:8080/v3/api-docs.yaml` |

Swagger UI declara el esquema de seguridad `KeycloakToken` (HTTP `bearer`, formato JWT): pegue un
token de acceso obtenido como se explica en [primeros-pasos.md](primeros-pasos.md) para probar las
operaciones protegidas.

### Regenerar `openapi.json`

La especificación no se versiona con el manual: se genera bajo demanda desde el backend en
ejecución. Para obtenerla en `docs/manuales/openapi.json`:

1. Levante PostgreSQL y Keycloak y exporte las variables de entorno como se indica en el
   [README raíz](../../../README.md#desarrollo-local) (pasos 1 a 3).
2. Arranque el backend con el perfil `dev`:

   ```bash
   cd backend
   ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
   ```

3. Desde la raíz del repositorio, descargue la especificación:

   ```bash
   curl http://localhost:8080/v3/api-docs -o docs/manuales/openapi.json
   ```

La especificación generada difiere del comportamiento real en puntos conocidos, que este manual
documenta según el código:

- Declara `KeycloakToken` como requisito global de todas las operaciones, pero seis rutas son
  públicas (ver [autenticacion.md](autenticacion.md#rutas-públicas)).
- No refleja las restricciones de rol (`@PreAuthorize`) ni los errores que producen los servicios y
  los manejadores de excepciones.
- Algunos `operationId` llevan sufijos generados para evitar duplicados (`create_1`,
  `getByDoctor_1`, `findMe_1`); no son nombres estables.

## Índice

Organizado según [Diátaxis](https://diataxis.fr/): tutorial, guías prácticas, referencia y
explicación.

### Tutorial

- [Primeros pasos](primeros-pasos.md): levantar el backend en local, obtener un token de Keycloak y
  hacer la primera petición autenticada.

### Guías prácticas

- [Guías](guias.md): flujos de punta a punta con las peticiones en orden.
  - Agendar una cita.
  - Reagendarla.
  - Marcarla como atendida con control médico.
  - Exportar la agenda del día.

### Referencia

- [Convenciones](convenciones.md): formato de datos, fechas y zona horaria, paginación, formato de
  error (`ProblemDetail`, RFC 9457) y códigos HTTP.
- [Exportación](exportacion.md): formatos CSV, Excel y PDF.
- Operaciones por módulo:
  - [Citas](referencia/citas.md)
  - [Controles médicos](referencia/controles-medicos.md)
  - [Doctores](referencia/doctores.md)
  - [Horarios](referencia/horarios.md)
  - [Descansos](referencia/descansos.md)
  - [Pacientes](referencia/pacientes.md)
  - [Usuarios](referencia/usuarios.md)
  - [Auditoría](referencia/auditoria.md)
  - [Reportes](referencia/reportes.md)
  - [Estadísticas](referencia/estadisticas.md)

### Explicación

- [Autenticación y autorización](autenticacion.md): Keycloak como emisor, flujo del frontend, roles
  y respuestas `401` y `403`.

## Documentación relacionada

| Tema | Documento |
| --- | --- |
| Arquitectura | [`docs/architecture/overview.md`](../../architecture/overview.md) |
| Decisión sobre Keycloak y JWT | [ADR-001](../../decisions/ADR-001%20Autenticacion%20y%20autorizacion%20centralizada%20con%20Keycloak%20y%20JWT.md) |
| Manejo de excepciones en el backend | [`MANEJO_DE_EXCEPCIONES.md`](../../development/MANEJO_DE_EXCEPCIONES.md) |
