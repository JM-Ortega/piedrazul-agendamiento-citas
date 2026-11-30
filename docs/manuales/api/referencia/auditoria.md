# Auditoría

Módulo `audit`. Consulta de la bitácora de auditoría: quién hizo qué acción, cuándo, sobre qué objeto
y con qué resultado. La bitácora solo se lee desde la API; los registros los genera el propio backend.

| Elemento | Valor |
| --- | --- |
| Prefijos | `/api/audit`, `/api/audit/catalog/filters` |
| Controladores | `audit/api/AuditController.java`, `audit/api/AuditFilterCatalogController.java` |
| Servicios | `audit/application/AuditQueryService.java`, `audit/application/AuditFilterCatalogService.java` |
| Manejador de errores | `audit/api/AuditExceptionHandler.java` (`module` `audit`); lo que no atiende pasa a los consejos globales |
| Roles | `AUDITOR` en todas las operaciones (anotación de clase) |
| Operaciones | 2 |

## Antes de empezar

- **Solo `AUDITOR`.** Ningún otro rol, ni siquiera `ADMIN`, puede consultar la auditoría.
- **Falta de rol:** `403` con `ProblemDetail` y `errorCode` `ACCESS_DENIED`.
- **Parámetros con tipo inválido** (fecha mal formada, `action` u `outcome` inexistentes, `page` o
  `size` no numéricos): `400` `INVALID_AUDIT_PARAMETER`. Es el único módulo, junto con estadísticas,
  que responde `400` y no `500` en este caso.
- **Datos que no se exponen.** Los estados antes y después del cambio y el id de correlación se
  guardan, pero la API no los devuelve (`AuditEventMapper`).

### Qué se audita

Los registros se generan de dos formas:

- **Por eventos de dominio** (`audit/application/AuditEventListener.java`): cuando la acción se
  completa, con resultado `EXITOSO`.
- **Por la anotación `@Auditable`** en los controladores (`audit/infrastructure/aop/AuditableAspect.java`):
  en algunas operaciones solo registra los intentos rechazados por falta de rol (`DENEGADO`); en otras,
  todas las llamadas.

Cada acción pertenece a un módulo del catálogo (`R__seed_catalogs.sql`):

| Módulo (`moduleCode`) | Acción (`action`) | Nombre | Cuándo se registra con éxito |
| --- | --- | --- | --- |
| `CITAS` | `CITA_AGENDADA` | Cita agendada | Se crea una cita al agendar o al reagendar |
| `USUARIOS` | `USUARIO_CREADO` | Usuario creado | Se crea una cuenta nueva en Keycloak: alta de usuarios, autorregistro de pacientes y habilitación de acceso que crea la cuenta |
| `USUARIOS` | `USUARIO_ACTIVADO` | Usuario activado | Cambia a activa la cuenta de un paciente |
| `USUARIOS` | `USUARIO_DESACTIVADO` | Usuario desactivado | Cambia a inactiva la cuenta de un paciente |
| `USUARIOS` | `ROL_ASIGNADO` | Rol asignado | Se agrega a una cuenta un rol que no tenía (alta de usuarios, activación de doctores, rol de agendador, habilitación de pacientes) |
| `USUARIOS` | `ROL_REVOCADO` | Rol revocado | Se quita un rol que la cuenta tenía (desactivación de doctores, rol de agendador) |
| `PACIENTES` | `PACIENTE_MODIFICADO` | Paciente modificado | Se editan los datos de un paciente |
| `CONTROLES_MEDICOS` | `CONTROL_MEDICO_CREADO` | Control médico creado | Se registra un control al marcar una cita como atendida o en una atención sin cita |
| `CONTROLES_MEDICOS` | `CONTROL_MEDICO_CONSULTADO` | Control médico consultado | Se consulta el historial de un paciente |
| `CONTROLES_MEDICOS` | `CONTROL_MEDICO_MODIFICADO` | Control médico modificado | Se edita un control |
| `DOCTORES` | `DESCANSO_CREADO` | Descanso de doctor creado | Se registra un descanso |
| `DOCTORES` | `DESCANSO_ELIMINADO` | Descanso de doctor eliminado | Se elimina un descanso programado |
| `DOCTORES` | `DESCANSO_RECORTADO` | Descanso de doctor recortado | Se recorta un descanso en curso |
| `SEGURIDAD` | `LOGIN_EXITOSO` | Inicio de sesión exitoso | Inicio de sesión en Keycloak |
| `SEGURIDAD` | `LOGIN_FALLIDO` | Intento de inicio de sesión fallido | Intento fallido en Keycloak |

Asignar un rol que la cuenta ya tenía, quitar uno que no tenía, o activar o desactivar una cuenta
que ya estaba en ese estado no genera registro. Cada referencia de módulo detalla qué
registra cada operación.

Tipos de objeto afectado (`targetEntityType`, constantes de `shared/audit/AuditTargetType.java`):
`Cita`, `ControlMedico`, `Doctor`, `Paciente` y `Usuario`.

Resultados (`outcome`):

| Código | Nombre | Significado |
| --- | --- | --- |
| `EXITOSO` | Exitoso | La acción se completó |
| `FALLIDO` | Fallido | La acción falló dentro de la operación |
| `DENEGADO` | Denegado | La acción se rechazó por falta de rol |

## DTO de salida comunes

### `AuditEventResponse`

`audit/api/dto/AuditEventResponse.java`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | UUID | Id del registro |
| `timestamp` | `Instant` (UTC) | Momento de la acción |
| `actorName` | cadena o `null` | Nombre completo **vigente** de quien hizo la acción; `null` si la cuenta no tiene persona asociada |
| `actorUsername` | cadena o `null` | Usuario de Keycloak (número de documento) vigente; `null` si la cuenta no tiene persona asociada |
| `actorId` | cadena | Id de la cuenta de Keycloak. En un flujo público es la propia cuenta afectada; `system` si la acción la hizo el sistema |
| `actorRoles` | arreglo de cadenas | Roles que tenía en ese momento |
| `action` | cadena | Código de la acción |
| `moduleCode` | cadena | Código del módulo de la acción |
| `moduleName` | cadena | Nombre del módulo |
| `outcome` | cadena | `EXITOSO`, `FALLIDO` o `DENEGADO` |
| `targetEntityType` | cadena o `null` | Tipo del objeto afectado |
| `targetEntityId` | cadena o `null` | Id del objeto afectado; `N/A` si la acción no tiene un objeto identificable |

```json
{
  "id": "6f1c2a34-5b7d-4e89-a0c1-2d3e4f5a6b7c",
  "timestamp": "2026-11-30T14:05:12.481Z",
  "actorName": "Laura Gómez",
  "actorUsername": "1061555444",
  "actorId": "8b2e4f60-1c3d-4a7e-9f05-6d8c2b1a3e47",
  "actorRoles": ["DOCTOR"],
  "action": "CONTROL_MEDICO_MODIFICADO",
  "moduleCode": "CONTROLES_MEDICOS",
  "moduleName": "Controles Médicos",
  "outcome": "EXITOSO",
  "targetEntityType": "ControlMedico",
  "targetEntityId": "1f9a7c3e-5b2d-4e81-a6c4-8d0e2f3b5a19"
}
```

`actorName` y `actorUsername` se obtienen al consultar, cruzando la cuenta con su persona: reflejan
los datos actuales, también en los registros antiguos. La bitácora no guarda datos personales.

## Resumen de operaciones

| Método | Ruta | Roles | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/audit` | `AUDITOR` | Consultar la bitácora con filtros |
| `GET` | `/api/audit/catalog/filters` | `AUDITOR` | Opciones y límites de los filtros |

---

## Consultar la bitácora

Devuelve una página de registros de auditoría, del más reciente al más antiguo. Todos los filtros son
opcionales y se combinan con `AND`; sin filtros devuelve todo el historial.

**`GET /api/audit`**

**Roles:** `AUDITOR`

**Parámetros** (todos de consulta)

| Nombre | Tipo | Obligatorio | Por defecto | Descripción |
| --- | --- | --- | --- | --- |
| `from` | fecha (`yyyy-MM-dd`) | No | — | Primer día del rango, incluido completo |
| `to` | fecha (`yyyy-MM-dd`) | No | — | Último día del rango, incluido completo. Igual a `from` para un solo día |
| `action` | `AuditAction` | No | — | Código de la acción (tabla [Qué se audita](#qué-se-audita)) |
| `moduleCode` | cadena | No | — | Código del módulo, coincidencia exacta |
| `outcome` | `AuditOutcome` | No | — | `EXITOSO`, `FALLIDO` o `DENEGADO` |
| `search` | cadena | No | — | Palabras a buscar en el nombre completo o el documento de quien hizo la acción. Máximo 100 caracteres |
| `targetEntityId` | cadena | No | — | Id del objeto afectado, coincidencia exacta |
| `page` | entero | No | `0` | Página, desde 0. Un negativo pasa a `0` |
| `size` | entero | No | `20` | Registros por página, de 1 a 200. Fuera de ese rango se usa `50` |

**Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/audit?from=2026-11-01&to=2026-11-30&moduleCode=PACIENTES&outcome=EXITOSO&search=gomez&size=20" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `PageResponse<AuditEventResponse>`.

```json
{
  "content": [
    {
      "id": "6f1c2a34-5b7d-4e89-a0c1-2d3e4f5a6b7c",
      "timestamp": "2026-11-30T14:05:12.481Z",
      "actorName": "Laura Gómez",
      "actorUsername": "1061555444",
      "actorId": "8b2e4f60-1c3d-4a7e-9f05-6d8c2b1a3e47",
      "actorRoles": ["DOCTOR"],
      "action": "PACIENTE_MODIFICADO",
      "moduleCode": "PACIENTES",
      "moduleName": "Pacientes",
      "outcome": "EXITOSO",
      "targetEntityType": "Paciente",
      "targetEntityId": "5a2d8e14-3b6f-4c90-a1e7-9f0b2c4d6e81"
    }
  ],
  "pageNumber": 0,
  "pageSize": 20,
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
| `400` | `INVALID_AUDIT_CRITERIA` | `from` posterior a `to` ("La fecha inicial no puede ser posterior a la fecha final") |
| `400` | `INVALID_AUDIT_CRITERIA` | El rango supera 90 días, contando ambos extremos ("El rango de fechas no puede superar 90 días") |
| `400` | `INVALID_AUDIT_CRITERIA` | `search` supera 100 caracteres ("La búsqueda no puede superar 100 caracteres") |
| `400` | `INVALID_AUDIT_PARAMETER` | Un parámetro no tiene el tipo esperado ("El valor del parámetro '{nombre}' no es válido") |

**Reglas de negocio** (`AuditEventCriteria`, `AuditQueryService`, `AuditEventRepositoryAdapter`)

- **Fechas en hora de Colombia.** `from` y `to` se convierten al inicio del día en la zona
  `app.timezone` (`APP_TIMEZONE`, por defecto `America/Bogota`); `to` incluye el día completo. En
  cambio, `timestamp` de la respuesta está en UTC.
- **Rango.** Con las dos fechas, el rango va de 1 a 90 días. Con una sola, queda abierto por el otro
  extremo y no tiene límite.
- **Búsqueda.** `search` se recorta y se colapsan los espacios. Cada palabra debe aparecer en el
  nombre completo o en el documento de la persona del actor, en cualquier orden y sin distinguir
  mayúsculas ni tildes: "jose garcia" encuentra a "José Ignacio García". Las acciones sin persona
  asociada (por ejemplo, `system`) no aparecen cuando se busca.
- `moduleCode`, `targetEntityId` y `search` vacíos o solo con espacios se tratan como ausentes. Un
  `moduleCode` que no está en el catálogo no es un error: devuelve una página vacía.
- **Orden fijo:** por `timestamp` descendente y, a igualdad, por `id`.

---

## Opciones y límites de los filtros

Devuelve en una sola llamada los valores posibles de los filtros cerrados de `GET /api/audit`, con
su nombre para mostrar, y los límites de los filtros abiertos.

**`GET /api/audit/catalog/filters`**

**Roles:** `AUDITOR`

**Parámetros:** ninguno. **Cuerpo:** ninguno.

**Ejemplo**

```bash
curl "http://localhost:8080/api/audit/catalog/filters" -H "Authorization: Bearer $TOKEN"
```

**Respuesta exitosa:** `200 OK`, `AuditFilterCatalogResponse`.

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `modules` | arreglo de `{code, name}` | Módulos del catálogo, ordenados por nombre |
| `actions` | arreglo de `{code, name, moduleCode, moduleName}` | Acciones, ordenadas por nombre de módulo y nombre de acción |
| `outcomes` | arreglo de `{code, name}` | Resultados posibles |
| `maxRangeDays` | entero | Días máximos entre `from` y `to` (`90`) |
| `maxSearchLength` | entero | Caracteres máximos de `search` (`100`) |

Fragmento de la respuesta:

```json
{
  "modules": [
    { "code": "CITAS", "name": "Citas" },
    { "code": "CONTROLES_MEDICOS", "name": "Controles Médicos" }
  ],
  "actions": [
    { "code": "CITA_AGENDADA", "name": "Cita agendada", "moduleCode": "CITAS", "moduleName": "Citas" }
  ],
  "outcomes": [
    { "code": "EXITOSO", "name": "Exitoso" },
    { "code": "FALLIDO", "name": "Fallido" },
    { "code": "DENEGADO", "name": "Denegado" }
  ],
  "maxRangeDays": 90,
  "maxSearchLength": 100
}
```

**Errores:** ninguno propio.

**Reglas de negocio**

- Módulos y acciones vienen de las tablas `audit_module` y `audit_action`, que llena la migración
  repetible `R__seed_catalogs.sql`; los resultados, del enum `AuditOutcome`.
- Use este catálogo para poblar los filtros en lugar de fijar los valores en el cliente.

---

## Diferencias con la especificación OpenAPI

La especificación coincide con el código en parámetros, límites y códigos de error de este módulo.
Solo omite que la búsqueda excluye las acciones sin persona asociada.
