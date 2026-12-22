# Primeros pasos

Este tutorial lleva de un repositorio recién clonado a la primera petición autenticada contra la API.
Al terminar tendrá el backend corriendo en local con datos de demostración, un token de acceso de
Keycloak y la respuesta de `GET /api/doctor/me`.

Tiempo estimado: 20 a 30 minutos, la mayor parte en descargar imágenes y dependencias.

## Requisitos

Los mismos del [README raíz](../../../README.md#requisitos):

- Linux, macOS o Windows con WSL, y Bash. Los comandos no están adaptados a PowerShell.
- Docker con el plugin Compose 2.20 o posterior.
- JDK 21.
- `curl` y `openssl` (este último solo para la opción B del paso 3).
- Opcional: Node.js y npm, en la versión de `frontend/.node-version`, para la opción A del paso 3.
- Opcional: `jq`, para extraer valores del JSON en la terminal.

Todos los comandos parten de la raíz del repositorio.

## 1. Levantar PostgreSQL y Keycloak

Copie la configuración de desarrollo y levante los servicios de soporte:

```bash
cp .env.example .env
docker compose up -d --build
```

Docker Compose inicia PostgreSQL, Keycloak (con el realm `piedrazul` importado) y el servicio de un
solo uso `keycloak-dev-secret`, que aplica el secreto del cliente `piedrazul-backend` definido en
`.env`. Espere a que ese servicio termine y compruebe que lo hizo bien:

```bash
docker compose ps -a keycloak-dev-secret
docker compose logs keycloak-dev-secret
```

Debe aparecer como `Exited (0)` y su registro debe terminar con
`kc-admin-api asignado por defecto a ...`. Si terminó con error, revise el registro antes de seguir:
sin ese paso el backend no puede crear usuarios ni asignar roles en Keycloak.

Keycloak queda en `http://localhost:8180`.

## 2. Arrancar el backend

Spring Boot lee variables de entorno, no el archivo `.env`. Expórtelas sin interpretar los valores
(no use `source .env`: hay valores con espacios sin comillas) y arranque el backend:

```bash
while IFS='=' read -r key value; do export "$key=$value"; done < <(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' .env)
(cd backend && ./mvnw spring-boot:run)
```

La plantilla `.env` ya trae `SPRING_PROFILES_ACTIVE=dev` y `APP_DEMO_SEED_ENABLED=true`. Con esos
valores:

- Flyway aplica las migraciones al arrancar.
- Se crean doctores, agendadores, un auditor y pacientes de demostración, con sus cuentas en Keycloak.
- Se publican Swagger UI y la especificación OpenAPI (ver [README.md](README.md#especificación-openapi-y-swagger-ui)).

El backend es un proceso de larga duración: deje esta terminal abierta y use otra para lo que sigue.

Compruebe que responde:

```bash
curl http://localhost:8080/actuator/health
```

La respuesta debe empezar por `{"status":"UP"`. Con `MANAGEMENT_HEALTH_DETAILS=always` (el valor de
la plantilla) incluye además el estado de cada componente, como la base de datos.

Pruebe también una ruta pública de la API, que no necesita token:

```bash
curl http://localhost:8080/api/patients/document-types
```

```json
["CEDULA","TARJETA_IDENTIDAD","REGISTRO_NACIMIENTO","PASAPORTE","CEDULA_EXTRANJERIA"]
```

Y compruebe que una ruta protegida rechaza la petición sin token:

```bash
curl -i http://localhost:8080/api/doctor/me
```

```http
HTTP/1.1 401
X-Correlation-Id: 0b8e6f2a-4c1d-4e9b-8f3a-7d2c5e1b9a60
Content-Type: application/json

{"error":"no autorizado"}
```

### Cuentas de demostración

Los datos de demostración crean, entre otras, estas cuentas. El nombre de usuario es el número de
documento.

| Usuario | Roles | Uso en este tutorial |
| --- | --- | --- |
| `11000001` | `DOCTOR`, `SCHEDULER`, `ADMIN` | Doctora "Aurora Demo Neural"; la usaremos para la primera petición |
| `9000001` | `SCHEDULER` | Agendadora |
| `9700001` | `AUDITOR` | Auditora |

Las contraseñas de demostración están en las clases que crean las cuentas:
`backend/src/main/java/co/edu/unicauca/piedrazul/backend/doctors/config/DoctorDataInitializer.java`
(doctores), `user/config/DemoStaffDataInitializer.java` (agendadores y auditor) y
`patients/infrastructure/persistence/PatientDataInitializer.java` (pacientes). Son valores
exclusivos de desarrollo: no los use fuera de su máquina.

## 3. Obtener un token de acceso

El frontend inicia sesión con el cliente público `piedrazul-frontend`, que usa el flujo
*Authorization Code* con PKCE y **no** admite el intercambio directo de usuario y contraseña
(ver [autenticacion.md](autenticacion.md#cliente-y-flujo-que-usa-el-frontend)). Por eso un simple
`curl` con usuario y contraseña al endpoint de tokens no funciona. Hay dos formas de conseguir el
token.

### Opción A: copiarlo del navegador (con el frontend)

1. En una tercera terminal, arranque el frontend:

   ```bash
   npm --prefix frontend ci
   npm --prefix frontend start
   ```

2. Abra `http://localhost:4200`, inicie sesión con la cuenta `11000001` y su contraseña de
   demostración.
3. Abra las herramientas de desarrollo del navegador, pestaña **Red** (*Network*), y busque una
   petición a `http://localhost:8080/api/...`.
4. En sus cabeceras de petición, copie el valor de `Authorization` sin el prefijo `Bearer `.
5. Guárdelo en la terminal:

   ```bash
   TOKEN='eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...'
   ```

### Opción B: flujo con PKCE desde la terminal (sin el frontend)

Este método reproduce a mano lo que hace el frontend. Para que el código de autorización no lo
consuma la SPA, **el frontend no debe estar corriendo** en `localhost:4200`.

1. Genere el verificador y el desafío PKCE:

   ```bash
   CODE_VERIFIER=$(openssl rand -base64 60 | tr -d '\n=+/' | cut -c1-64)
   CODE_CHALLENGE=$(printf '%s' "$CODE_VERIFIER" | openssl dgst -sha256 -binary | openssl base64 | tr '+/' '-_' | tr -d '=\n')
   ```

2. Construya la URL de inicio de sesión y ábrala en el navegador:

   ```bash
   echo "http://localhost:8180/realms/piedrazul/protocol/openid-connect/auth?client_id=piedrazul-frontend&response_type=code&scope=openid&redirect_uri=http://localhost:4200/&code_challenge=${CODE_CHALLENGE}&code_challenge_method=S256"
   ```

3. Inicie sesión con la cuenta `11000001`. Keycloak redirige a `http://localhost:4200/?...&code=...`.
   El navegador mostrará un error de conexión porque el frontend no está corriendo: es lo esperado.
   Copie de la barra de direcciones el valor del parámetro `code`.

4. Cambie el código por los tokens **en menos de 60 segundos** (vigencia del código en el realm,
   `accessCodeLifespan`):

   ```bash
   CODE='pegue-aqui-el-codigo'
   curl -s -X POST "http://localhost:8180/realms/piedrazul/protocol/openid-connect/token" \
     -d grant_type=authorization_code \
     -d client_id=piedrazul-frontend \
     -d "code=${CODE}" \
     -d redirect_uri=http://localhost:4200/ \
     -d "code_verifier=${CODE_VERIFIER}"
   ```

   La respuesta trae `access_token`, `refresh_token` y `expires_in` (300 segundos). Con `jq`:

   ```bash
   TOKEN=$(curl -s -X POST "http://localhost:8180/realms/piedrazul/protocol/openid-connect/token" \
     -d grant_type=authorization_code -d client_id=piedrazul-frontend -d "code=${CODE}" \
     -d redirect_uri=http://localhost:4200/ -d "code_verifier=${CODE_VERIFIER}" | jq -r .access_token)
   ```

   Si la respuesta es `invalid_grant`, el código venció o ya se usó: repita desde el punto 2.

### Comprobar el contenido del token (opcional)

El token es un JWT; su segunda parte contiene los claims. Para ver los roles:

```bash
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null; echo
```

En la salida debe aparecer `"iss":"http://localhost:8180/realms/piedrazul"` y, dentro de
`realm_access.roles`, `DOCTOR`, `SCHEDULER` y `ADMIN`. Si `base64` se queja del relleno, la salida
puede quedar cortada al final; los claims del inicio siguen siendo legibles.

## 4. Hacer la primera petición autenticada

Consulte el perfil del doctor autenticado:

```bash
curl -i http://localhost:8080/api/doctor/me -H "Authorization: Bearer $TOKEN"
```

Respuesta (el `id` lo genera la base de datos al crear los datos de demostración):

```http
HTTP/1.1 200
X-Correlation-Id: 6d1f3b8a-2e4c-4a7f-9b1e-5c8d0a3f7e24
Content-Type: application/json
```

```json
{
  "id": "c3b1f2a4-6d8e-4f10-9a2b-3c4d5e6f7a81",
  "name": "Aurora Demo Neural",
  "specialty": ["TERAPIA_NEURAL"],
  "appointmentInterval": 20,
  "bookingWindowWeeks": 8,
  "workdays": [1, 2, 3, 4, 5],
  "laborStart": "2026-01-01",
  "laborEnd": "2026-12-31",
  "status": true
}
```

Listo: la API reconoció el token, obtuvo los roles de `realm_access.roles` y resolvió el doctor a
partir del claim `sub`.

Pruebe ahora una operación de otro rol que esta cuenta también tiene, por ejemplo la lista de
doctores de `ADMIN`:

```bash
curl "http://localhost:8080/api/doctor/detailed?size=3" -H "Authorization: Bearer $TOKEN"
```

Y una que no tiene, la auditoría de `AUDITOR`, para ver el `403`:

```bash
curl -i http://localhost:8080/api/audit -H "Authorization: Bearer $TOKEN"
```

```json
{
  "type": "https://piedrazul/errors/security/access-denied",
  "title": "Prohibido",
  "status": 403,
  "detail": "No tiene permisos para acceder a este recurso.",
  "instance": "/api/audit",
  "errorCode": "ACCESS_DENIED",
  "module": "security",
  "timestamp": "2026-11-30T14:05:12.481Z"
}
```

## 5. Usar Swagger UI (opcional)

Con el backend en marcha, abra `http://localhost:8080/swagger-ui.html`, pulse **Authorize**, pegue el
token (sin `Bearer `) en el esquema `KeycloakToken` y pruebe las operaciones desde el navegador.
Tenga en cuenta las diferencias entre la especificación generada y el comportamiento real
(ver [README.md](README.md#regenerar-openapijson)).

## Problemas frecuentes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `401` con un token recién obtenido | El token venció (dura 5 minutos) o se copió incompleto | Obtenga uno nuevo |
| `401` siempre, aunque el token sea nuevo | El backend no reconoce el emisor: `KC_ISSUER_URI` no está exportada o no coincide con el `iss` del token | Exporte de nuevo las variables (paso 2) y reinicie el backend |
| `403` en una operación | La cuenta no tiene el rol requerido | Revise los roles de la operación en la [referencia](README.md#referencia) y use otra cuenta |
| `invalid_grant` al cambiar el código | El código venció (60 s) o ya se usó | Repita la opción B desde el punto 2 |
| El backend no arranca y menciona la base de datos | PostgreSQL no está listo o las variables no se exportaron | Revise `docker compose ps` y repita el paso 2 |
| Las solicitudes de código de verificación responden `503` | En desarrollo no hay proveedor de correo configurado | Es el comportamiento esperado (ver [pacientes.md](referencia/pacientes.md#solicitar-el-código-para-habilitar-el-acceso)) |

## Siguientes pasos

- [Autenticación y autorización](autenticacion.md): cómo valida el backend el token y qué habilita
  cada rol.
- [Convenciones](convenciones.md): formatos, paginación y errores.
- [Guías prácticas](guias.md): agendar, reagendar, atender y exportar, paso a paso.
