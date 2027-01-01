-- Briefing nochmal melden, wenn sich Schlaf, HRV, Ruhepuls oder Form ändern. Nur für Geräte, die das einschalten.
-- Schlüssel und letzte Werte liegen verschlüsselt hier, lesbar allein für die Funktion planer-push.
create table public.planer_push_wach (
  id text primary key references public.planer_push (id) on delete cascade,
  geheim text not null check (length(geheim) < 400),
  tage jsonb not null default '[]',
  tag text,
  stand text check (length(stand) < 1000),
  n int not null default 0,
  next_at timestamptz
);
create index planer_push_wach_next on public.planer_push_wach (next_at);
alter table public.planer_push_wach enable row level security;
revoke all on public.planer_push_wach from anon, authenticated;
grant select, insert, update, delete on public.planer_push_wach to service_role;
comment on table public.planer_push_wach is 'Planer: morgens auf neue Werte achten, Schlüssel und Werte verschlüsselt';

-- Fälliges holen und gleich den nächsten Blick in 5 Minuten eintragen, damit nichts doppelt läuft
create function public.planer_push_wach_claim() returns table (id text, endpoint text, geheim text, tage jsonb, tag text, stand text, n int) language sql set search_path = '' as $$
  with f as (select w.id from public.planer_push_wach w where w.next_at <= now() order by w.next_at limit 50 for update skip locked)
  update public.planer_push_wach w set next_at = now() + interval '5 minutes' from f, public.planer_push p where w.id = f.id and p.id = w.id
  returning w.id, p.endpoint, w.geheim, w.tage, w.tag, w.stand, w.n;
$$;
revoke execute on function public.planer_push_wach_claim() from public, anon, authenticated;
grant execute on function public.planer_push_wach_claim() to service_role;

select cron.alter_job(jobid, command := replace(command,
  'where exists (select 1 from public.planer_push where next_at <= now())',
  'where exists (select 1 from public.planer_push where next_at <= now()) or exists (select 1 from public.planer_push_wach where next_at <= now())'))
from cron.job where jobname = 'planer-push' and command not like '%planer_push_wach%';
