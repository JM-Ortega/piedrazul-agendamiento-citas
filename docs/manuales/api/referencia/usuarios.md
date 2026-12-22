# Usuarios

Módulo `user`. Administración de cuentas de acceso: alta de usuarios del sistema con sus roles
(incluido el alta de doctores), listados de usuarios, asignación del rol de agendador a doctores y
activación de las cuentas de los pacientes.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/user` |
| Controlador | `user/api/UserController.java` |
| Servicios | `user/application/CreateAccountUseCase.java`, `user/application/UserService.java` |
| Manejador de errores | `user/api/UserExceptionHandler.java` (`module` `user`); lo que no atiende pasa a `shared/GlobalErrorAdvice.java` (`module` `global`) |
| Roles | `ADMIN` en todas las operaciones (anotación de clase) |
| Operaciones | 8 |

## Antes de empezar

- **Cuentas en Keycloak.** Las cuentas viven en Keycloak (realm `piedrazul`); el backend las
  administra con el cliente `piedrazul-backend` (ver
  [autenticacion.md](../autenticacion.md#cliente-y-flujo-que-usa-el-frontend)). El nombre de usuario
  de cada cuenta es el número de documento de la persona.
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED`.
- **Excepciones de otros módulos:** este manejador solo atiende las excepciones del módulo `user`.
  Los errores de negocio de doctores o pacientes que ocurren en estas operaciones responden `500`
  `INTERNAL_ERROR` con `module` `global` y pierden su código (ver
  [convenciones.md](../convenciones.md#casos-en-que-el-estado-no-corresponde-al-error)). Las tablas
  de errores lo indican.
- **Errores de entrada:** un UUID inválido en la ruta, un valor de enum inexistente o un JSON mal
  formado responden `500` `INTERNAL_ERROR` con `module` `global`.
- **Errores de validación:** `400` `VALIDATION_ERROR`, con todos los mensajes unidos por `"; "`.
- **Keycloak:** cualquier operación puede responder `502` `KEYCLOAK_EXCEPTION` si Keycloak falla.

## DTO de salida comunes

### `SystemUserResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la cuenta en Keycloak |
| `firstName` | cadena | Nombres, según Keycloak |
| `lastName` | cadena | Apellidos, según Keycloak |
| `documentId` | cadena | Nombre de usuario (número de documento) |
| `roles` | arreglo de cadenas | Roles del realm, sin `PATIENT` ni `default-roles-piedrazul` |

### `SystemDoctorResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID o `null` | Id de la **persona** del doctor (el `doctorId` de [doctores.md](doctores.md)); `null` si la cuenta no está vinculada a una persona |
| `firstName` | cadena | Nombres, según Keycloak |
| `lastName` | cadena | Apellidos, según Keycloak |
| `documentId` | cadena | Nombre de usuario (número de documento) |
| `roles` | arreglo de cadenas | Roles del realm, sin `PATIENT` ni `default-roles-piedrazul` |
| `specialties` | arreglo de cadenas | Especialidades del doctor |

### `SystemPatientResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la persona del paciente; el que reciben `activate` y `deactivate` |
| `firstName` | cadena | Nombres |
| `lastName` | cadena | Apellidos |
| `documentId` | cadena | Número de documento |
| `accountEnabled` | booleano | `true` si la cuenta de Keycloak está activa |

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/user/system-users` | `ADMIN` | Usuarios del personal (doctores y agendadores) |
| `GET` | `/api/user/system-doctors` | `ADMIN` | Usuarios con rol `DOCTOR` |
| `GET` | `/api/user/patients` | `ADMIN` | Pacientes con cuenta y su estado |
| `POST` | `/api/user/users` | `ADMIN` | Crear un usuario con sus roles |
| `POST` | `/api/user/{document}/give-doctor-scheduler` | `ADMIN` | Dar el rol `SCHEDULER` a un doctor |
| `DELETE` | `/api/user/{document}/revoke-doctor-scheduler` | `ADMIN` | Quitar el rol `SCHEDULER` a un doctor |
| `PUT` | `/api/user/patients/{patientId}/activate` | `ADMIN` | Activar la cuenta de un paciente |
| `PUT` | `/api/user/patients/{patientId}/deactivate` | `ADMIN` | Desactivar la cuenta de un paciente |

---

## Usuarios del personal

Devuelve una página con los usuarios que tienen el rol `DOCTOR` o `SCHEDULER`.

**`GET /api/user/system-users`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `9` | Tamaño de página |
| `sort` | consulta | cadena | No | `firstName,asc` | `firstName`, `lastName` o `documentId` (sin distinguir mayúsculas), con `asc` o `desc`. Otro valor ordena por `firstName` |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/user/system-users?page=0&size=9&sort=lastName,asc" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<SystemUserResponse>`.

```json
{
  "content": [
    {
      "id": "8b2e4f60-1c3d-4a7e-9f05-6d8c2b1a3e47",
      "firstName": "Laura",
      "lastName": "Gómez",
      "documentId": "1061555444",
      "roles": ["DOCTOR", "SCHEDULER"]
    }
  ],
  "pageNumber": 0,
  "pageSize": 9,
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
| `502` | `KEYCLOAK_EXCEPTION` | Falla la consulta a Keycloak |

**Reglas de negocio** (`UserService.getSystemUsers`, `KeycloakUserClient.getSystemUsers`)

- Solo incluye a los miembros de los roles `DOCTOR` y `SCHEDULER`. Los usuarios que solo tienen
  `ADMIN`, `AUDITOR` o `PATIENT` **no aparecen**, aunque la descripción de la especificación dice
  "todos los usuarios registrados".
- Carga todos esos usuarios de Keycloak y ordena y pagina en memoria.
- `documentId` se ordena numéricamente, usando solo los dígitos del nombre de usuario.

---

## Usuarios con rol de doctor

Devuelve una página con los usuarios que tienen el rol `DOCTOR` y sus especialidades.

**`GET /api/user/system-doctors`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `5` | Tamaño de página |
| `sort` | consulta | cadena | No | `firstName,asc` | Igual que en [Usuarios del personal](#usuarios-del-personal) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/user/system-doctors?page=0&size=5" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<SystemDoctorResponse>`.

```json
{
  "content": [
    {
      "id": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
      "firstName": "Laura",
      "lastName": "Gómez",
      "documentId": "1061555444",
      "roles": ["DOCTOR", "SCHEDULER"],
      "specialties": ["TERAPIA_NEURAL", "FISIOTERAPIA"]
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

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `502` | `KEYCLOAK_EXCEPTION` | Falla la consulta a Keycloak |

**Reglas de negocio**

- Solo aparecen los doctores con el rol `DOCTOR` en Keycloak, que es el caso de los doctores
  **activos**: desactivar un doctor le quita el rol (ver
  [doctores.md](doctores.md#desactivar-un-doctor)). Para ver todos los doctores, activos e
  inactivos, use `GET /api/doctor/detailed`.
- Ordena y pagina en memoria.

---

## Pacientes con cuenta

Devuelve una página de los pacientes que tienen cuenta de acceso, con el estado de la cuenta.

**`GET /api/user/patients`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `search` | consulta | cadena | No | — | Texto a buscar en el nombre completo o el número de documento. Máximo 100 caracteres |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `10` | Tamaño de página. Se limita a 50 |

`sort` se acepta pero se ignora: el orden es por nombre.

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/user/patients?search=perez&page=0&size=10" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<SystemPatientResponse>`.

```json
{
  "content": [
    {
      "id": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81",
      "firstName": "María José",
      "lastName": "Pérez Ruiz",
      "documentId": "1061234567",
      "accountEnabled": true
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
| `500` | `INTERNAL_ERROR` (`module` `global`) | `search` supera 100 caracteres (la excepción es `INVALID_PATIENT_DATA` del módulo de pacientes, que este manejador no atiende) |
| `502` | `KEYCLOAK_EXCEPTION` | Falla la consulta del estado de las cuentas |

**Reglas de negocio**

- La búsqueda funciona igual que en `GET /api/patients` (ver
  [pacientes.md](pacientes.md#lista-paginada-de-pacientes)), pero solo entre los pacientes con
  cuenta.
- `accountEnabled` se consulta en Keycloak para los pacientes de la página.

---

## Crear un usuario con sus roles

Crea (o reutiliza) la cuenta de Keycloak, le asigna los roles y registra la persona y, según los
roles, el doctor o el paciente. Es la única forma de dar de alta un doctor.

**`POST /api/user/users`**

**Roles:** `ADMIN`

**Parámetros:** ninguno.

**Cuerpo** (`CreateSystemUserPayload`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `user` | objeto `CreateSystemUserRequest` | Obligatorio ("La informacion para crear el usuario debe ser proporcinoada") |
| `roles` | arreglo de `Role` | Obligatorio, no vacío. Valores: `ADMIN`, `SCHEDULER`, `DOCTOR`, `PATIENT`, `AUDITOR` |
| `doctor` | objeto `CreateDoctorRequest` | Obligatorio si `roles` incluye `DOCTOR` |
| `patient` | objeto `CreatePatientUserRequest` | Obligatorio si `roles` incluye `PATIENT` |

`user` (`CreateSystemUserRequest`), con `@ValidDocument` sobre `identification` e
`identificationType`:

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `identification` | cadena | Obligatorio ("La identificación es obligatoria"), 4 a 50 caracteres: letras, dígitos, `.`, `_` y `-`; además el patrón del tipo de documento. Será el nombre de usuario. `@Sanitize` |
| `identificationType` | `IdentificationType` | Obligatorio |
| `firstName` | cadena | Obligatorio ("El nombre es obligatorio"), 2 a 60 caracteres: letras, espacio, `'` y `-`. `@Sanitize`, `@NormalizeName` |
| `lastName` | cadena | Obligatorio ("El apellido es obligatorio"); mismas reglas que `firstName` |
| `email` | cadena | Obligatorio ("El correo es obligatorio"), formato de correo, máximo 120 caracteres. `@Sanitize` |
| `phone` | cadena | Obligatorio ("El teléfono es obligatorio"), exactamente 10 dígitos. `@Sanitize` |
| `password` | cadena | Obligatorio ("La contraseña es obligatoria"), 6 a 100 caracteres |

Los patrones de `identification`, `firstName`, `lastName` y `phone` terminan en `$*` en el código;
como la validación exige que coincida toda la cadena, el efecto es el mismo que sin `*`.

`doctor` (`CreateDoctorRequest`):

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `specialty` | arreglo de `SpecialtyCode` | Obligatorio, no vacío |
| `laborStart` | fecha | Obligatorio |
| `laborEnd` | fecha | Obligatorio en la práctica (ver errores); no anterior a `laborStart` |
| `appointmentInterval` | entero | Opcional; si viene, entre 5 y 240 minutos |
| `bookingWindowWeeks` | entero | Opcional; si viene, al menos 1 |
| `schedules` | arreglo de `ScheduleRequest` | Opcional. Cada elemento: `startTime`, `endTime`, `workday` (ver [horarios.md](horarios.md)) |

`patient` (`CreatePatientUserRequest`):

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `sex` | `PatientSex` | Obligatorio |
| `birthDate` | fecha | Obligatorio |
| `guardianPhone` | cadena | Opcional; obligatorio para menores. Exactamente 10 dígitos. `@Sanitize` |

**Ejemplo: alta de un doctor**

```bash
curl -X POST "http://localhost:8080/api/user/users" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "user": {
      "identification": "1061555444",
      "identificationType": "CEDULA",
      "firstName": "Laura",
      "lastName": "Gómez",
      "email": "laura.gomez@example.com",
      "phone": "3155554444",
      "password": "Temporal.2026"
    },
    "roles": ["DOCTOR"],
    "doctor": {
      "specialty": ["TERAPIA_NEURAL", "FISIOTERAPIA"],
      "laborStart": "2026-12-01",
      "laborEnd": "2027-06-30",
      "appointmentInterval": 30,
      "bookingWindowWeeks": 4,
      "schedules": [
        { "workday": "LUNES", "startTime": "07:00", "endTime": "12:00" },
        { "workday": "MIERCOLES", "startTime": "08:00", "endTime": "11:30" }
      ]
    }
  }'
```

**Respuesta exitosa:** `204 No Content`. La respuesta no devuelve ids: consulte
`GET /api/user/system-doctors` o `GET /api/doctor/detailed`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `400` | `INVALID_ROLE_ASSIGNMENT` | Los roles son exactamente `PATIENT` con `ADMIN`, o `PATIENT` con `AUDITOR` ("PATIENT no puede combinarse únicamente con ADMIN o AUDITOR") |
| `400` | `INVALID_USER_DATA` | `DOCTOR` sin `doctor` o `PATIENT` sin `patient`; o Keycloak rechaza los datos de la cuenta |
| `409` | `USER_ALREADY_EXISTS` | Conflicto en Keycloak (por ejemplo, el correo ya está en uso) que no se resuelve reutilizando la cuenta |
| `409` | `PERSON_ALREADY_EXISTS` | Ya existe una persona con ese documento |
| `409` | `PERSON_ALREADY_LINKED` | La cuenta ya está vinculada a otra persona |
| `502` | `KEYCLOAK_EXCEPTION` | Otro fallo de Keycloak |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Error de los módulos de doctores o pacientes: falta `laborEnd`, `laborEnd` anterior a `laborStart`, horario fuera de 06:00–13:00 o con fin no posterior al inicio, especialidad fuera del catálogo, o incumplimiento de la [política de registro](pacientes.md#política-de-registro) del paciente |

**Reglas de negocio** (`CreateAccountUseCase`)

- **Roles repetidos** se eliminan.
- **Cuenta existente.** Si ya hay una cuenta en Keycloak con ese nombre de usuario
  (`identification`), se reutiliza y solo se le agregan los roles: la contraseña del cuerpo se
  ignora, y los nombres y el correo de la persona se toman de la cuenta existente.
- La persona se crea con el correo en minúsculas.
- **Doctor.** Se crea **inactivo**. Si trae `schedules`, se registran (la misma regla de 06:00–13:00
  que al crear un horario; un día repetido modifica el horario anterior) y el doctor se activa solo
  si cumple todas las condiciones de activación (ver
  [doctores.md](doctores.md#activar-un-doctor)). Sin `appointmentInterval` o sin
  `bookingWindowWeeks`, quedan en `0` y el doctor no puede activarse hasta completarlos con
  `update-info`.
- **Rol `DOCTOR` y estado.** Si el doctor queda inactivo, se le **revoca** el rol `DOCTOR` en
  Keycloak, aunque se haya pedido en `roles`. Lo recupera al activarlo con
  `PUT /api/doctor/{doctorId}/enable`.
- **Paciente.** Con `PATIENT` se registra el paciente con `sex`, `birthDate` y `guardianPhone`.
- **Deshacer.** Si algo falla después de crear o reutilizar la cuenta, se intenta deshacer: se borran
  el paciente, el doctor y la persona creados, y se borra la cuenta nueva o se le quitan los roles
  agregados a la existente. Los fallos de este deshacer se ignoran.
- **Auditoría:** la creación de una cuenta nueva se audita como `USUARIO_CREADO` (`EXITOSO`), y
  cada rol que la cuenta no tenía, como `ROL_ASIGNADO`. Si el doctor queda inactivo, la revocación del
  rol `DOCTOR` se audita como `ROL_REVOCADO`. Un intento rechazado por falta de rol se audita como
  `USUARIO_CREADO` (`DENEGADO`).

---

## Dar el rol de agendador a un doctor

Asigna el rol `SCHEDULER` a un usuario que ya tiene `DOCTOR`, para que pueda agendar en nombre de
otros pacientes y gestionar citas como agendador.

**`POST /api/user/{document}/give-doctor-scheduler`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `document` | ruta | cadena | Sí | — | Nombre de usuario en Keycloak, es decir, el número de documento |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/user/1061555444/give-doctor-scheduler" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `USER_NOT_FOUND` | No hay cuenta con ese nombre de usuario ("Usuario no encontrado") |
| `400` | `ROLE_REQUIRED` | La cuenta no tiene el rol `DOCTOR` ("Solo se puede añadir el rol de Agendador a un usuario de tipo Doctor") |
| `502` | `KEYCLOAK_EXCEPTION` | Falla Keycloak |

**Reglas de negocio**

- Si ya tenía `SCHEDULER`, no cambia nada.
- Un doctor inactivo no tiene el rol `DOCTOR` en Keycloak, así que no puede recibir `SCHEDULER`
  hasta que se active.
- Con `SCHEDULER`, el doctor ve todas las citas y puede reagendar cualquiera (ver
  [citas.md](citas.md)).
- **Auditoría:** si la cuenta no tenía `SCHEDULER`, la asignación se audita como `ROL_ASIGNADO`
  (`EXITOSO`); un intento rechazado por falta de rol, como `ROL_ASIGNADO` (`DENEGADO`).

---

## Quitar el rol de agendador a un doctor

Revoca el rol `SCHEDULER` de un usuario que tiene `DOCTOR`.

**`DELETE /api/user/{document}/revoke-doctor-scheduler`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `document` | ruta | cadena | Sí | — | Nombre de usuario en Keycloak, es decir, el número de documento |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X DELETE "http://localhost:8080/api/user/1061555444/revoke-doctor-scheduler" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `USER_NOT_FOUND` | No hay cuenta con ese nombre de usuario |
| `400` | `ROLE_REQUIRED` | La cuenta no tiene el rol `DOCTOR` ("Solo se puede revocar el rol de Agendador a un usuario de tipo Doctor") |
| `502` | `KEYCLOAK_EXCEPTION` | Falla Keycloak |

**Reglas de negocio**

- Solo actúa sobre cuentas con `DOCTOR`: no sirve para quitar `SCHEDULER` a un agendador que no es
  doctor.
- **Auditoría:** si la cuenta tenía `SCHEDULER`, la revocación se audita como `ROL_REVOCADO`
  (`EXITOSO`); un intento rechazado por falta de rol, como `ROL_REVOCADO` (`DENEGADO`).

---

## Activar la cuenta de un paciente

Activa la cuenta de Keycloak de un paciente.

**`PUT /api/user/patients/{patientId}/activate`**

**Roles:** `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `patientId` | ruta | UUID | Sí | — | Id de la persona del paciente (el `id` de `SystemPatientResponse`) |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/user/patients/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81/activate" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PERSON_NOT_FOUND` | No existe un paciente con ese id ("No se encontró un paciente con id: {id}") |
| `409` | `PATIENT_WITHOUT_USER` | El paciente no tiene cuenta de acceso |
| `502` | `KEYCLOAK_EXCEPTION` | La cuenta no existe en Keycloak u otro fallo de Keycloak |
| `409`, `400` | `USER_ALREADY_EXISTS`, `INVALID_USER_DATA` | Keycloak rechaza la actualización con conflicto o datos inválidos |

**Reglas de negocio** (`UserService.activatePatientUser`, `KeycloakUserClient.setEnabled`)

- Si la cuenta ya estaba activa, no cambia nada.
- **Auditoría:** el cambio efectivo de estado se audita como `USUARIO_ACTIVADO`; los intentos
  denegados también.

---

## Desactivar la cuenta de un paciente

Desactiva la cuenta de Keycloak de un paciente, que deja de poder iniciar sesión.

**`PUT /api/user/patients/{patientId}/deactivate`**

**Roles:** `ADMIN`

**Parámetros:** los mismos que [Activar la cuenta de un paciente](#activar-la-cuenta-de-un-paciente).

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/user/patients/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81/deactivate" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `204 No Content`.

**Errores:** los mismos que [Activar la cuenta de un paciente](#activar-la-cuenta-de-un-paciente).

**Reglas de negocio**

- Si la cuenta ya estaba desactivada, no cambia nada.
- El backend valida los tokens localmente, sin consultar a Keycloak en cada petición (ver
  [autenticacion.md](../autenticacion.md#modelo-general)): un token de acceso emitido antes de la
  desactivación sigue siendo aceptado hasta que expire.
- No afecta a las citas ni a los datos del paciente.
- **Auditoría:** el cambio efectivo se audita como `USUARIO_DESACTIVADO`; los intentos denegados
  también.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/user/system-users` | "Todos los usuarios registrados" | Solo los usuarios con `DOCTOR` o `SCHEDULER` |
| `GET /api/user/system-users`, `system-doctors`, `patients` | Un único parámetro de consulta `pageable` de tipo objeto | Parámetros independientes `page`, `size` y `sort` (en `patients`, `sort` se ignora) |
| `POST /api/user/users` | Solo declara `204` y `400` | También `409`, `502` y `500` (errores de doctores y pacientes) |
| `give-doctor-scheduler`, `revoke-doctor-scheduler` | No declaran errores | `404` `USER_NOT_FOUND` y `400` `ROLE_REQUIRED` |
| `POST /api/user/users` | No indica que el rol `DOCTOR` puede revocarse al crear | Un doctor que queda inactivo se crea sin el rol `DOCTOR` |
