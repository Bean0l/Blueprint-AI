-- Saved maps and the daily generation count.
-- Users read and delete their own rows. Rows are written only by the server
-- (service_role), after the map has passed the schema check.

create table public.projects (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null references auth."user"(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 200),
  plan       text not null,
  map        jsonb not null,
  node_count integer not null check (node_count >= 0),
  created_at timestamptz not null default now()
);

create index projects_owner_created_idx on public.projects (owner_id, created_at desc);

alter table public.projects enable row level security;

create policy "projects_select_own" on public.projects for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "projects_delete_own" on public.projects for delete
  to authenticated using ((select auth.uid()) = owner_id);

grant select, delete on public.projects to authenticated;


create table public.generations (
  id         bigint generated always as identity primary key,
  owner_id   text not null references auth."user"(id) on delete cascade,
  status     text not null default 'started' check (status in ('started', 'completed', 'failed')),
  created_at timestamptz not null default now()
);

create index generations_owner_created_idx on public.generations (owner_id, created_at);

alter table public.generations enable row level security;

create policy "generations_select_own" on public.generations for select
  to authenticated using ((select auth.uid()) = owner_id);

grant select on public.generations to authenticated;


-- Counts the user's generations since p_since and, if under p_limit, records a new one.
-- The lock makes two requests at the same moment take turns, so neither can slip past the limit.
-- Failed generations don't count.
create function public.claim_generation(p_owner_id text, p_limit integer, p_since timestamptz)
returns table (allowed boolean, used integer, generation_id bigint)
language plpgsql
set search_path = ''
as $$
declare
  v_used integer;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('claim_generation:' || p_owner_id));

  select count(*)::integer into v_used
  from public.generations g
  where g.owner_id = p_owner_id
    and g.created_at >= p_since
    and g.status <> 'failed';

  if v_used >= p_limit then
    return query select false, v_used, null::bigint;
    return;
  end if;

  insert into public.generations (owner_id) values (p_owner_id) returning id into v_id;
  return query select true, v_used + 1, v_id;
end;
$$;

revoke all on function public.claim_generation(text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_generation(text, integer, timestamptz) to service_role;
