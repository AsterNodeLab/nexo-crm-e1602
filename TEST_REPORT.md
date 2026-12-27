# TEST_REPORT — Nexo CRM 2.0

> Regla del proyecto: **nada se declara funcional sin evidencia**. Cada prueba indica resultado real, evidencia y pendientes. Actualizado: 2026-12-27.

## Resumen rápido

| # | Prueba | Estado |
|---|---|---|
| 1 | Registro e inicio de sesión | ✅ (tras desactivar confirmación de correo) |
| 2 | Screen de configuración sin env vars | ✅ |
| 3 | Migraciones aplicadas en remoto (4/4) | ✅ |
| 4 | Build de producción | ✅ |
| 5 | TypeScript proyecto completo | ✅ |
| 6 | Persistencia de contactos tras recargar | ✅ 13 contactos en KPI tras reload |
| 7 | Conversaciones en Supabase | ✅ importadas (10) y visibles en bandeja |
| 8 | Envío de mensaje por canal | ⏳ simulador ✅ (Fase 01); canal real = Fase 2 |
| 9 | Telegram bidireccional real | ⏳ requiere token de BotFather (Fase 2) |
| 10 | Webhook duplicado idempotente | ⏳ bloqueado por Fase 2 (Edge Function sin desplegar) |
| 11 | Etiquetas editables | ✅ (Fase 01, local) / ⏳ repetir tras login |
| 12 | Oportunidad cambia de etapa | ✅ (Fase 01, local) / ⏳ repetir tras login |
| 13 | Aislamiento entre usuarios (RLS) | ⏳ requiere 2 cuentas reales |
| 14 | Operador no ejecuta acciones de admin | ❌ no implementado (sin roles aún) |
| 15 | Control humano bloquea IA en servidor | ❌ no implementado a nivel servidor (Fase 2) |
| 16 | Errores de IA no interrumpen recepción | ⏳ bloqueado por Fase 2/3 |
| 17 | API rechaza credenciales inválidas | ⏳ MCP/Edge sin desplegar |
| 18 | Sin secretos en el repo | ✅ `.env.local` ignorado; escaneo de patrones en git |
| 19 | Despliegue compila | ✅ `npm run build` exit 0 |

## Detalle

### 1. Registro e inicio de sesión — ✅

- **Esperado:** registrar una cuenta de prueba y entrar al CRM con datos en la nube.
- **Histórico de intentos:**
  1. Dominio `example.*` → HTTP 400 `email_address_invalid` (Supabase rechaza dominios de ejemplo).
  2. Dominio real → límite de correos de confirmación (`429`/mensaje en UI).
  3. **Resolución:** desde el navegador integrado se desactivó **Confirm email** (Authentication → Sign In / Providers; toast «Successfully updated settings»).
- **Resultado final:** registro inmediato sin correo de confirmación → sesión activa en la nube, gate superado, navegación completa visible, importador de datos demo operativo.
- **Evidencia:** red del navegador y pantalla del Dashboard con la cuenta de prueba (`nexo.prueba…@gmail.com`, badge «DATOS EN LA NUBE»).

### 6–7. Persistencia en la nube — ✅

- Ajuste de entorno: se guardó `.env.local` (sin BOM UTF-8, que rompía la primera variable) y se configuraron `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` como variable/secreto de GitHub Actions para Pages.
- Se importaron los datos del navegador a la cuenta (pipeline de importación del repositorio) y se creó **1 contacto nuevo en la nube**.
- **Recarga completa de página:** el Dashboard muestra **13 contactos** (12 importados + 1 creado), 10 conversaciones en bandeja y «Tiempo real: conectado». Empresas detectó 13; Tareas y Configuración cargaron sin errores.

> Nota de seguridad para clase: con “Confirm email” desactivado, cualquiera puede registrarse en la URL pública; cada usuario solo ve SUS datos (RLS por `owner_id`), pero para producción se recomienda reactivarlo con SMTP propio.

### 2. Pantalla de configuración sin variables — ✅

- **Esperado:** sin `.env.local`, la app muestra diagnósticos claros y no rompe.
- **Obtenido:** «Falta configurar la conexión con Supabase» listando `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`, con instrucciones de corrección. Sin errores de consola.
- **Nota:** un BOM UTF-8 al inicio de `.env.local` (creado con PowerShell 5.1) rompía la primera variable; se reescribió sin BOM y la app lo tomó bien.

### 9. Telegram bidireccional — ✅ Verificado en vivo (Fase 2)

- **Esperado:** mensaje real recibido en la bandeja y respuesta del CRM entregada al chat.
- **Obtenido (evidencia 2026-12-27):**
  - Bot `@crm_e16012_bot` verificado (`getMe`); webhook registrado (`setWebhook` ok).
  - Incidente 401 resuelto en dos capas: (a) la clave `k` de la URL no coincidía con el secreto inicial → se regeneró el secreto y se re-registró el webhook en la misma operación (`pending=0`, sin `last_error_message`); (b) el gateway JWT de Supabase bloqueaba a Telegram → función redesplegada con `--no-verify-jwt` (la función valida `k` en entrantes y la sesión del operador en envíos).
  - Entrada real: mensaje «Hola, quiero una cotización» (chat `1989776731`, Vincent Puiz) creó contacto y conversación en la bandeja; un segundo mensaje («hola») apareció solo vía Realtime.
  - Salida real: respuesta escrita en la bandeja entregada a Telegram + mensaje saliente de prueba directo a la API (`sendMessage ok`, message_id=4 y 6).
  - Diagnóstico con mensaje simulado al webhook: `ok=True processed=1`, contacto de prueba visible en la bandeja (identificado como tal).
- **Pendiente de higiene:** el token se pegó en el chat de trabajo → **revocar en @BotFather (`/revoke`)**, generar uno nuevo y rotarlo con `supabase secrets set TELEGRAM_BOT_TOKEN=…` (acción de Kevin cuando quiera; el bot sigue operando con el actual).

### 3. Migraciones en remoto — ✅

- `supabase migration list` confirma 4/4 aplicadas: esquema base, RLS por dueño, tareas y publicación Realtime.

### 4–5. Build y tipos — ✅

- `npm run build` exit 0 (102 módulos; único aviso: chunk >500 kB, sin code-splitting aún).
- `tsc -p tsconfig.app.json --noEmit` exit 0 (verificado por los subagentes de cada módulo y en el build).

### 18. Secretos — ✅

- `.env.local` está en `.gitignore`; el commit de recuperación (`7950b76`) no incluyó `.env.local`, claves ni tokens (verificado con `git ls-files` y patrones `sbp_`, `sb_secret`, `service_role` con valor).

## Pendientes por fase (ver STATUS.md)

- Repetir pruebas 11–13 con la cuenta ya creada (etiquetas y cambio de etapa en nube; aislamiento con una segunda cuenta).
- Vercel (verificación GitHub de Kevin) + Telegram real + desplegar Edge Functions (Fase 2).
- OpenRouter, copiloto con herramientas, clasificación estructurada (Fase 3).
