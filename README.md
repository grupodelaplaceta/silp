# SILP · Panel de gestión de Grupo de La Placeta (Plan 2027)

Un único panel para todo lo que **no es bancario**, organizado por departamentos
(Presidencia, Junta en general, Juventud, Infancia, Educación) y por rol.
Mismo stack y estilo que Placeta One: Next.js 15, React 19, TypeScript estricto, Supabase, tipografía Sora.

## Cómo funciona

| Quién | Qué hace |
|---|---|
| Colaborador/a | Tablero personal (Por hacer · En curso · Hecha). Recoge tareas libres con importe fijado o se autoasigna otras proponiendo sus Pz. En tareas largas añade **fases documentadas**, cada una con su importe. Envía lo hecho a revisión. |
| Responsable | Crea tareas con importe fijado y las deja libres para el equipo. |
| Presidencia | Revisa: **aprobar**, **modificar** (y aprobar) o **denegar**. Resuelve disputas. Asigna personas a departamentos. Hace el cierre mensual. |

### Ciclo de una solicitud (`src/lib/dominio.ts`, con tests)

```
pendiente ─ aprobar ───────────────────────────► aprobada ─ cierre ─► remitida (Placeta One)
    │
    ├─ modificar / denegar ─► en_plazo (7 días) ─ aceptar o vencer ─► aprobada | rechazada
                                   │
                                   └─ disputar ─► en_disputa ─ presidencia resuelve (definitivo) ─► aprobada | rechazada
```

Toda decisión de presidencia exige motivo. Todo queda en `sil_auditoria`.

### Conexión con Placeta One

El **cierre mensual** (solo presidencia) envía cada solicitud firme del mes a
`POST /api/v1/bk/tareas` de Placeta One (el mismo endpoint que usa Nexe), con
`referencia_externa = sil:<id>`: es única, así que reenviar **no duplica**.
Antes de remitir se puede **simular** (qué se enviaría y cuántos Pz).
**Límite mensual** (tabla `sil_config`, se cambia en «Cierre de mes»): tope de Pz por persona y mes, con tres modos al alcanzarlo: `diferir` (lo que sobra pasa a la nómina siguiente, también parcialmente), `bloquear` (no se pueden asumir ni enviar más tareas) o `no_remunerar` (lo que sobra no se retribuye). Sin valor = sin límite. **Baja de contrato** («Personas → Cerrar contrato»): se revoca el acceso y se envía a Placeta One todo lo pendiente como última nómina, sin límite; lo que se apruebe después también se envía al aprobarse.

**Agentes de IA:** si una tarea se abre o se trabaja mediante un agente (MCP), al enviarla se descuenta el porcentaje configurado (75 % por defecto: se retribuye el 25 %). Placeta One recibe el importe ya descontado.

**Nóminas de Placeta One:** SILP se conecta a los contratos de «Trabajadores y nóminas» (migración `0124` de Placeta One). Cada mes asigna a cada persona **un complemento «Actividad SILP»** (importe ya con descuentos y límite) en el contrato que **presidencia fija** en «Nómina de destino»; sin contrato fijado no se envía nada. El complemento entra como bruto (con sus cotizaciones e IRP) en la nómina que paga ese mes, y Placeta One la paga el mes siguiente (día de pago). Un reintento no duplica: la referencia es estable. Necesita la clave con `nominas:read` y `retribuciones:gestionar`, y `PLACETAONE_ACTOR_DIP` (quien asigna, distinto de quien emite la nómina).

**Tareas conjuntas:** una tarea o proyecto puede tener varios participantes, cada uno con su porcentaje del importe; cada persona envía y cobra su parte (con su propio límite y descuento). El historial marca lo hecho por un agente como «vía SILP AI MCP».

**Regla de nómina:** al emitir la nómina de un mes entra todo lo aprobado hasta entonces. Si algo se aprueba cuando ese mes ya está cerrado, pasa automáticamente a la nómina siguiente (tabla `sil_cierres`). Lo que falle al enviarse se reintenta en el siguiente cierre.

**Nómina visible en SILP:** la sección «Nómina» lee de Placeta One (retribuciones, complementos y recibos pagados; PDF del recibo). Cada persona ve la suya y presidencia la de toda la administración. Requiere que la clave tenga también `nominas:read` y definir `PLACETAONE_EMPRESA_ID`.

Solo se remite si `SIL_VISTO_JURIDICO=si` (art. 29 del convenio) y están configuradas
`PLACETAONE_API_KEY` y `PLACETAONE_CIP`. La clave necesita el ámbito `tareas:gestionar`.

## Novedades de esta versión

- **Navegación por departamentos:** cada departamento tiene Tablero, Proyectos y Equipo.
- **Tablero compacto** y **detalle de tarea** con cabecera de propiedades y pestañas (Resumen, Fases, Subtareas, Documentos, Historial).
- **Fechas:** fecha de asignación, fecha límite (con aviso de vencimiento) e **historial de cambios** de cada tarea.
- **Tipos de tarea** (solo presidencia): clases con complemento fijo en Pz, por departamento o globales. Al crear una tarea se elige el tipo y el importe queda fijado.
- **Comunicado de presidencia** con la plantilla oficial para cada decisión (`/api/documentos/resolucion/<id>`, se guarda como PDF desde el navegador).
- **Agentes de IA por MCP** (`/api/mcp`, HTTP sin estado). En «Agentes de IA» creas un token (solo lectura o lectura y escritura, caduca a los 90 días, revocable; en base de datos solo se guarda su hash). El agente actúa con tu identidad y tus permisos: listar/ver tareas, crear, mover, editar, añadir fases, subtareas y documentos, enviar a revisión. **Nunca** puede aprobar o denegar, hacer el cierre ni gestionar personas.

## Auditoría de correo

Control diario de los envíos de cada plataforma: ver [docs/AUDITORIA-CORREO.md](docs/AUDITORIA-CORREO.md).

## Puesta en marcha

1. `npm install`
2. Aplicar en orden `supabase/migrations/0001` a `0004` en un proyecto Supabase **propio** (RLS activado sin políticas; todo pasa por el servidor).
3. Copiar `.env.example` a `.env.local` y rellenar.
4. `npm run dev` · `npm test` · `npm run typecheck` · `npm run build`

## Despliegue (Vercel + Supabase)

1. **Supabase:** proyecto propio de SILP (no el de Placeta One). En el editor SQL aplica `0001` a `0009` en orden. Región cercana (UE).
2. **Supabase Auth:** Authentication → Providers → Email activado (correo y contraseña; no hace falta SMTP porque no se envía ningún correo). Desactiva el registro abierto («Allow new users to sign up» en OFF) y la confirmación por correo: solo entran las personas que presidencia da de alta en el panel, con la contraseña que presidencia les pone (cada persona puede cambiarla desde el menú).
3. **Vercel:** importa el repositorio. Variables de entorno (Production): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (públicas; también vale la antigua `..._ANON_KEY`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secreta, nunca en el navegador), `PLACETAONE_URL`, `PLACETAONE_API_KEY`, `PLACETAONE_CIP`, `SIL_DIAS_DISPUTA`, `SIL_PRESIDENTE`. Deja `SIL_VISTO_JURIDICO=no` hasta tener el visto bueno. **No definas `SIL_DEV_DIP` en producción.**
4. Dominio sugerido: `silp.laplaceta.org`.
5. Primera presidencia: crea tu usuario en Supabase (Authentication → Users → Add user, con una contraseña y *Auto confirm*) e inserta tu fila en `sil_personas` con tu mismo `email` y `es_presidencia = true` (SQL editor). Después, presidencia da de alta al resto desde «Personas».
6. Prueba antes de abrirlo: login, crear tarea, enviar, decidir como presidencia, **simular** el cierre, y conectar un agente de solo lectura al MCP (`/api/mcp`).

> El acceso usa Supabase Auth: entra solo quien tenga fila en `sil_personas` con su correo.

## Pendiente antes de producción

- Dar de alta a la primera persona de presidencia (`es_presidencia = true`) a mano en `sil_personas`; desde el panel no se concede.
- Confirmar con jurídico el visto bueno y los límites de Pz (`PZ_MAX` en `dominio.ts`, hoy 100 000).
- Decidir quién ejecuta el cierre mensual (hoy, botón de presidencia) y si se programa.
