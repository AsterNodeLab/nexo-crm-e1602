-- Nexo CRM 2.0 — Fase 3: registro de ejecuciones de IA + control humano (HITL)
-- mode por conversación: 'human' | 'copilot' | 'autonomous'
-- Las ejecuciones de agentes se auditan en agent_runs (usuario dueño = owner_id).

alter table public.conversations
  add column if not exists ai_mode text not null default 'copilot'
    check (ai_mode in ('human', 'copilot', 'autonomous'));

create table if not exists public.agent_runs (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  provider      text not null,
  model         text not null default '',
  kind          text not null default 'chat'
                  check (kind in ('chat', 'classify', 'draft', 'summary')),
  status        text not null default 'ok'
                  check (status in ('ok', 'error', 'blocked', 'pending_approval')),
  input_tokens  int,
  output_tokens int,
  total_tokens  int,
  latency_ms    int,
  error_message text not null default '',
  created_at    timestamptz not null default now()
);

alter table public.agent_runs enable row level security;

drop policy if exists "owner select" on public.agent_runs;
create policy "owner select" on public.agent_runs
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "owner insert" on public.agent_runs;
create policy "owner insert" on public.agent_runs
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists "owner update" on public.agent_runs;
create policy "owner update" on public.agent_runs
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists "owner delete" on public.agent_runs;
create policy "owner delete" on public.agent_runs
  for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.agent_runs from anon;
grant select, insert, update, delete on public.agent_runs to authenticated;
grant all on public.agent_runs to service_role;

create index if not exists idx_agent_runs_owner_created
  on public.agent_runs (owner_id, created_at desc);
create index if not exists idx_agent_runs_conversation
  on public.agent_runs (conversation_id, created_at desc);
