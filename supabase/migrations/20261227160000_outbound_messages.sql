-- Nexo CRM — cola duradera de mensajes salientes (Telegram, WhatsApp, correo…)
-- Cada mensaje que el CRM intenta entregar al cliente queda registrado aquí.
-- Un proceso reintenta los 'pending'/'retrying' con backoff exponencial, para
-- que una caída momentánea de Telegram/Vercel nunca pierda una respuesta.

create table if not exists public.outbound_messages (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid()
                    references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  contact_id      uuid references public.contacts (id) on delete cascade,
  channel         text not null check (channel in
                    ('WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Correo')),
  external_ref    text not null default '',        -- chat_id / wa_id / destinatario
  text            text not null check (length(btrim(text)) > 0),
  idempotency_key text not null unique,            -- evita envíos duplicados
  status          text not null default 'pending'
                    check (status in ('pending', 'sending', 'retrying', 'sent', 'failed')),
  attempts        int  not null default 0,
  max_attempts    int  not null default 5,
  next_attempt_at timestamptz not null default now(),
  last_error      text not null default '',
  provider_message_id text not null default '',     -- id que devuelve Telegram/Meta
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

drop trigger if exists trg_outbound_updated_at on public.outbound_messages;
create trigger trg_outbound_updated_at
  before update on public.outbound_messages
  for each row execute function public.set_updated_at();

create index if not exists idx_outbound_pending
  on public.outbound_messages (status, next_attempt_at)
  where status in ('pending', 'retrying');
create index if not exists idx_outbound_conversation
  on public.outbound_messages (conversation_id, created_at desc);
create index if not exists idx_outbound_owner
  on public.outbound_messages (owner_id, created_at desc);

alter table public.outbound_messages enable row level security;

drop policy if exists "owner select" on public.outbound_messages;
create policy "owner select" on public.outbound_messages
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "owner insert" on public.outbound_messages;
create policy "owner insert" on public.outbound_messages
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists "owner update" on public.outbound_messages;
create policy "owner update" on public.outbound_messages
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
-- Sin delete para usuarios de la app: la cola es el registro de auditoría de envíos.
-- La limpieza la hace el proceso con service_role.

revoke all on public.outbound_messages from anon;
grant select, insert, update on public.outbound_messages to authenticated;
grant all on public.outbound_messages to service_role;

-- El procesamiento de la cola (enviar a Telegram e intentar de nuevo con
-- backoff) lo hace el código de aplicación con service_role:
--   · supabase/functions/channels-webhook (action=send + flush al guardar)
--   · api/telegram/send (ruta de Vercel) y su reintento al entrar mensajes
-- Centralizarlo en código permite probar y reutilizar el mismo adaptador
-- en ambos proveedores sin depender de extensiones HTTP en la BD.
-- Los canales sin adaptador real (WhatsApp/Facebook/Instagram en Fase 5)
-- se registran igual y quedan en 'retrying'→'failed' con la explicación.
