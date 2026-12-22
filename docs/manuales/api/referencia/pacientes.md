# Pacientes

Módulo `patients`. Registro de pacientes (por el administrador o por autorregistro), habilitación del
acceso de pacientes ya registrados mediante código de verificación, consulta, búsqueda y edición de
sus datos.

| Elemento | Valor |
| --- | --- |
| Prefijo | `/api/patients` |
| Controlador | `patients/api/PatientController.java` |
| Servicios | `patients/application/PatientService.java`, `patients/application/PatientUpdateService.java` |
| Manejador de errores | `patients/api/PatientGlobalExceptionHandler.java` (`module` `patients`, o el de la excepción de negocio de origen) |
| Operaciones | 16, de ellas 6 públicas |

## Antes de empezar

- **Identificador del paciente.** El id del paciente es el id de su **persona** (UUID). Es el mismo
  valor que `patientId` en citas y `idPatient` en controles médicos.
- **Persona, paciente y cuenta.** Una *persona* guarda los datos de identidad (documento, nombres,
  teléfono, correo); un *paciente* añade sexo, fecha de nacimiento y teléfono del acudiente; una
  *cuenta* es el usuario de Keycloak, cuyo nombre de usuario es el número de documento. Una persona
  puede existir sin ser paciente (por ejemplo, un doctor) y un paciente puede no tener cuenta (si lo
  registró el personal de la clínica).
- **Rutas públicas.** Seis operaciones no exigen token (ver
  [autenticacion.md](../autenticacion.md#rutas-públicas)); la tabla resumen las marca.
- **Respuestas exitosas:** todas responden `200 OK`, también las que crean recursos.
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED`.
- **Errores de validación:** `400` `VALIDATION_ERROR` con **solo el primer error**, como
  `campo: mensaje`. Los mensajes de las anotaciones sin texto propio (`@NotBlank`, `@Size`,
  `@Pattern`, `@Email`) son los de Hibernate Validator, en el idioma que resuelva la petición.
- **Errores de entrada:** un UUID inválido en la ruta o un JSON mal formado responden `500`
  `INTERNAL_ERROR` con `module` `patients`; un parámetro obligatorio ausente, `500` `INTERNAL_ERROR`
  con `module` `global`.
- **Excepciones de otros módulos.** Este manejador respeta las excepciones de negocio de cualquier
  módulo: los errores de usuarios (`user`) y de verificación (`verification`) llegan con su código y
  su `module`.

### Validaciones comunes de los datos del paciente

Las usan `POST /api/patients`, `POST /api/patients/with-user`, `PUT /api/patients/{id}` y, sin los
campos de documento, `PUT /api/patients/me`.

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `identificationType` | `IdentificationType` | Obligatorio |
| `identification` | cadena | Obligatorio, máximo 20 caracteres, patrón según el tipo (`@ValidDocument`, ver [convenciones.md](../convenciones.md#transformaciones-de-la-entrada)). `@Sanitize` |
| `firstName` | cadena | Obligatorio, 2 a 60 caracteres: letras, espacio, `'` y `-`. `@Sanitize`, `@NormalizeName` |
| `lastName` | cadena | Igual que `firstName` |
| `phone` | cadena | Obligatorio, exactamente 10 dígitos. `@Sanitize` |
| `email` | cadena | Opcional, formato de correo, máximo 120 caracteres. `@Sanitize` |
| `sex` | `PatientSex` | Obligatorio: `MASCULINO`, `FEMENINO` u `OTRO` |
| `birthDate` | fecha (`yyyy-MM-dd`) | Obligatorio |
| `guardianPhone` | cadena | Opcional; obligatorio para menores de edad. Exactamente 10 dígitos. `@Sanitize` |

### Política de registro

`patients/domain/PatientRegistrationPolicy.java`. Se aplica al crear, editar o completar un
paciente; cada incumplimiento responde `400` `INVALID_PATIENT_DATA`. La mayoría de edad es 18 años.

| Regla | `detail` |
| --- | --- |
| `birthDate` no puede ser futura | "La fecha de nacimiento no puede ser futura" |
| Un menor debe tener `guardianPhone` | "El teléfono de familiar es obligatorio para menores de edad" |
| Un menor no puede tener `CEDULA` | "Un menor de edad no puede tener cédula" |
| Un mayor de edad no puede tener `TARJETA_IDENTIDAD` ni `REGISTRO_NACIMIENTO` | "El tipo de documento no corresponde a una persona mayor de edad" |

## DTO de salida comunes

### `PatientResponse`

`patients/api/dto/output/PatientResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la persona del paciente |
| `userId` | UUID o `null` | Id de la cuenta de Keycloak; `null` si no tiene cuenta |
| `identificationType` | `IdentificationType` | Tipo de documento |
| `identification` | cadena | Número de documento |
| `firstName` | cadena | Nombres |
| `lastName` | cadena | Apellidos |
| `phone` | cadena | Celular |
| `email` | cadena o `null` | Correo |
| `sex` | `PatientSex` | Sexo |
| `birthDate` | fecha | Fecha de nacimiento |
| `guardianPhone` | cadena o `null` | Teléfono del acudiente |

```json
{
  "id": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81",
  "userId": "3f6c2a9e-8b1d-4c7e-9a52-1d0e7b4f6a21",
  "identificationType": "CEDULA",
  "identification": "1061234567",
  "firstName": "María José",
  "lastName": "Pérez Ruiz",
  "phone": "3001234567",
  "email": "maria.perez@example.com",
  "sex": "FEMENINO",
  "birthDate": "1990-04-15",
  "guardianPhone": null
}
```

### `PatientSummaryResponse`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id de la persona del paciente |
| `identification` | cadena | Número de documento |
| `firstName` | cadena | Nombres |
| `lastName` | cadena | Apellidos |

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `POST` | `/api/patients` | `ADMIN` | Registrar un paciente sin cuenta |
| `POST` | `/api/patients/with-user` | Pública | Autorregistro con cuenta |
| `POST` | `/api/patients/link-user-account/request-code` | Pública | Solicitar el código para habilitar el acceso |
| `POST` | `/api/patients/link-user-account/confirm` | Pública | Confirmar el código y habilitar el acceso |
| `GET` | `/api/patients/me` | `PATIENT` | Mi perfil |
| `PUT` | `/api/patients/me` | `PATIENT` | Editar mi perfil |
| `GET` | `/api/patients/{id}` | `SCHEDULER`, `DOCTOR` | Paciente por id |
| `PUT` | `/api/patients/{id}` | `SCHEDULER`, `DOCTOR` | Editar un paciente |
| `GET` | `/api/patients/document/{documentNumber}` | `SCHEDULER`, `DOCTOR`, `ADMIN` | Paciente por documento |
| `GET` | `/api/patients/document/{documentNumber}/public` | Pública | Estado público de un documento |
| `GET` | `/api/patients/search/by-document-prefix` | `SCHEDULER`, `DOCTOR` | Buscar por inicio de documento |
| `GET` | `/api/patients` | `SCHEDULER`, `DOCTOR`, `ADMIN` | Lista paginada |
| `GET` | `/api/patients/{id}/exists` | `SCHEDULER` | Saber si existe un paciente |
| `GET` | `/api/patients/{appointmentId}/patient-attended` | `DOCTOR` | Paciente de una cita |
| `GET` | `/api/patients/document-types` | Pública | Catálogo de tipos de documento |
| `GET` | `/api/patients/gender-types` | Pública | Catálogo de sexos |

### Cómo elegir entre registrarse y habilitar el acceso

El frontend consulta primero `GET /api/patients/document/{documentNumber}/public` y decide según la
respuesta:

| Situación | Respuesta pública | Operación siguiente |
| --- | --- | --- |
| El documento no existe en el sistema | `404` `PATIENT_NOT_FOUND` | Autorregistro: `POST /api/patients/with-user` |
| Es paciente sin cuenta (lo registró la clínica) | `patientExists: true`, `hasUserAccount: false` | Habilitar acceso: `request-code` y `confirm` (crea la cuenta) |
| Tiene cuenta pero no es paciente (por ejemplo, un doctor) | `patientExists: false`, `hasUserAccount: true` | Habilitar acceso: `request-code` y `confirm` (registra el paciente) |
| Es paciente con cuenta sin el rol `PATIENT` | `patientExists: true`, `hasPatientRole: false` | Habilitar acceso: `request-code` y `confirm` (asigna el rol) |
| Es paciente con cuenta y rol | `hasPatientRole: true` | Iniciar sesión |

---

## Registrar un paciente sin cuenta

Crea la persona y el paciente, sin cuenta de acceso. El paciente podrá habilitar su acceso después
con el código de verificación.

**`POST /api/patients`**

**Roles:** `ADMIN`

**Parámetros:** ninguno.

**Cuerpo** (`CreatePatientRequest`): los campos de las
[validaciones comunes](#validaciones-comunes-de-los-datos-del-paciente).

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/patients" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "identificationType": "TARJETA_IDENTIDAD",
    "identification": "1061987654",
    "firstName": "Santiago",
    "lastName": "Muñoz Rivera",
    "phone": "3109876543",
    "email": "familia.munoz@example.com",
    "sex": "MASCULINO",
    "birthDate": "2014-08-21",
    "guardianPhone": "3201234567"
  }'
```

**Respuesta exitosa:** `200 OK`, `PatientResponse` con `userId` = `null`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `400` | `INVALID_PATIENT_DATA` | Incumple la [política de registro](#política-de-registro) |
| `409` | `PERSON_ALREADY_EXISTS` | Ya existe una persona con ese documento (`module` `user`; el `detail` incluye el documento) |

**Reglas de negocio**

- Persona y paciente se crean en la misma transacción: si falla la política, no queda la persona.
- No crea cuenta de acceso ni envía notificaciones.

---

## Autorregistro con cuenta

Registra a una persona nueva como paciente y le crea la cuenta de acceso con el rol `PATIENT`.

**`POST /api/patients/with-user`**

**Roles:** pública (sin token).

**Parámetros:** ninguno.

**Cuerpo** (`CreatePatientWithUserRequest`): los campos de las
[validaciones comunes](#validaciones-comunes-de-los-datos-del-paciente) más:

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `username` | cadena | Obligatorio, 4 a 50 caracteres: letras, dígitos, `.`, `_` y `-`. Debe ser **igual** a `identification`. `@Sanitize` |
| `password` | cadena | Obligatorio, 6 a 100 caracteres (coincide con la política de contraseñas del realm: `length(6) and maxLength(100)`) |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/patients/with-user" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "1061234567",
    "password": "Clave.Segura26",
    "identificationType": "CEDULA",
    "identification": "1061234567",
    "firstName": "María José",
    "lastName": "Pérez Ruiz",
    "phone": "3001234567",
    "email": "maria.perez@example.com",
    "sex": "FEMENINO",
    "birthDate": "1990-04-15"
  }'
```

**Respuesta exitosa:** `200 OK`, `PatientResponse` con el `userId` de la cuenta creada.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `400` | `INVALID_PATIENT_DATA` | `username` distinto de `identification` ("Username must match document number") o incumple la [política de registro](#política-de-registro) |
| `409` | `PERSON_ALREADY_EXISTS` | El documento ya está registrado ("Ya existe una persona con esa identificación", `module` `user`) |
| `409` | `USER_ALREADY_EXISTS` | Keycloak ya tiene ese usuario o ese correo (`module` `user`). El `detail` incluye el usuario y el correo enviados |
| `400` | `INVALID_USER_DATA` | Keycloak rechaza los datos, por ejemplo la contraseña (`module` `user`) |
| `502` | `KEYCLOAK_EXCEPTION` | Otro fallo de Keycloak (`module` `user`) |

**Reglas de negocio** (`PatientService.createPatientWithUser`)

- Todas las validaciones propias (usuario, documento, contraseña, política y documento disponible)
  se hacen **antes** de crear la cuenta en Keycloak.
- Orden de creación: cuenta en Keycloak con el rol `PATIENT`, persona vinculada a la cuenta y
  paciente.
- Si el documento ya existe en el sistema (por ejemplo, porque la clínica registró al paciente), el
  autorregistro se rechaza: hay que usar la habilitación de acceso.

---

## Solicitar el código para habilitar el acceso

Genera un código de verificación para habilitar el acceso de un documento ya registrado y encola su
envío a los datos de contacto de la persona.

**`POST /api/patients/link-user-account/request-code`**

**Roles:** pública (sin token).

**Parámetros:** ninguno.

**Cuerpo** (`RequestLinkUserAccountCodeRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `identification` | cadena | Obligatorio. Patrón `^[A-Za-z0-9._-]{5,30}$` y máximo 12 caracteres: en la práctica, de 5 a 12. `@Sanitize` |

**Ejemplo**

```bash
curl -X POST "http://localhost:8080/api/patients/link-user-account/request-code" \
  -H "Content-Type: application/json" \
  -d '{ "identification": "1061987654" }'
```

**Respuesta exitosa:** `200 OK` con el correo al que se encoló el envío, ya enmascarado. Indica que
el envío se encoló, no que el mensaje haya llegado.

```json
{ "maskedEmail": "ju***@gmail.com" }
```

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `maskedEmail` | cadena o `null` | Correo registrado, enmascarado como lo hacen los proveedores de correo: las dos primeras letras de la parte local y un `***` fijo, sin importar la longitud (si tiene 3 caracteres o menos, solo la primera). El dominio se muestra completo si es un proveedor público conocido (`gmail.com`, `hotmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`, entre otros); en cualquier otro se oculta salvo la primera letra del primer tramo (`jperez@unicauca.edu.co` → `jp***@u***.edu.co`). `null` si la persona no tiene un correo que mostrar. Solo aparece cuando la solicitud se acepta: los rechazos no revelan ningún contacto |

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `503` | `VERIFICATION_DELIVERY_UNAVAILABLE` | No hay canal de envío configurado ("El servicio de envío de códigos no está disponible temporalmente. Inténtalo más tarde."). Se comprueba antes de buscar el documento |
| `404` | `PATIENT_NOT_FOUND` | No hay persona con ese documento |
| `409` | `PATIENT_ALREADY_LINKED_USER` | El acceso ya está habilitado ("El paciente ya tiene una cuenta de usuario vinculada") |
| `400` | `INVALID_PATIENT_DATA` | La persona no tiene cuenta ni registro de paciente ("Estado inconsistente: …") |
| `409` | `VERIFICATION_CONTACT_UNUSABLE` | Los datos de contacto registrados no sirven para el canal disponible (`module` `verification`) |
| `429` | `VERIFICATION_CODE_REQUEST_LIMIT` | Se pidió un código hace menos de un minuto, o ya se pidieron 5 en la última hora para ese documento (`module` `verification`) |

**Reglas de negocio** (`PatientService.requestLinkUserAccountCode`, `VerificationService`)

- **Código:** 6 dígitos numéricos, vigente 5 minutos, con 5 intentos de verificación. Se guarda
  cifrado.
- **Límites por documento:** un código por minuto y 5 por hora.
- Pedir un código nuevo invalida el anterior que siguiera activo.
- Si la solicitud se rechaza por cualquier motivo, no se genera código, no se invalida el activo y no
  se consume cupo.
- **Canal:** el envío lo resuelve el módulo de notificaciones. Solo hay canal disponible con el
  correo (SES) configurado o con el diagnóstico por consola, que es solo para datos sintéticos (ver
  el README raíz y `docs/operations/runbooks/correo-ses.md`). En desarrollo, sin esa configuración,
  la respuesta es `503`.

---

## Confirmar el código y habilitar el acceso

Verifica el código y habilita el acceso del paciente, completando lo que falte según su estado.

**`POST /api/patients/link-user-account/confirm`**

**Roles:** pública (sin token).

**Parámetros:** ninguno.

**Cuerpo** (`ConfirmLinkUserAccountRequest`)

| Campo | Tipo | Validaciones |
| --- | --- | --- |
| `identification` | cadena | Igual que en la solicitud del código |
| `code` | cadena | Obligatorio, 4 a 12 caracteres alfanuméricos. `@Sanitize` |
| `password` | cadena | 6 a 100 caracteres. Obligatorio si la persona no tiene cuenta |
| `sex` | `PatientSex` | Obligatorio si la persona no es paciente |
| `birthDate` | fecha (`yyyy-MM-dd`) | Obligatorio si la persona no es paciente |
| `guardianPhone` | cadena | 10 dígitos. Obligatorio si la persona no es paciente y es menor de edad. `@Sanitize` |

**Ejemplo** (paciente registrado por la clínica, sin cuenta)

```bash
curl -X POST "http://localhost:8080/api/patients/link-user-account/confirm" \
  -H "Content-Type: application/json" \
  -d '{
    "identification": "1061987654",
    "code": "483920",
    "password": "Clave.Segura26"
  }'
```

**Respuesta exitosa:** `200 OK`, `PatientResponse` con el `userId` de la cuenta.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `404` | `PATIENT_NOT_FOUND` | No hay persona con ese documento |
| `409` | `PATIENT_ALREADY_LINKED_USER` | El acceso ya está habilitado |
| `400` | `INVALID_PATIENT_DATA` | Estado inconsistente; falta `password` cuando hay que crear la cuenta; falta `sex` o `birthDate`, o se incumple la [política](#política-de-registro), cuando hay que registrar el paciente |
| `400` | `INVALID_VERIFICATION_CODE` | Código incorrecto ("El código de verificación es inválido") |
| `400` | `VERIFICATION_CODE_EXPIRED` | Código vencido ("El código de verificación expiró") |
| `429` | `VERIFICATION_CODE_BLOCKED` | Se agotaron los intentos ("El código de verificación no tiene intentos restantes") |
| `404` | `VERIFICATION_CODE_NOT_FOUND` | No hay código activo para el documento (el `detail` incluye el documento) |
| `409` | `VERIFICATION_CODE_ALREADY_USED` | El código ya se usó ("El código de verificación ya fue utilizado") |
| `409` | `USER_ALREADY_EXISTS` | Al crear la cuenta, Keycloak ya tiene ese usuario o correo (`module` `user`) |
| `400` | `INVALID_USER_DATA` | Keycloak rechaza los datos de la cuenta (`module` `user`) |
| `502` | `KEYCLOAK_EXCEPTION` | Otro fallo de Keycloak (`module` `user`) |

**Reglas de negocio** (`PatientService.confirmLinkUserAccount`)

Según el estado de la persona:

| Estado | Condición | Datos que exige | Qué hace |
| --- | --- | --- | --- |
| Crear cuenta | Es paciente y no tiene cuenta | `password` | Crea o reutiliza la cuenta de Keycloak con esa contraseña, la vincula a la persona y le asigna `PATIENT` |
| Registrar paciente | Tiene cuenta y no es paciente | `sex`, `birthDate` y, si es menor, `guardianPhone` | Registra el paciente y asigna `PATIENT` a la cuenta existente; la contraseña no cambia |
| Dar acceso | Es paciente y tiene cuenta sin `PATIENT` | Ninguno | Asigna `PATIENT` |

- Los datos que el estado exige se validan **antes** de verificar el código, así que un dato faltante
  no consume intentos.
- Un código incorrecto sí consume un intento.
- El código se marca como usado antes de tocar Keycloak, para que dos confirmaciones simultáneas no
  escriban credenciales distintas.
- El rol `PATIENT` se asigna al final: si algo falla antes, la persona queda sin acceso pero en un
  estado desde el que se puede repetir el proceso con un código nuevo.
- Los campos que el estado no necesita se ignoran.

---

## Mi perfil

Devuelve los datos del paciente autenticado.

**`GET /api/patients/me`**

**Roles:** `PATIENT`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/me" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PatientResponse`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PATIENT_NOT_FOUND` | La cuenta no está asociada a un paciente (el `detail` incluye el id de la cuenta) |

**Reglas de negocio:** el paciente se resuelve a partir del claim `sub` (cuenta → persona →
paciente).

---

## Editar mi perfil

El paciente autenticado reemplaza sus propios datos, salvo el documento.

**`PUT /api/patients/me`**

**Roles:** `PATIENT`

**Parámetros:** ninguno.

**Cuerpo** (`UpdateOwnPatientRequest`): `firstName`, `lastName`, `phone`, `email`, `sex`,
`birthDate` y `guardianPhone`, con las
[validaciones comunes](#validaciones-comunes-de-los-datos-del-paciente). Si el cuerpo trae
`identificationType` o `identification`, se ignoran.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/patients/me" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "María José",
    "lastName": "Pérez Ruiz",
    "phone": "3007654321",
    "email": "maria.perez@example.com",
    "sex": "FEMENINO",
    "birthDate": "1990-04-15"
  }'
```

**Respuesta exitosa:** `200 OK`, `PatientResponse` con los datos actualizados.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `404` | `PATIENT_NOT_FOUND` | La cuenta no está asociada a un paciente |
| `400` | `INVALID_PATIENT_DATA` | Incumple la [política de registro](#política-de-registro) con el documento actual |
| `400`, `409`, `502` | `INVALID_USER_DATA`, `USER_ALREADY_EXISTS`, `KEYCLOAK_EXCEPTION` | Falla la actualización de la cuenta en Keycloak (`module` `user`) |

**Reglas de negocio:** las mismas que [Editar un paciente](#editar-un-paciente), conservando
siempre el tipo y el número de documento actuales.

---

## Paciente por id

**`GET /api/patients/{id}`**

Devuelve los datos completos de un paciente.

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id` | ruta | UUID | Sí | — | Id de la persona del paciente |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PatientResponse`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PATIENT_NOT_FOUND` | No existe el paciente ("Paciente no encontrado con id: {id}") |
| `500` | `INTERNAL_ERROR` | `id` no es un UUID (la especificación OpenAPI anuncia `400`) |

**Reglas de negocio:** ninguna adicional.

---

## Editar un paciente

Reemplaza todos los datos de un paciente, documento incluido.

**`PUT /api/patients/{id}`**

**Roles:** `SCHEDULER`, `DOCTOR`. La descripción de la especificación dice "Solo doctores", pero el
código admite también `SCHEDULER`.

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id` | ruta | UUID | Sí | — | Id de la persona del paciente |

**Cuerpo** (`UpdatePatientRequest`): todos los campos de las
[validaciones comunes](#validaciones-comunes-de-los-datos-del-paciente). Es un reemplazo completo:
un campo opcional que se omite queda vacío.

**Ejemplo**

```bash
curl -X PUT "http://localhost:8080/api/patients/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "identificationType": "CEDULA",
    "identification": "1061234567",
    "firstName": "María José",
    "lastName": "Pérez Ruiz",
    "phone": "3001234567",
    "email": "mj.perez@example.com",
    "sex": "FEMENINO",
    "birthDate": "1990-04-15"
  }'
```

**Respuesta exitosa:** `200 OK`, `PatientResponse` con los datos actualizados.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Falla una validación del cuerpo |
| `404` | `PATIENT_NOT_FOUND` | No existe el paciente |
| `400` | `INVALID_PATIENT_DATA` | Incumple la [política de registro](#política-de-registro) |
| `409` | `PERSON_ALREADY_EXISTS` | El nuevo documento pertenece a otra persona (`module` `user`) |
| `400`, `409`, `502` | `INVALID_USER_DATA`, `USER_ALREADY_EXISTS`, `KEYCLOAK_EXCEPTION` | Falla la actualización de la cuenta en Keycloak (`module` `user`) |

**Reglas de negocio** (`PatientUpdateService`)

- Se valida el estado final completo antes de cualquier cambio. Un paciente que quedó inconsistente
  con el tiempo (por ejemplo, un menor con tarjeta de identidad que ya cumplió 18 años) debe
  corregirse en la misma edición.
- Si no hay cambios, devuelve los datos actuales sin escribir nada.
- **Cuenta de acceso.** Si el paciente tiene cuenta y cambian el documento, los nombres o el correo,
  primero se actualiza Keycloak. Al cambiar el documento cambia también el **nombre de usuario** con
  el que el paciente inicia sesión.
- Si la actualización falla después de modificar Keycloak, se intenta restaurar la cuenta. Si la
  restauración también falla, queda registrado en el log para revisión manual.
- **Auditoría:** cada edición exitosa se audita como `PACIENTE_MODIFICADO` con los campos cambiados
  (el documento, enmascarado); los intentos denegados también.

---

## Paciente por documento

Devuelve los datos completos del paciente con un número de documento.

**`GET /api/patients/document/{documentNumber}`**

**Roles:** `SCHEDULER`, `DOCTOR`, `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `documentNumber` | ruta | cadena | Sí | — | Número de documento exacto |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/document/1061234567" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PatientResponse`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PATIENT_NOT_FOUND` | No hay paciente con ese documento, aunque exista la persona ("Paciente no encontrado con numero de documento: {documento}") |

**Reglas de negocio:** ninguna adicional.

---

## Estado público de un documento

Indica, sin token, en qué situación está un documento frente al registro y la habilitación de
acceso. Ver [Cómo elegir entre registrarse y habilitar el acceso](#cómo-elegir-entre-registrarse-y-habilitar-el-acceso).

**`GET /api/patients/document/{documentNumber}/public`**

**Roles:** pública (sin token).

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `documentNumber` | ruta | cadena | Sí | — | Número de documento exacto |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/document/1061987654/public"
```

**Respuesta exitosa:** `200 OK`, `PatientPublicResponse`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `identificationType` | cadena o `null` | Tipo de documento de la persona |
| `maskedDocument` | cadena | Documento enmascarado: `*` salvo los 4 últimos caracteres; `****` si tiene 4 o menos |
| `firstName` | cadena o `null` | Nombres de la persona, sin enmascarar |
| `lastName` | cadena o `null` | Apellidos de la persona, sin enmascarar |
| `patientExists` | booleano | Existe el registro de paciente |
| `hasUserAccount` | booleano | La persona tiene una cuenta vinculada |
| `hasSystemUser` | booleano | Existe en Keycloak un usuario con ese documento como nombre de usuario, vinculado o no |
| `hasPatientRole` | booleano | La cuenta vinculada tiene el rol `PATIENT` |

```json
{
  "identificationType": "TARJETA_IDENTIDAD",
  "maskedDocument": "******7654",
  "firstName": "Santiago",
  "lastName": "Muñoz Rivera",
  "patientExists": true,
  "hasUserAccount": false,
  "hasSystemUser": false,
  "hasPatientRole": false
}
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `404` | `PATIENT_NOT_FOUND` | No hay persona con ese documento ni usuario en Keycloak |
| `500` | `INTERNAL_ERROR` | Falla la consulta a Keycloak |

**Reglas de negocio** (`PatientService.findPublicByDocumentNumber`)

- Si solo existe el usuario en Keycloak (sin persona), `identificationType`, `firstName` y
  `lastName` son `null` y solo `hasSystemUser` es `true`.
- Aunque el documento sale enmascarado, la respuesta incluye los **nombres y apellidos completos**
  de la persona a quien no presenta token.
- Consulta Keycloak en cada llamada.

---

## Buscar por inicio de documento

Devuelve los pacientes cuyo número de documento empieza por un prefijo. Pensado para autocompletar.

**`GET /api/patients/search/by-document-prefix`**

**Roles:** `SCHEDULER`, `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `documentPrefix` | consulta | cadena | Sí | — | Primeros caracteres del documento |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/search/by-document-prefix?documentPrefix=10612" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, arreglo de `PatientSummaryResponse`.

```json
[
  {
    "id": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81",
    "identification": "1061234567",
    "firstName": "María José",
    "lastName": "Pérez Ruiz"
  }
]
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_PATIENT_DATA` | `documentPrefix` vacío o solo espacios ("Document number prefix cannot be blank") |
| `500` | `INTERNAL_ERROR` (`module` `global`) | Falta `documentPrefix` |

**Reglas de negocio**

- Incluye solo las personas que además son pacientes.
- Sin paginación ni límite de resultados: un prefijo corto puede devolver muchos pacientes.

---

## Lista paginada de pacientes

Devuelve una página de pacientes ordenada por nombre, con búsqueda opcional.

**`GET /api/patients`**

**Roles:** `SCHEDULER`, `DOCTOR`, `ADMIN`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `search` | consulta | cadena | No | — | Texto a buscar en el nombre completo o el número de documento. Máximo 100 caracteres |
| `page` | consulta | entero | No | `0` | Página, desde 0 |
| `size` | consulta | entero | No | `10` | Tamaño de página. Se limita a 50 |

`sort` se acepta pero se ignora.

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients?search=perez&page=0&size=10" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<PatientSummaryResponse>` (estructura en
[convenciones.md](../convenciones.md#paginación)). `pageSize` refleja el tamaño aplicado.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `400` | `INVALID_PATIENT_DATA` | `search` supera 100 caracteres después de normalizarlo ("La búsqueda no puede superar 100 caracteres") |

**Reglas de negocio** (`PatientService.search`)

- `search` se recorta y se colapsan los espacios internos; vacío equivale a no enviarlo.
- Coincidencia parcial en el nombre completo (sin distinguir mayúsculas ni tildes) o en el número de
  documento. Los caracteres `%`, `_` y `\` se buscan literalmente.
- Orden fijo por nombre.

---

## Saber si existe un paciente

**`GET /api/patients/{id}/exists`**

Indica si existe un paciente con ese id.

**Roles:** `SCHEDULER`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `id` | ruta | UUID | Sí | — | Id de la persona |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81/exists" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, booleano.

```json
true
```

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_ERROR` | `id` no es un UUID (la especificación OpenAPI anuncia `400`) |

**Reglas de negocio:** `false` si la persona existe pero no es paciente.

---

## Paciente de una cita

Devuelve los datos del paciente de una cita.

**`GET /api/patients/{appointmentId}/patient-attended`**

**Roles:** `DOCTOR`

**Parámetros**

| Nombre | Ubicación | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- | --- |
| `appointmentId` | ruta | UUID | Sí | — | Id de la cita |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/7c1e4b52-9d3a-4f6e-8a21-0b5d6c7e8f90/patient-attended" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PatientResponse`.

**Errores**

| HTTP | `errorCode` | Condición |
| --- | --- | --- |
| `500` | `INTERNAL_ERROR` | La cita no existe (la especificación OpenAPI anuncia `404`) o `appointmentId` no es un UUID |
| `404` | `PATIENT_NOT_FOUND` | El paciente de la cita no existe |

**Reglas de negocio:** no comprueba que la cita sea del doctor autenticado.

---

## Catálogo de tipos de documento

**`GET /api/patients/document-types`**

Devuelve los valores de `IdentificationType`.

**Roles:** pública (sin token). **Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/document-types"
```

**Respuesta exitosa:** `200 OK`.

```json
["CEDULA", "TARJETA_IDENTIDAD", "REGISTRO_NACIMIENTO", "PASAPORTE", "CEDULA_EXTRANJERIA"]
```

**Errores:** ninguno propio. **Reglas de negocio:** devuelve todos los valores del enum.

---

## Catálogo de sexos

**`GET /api/patients/gender-types`**

Devuelve los valores de `PatientSex`, que se envían en el campo `sex`.

**Roles:** pública (sin token). **Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/patients/gender-types"
```

**Respuesta exitosa:** `200 OK`.

```json
["MASCULINO", "FEMENINO", "OTRO"]
```

**Errores:** ninguno propio. **Reglas de negocio:** devuelve todos los valores del enum.

---

## Diferencias con la especificación OpenAPI

| Operación | Especificación generada | Comportamiento real |
| --- | --- | --- |
| `GET /api/patients` | Un único parámetro de consulta `pageable` de tipo objeto | Parámetros independientes `page`, `size` y `search`; `sort` se ignora |
| `GET /api/patients/{id}`, `GET /api/patients/{id}/exists` | `400` si el id no es válido | `500` `INTERNAL_ERROR` |
| `GET /api/patients/{appointmentId}/patient-attended` | `404` si la cita no existe | `500` `INTERNAL_ERROR` |
| `PUT /api/patients/{id}` | La descripción dice "Solo doctores" | También `SCHEDULER` |
| Rutas públicas | Exigen `KeycloakToken` (requisito global) | No exigen token |
| `POST /api/patients/with-user`, `confirm` | No declaran `502` | `502` `KEYCLOAK_EXCEPTION` si Keycloak falla |
