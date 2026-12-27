# Edge Functions de Nexo CRM

Dos funciones Deno que reciben mensajes reales (canales) y responden
preguntas con IA usando solo el contexto del CRM:

- `channels-webhook/` — recibe mensajes de WhatsApp/Meta, Telegram, web y n8n,
  crea o reutiliza contacto y conversación, y guarda el mensaje.
- `ai-chat/` — responde con Claude o ChatGPT (Meta Muse queda en demo honesta:
  su API pública aún no está disponible) usando contactos, conversaciones no
  resueltas y oportunidades acotadas del CRM.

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

> Meta Muse no necesita secreto: su API pública aún no está disponible y
> `ai-chat` responde `{ demo: true, answer: "…" }` de forma honesta.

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

ia-chat (desde el módulo Agentes de la app también puedes probarlo con el
botón «Probar conexión», que envía `{provider, message: "ping"}`):

```bash
curl -X POST "https://TU-PROYECTO.supabase.co/functions/v1/ai-chat" \
  -H "Content-Type: application/json" \
  -d "{\"provider\":\"claude\",\"message\":\"¿Cuántos contactos tengo y de qué etapas son mis oportunidades?\"}"
```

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
- `channels-webhook` y `ai-chat` aceptan peticiones públicas por diseño (son
  webhooks / endpoint del chatbot). Endurece antes de producción: firma de
  eventos de Meta (`x-hub-signature-256`), autenticación de usuario en
  `ai-chat`, límites de tasa y revisión de CORS (hoy `*` porque la demo corre
  en local).
- Rota las llaves si alguna se compartió por error y revisa los logs de las
  funciones en el Dashboard de Supabase.
