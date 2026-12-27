-- Nexo CRM — habilitar Supabase Realtime (postgres_changes) en las tablas del CRM.
-- Sin esto, el cliente puede suscribirse al canal pero nunca recibirá eventos.
-- Replica Identity Full permite además filtrar eventos DELETE por owner_id.

alter table public.contacts      replica identity full;
alter table public.conversations replica identity full;
alter table public.messages      replica identity full;
alter table public.opportunities replica identity full;
alter table public.tasks         replica identity full;

alter publication supabase_realtime add table
  public.contacts,
  public.conversations,
  public.messages,
  public.opportunities,
  public.tasks;
