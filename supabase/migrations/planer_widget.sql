-- Ablage fürs Widget: nur verschlüsselter Text, erreichbar allein über die Funktion planer-widget.
create table public.planer_widget (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  data text not null check (length(data) <= 40000),
  updated_at timestamptz not null default now()
);
alter table public.planer_widget enable row level security;
revoke all on public.planer_widget from anon, authenticated;
comment on table public.planer_widget is 'Planer-Widget: verschlüsselter Tagesauszug, Zugriff nur über die Edge Function planer-widget';
