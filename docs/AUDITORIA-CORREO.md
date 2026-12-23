# Auditoría > Correo electrónico

## Puesta en marcha
1. Aplicar `supabase/migrations/0010_auditoria_correo.sql` en el Supabase de SILP.
2. Desplegar.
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

## Límites conocidos
- Las cifras las declara cada plataforma: SILP no las contrasta con Google.
- No hay borrado automático de registros ni plazo de conservación decidido.
