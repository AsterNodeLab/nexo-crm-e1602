-- Nexo CRM — tareas por usuario (módulo Tareas)
-- Cada tarea pertenece a un usuario (owner_id) y solo ese usuario
-- autenticado puede leerla o modificarla, igual que las demás tablas del
-- CRM (ver 20261220190000_auth_owner_rls.sql).
-- Una tarea puede estar asociada opcionalmente a un contacto, una
-- conversación y/o una oportunidad; al borrar el registro padre, la tarea
-- conserva su texto y el vínculo queda en null (on delete set null).
-- OJO: esta migración NO se aplica automáticamente; debe correrla el
-- agente principal contra el Supabase remoto cuando corresponda.

create extension if not exists pgcrypto;

-- ============================================================
-- Tabla de tareas
-- ============================================================
create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (length(btrim(title)) > 0),
  description     text not null default '',
  status          text not null default 'Pendiente' check (status in
                    ('Pendiente', 'En progreso', 'Completada')),
  priority        text not null default 'Media' check (priority in
                    ('Baja', 'Media', 'Alta')),
  due_date        date,
  contact_id      uuid references public.contacts (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  opportunity_id  uuid references public.opportunities (id) on delete set null,
  owner_id        uuid not null default auth.uid()
                    references auth.users (id) on delete cascade,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Índices para las consultas habituales del módulo (filtrar por dueño es
-- lo primero que hacen las políticas RLS).
create index if not exists idx_tasks_owner_status
  on public.tasks (owner_id, status);
create index if not exists idx_tasks_owner_due_date
  on public.tasks (owner_id, due_date);
create index if not exists idx_tasks_contact
  on public.tasks (contact_id) where contact_id is not null;

-- updated_at automático (la función public.set_updated_at() ya existe
-- desde el esquema base).
drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ============================================================
-- Row Level Security: cada usuario solo ve y edita sus tareas
-- (mismo patrón que 20261220190000_auth_owner_rls.sql)
-- ============================================================
alter table public.tasks enable row level security;

-- Si una tarea referencia un contacto, una conversación o una oportunidad,
-- ese registro padre también debe ser del mismo usuario. Cuando el vínculo
-- es null no se exige nada (la tarea no tiene padre en ese eje).
drop policy if exists "owner select" on public.tasks;
create policy "owner select" on public.tasks
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "owner insert" on public.tasks;
create policy "owner insert" on public.tasks
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (contact_id is null or exists (select 1 from public.contacts c
                 where c.id = contact_id
                   and c.owner_id = (select auth.uid())))
    and (conversation_id is null or exists (select 1 from public.conversations cv
                 where cv.id = conversation_id
                   and cv.owner_id = (select auth.uid())))
    and (opportunity_id is null or exists (select 1 from public.opportunities o
                 where o.id = opportunity_id
                   and o.owner_id = (select auth.uid())))
  );

drop policy if exists "owner update" on public.tasks;
create policy "owner update" on public.tasks
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (contact_id is null or exists (select 1 from public.contacts c
                 where c.id = contact_id
                   and c.owner_id = (select auth.uid())))
    and (conversation_id is null or exists (select 1 from public.conversations cv
                 where cv.id = conversation_id
                   and cv.owner_id = (select auth.uid())))
    and (opportunity_id is null or exists (select 1 from public.opportunities o
                 where o.id = opportunity_id
                   and o.owner_id = (select auth.uid())))
  );

drop policy if exists "owner delete" on public.tasks;
create policy "owner delete" on public.tasks
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- ============================================================
-- Permisos de la Data API (solo esta tabla)
-- ============================================================
revoke all on public.tasks from anon;
grant select, insert, update, delete
  on public.tasks
  to authenticated;
grant all
  on public.tasks
  to service_role;
