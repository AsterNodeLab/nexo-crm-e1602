-- Nexo CRM (Fase 01) — esquema de base de datos en Supabase / PostgreSQL
-- Ejecutar en: Supabase Dashboard → SQL Editor
-- Corresponde 1:1 con los modelos de src/types.ts:
--   Contact, Conversation, Message, Opportunity.
-- Nota: en la app los mensajes viajan dentro de la conversación; en la BD
-- se guardan en su propia tabla `messages` (relación 1 a N normalizada).

create extension if not exists pgcrypto;

-- ============================================================
-- Contactos
-- ============================================================
create table if not exists public.contacts (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  email       text not null unique,
  phone       text not null default '',
  company     text not null default '',
  source      text not null check (source in
                ('WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Correo',
                 'Referido', 'Sitio web')),
  tags        text[] not null default '{}',
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ============================================================
-- Conversaciones
-- ============================================================
create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  contact_id      uuid not null references public.contacts (id) on delete cascade,
  channel         text not null check (channel in
                    ('WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Correo')),
  last_message_at timestamptz not null default now(),
  priority        text not null default 'Media'
                    check (priority in ('Baja', 'Media', 'Alta')),
  status          text not null default 'Abierta'
                    check (status in ('Abierta', 'Pendiente', 'Resuelta')),
  tags            text[] not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ============================================================
-- Mensajes (historial de cada conversación)
-- ============================================================
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender          text not null check (sender in ('contact', 'agent')),
  text            text not null check (length(btrim(text)) > 0),
  sent_at         timestamptz not null default now()
);

-- ============================================================
-- Oportunidades comerciales (pipeline)
-- ============================================================
create table if not exists public.opportunities (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  contact_id       uuid not null references public.contacts (id) on delete cascade,
  estimated_value  numeric(12, 2) not null default 0
                     check (estimated_value >= 0),
  stage            text not null default 'Nuevo prospecto' check (stage in
                     ('Nuevo prospecto', 'Contactado', 'En negociación',
                      'Ganado', 'Perdido')),
  notes            text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ============================================================
-- Índices para las consultas habituales del CRM
-- ============================================================
create index if not exists idx_contacts_source
  on public.contacts (source);
create index if not exists idx_conversations_contact
  on public.conversations (contact_id);
create index if not exists idx_conversations_status
  on public.conversations (status);
create index if not exists idx_conversations_last_message
  on public.conversations (last_message_at desc);
create index if not exists idx_messages_conversation_sent
  on public.messages (conversation_id, sent_at);
create index if not exists idx_opportunities_contact
  on public.opportunities (contact_id);
create index if not exists idx_opportunities_stage
  on public.opportunities (stage);

-- ============================================================
-- updated_at automático
-- ============================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_contacts_updated_at on public.contacts;
create trigger trg_contacts_updated_at
  before update on public.contacts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_opportunities_updated_at on public.opportunities;
create trigger trg_opportunities_updated_at
  before update on public.opportunities
  for each row execute function public.set_updated_at();

-- ============================================================
-- Row Level Security (RLS) + permisos de la Data API
-- ============================================================
-- Fase 01 / DEMO: políticas abiertas para anon y authenticated porque
-- todavía no hay autenticación de usuarios en la app.
-- ADVERTENCIA: antes de un uso real, restringir estas políticas
-- (por usuario/organización) y quitar el acceso de `anon`.
alter table public.contacts      enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.opportunities enable row level security;

drop policy if exists "demo full access" on public.contacts;
create policy "demo full access" on public.contacts
  for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "demo full access" on public.conversations;
create policy "demo full access" on public.conversations
  for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "demo full access" on public.messages;
create policy "demo full access" on public.messages
  for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "demo full access" on public.opportunities;
create policy "demo full access" on public.opportunities
  for all to anon, authenticated
  using (true) with check (true);

-- Permisos acotados SOLO a las 4 tablas del CRM. Sin acceso para `anon`:
-- la app demo aún no usa la Data API con anon (guarda en localStorage) y
-- las Edge Functions / MCP entran con service_role (solo servidor).
-- La migración 20261220190000_auth_owner_rls.sql (pendiente, requiere
-- usuarios de Supabase Auth) reemplaza las políticas demo por RLS por dueño.
revoke all on public.contacts, public.conversations,
              public.messages, public.opportunities
  from anon, authenticated;
grant select, insert, update, delete
  on public.contacts, public.conversations,
     public.messages, public.opportunities
  to authenticated;
grant all
  on public.contacts, public.conversations,
     public.messages, public.opportunities
  to service_role;
