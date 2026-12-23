# Auditoría > Correo electrónico

La auditoría es competencia de **Innovación**: sus miembros revisan y firman; presidencia además conecta plataformas y fija topes.

## Puesta en marcha
1. Aplicar `supabase/migrations/0010_auditoria_correo.sql` en el Supabase de SILP.
2. Desplegar y, en **Personas**, añadir a Innovación a quienes vayan a auditar.
3. En **Auditoría > Correo electrónico**, presidencia pulsa «Conectar» en cada plataforma y guarda el token en sus variables de servidor.

## Envío del resumen
Una vez al día, pasadas las 00:05 (Madrid), con las cifras del día anterior:

```
POST /api/correo/registro
Authorization: Bearer scm_…
Content-Type: application/json

{"dia":"2026-12-22","p0":4,"p1":2,"p2":31,"p3":0,"codigos_alta":3,"pico_24h":41,
 "tope_aplicado":1000,"en_cola":0,"fallidos":0,"bloqueos":0,"fuera_de_tramo":0}
```

Todos los campos son obligatorios y enteros. Cualquier otro campo se rechaza, para que no entren datos personales.
`p0`-`p3` son destinatarios enviados; `pico_24h`, el máximo en 24 horas móviles visto ese día.
Reenviar un día lo corrige mientras auditoría no lo haya firmado.

## Correos fuera del límite
No se descartan. Quedan en la cola de la plataforma y salen en cuanto haya hueco en las 24 horas móviles, por prioridad (P0, P1, P2, P3) y, dentro de cada una, el más antiguo primero. Un código caducado no se envía: se genera otro cuando la persona lo pide. `en_cola` son los aplazados al cerrar el día; si hay alguno, SILP marca aviso.

## Límites conocidos
- Las cifras las declara cada plataforma: SILP no las contrasta con Google.
- No hay borrado automático de registros ni plazo de conservación decidido.
