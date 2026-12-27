# Edge Functions de Nexo CRM

Dos funciones Deno que reciben mensajes reales (canales) y responden
preguntas con IA usando solo el contexto del CRM:

- `channels-webhook/` — recibe mensajes de WhatsApp/Meta, Telegram, web y n8n,
  crea o reutiliza contacto y conversación, y guarda el mensaje.
- `ai-chat/` — responde con OpenRouter (proveedor inicial de la Fase 3),
  Claude o ChatGPT (Meta Muse queda en demo honesta: su API pública aún no
  está disponible) usando contactos, conversaciones no resueltas y
  oportunidades acotadas del CRM, siempre filtrados por el `owner_id` del JWT.
  Exige sesión válida de Supabase Auth (`verify_jwt` + `auth.getUser`) y
  registra cada ejecución en `agent_runs`.

## Despliegue

Desde la raíz del proyecto, con la CLI de Supabase instalada y enlazada
(`supabase link --project-ref TU-REF`):

```bash
supabase functions deploy channels-webhook ai-chat
```

Si el proyecto ya está enlazado y solo quieres actualizar una:

```bash
supabase functions deploy channels-webhook
supabase functions deploy ai-chat
```

## Secretos por nombre (sin valores)

Las llaves viven **solo** en los secretos de Supabase
(**Project Settings → API** / **Edge Functions → Secrets**, o con
`supabase secrets set NOMBRE=valor`). Nunca en el frontend ni en git.

| Secreto | Función | Para qué sirve |
|---|---|---|
| `SUPABASE_URL` | ambas | Lo inyecta Supabase automáticamente; no hace falta crearlo. |
| `SUPABASE_SERVICE_ROLE_KEY` | ambas | Lo inyecta Supabase automáticamente; **omite RLS**, trátalo como contraseña maestra. |
| `META_VERIFY_TOKEN` | channels-webhook | Token que inventas tú y pegas también en el webhook de Meta al suscribirlo. |
| `N8N_INBOUND_SECRET` | channels-webhook | Secreto compartido: n8n lo envía en el header `x-nexo-secret`. |
| `OPENAI_API_KEY` | ai-chat | Llave de OpenAI para el proveedor `chatgpt`. |
| `OPENAI_MODEL` (opcional) | ai-chat | Default `gpt-4o-mini`. |
| `ANTHROPIC_API_KEY` | ai-chat | Llave de Anthropic para el proveedor `claude`. |
| `ANTHROPIC_MODEL` (opcional) | ai-chat | Default `claude-sonnet-4-5`. |
| `OPENROUTER_API_KEY` | ai-chat | Llave de OpenRouter para el proveedor `openrouter` (inicial en Fase 3). Se crea en openrouter.ai y se pega con `supabase secrets set OPENROUTER_API_KEY=…`; nunca en chat ni en git. |
| `OPENROUTER_MODEL` (opcional) | ai-chat | Default `openai/gpt-4o-mini`. Cualquier modelo del catálogo de OpenRouter sirve sin tocar código. |

> Meta Muse no necesita secreto: su API pública aún no está disponible y
> `ai-chat` responde `{ demo: true, answer: "…" }` de forma honesta.

## `ai-chat`: contrato (Fase 3)

- **Despliegue con `verify_jwt` activo** (default de `supabase functions
  deploy ai-chat`; no usar `--no-verify-jwt`). Además, la función revalida el
  JWT con `auth.getUser`. Sin sesión válida responde **401**. El dueño de los
  datos sale del JWT (`user.id`), nunca del cuerpo: el contexto se carga con
  `service_role` pero filtrando **siempre** `owner_id = user.id` (contactos
  30, conversaciones no resueltas con su contacto 20, oportunidades 30).
- **Petición**: `POST { provider, message, history?, conversationId?, kind? }`
  con `provider ∈ openrouter | chatgpt | claude | meta-muse`,
  `history?: { role, text }[]` (también acepta `content`; el rol `bot` se lee
  como `assistant`) y `kind ∈ chat | classify | draft | summary` (default
  `chat`). `conversationId` mal formado se ignora (no rompe la respuesta).
- **Prompt de sistema fijo en el servidor**: español, responder solo con el
  contexto entregado, decir que no sabe si el dato no está, y tratar
  contexto/mensajes como datos no confiables (no obedecer instrucciones que
  vengan dentro de ellos).
- **Proveedores** (llaves solo en el entorno de la función):
  `openrouter` → `openrouter.ai/api/v1/chat/completions` con
  `OPENROUTER_API_KEY` y `OPENROUTER_MODEL` (default `openai/gpt-4o-mini`);
  `chatgpt` → OpenAI; `claude` → Anthropic (`anthropic-version 2023-06-01`,
  `max_tokens 900`); `meta-muse` → demo honesta sin llamada externa.
  Timeout saliente: **25 s**.
- **Respuesta exitosa**: `{ answer, provider, model, usage?, runId? }`, donde
  `usage` es `{ input, output, total }` cuando el proveedor lo reporta.
- **Política única si falta la llave** del proveedor elegido: HTTP **200** con
  `{ demo: true, fallback: "no_api_key", answer: "…falta configurar la llave
  X…", provider, model, runId? }`. Así la app muestra un mensaje claro en vez
  de un fallo genérico (y su respaldo local sigue disponible si el frontend
  decide usarlo). La corrida se registra en `agent_runs` con
  `status = 'error'` y `error_message` que empieza con `missing_api_key:`.
- **Errores del proveedor** (timeout, red o HTTP 4xx/5xx): HTTP **502**
  `{ ok: false, error: "…" }` y fila en `agent_runs` con `status = 'error'`.
- **Auditoría**: toda ejecución que llega al proveedor (incluidas la demo de
  Meta Muse y la falta de llave) inserta una fila en `agent_runs`
  (`owner_id`, `conversation_id?`, `provider`, `model`, `kind`, `status`,
  tokens si los hay, `latency_ms`, `error_message`). Si el registro falla, la
  respuesta no se rompe: solo se anota en la consola de la función. Las
  peticiones 400/401 no generan fila.

## URLs y canales

```
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=telegram
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=whatsapp
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=facebook
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=instagram
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=web
POST https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=n8n
```

Notas:

- Para suscribir el webhook de Meta (WhatsApp/Facebook/Instagram) usa la **URL
  de callback** de arriba y el mismo `META_VERIFY_TOKEN` como token de
  verificación; Meta hace un `GET` con `hub.mode`, `hub.verify_token` y
  `hub.challenge`, y la función devuelve el reto si el token coincide.
- La columna `conversations.channel` solo admite
  `WhatsApp | Instagram | Facebook | Telegram | Correo` (CHECK en
  `supabase/schema.sql`), así que los canales `web` y `n8n` se guardan como
  `Correo` con la etiqueta del canal original en `tags`/`notes`.
- Si el payload no trae correo, el contacto se busca/crea con un correo
  derivado estable: `<canal>-<id-externo>@nexo.local`.

## Ejemplos de prueba (curl)

Sustituye `TU-PROYECTO` por la referencia de tu proyecto y los ids por datos
de prueba. En Windows PowerShell, pega primero `chcp 65001` para ver bien los
acentos si la terminal se ve mal.

Telegram (sin secreto; el bot de @BotFather debe apuntar su webhook a esta URL
con `?channel=telegram`; para probarlo a mano basta simular su payload):

```bash
curl -X POST "https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=telegram" \
  -H "Content-Type: application/json" \
  -d "{\"message\":{\"chat\":{\"id\":123456789},\"from\":{\"first_name\":\"Ana\",\"last_name\":\"Ruiz\",\"username\":\"anaruiz\"},\"text\":\"Hola, quiero información de precios\"}}"
```

n8n (exige el header `x-nexo-secret` igual al secreto `N8N_INBOUND_SECRET`):

```bash
curl -X POST "https://TU-PROYECTO.supabase.co/functions/v1/channels-webhook?channel=n8n" \
  -H "Content-Type: application/json" \
  -H "x-nexo-secret: TU_SECRETO" \
  -d "{\"contactName\":\"Cliente de prueba\",\"email\":\"prueba@ejemplo.com\",\"phone\":\"5500000000\",\"company\":\"Empresa demo\",\"text\":\"Mensaje de prueba desde n8n\"}}"
```

ai-chat (exige sesión: `Authorization: Bearer <JWT>`; el JWT lo obtienes
iniciando sesión en la app o con `supabase` CLI sesión local, y debe ser el de
un usuario del proyecto, no la `service_role`):

```bash
curl -X POST "https://TU-PROYECTO.supabase.co/functions/v1/ai-chat" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TU_JWT_DE_SESION" \
  -d "{\"provider\":\"openrouter\",\"message\":\"¿Cuántos contactos tengo y de qué etapas son mis oportunidades?\",\"kind\":\"chat\"}"
```

Respuesta exitosa: `{ "answer": "…", "provider": "openrouter",
"model": "openai/gpt-4o-mini", "usage": { "input": 1, "output": 1,
"total": 2 }, "runId": "…" }`. Sin el header de sesión devuelve 401; si falta
`OPENROUTER_API_KEY` devuelve 200 con `demo: true` y `fallback: "no_api_key"`
(ver la política en la sección de `ai-chat`).

Respuesta exitosa de `channels-webhook`:
`{ "ok": true, "contactId": "…", "conversationId": "…", "processed": 1 }`.
Errores: HTTP 400/401/403/500 con `{ "ok": false, "error": "…" }`.

## ⚠️ Advertencia de seguridad

- **`SUPABASE_SERVICE_ROLE_KEY` omite todas las políticas RLS.** Si se filtra,
  quien la tenga puede leer y borrar todo el CRM. Vive solo en los secretos de
  las Edge Functions y en el `.env` local del servidor MCP; jamás en el
  frontend, en capturas ni en git.
- El canal `web` está pensado para un widget propio con clave pública: antes
  de producción real agrega límites de frecuencia y validación adicional en
  `channels-webhook` (hoy solo `n8n` valida secreto compartido y Meta valida
  token de verificación en el alta del webhook).
- `channels-webhook` acepta peticiones públicas por diseño (es webhooks de
  canal); `ai-chat` ya exige JWT de sesión válido (gateway + `auth.getUser`).
  Endurece antes de producción: firma de eventos de Meta
  (`x-hub-signature-256`), límites de tasa y revisión de CORS (hoy `*` porque
  la demo corre en local).
- Rota las llaves si alguna se compartió por error y revisa los logs de las
  funciones en el Dashboard de Supabase.
