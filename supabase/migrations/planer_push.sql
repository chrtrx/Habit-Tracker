-- Push-Mitteilungen: Zeitpunkte mit verschlüsseltem Text, erreichbar allein über die Funktion planer-push.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.planer_push (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  endpoint text not null check (length(endpoint) < 1000),
  queue jsonb not null default '[]',
  next_at timestamptz,
  updated_at timestamptz not null default now()
);
create index planer_push_next on public.planer_push (next_at);
create table public.planer_push_schluessel (id int primary key check (id = 1), jwk jsonb not null, pub text not null);
alter table public.planer_push enable row level security;
alter table public.planer_push_schluessel enable row level security;
revoke all on public.planer_push, public.planer_push_schluessel from anon, authenticated;
comment on table public.planer_push is 'Planer: anstehende Mitteilungen, Text nur für das Gerät lesbar';
comment on table public.planer_push_schluessel is 'Planer: Absenderschlüssel für Web Push';

create function public.planer_push_next(q jsonb) returns timestamptz language sql immutable set search_path = '' as
$$ select to_timestamp(min((x->>'a')::float8) / 1000) from jsonb_array_elements(q) x $$;

-- Neue Liste speichern. Was gerade fällig, aber noch nicht zugestellt ist, geht dabei nicht verloren.
create function public.planer_push_put(p_id text, p_endpoint text, p_queue jsonb) returns void language plpgsql set search_path = '' as $$
declare jetzt float8 := extract(epoch from now()) * 1000; q jsonb := p_queue;
begin
  select p_queue || coalesce(jsonb_agg(x), '[]') into q
    from (select x from public.planer_push p, jsonb_array_elements(p.queue) x
          where p.id = p_id and p.endpoint = p_endpoint and (x->>'a')::float8 between jetzt - 120000 and jetzt limit 5) f;
  insert into public.planer_push as p (id, endpoint, queue, next_at) values (p_id, p_endpoint, q, public.planer_push_next(q))
  on conflict (id) do update set endpoint = excluded.endpoint, queue = excluded.queue, next_at = excluded.next_at, updated_at = now();
end $$;

-- Fälliges herausnehmen, jede Mitteilung genau einmal
create function public.planer_push_claim() returns table (id text, endpoint text, due jsonb) language plpgsql set search_path = '' as $$
declare r public.planer_push; jetzt float8 := extract(epoch from now()) * 1000; rest jsonb;
begin
  for r in select * from public.planer_push p where p.next_at <= now() for update skip locked loop
    select coalesce(jsonb_agg(x) filter (where (x->>'a')::float8 <= jetzt), '[]'), coalesce(jsonb_agg(x) filter (where (x->>'a')::float8 > jetzt), '[]')
      into due, rest from jsonb_array_elements(r.queue) x;
    update public.planer_push p set queue = rest, next_at = public.planer_push_next(rest) where p.id = r.id;
    id := r.id; endpoint := r.endpoint;
    return next;
  end loop;
end $$;
revoke execute on function public.planer_push_put(text, text, jsonb), public.planer_push_claim(), public.planer_push_next(jsonb) from public, anon, authenticated;
grant execute on function public.planer_push_put(text, text, jsonb), public.planer_push_claim(), public.planer_push_next(jsonb) to service_role;

-- Jede Minute nachsehen, die Funktion aber nur anstoßen, wenn etwas fällig ist. Der Schlüssel ist der öffentliche.
select cron.schedule('planer-push', '* * * * *', $$
  select net.http_post(url := 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-push', body := '{"op":"tick"}'::jsonb,
    headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnd3FldnVhZXl2eWFnaWRqaGx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2ODYzMDgsImV4cCI6MjA5NzI2MjMwOH0.LOaB-AB1qo4snEDr22VVEfdcg4XnPuESD9oY8QcQL70"}'::jsonb, timeout_milliseconds := 20000)
  where exists (select 1 from public.planer_push where next_at <= now())
$$);
select cron.schedule('planer-push-protokoll', '17 3 * * *', $$ delete from cron.job_run_details d using cron.job j where j.jobid = d.jobid and j.jobname like 'planer-push%' and d.end_time < now() - interval '2 days' $$);
