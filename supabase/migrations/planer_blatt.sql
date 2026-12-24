-- Abgleich des Schmierblatts: nur verschlüsselter Text, erreichbar allein über die Funktion planer-blatt.
create table public.planer_blatt (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  data text not null check (length(data) <= 1500000),
  rev integer not null default 1 check (rev > 0),
  updated_at timestamptz not null default now()
);
alter table public.planer_blatt enable row level security;
revoke all on public.planer_blatt from anon, authenticated;
comment on table public.planer_blatt is 'Planer: verschlüsseltes Schmierblatt, Zugriff nur über die Edge Function planer-blatt';
