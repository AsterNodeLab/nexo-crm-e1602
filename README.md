# Nexo CRM

Nexo CRM es una aplicación web para organizar contactos, conversaciones y oportunidades comerciales en un solo lugar. La Fase 01 es una versión demostrativa que se ejecuta en el navegador, sin servidor ni cuentas de usuario.

## Qué es Nexo CRM y qué problema resuelve

En el trabajo diario de ventas y seguimiento, la información de clientes suele quedar dispersa en chats, hojas de cálculo, notas y correos. Eso provoca que se pierdan seguimientos, que no se sepa en qué etapa va cada prospecto y que sea difícil saber cuánto valor comercial está en negociación.

Nexo CRM centraliza ese proceso en tres módulos:

- **Contactos:** concentra los datos de cada persona u organización (nombre, correo, teléfono, empresa, origen, etiquetas y notas).
- **Conversaciones:** registra las interacciones con cada contacto, su canal (por ejemplo, WhatsApp, teléfono o correo), estado y prioridad.
- **Oportunidades (Pipeline):** da seguimiento a cada venta potencial en un tablero Kanban con cinco etapas: Nuevo prospecto, Contactado, En negociación, Ganado y Perdido. Cada tarjeta muestra el contacto asociado, el valor estimado en MXN y permite cambiar de etapa o editar los datos.

## Tecnologías

- **React 19** para construir la interfaz.
- **TypeScript** para definir tipos claros y detectar errores antes de ejecutar.
- **Vite** como herramienta de desarrollo y compilación; ofrece recarga rápida al guardar cambios.
- **CSS** para los estilos, con tokens globales (colores, radios y sombras) reutilizados por los módulos.
- **Supabase** (Postgres + Auth) para guardar los datos en la nube e iniciar sesión (`@supabase/supabase-js`).
- **Oxlint** para revisar el código.

## Estructura de carpetas

```text
src/
  types.ts              Definición de tipos y constantes del CRM
  data/                 Datos de demostración iniciales (semilla)
  lib/                  Cliente de Supabase y mensajes de error de acceso
  services/             Acceso a datos (crmRepository.ts → Supabase; storage.ts → importar datos locales)
  context/              Estado global de la aplicación (CrmContext)
  modules/
    contacts/           Módulo de Contactos
    conversations/      Módulo de Conversaciones
    opportunities/      Módulo de Oportunidades (Pipeline)
  App.tsx               Componente principal y navegación
  main.tsx              Punto de entrada de la aplicación
  index.css             Estilos y tokens globales
```

## Cómo iniciar

1. Abre una terminal en la carpeta del proyecto.
2. Instala las dependencias (solo la primera vez):

   ```bash
   npm install
   ```

3. Inicia el entorno de desarrollo:

   ```bash
   npm run dev
   ```

4. Abre la URL que muestra Vite en la terminal. Típicamente es `http://localhost:5173`, pero el puerto puede variar si el 5173 ya está en uso; en ese caso Vite muestra la dirección correcta en la terminal (por ejemplo, `http://localhost:5174`).

Para detener el servidor de desarrollo, presiona `Ctrl + C` en la terminal.

## Datos en la nube (Supabase) e inicio de sesión

El CRM ya **no guarda los datos en el navegador**: contactos, conversaciones, mensajes y oportunidades se guardan en **Supabase** (Postgres) y **es obligatorio iniciar sesión** con correo y contraseña. Cada usuario solo ve y edita sus propios registros (políticas RLS por `owner_id`).

### Variables de entorno necesarias

| Variable | Qué es |
| --- | --- |
| `VITE_SUPABASE_URL` | URL del proyecto, por ejemplo `https://xxxx.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Llave **publicable** del proyecto (`sb_publishable_...` o la anon). Nunca uses la `service_role` en el frontend. |

Ambas están en *Supabase Dashboard → Project Settings → API Keys / Data API*. Si falta alguna, la app muestra una pantalla que explica qué configurar.

- **Desarrollo local:** copia `.env.example` como **`.env.local`** en la raíz del proyecto, llena esas dos variables y reinicia `npm run dev`. `.env.local` está en `.gitignore`: nunca lo subas al repositorio.
- **Vercel:** agrega las mismas dos variables en *Project → Settings → Environment Variables* y vuelve a desplegar (Vite las incrusta al compilar).
- **Correo de confirmación:** si en Supabase está activa la confirmación de correo, al crear cuenta llega un enlace de activación. En *Authentication → URL Configuration* pon la URL de la app (local o de Vercel) como *Site URL* y en *Redirect URLs* para que el enlace regrese a la aplicación.

### Primer inicio de sesión

Una cuenta nueva empieza vacía y ofrece **«Cargar datos de ejemplo»** y, si este navegador todavía tiene datos de la versión local (clave `nexo-crm-data-v1`), **«Importar datos guardados en este navegador»**. La importación copia los datos a tu cuenta con identificadores nuevos y **no borra** la copia local.

## Cómo se conservaba la información en la Fase 01 (versión local)

> Esta sección describe la versión anterior. Hoy los datos viven en Supabase (ver la sección anterior).

- Los datos se guardan en el **LocalStorage** del navegador, bajo la clave **`nexo-crm-data-v1`**.
- Los **datos demo se cargan únicamente la primera vez** que abres la aplicación. Después, los datos que agregues, edites o muevas se conservan en ese navegador.
- Como los datos viven en este navegador, no se sincronizan con otros dispositivos ni con otros navegadores.

### Cómo reiniciar la demo

Si quieres volver a los datos demo iniciales:

1. Abre la aplicación y presiona `F12` para abrir las herramientas del desarrollador (DevTools).
2. Ve a la pestaña **Application > Local Storage** y selecciona la dirección del proyecto (por ejemplo, `http://localhost:5173`).
3. Elimina la clave **`nexo-crm-data-v1`** (puedes dar clic derecho sobre ella y elegir *Delete*, o seleccionarla y presionar `Supr`).
4. Recarga la página: la aplicación detectará que no hay datos guardados y volverá a cargar la demo inicial.

## Cómo comprobar que funciona

Revisa manualmente lo siguiente:

- [ ] `npm install` termina sin errores y `npm run dev` inicia el servidor.
- [ ] La página abre en la URL que muestra Vite (`http://localhost:5173` salvo que el puerto varíe).
- [ ] Se ven los datos demo de Contactos, Conversaciones y Oportunidades.
- [ ] En **Contactos** puedes crear un contacto con nombre y correo, y verlo en la lista.
- [ ] En **Conversaciones** puedes registrar una conversación y agregarle mensajes.
- [ ] En **Oportunidades (Pipeline)** el botón «Nueva oportunidad» abre el formulario; al completarlo (nombre, contacto y valor estimado), la tarjeta aparece en la columna de la etapa elegida.
- [ ] Al cambiar la etapa desde el selector de una tarjeta, la oportunidad se mueve de columna y aparece un aviso de confirmación.
- [ ] Al editar una tarjeta y guardar, los cambios se reflejan.
- [ ] Los totales de la parte superior del Pipeline (activas y valor en activas) se actualizan con los cambios.
- [ ] Al recargar la página, los datos creados permanecen (están guardados en LocalStorage).
- [ ] Al borrar la clave `nexo-crm-data-v1` desde DevTools > Application > Local Storage y recargar, vuelve la demo inicial.

## Limitaciones de la Fase 01

Esta fase es una demostración local, por lo que tiene límites importantes:

- **Sin APIs reales:** no se conecta con WhatsApp, Telegram, correo ni ningún servicio externo.
- **Sin autenticación:** no hay registro ni inicio de sesión; cualquiera que abra el proyecto en esta computadora ve los datos.
- **Sin backend:** no existe un servidor propio ni base de datos central.
- **Datos solo en este navegador:** la información permanece en el LocalStorage de esta computadora y este navegador; si borras los datos del sitio o usas otro navegador, la demo vuelve a empezar.
- **Datos demo de ejemplo:** los registros iniciales son ficticios y sirven solo para mostrar el funcionamiento.

## Roadmap

Las siguientes fases previstas son:

- **Backend con Supabase:** base de datos real, guardado en la nube y sincronización entre dispositivos.
- **Integraciones de mensajería:** conexión con WhatsApp, Telegram y otros canales para registrar conversaciones reales.
- **Automatizaciones con n8n:** flujos automáticos de seguimiento, recordatorios y actualización de estados.
- **Agentes de IA:** apoyo para redactar respuestas, resumir conversaciones y priorizar prospectos.
- **Autenticación de usuarios:** cuentas por persona o por equipo, con permisos.
- **Despliegue (deploy):** publicar la aplicación en internet para acceder desde cualquier lugar.

---

## Fase 02 — Integraciones, agentes IA, MCP/API y chatbot

### Qué se agregó

- **Sección “Integraciones” (canales):** tarjetas de configuración para **WhatsApp, Telegram, Facebook Messenger, Instagram, chat web y n8n**, con su URL de webhook entrante (Edge Function `channels-webhook`), token de verificación, campos propios de cada canal y pasos de conexión. Incluye un **simulador de mensaje entrante** (crea contactos/conversaciones reales en la bandeja local) y un **panel n8n** con ejemplo de payload, botón de evento de prueba (POST real si configuras la URL de tu n8n) y registro de actividad.
- **Sección “Agentes IA”:** proveedores **ChatGPT (OpenAI), Claude (Anthropic) y Muse (Meta)** con modelo, temperatura, prompt de sistema, modo demo/edge-function y prueba de conexión. La API pública de Muse (Meta) aún no está disponible para todos: ese proveedor queda en modo demo honesto.
- **Base de datos en Supabase:** esquema en `supabase/schema.sql` (tablas `contacts`, `conversations`, `messages`, `opportunities`, índices, `updated_at`, RLS demo y grants). Proyecto `nexo-crm-e1602` creado en la organización “Nexo CRM E1602”.
- **API segura por capas (nada de “todos los permisos” expuestos):**
  - La app usa la **anon key + políticas RLS** (demo abiertas solo en esta fase).
  - La **service_role** (acceso total) vive únicamente en el servidor: Edge Functions (`supabase/functions/channels-webhook` y `ai-chat`) y en el servidor MCP local. Nunca va al frontend ni a este repo público.
- **Servidor MCP (`mcp-server/`):** servidor local (stdio) con herramientas para que agentes externos (Claude Desktop, Cursor…) consulten el CRM: listar/buscar contactos, conversaciones y oportunidades, resumen del pipeline. Las herramientas de **escritura** están bloqueadas salvo `MCP_ALLOW_WRITES=true` en tu entorno local. Ver `mcp-server/.env.example`.
- **Chatbot IA (sección propia):** responde **solo con los datos de tu CRM** (contactos, conversaciones y oportunidades). En modo demo usa un motor local fundamentado (busca en tus datos y cita la fuente; si el dato no está, lo dice). Con una Edge Function `ai-chat` desplegada, la respuesta la genera el proveedor elegido (ChatGPT/Claude) usando el mismo contexto acotado del CRM.

### Qué falta para conectar los canales REALES (requiere tus cuentas)

Los webhooks ya están codificados; conectar las plataformas exige credenciales de tu negocio que nunca deben pegarse en un chat ni commitearse:

1. **Telegram:** token de @BotFather.
2. **WhatsApp / Facebook / Instagram:** app en Meta for Developers, número/Página/cuenta profesional, token permanente y App Secret.
3. **n8n:** instancia propia con un webhook (entrada y salida ya preparadas en la UI).
4. **IA:** llaves de OpenAI y/o Anthropic como secretos de Supabase (`supabase secrets set`).

Consulta `supabase/functions/README.md` para los comandos de despliegue y prueba con `curl`. Los nombres de variables están en `.env.example` (sin valores).

### Limitaciones de la Fase 02

- El CRM ya se guarda en Supabase con inicio de sesión (ver «Datos en la nube (Supabase) e inicio de sesión»). Los ajustes de Integraciones y Agentes IA siguen guardándose solo en este navegador.
- El simulador crea contactos y conversaciones reales en tu cuenta (Supabase); los webhooks reales solo funcionan tras desplegar las Edge Functions con tus secretos.
- Muse (Meta) no tiene API pública general todavía: queda interfaz + demo.
- El chatbot local no es un modelo de lenguaje: responde con búsqueda fundamentada en tus registros (sin inventar), ideal para esta fase.
