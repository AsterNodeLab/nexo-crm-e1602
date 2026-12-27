# TEST_REPORT — Nexo CRM 2.0

> Regla del proyecto: **nada se declara funcional sin evidencia**. Cada prueba indica resultado real, evidencia y pendientes. Actualizado: 2026-12-27.

## Resumen rápido

| # | Prueba | Estado |
|---|---|---|
| 1 | Registro e inicio de sesión | ⚠️ Parcial (límite de correos de Supabase) |
| 2 | Screen de configuración sin env vars | ✅ |
| 3 | Migraciones aplicadas en remoto (4/4) | ✅ |
| 4 | Build de producción | ✅ |
| 5 | TypeScript proyecto completo | ✅ |
| 6 | Persistencia de contactos tras recargar | ⏳ pendiente de sesión |
| 7 | Conversaciones en Supabase | ⏳ pendiente de sesión |
| 8 | Envío de mensaje por canal | ⏳ pendiente de sesión (simulador ya probado en Fase 01) |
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

### 1. Registro e inicio de sesión — ⚠️ Parcial

- **Esperado:** registrar una cuenta de prueba y entrar al CRM con datos en la nube.
- **Obtenido:**
  1. Primer intento con dominio `example.*` → HTTP 400 `email_address_invalid` (Supabase rechaza dominios de ejemplo). Corregido usando dominio real de prueba.
  2. Segundo intento → el proyecto alcanzó el **límite de correos de confirmación** del plan: la UI mostró «Se enviaron demasiados correos en poco tiempo…».
- **Evidencia:** red del navegador (`auth/v1/signup` 400 con `x-sb-error-code: email_address_invalid`) y mensaje visible en pantalla.
- **Pendiente (una de dos):**
  - Esperar unos minutos y registrarse (la pantalla quedó abierta en la pestaña del CRM).
  - O desactivar “Confirm email” en Supabase → Authentication → Providers → Email (recomendado para clase), lo que además evita el límite de correos.

### 2. Pantalla de configuración sin variables — ✅

- **Esperado:** sin `.env.local`, la app muestra diagnósticos claros y no rompe.
- **Obtenido:** «Falta configurar la conexión con Supabase» listando `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`, con instrucciones de corrección. Sin errores de consola.
- **Nota:** un BOM UTF-8 al inicio de `.env.local` (creado con PowerShell 5.1) rompía la primera variable; se reescribió sin BOM y la app lo tomó bien.

### 3. Migraciones en remoto — ✅

- `supabase migration list` confirma 4/4 aplicadas: esquema base, RLS por dueño, tareas y publicación Realtime.

### 4–5. Build y tipos — ✅

- `npm run build` exit 0 (102 módulos; único aviso: chunk >500 kB, sin code-splitting aún).
- `tsc -p tsconfig.app.json --noEmit` exit 0 (verificado por los subagentes de cada módulo y en el build).

### 18. Secretos — ✅

- `.env.local` está en `.gitignore`; el commit de recuperación (`7950b76`) no incluyó `.env.local`, claves ni tokens (verificado con `git ls-files` y patrones `sbp_`, `sb_secret`, `service_role` con valor).

## Pendientes por fase (ver STATUS.md)

- Sesión real + importación demo a la nube + repetir pruebas 6–8, 11–13 (Fase 1).
- Vercel (verificación GitHub de Kevin) + Telegram real + desplegar Edge Functions (Fase 2).
- OpenRouter, copiloto con herramientas, clasificación estructurada (Fase 3).
