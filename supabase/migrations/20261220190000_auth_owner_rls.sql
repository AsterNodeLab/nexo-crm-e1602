-- Nexo CRM — datos por usuario con Supabase Auth (email + contraseña)
-- El sitio publicado es público: cada fila pertenece a un usuario
-- (owner_id) y solo ese usuario autenticado puede leerla o modificarla.
-- Base COMPARTIDA con otra app: aquí solo se tocan las 4 tablas de este
-- CRM (contacts, conversations, messages, opportunities).

-- ============================================================
-- Dueño de cada fila (se llena solo con el usuario de la sesión)
-- ============================================================
alter table public.contacts
  add column owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade;
alter table public.conversations
  add column owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade;
alter table public.messages
  add column owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade;
alter table public.opportunities
  add column owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade;

-- Índices por dueño (filtro de RLS y FK). En contacts lo cubre el índice
-- único (owner_id, lower(email)), cuya primera columna es owner_id.
create index if not exists idx_conversations_owner
  on public.conversations (owner_id);
create index if not exists idx_messages_owner
  on public.messages (owner_id);
create index if not exists idx_opportunities_owner
  on public.opportunities (owner_id);

-- El email ya no es único global: es único por usuario (sin distinguir
-- mayúsculas/minúsculas).
alter table public.contacts drop constraint if exists contacts_email_key;
create unique index if not exists uq_contacts_owner_email
  on public.contacts (owner_id, lower(email));

-- ============================================================
-- Row Level Security: cada usuario solo ve y edita lo suyo
-- ============================================================
drop policy if exists "demo full access" on public.contacts;
drop policy if exists "demo full access" on public.conversations;
drop policy if exists "demo full access" on public.messages;
drop policy if exists "demo full access" on public.opportunities;

-- Contactos
create policy "owner select" on public.contacts
  for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner insert" on public.contacts
  for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "owner update" on public.contacts
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "owner delete" on public.contacts
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Conversaciones (el contacto referenciado también debe ser del usuario)
create policy "owner select" on public.conversations
  for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner insert" on public.conversations
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.contacts c
                where c.id = contact_id
                  and c.owner_id = (select auth.uid()))
  );
create policy "owner update" on public.conversations
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.contacts c
                where c.id = contact_id
                  and c.owner_id = (select auth.uid()))
  );
create policy "owner delete" on public.conversations
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Mensajes (la conversación referenciada también debe ser del usuario)
create policy "owner select" on public.messages
  for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner insert" on public.messages
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.conversations cv
                where cv.id = conversation_id
                  and cv.owner_id = (select auth.uid()))
  );
create policy "owner update" on public.messages
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.conversations cv
                where cv.id = conversation_id
                  and cv.owner_id = (select auth.uid()))
  );
create policy "owner delete" on public.messages
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Oportunidades (el contacto referenciado también debe ser del usuario)
create policy "owner select" on public.opportunities
  for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner insert" on public.opportunities
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.contacts c
                where c.id = contact_id
                  and c.owner_id = (select auth.uid()))
  );
create policy "owner update" on public.opportunities
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.contacts c
                where c.id = contact_id
                  and c.owner_id = (select auth.uid()))
  );
create policy "owner delete" on public.opportunities
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- ============================================================
-- Permisos de la Data API (solo estas 4 tablas)
-- ============================================================
revoke all on public.contacts, public.conversations,
              public.messages, public.opportunities
  from anon;
grant select, insert, update, delete
  on public.contacts, public.conversations,
     public.messages, public.opportunities
  to authenticated;
grant all
  on public.contacts, public.conversations,
     public.messages, public.opportunities
  to service_role;
