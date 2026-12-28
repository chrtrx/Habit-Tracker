-- Aufgabenliste für Apple Erinnerungen, erreichbar allein über die Funktion planer-erinnerungen.
-- Anders als die übrigen Ablagen ist der Inhalt lesbar, weil Apple ihn lesen muss.
create table public.planer_erinnerungen_konto (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  dav_at timestamptz,
  planer_at timestamptz not null default now(),
  haken boolean not null default false
);
create sequence public.planer_erinnerungen_rev;
create table public.planer_erinnerungen (
  konto text not null references public.planer_erinnerungen_konto(id) on delete cascade,
  name text not null check (length(name) <= 180),
  ics text not null check (length(ics) <= 120000),
  gone boolean not null default false,
  rev bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (konto, name)
);
create function public.planer_erinnerungen_stand() returns trigger language plpgsql set search_path = '' as $$
begin new.rev := nextval('public.planer_erinnerungen_rev'); new.updated_at := now(); return new; end $$;
create trigger stand before insert or update on public.planer_erinnerungen for each row execute function public.planer_erinnerungen_stand();
alter table public.planer_erinnerungen_konto enable row level security;
alter table public.planer_erinnerungen enable row level security;
revoke all on public.planer_erinnerungen_konto, public.planer_erinnerungen from anon, authenticated;
revoke all on sequence public.planer_erinnerungen_rev from anon, authenticated;
revoke all on function public.planer_erinnerungen_stand() from public, anon, authenticated;
comment on table public.planer_erinnerungen is 'Planer: To-dos als Apple-Erinnerungen, Zugriff nur über die Edge Function planer-erinnerungen';
