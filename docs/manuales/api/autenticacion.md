# Autenticación y autorización

Este documento explica cómo la API decide **quién** hace una petición y **qué** puede hacer. Para
obtener un token y probarlo paso a paso, consulte [primeros-pasos.md](primeros-pasos.md).

## Modelo general

El backend es un **servidor de recursos OAuth 2.0**: no gestiona contraseñas ni sesiones. La
identidad la administra Keycloak, que emite tokens de acceso JWT, y el backend se limita a
validarlos y a aplicar los roles que traen.

```text
 1. Inicio de sesión (Authorization Code + PKCE)   Frontend ◄──────► Keycloak (realm piedrazul)
 2. Llamada a la API con Authorization: Bearer <JWT>
                                                   Frontend ───────► Backend
 3. El backend valida firma y emisor con las claves que publica Keycloak y lee los roles del token.
```

Keycloak no participa en cada petición: el backend valida el token localmente. Las decisiones de
diseño están en el
[ADR-001](../../decisions/ADR-001%20Autenticacion%20y%20autorizacion%20centralizada%20con%20Keycloak%20y%20JWT.md).

Características de la cadena de seguridad (`config/security/SecurityConfig.java`):

| Aspecto | Comportamiento |
| --- | --- |
| Sesión | Sin estado (`SessionCreationPolicy.STATELESS`): cada petición debe traer su token |
| CSRF | Desactivado, porque no hay cookies de sesión |
| CORS | Activo. Orígenes de `app.cors.allowed-origins` (por defecto `http://localhost:4200`); métodos `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`; credenciales permitidas (`config/web/CorsConfig.java`) |
| Autorización por rol | `@PreAuthorize` en cada controlador o método (`@EnableMethodSecurity`) |

## Emisor de los tokens

El backend acepta tokens emitidos por el realm `piedrazul` de Keycloak. El emisor se configura con
la variable de entorno `KC_ISSUER_URI`, que alimenta
`spring.security.oauth2.resourceserver.jwt.issuer-uri` en `application.yaml`.

| Entorno | `KC_ISSUER_URI` |
| --- | --- |
| Desarrollo local (valor por defecto y de `.env.example`) | `http://localhost:8180/realms/piedrazul` |
| Producción | `https://auth.piedrazul.org/realms/piedrazul` (dominio de `kc_hostname` en `infra/ansible/inventories/prod`) |

Con esa URI, Spring descubre la configuración del emisor y sus claves públicas, y rechaza cualquier
token cuya firma no verifique, cuyo claim `iss` no coincida o que haya expirado. El backend no
valida la audiencia (`aud`): no hay ningún validador adicional configurado.

## Cliente y flujo que usa el frontend

El realm importable (`infra/keycloak/realm/piedrazul-realm.json`) define dos clientes:

| Cliente | Tipo | Uso |
| --- | --- | --- |
| `piedrazul-frontend` | Público (sin secreto) | La SPA inicia sesión con él y obtiene los tokens que envía a la API |
| `piedrazul-backend` | Confidencial, solo con *service account* | El backend lo usa para llamar a la API de administración de Keycloak (crear usuarios, asignar roles). No sirve para llamar a esta API |

Configuración de `piedrazul-frontend` en el realm importable:

| Propiedad | Valor |
| --- | --- |
| Flujo | Authorization Code (`standardFlowEnabled: true`) con PKCE `S256` |
| Contraseña directa (*Resource Owner Password*) | Deshabilitada (`directAccessGrantsEnabled: false`) |
| Flujo implícito | Deshabilitado |
| URI de redirección | `https://piedrazul.org/*`, `http://localhost:4200/*` |
| Orígenes web | `https://piedrazul.org`, `http://localhost:4200` |

Y del realm:

| Propiedad | Valor |
| --- | --- |
| Duración del token de acceso (`accessTokenLifespan`) | 300 s (5 minutos) |
| Inactividad máxima de la sesión SSO (`ssoSessionIdleTimeout`) | 14 400 s (4 horas) |
| Duración máxima de la sesión SSO (`ssoSessionMaxLifespan`) | 36 000 s (10 horas) |
| Autorregistro en Keycloak (`registrationAllowed`) | Deshabilitado. Los pacientes se registran por la API (`POST /api/patients/with-user`) |

Estos valores son los del archivo de importación; un realm ya desplegado puede haberse modificado
desde la consola de Keycloak.

El frontend usa `keycloak-angular` (`frontend/src/app/app.config.ts`):

- Inicializa Keycloak con `onLoad: 'check-sso'`, `pkceMethod: 'S256'` y comprobación silenciosa
  mediante `silent-check-sso.html`.
- El interceptor `includeBearerTokenInterceptor` añade `Authorization: Bearer <token>` solo a las
  peticiones cuya URL empieza por `environment.apiUrl` (`http://localhost:8080/api` en desarrollo,
  `https://api.piedrazul.org/api` en producción).

Como el token de acceso dura 5 minutos, todo cliente debe renovarlo con el *refresh token* antes de
que caduque o volver a autenticarse.

## Cabecera de autorización

Toda ruta que no sea pública exige el token de acceso en la cabecera `Authorization` con el esquema
`Bearer`:

```http
GET /api/doctor/me HTTP/1.1
Host: localhost:8080
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

Se envía el **token de acceso** (`access_token`), no el *ID token* ni el *refresh token*.

## Identidad y roles en el token

`config/security/JwtAuthConverter.java` transforma el JWT validado en la identidad de Spring:

1. **Roles de negocio.** Lee el claim `realm_access.roles` y conserva solo los nombres que existen en
   el enum `shared/enums/Role.java`, a los que antepone `ROLE_`. El resto de roles del realm
   (`offline_access`, `uma_authorization`, `default-roles-piedrazul`) se descarta.
2. **Ámbitos.** Añade además las autoridades por defecto de Spring, derivadas del claim `scope`
   con el prefijo `SCOPE_`. Ningún controlador las usa para autorizar.
3. **Nombre del principal.** El claim `preferred_username`; si falta o está vacío, el `sub`.

Fragmento relevante de un token de acceso (valores ficticios):

```json
{
  "iss": "http://localhost:8180/realms/piedrazul",
  "sub": "3f6c2a9e-8b1d-4c7e-9a52-1d0e7b4f6a21",
  "preferred_username": "medico.demo",
  "realm_access": {
    "roles": ["DOCTOR", "offline_access", "default-roles-piedrazul"]
  },
  "scope": "openid profile email"
}
```

Con ese token el usuario tiene la autoridad `ROLE_DOCTOR`.

Los endpoints que actúan sobre "el usuario actual" (por ejemplo `GET /api/doctor/me` o
`GET /api/patients/me`) lo identifican con el claim `sub`, que es el id de la cuenta de Keycloak, y a
partir de él resuelven el doctor o el paciente vinculado. Un usuario puede tener varios roles; las
reglas de autorización se evalúan con todos ellos.

## Roles

Los cinco roles de negocio están definidos en el realm y en el enum `Role`. La descripción procede
del realm importable; las operaciones habilitadas, de las anotaciones `@PreAuthorize` de los
controladores.

| Rol | Descripción en el realm | Operaciones habilitadas | Qué habilita |
| --- | --- | --- | --- |
| `ADMIN` | Administrador del sistema. Gestiona usuarios, médicos y configuración general | 30 | Gestión de usuarios (`/api/user/**`), alta, edición, especialidades y activación de doctores, horarios (crear, modificar, eliminar), descansos, alta y consulta de pacientes, estadísticas (`/api/statistics/**`) y activación del agendamiento autónomo |
| `SCHEDULER` | Recepcionista. Agenda y gestiona citas médicas | 22 | Agendar, listar, cancelar y reagendar citas en nombre de pacientes; consultar doctores, especialidades, horarios y franjas libres; buscar, consultar y editar pacientes; reportes y exportaciones (`/api/reports/**`) |
| `DOCTOR` | Médico. Visualiza su agenda y atiende citas asignadas | 26 | Su perfil (`/api/doctor/me`) y su agenda diaria; agendar, reagendar, marcar como atendida o no atendida, y registrar atenciones sin cita; controles médicos (`/api/medical-check-up/**`); buscar, consultar y editar pacientes; reportes y exportaciones |
| `PATIENT` | Paciente. Agenda sus propias citas y consulta su historial | 11 | Agendar y cancelar sus propias citas y consultar su historial; consultar especialidades, horarios y franjas libres; ver y editar su propio perfil (`/api/patients/me`) |
| `AUDITOR` | Auditor. Consulta la bitácora de auditoría del sistema | 2 | Consultar eventos de auditoría y su catálogo de filtros (`/api/audit/**`) |

Las 6 rutas públicas completan las 68 operaciones. Una misma operación puede estar habilitada para
varios roles, así que las cifras no suman 68. El detalle de qué roles admite cada operación está en
la [referencia por módulo](README.md#referencia).

Tener el rol no basta en algunas operaciones: el servicio comprueba además la **propiedad** del
recurso. Por ejemplo, un paciente solo puede operar sobre sus propias citas y un doctor sobre las
suyas; si no, la respuesta es `403` con `errorCode` `APPOINTMENT_ACCESS_DENIED`. Cada caso se
documenta en la referencia del módulo.

Los roles se asignan en Keycloak. Desde la API, el rol `ADMIN` puede crear usuarios con sus roles
(`POST /api/user/users`, campo `roles`) y conceder o revocar `SCHEDULER` a un doctor
(`/api/user/{document}/give-doctor-scheduler` y `/api/user/{document}/revoke-doctor-scheduler`);
ver [usuarios.md](referencia/usuarios.md).

## Rutas públicas

Estas operaciones de `/api/**` responden sin token (`permitAll` en `SecurityConfig`). Todas
pertenecen al módulo de pacientes y sirven al registro y a la vinculación de cuentas, que ocurren
antes de que el usuario tenga sesión:

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/api/patients/document/{documentNumber}/public` | Consultar datos públicos de un paciente por documento |
| `POST` | `/api/patients/with-user` | Registrar un paciente junto con su cuenta de usuario |
| `POST` | `/api/patients/link-user-account/request-code` | Solicitar el código de verificación para vincular una cuenta |
| `POST` | `/api/patients/link-user-account/confirm` | Confirmar la vinculación con el código |
| `GET` | `/api/patients/document-types` | Catálogo de tipos de documento |
| `GET` | `/api/patients/gender-types` | Catálogo de géneros |

Fuera de `/api/**` también son públicas `/actuator/health`, `/error` y, solo con el perfil `dev`, la
especificación OpenAPI y Swagger UI. El resto de `/actuator/**` exige `ADMIN`. Cualquier otra ruta
exige un token válido.

Si una ruta pública recibe un token inválido, Spring Security lo valida igualmente y responde `401`.
No envíe la cabecera `Authorization` a estas rutas si no tiene un token vigente.

## Respuesta 401: no autenticado

Se produce cuando la ruta exige autenticación y la petición no trae token, el token está mal
formado, su firma no verifica, su emisor no coincide o ha expirado.

La respuesta la escribe el `authenticationEntryPoint` de `SecurityConfig` y **no** sigue el formato
`ProblemDetail`:

```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json
X-Correlation-Id: 0b8e6f2a-4c1d-4e9b-8f3a-7d2c5e1b9a60

{"error":"no autorizado"}
```

El cuerpo es siempre el mismo, sin distinguir la causa. Ante un `401`, el cliente debe renovar el
token o reiniciar el inicio de sesión.

## Respuesta 403: sin permiso

Se produce cuando el token es válido pero los roles no satisfacen el `@PreAuthorize` de la
operación. El cuerpo depende del módulo que atiende la ruta, porque cada uno tiene su propio
manejador de excepciones (ver [convenciones.md](convenciones.md)):

| Módulos | Respuesta |
| --- | --- |
| Pacientes, doctores, horarios, descansos, usuarios, auditoría | `403` con `ProblemDetail`, `errorCode` `ACCESS_DENIED` y `module` `security` |
| Citas, controles médicos, reportes, estadísticas | `403` **sin cuerpo**, con la cabecera `WWW-Authenticate` que añade Spring Security |

En citas, controles médicos, reportes y estadísticas, el manejador del módulo relanza la excepción
de autorización, y la respuesta la arma Spring Security en lugar de `SecurityExceptionHandler`. Las
pruebas `ErrorDiagnosticsBoundaryTest` y `CorrelationSecurityBoundaryTest` fijan ambos
comportamientos.

Ejemplo con `ProblemDetail`:

```http
HTTP/1.1 403 Forbidden
Content-Type: application/problem+json
X-Correlation-Id: 0b8e6f2a-4c1d-4e9b-8f3a-7d2c5e1b9a60

{
  "type": "https://piedrazul/errors/security/access-denied",
  "title": "Prohibido",
  "status": 403,
  "detail": "No tiene permisos para acceder a este recurso.",
  "instance": "/api/patients/document/1061234567",
  "errorCode": "ACCESS_DENIED",
  "module": "security",
  "timestamp": "2026-11-30T14:05:12.481Z"
}
```

Ejemplo sin cuerpo (por ejemplo, un paciente que intenta `PUT /api/appointments/{appointmentId}/mark-as-unassisted`):

```http
HTTP/1.1 403 Forbidden
WWW-Authenticate: Bearer error="insufficient_scope", ...
X-Correlation-Id: 0b8e6f2a-4c1d-4e9b-8f3a-7d2c5e1b9a60
```

El valor exacto de `WWW-Authenticate` [VERIFICAR]: las pruebas solo comprueban que la cabecera
existe.

Un `403` también puede venir de una regla de propiedad del servicio (por ejemplo
`APPOINTMENT_ACCESS_DENIED`). En ese caso siempre trae `ProblemDetail` con el `errorCode` del
módulo. El cliente debe decidir por el código HTTP y, cuando haya cuerpo, por `errorCode`, sin
depender de que exista.

## Cabecera `X-Correlation-Id`

Cada respuesta lleva la cabecera `X-Correlation-Id`, que identifica la petición en los registros y
en los eventos de auditoría (`shared/audit/CorrelationIdFilter.java`).

| Aspecto | Comportamiento |
| --- | --- |
| Petición | Opcional. El cliente puede enviar su propio `X-Correlation-Id` |
| Formato aceptado | UUID canónico en minúsculas (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`, dígitos `0-9a-f`) |
| Valor no válido o ausente | Se descarta sin error y el backend genera un UUID nuevo |
| Respuesta | Siempre presente, incluso en `401` y `403`, porque el filtro corre antes de Spring Security |
| Uso interno | Se guarda en el MDC de los registros (`correlationId`) y en los eventos de auditoría |

Ejemplo:

```bash
curl -i http://localhost:8080/api/doctor/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Correlation-Id: 6d1f3b8a-2e4c-4a7f-9b1e-5c8d0a3f7e24"
```

Para diagnosticar un error, comparta el valor de `X-Correlation-Id` de la respuesta: permite
localizar la petición en los registros del backend sin exponer datos de la petición.
