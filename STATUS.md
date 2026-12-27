# STATUS — Nexo CRM 2.0 (AI Operations Hub)

> Última actualización: 2026-12-27 · Rama: `main` · Repo: AsterNodeLab/nexo-crm-e1602
> Este archivo es la fuente de verdad del avance. Si algo no está probado, se marca como simulado/pendiente.

## Stack real detectado

- **Frontend:** Vite + React 19 + TypeScript + CSS propio (tokens) — NO Next.js/Tailwind. Se conserva por decisión del megaprompt §4 («si el stack existente es adecuado, no migrar innecesariamente»).
- **Datos:** Supabase PostgreSQL (proyecto `nexo-crm-e1602`, ref `qqxhmjdzshqqiyzwvhnm`, us-east-1), migraciones `20261220173412` (esquema CRM) y `20261220190000` (owner_id + RLS por usuario) **aplicadas en remoto**.
- **Auth:** Supabase Auth (email/contraseña) con gate `AppRoot`/`AuthProvider` + repositorio `crmRepository` (sincroniza contactos/conversaciones/mensajes/oportunidades). Requiere `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **Despliegue:** GitHub Pages vía Actions (público). Vercel: **pendiente** — falta verificar GitHub scope `AsterNodeLab` en el navegador (acción manual de Kevin, ver Fase 2).
- **CLI:** Supabase CLI 3.7.0 instalado global; sesión iniciada (token acotado a este proyecto, expira 2026-12-27).

## Qué funciona realmente (verificado)

| Capacidad | Estado | Evidencia |
|---|---|---|
| Dashboard con KPIs calculados | ✅ Real | Build + navegador (Fase 01) |
| Contactos CRUD + búsqueda/filtros | ✅ Real (local y nube vía repo) | Build + navegador |
| Conversaciones: bandeja, estados, prioridades, respuesta simulada persistente | ✅ Real (persistencia local/nube) | Navegador Fase 01 |
| Pipeline 5 etapas, crear/mover oportunidades | ✅ Real | Navegador Fase 01 |
| Migraciones Supabase aplicadas (esquema + RLS dueño) | ✅ Real | `supabase migration list --linked` |
| Login gate + persistencia de sesión | ⚠️ Código listo, falta prueba con cuenta real | Requiere `.env.local` + usuario |
| Integraciones: tarjetas de canal + simulador entrante + n8n saliente (demo) | ✅ Real como simulador honesto | `tsc` exit 0; falta prueba en navegador |
| Agentes IA (UI de proveedores) | ✅ UI real, IA en modo demo | `tsc` exit 0 |
| Servidor MCP local (lectura; escritura bloqueada por defecto) | ✅ Código + `tsc` exit 0 | Sin ejecutar contra BD real aún |
| Edge Functions (webhook canales + ai-chat) | ✅ Código listo, **sin desplegar** | Requieren secretos de Kevin |
| Chatbot IA local fundamentado en datos del CRM | ✅ Motor local | `tsc` exit 0; falta prueba en navegador |

## Qué es simulado (explícito en la UI)

- Envío/recepción **real** por WhatsApp, Facebook, Instagram, Telegram y correo: **no conectado** (sin cuentas/credenciales). El simulador crea datos locales y las tarjetas lo identifican como demo.
- Proveedores de IA: sin llaves configuradas responden en modo demo local; Muse (Meta) no tiene API pública general.
- Métricas de tiempo de respuesta/costo de IA: **no existen aún** (no se inventan).

## Pendiente por fase (megaprompt §27)

### Fase 1 — Núcleo (código completo; falta cierre con sesión real)
- [x] Proyecto, interfaz, BD, contactos, bandeja, mensajes, etiquetas, estados, demo.
- [x] **Empresas** (módulo sobre datos derivados de contactos; sin tabla nueva).
- [x] **Tareas** (tabla `tasks` + migración `20261227130000` aplicada + módulo con repositorio).
- [x] **Supabase Realtime** (hook + `reload` expuesto en el contexto + migración de publicación `20261227140000` aplicada).
- [x] **Configuración** con diagnósticos reales y checklist de onboarding.
- [x] GitHub Pages con variables de entorno de Supabase (secreto/variable del repo) y `.env.local` sin BOM.
- [x] Login real y persistencia en nube probados (2026-12-27): confirmación de correo desactivada en Supabase Auth, cuenta de prueba creada, demo importada a la nube, contacto creado en la nube y KPI=13 tras recargar. Ver TEST_REPORT.md §1 y §6–7.
- [x] Sembrar datos demo en Supabase (importación desde el navegador a la cuenta).
- [ ] Aislamiento entre dos cuentas (RLS) — políticas aplicadas; falta la segunda cuenta de prueba.
- [ ] Probar Realtime con dos sesiones/dispositivos (suscripción: «Tiempo real: conectado» ya visible).

### Fase 2 — CRM conectado
- [ ] Vercel: completar verificación GitHub scope `AsterNodeLab` (manual, Kevin) e importar repo.
- [ ] Telegram real bidireccional (token de BotFather → secretos → desplegar `channels-webhook`).
- [ ] Desplegar Edge Functions y fijar variables `VITE_SUPABASE_*` como secretos de GitHub Actions/Vercel.
- [ ] Human-in-the-loop a nivel servidor (hoy solo estados/concepto en UI).

### Fase 3 — CRM inteligente
- [ ] OpenRouter como proveedor inicial (adaptador), copiloto con herramientas, clasificación estructurada (Zod), agente de recepción/ventas/soporte, registro de ejecuciones y límites.

### Fase 4 — Automatización y ventas
- [ ] Workflows n8n importables (JSON) + Automation Center, pipeline de 7 etapas configurable, tareas programadas, reportes.

### Fase 5 — Plataforma avanzada
- [ ] RAG con pgvector + Knowledge Hub, orquestador multiagente, WhatsApp oficial, MCP desplegado con permisos por alcance, SLA, Control Tower de costos, auditoría empresarial, roles (hoy RLS por dueño, sin roles de equipo).

## Seguridad (recordatorio operativo)

- Sin secretos en el repo: `.env.*` ignorado, `.env.example` solo nombres.
- `service_role` solo en servidor (Edge Functions/MCP local). La app usa publishable key + RLS.
- Migración `auth_owner_rls` aplicada: cada usuario autenticado solo ve sus filas (`owner_id = auth.uid()`).
- Las Edge Functions/MCP deberán fijar `owner_id` (secreto `CRM_OWNER_ID`) cuando se desplieguen, porque con `service_role` no hay sesión de usuario.
