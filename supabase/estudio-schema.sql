-- Cinema IA Studio / CineditCore - Esquema del estudio en Supabase GafCore
-- Se corre UNA vez en el editor SQL de supabase.gafcore.com (es idempotente).
-- Esquema dedicado video_ia_studio. RLS activado sin politicas publicas:
-- solo la llave de servicio (servidor de la app) puede leer y escribir.

create schema if not exists video_ia_studio;

create table if not exists video_ia_studio.projects (
  id uuid primary key default gen_random_uuid(),
  client_id text not null unique,
  title text not null default 'Sin titulo',
  genre text default '',
  duration text default '',
  status text default 'draft',
  logline text default '',
  continuity_bible text default '',
  gate_mode text default 'ask',
  script text default '',
  from_script boolean default false,
  director_chat jsonb not null default '[]'::jsonb,
  node_positions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists video_ia_studio.scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references video_ia_studio.projects(id) on delete cascade,
  client_id text default '',
  number int not null default 0,
  title text default '',
  slugline text default '',
  summary text default '',
  action text default '',
  prompt text default '',
  status text default 'pending',
  approved boolean not null default false,
  duration_sec numeric not null default 6,
  location text default '',
  time_of_day text default '',
  characters_present jsonb not null default '[]'::jsonb,
  dialogues jsonb not null default '[]'::jsonb,
  camera jsonb not null default '{}'::jsonb,
  visual_intention text default '',
  verbal_intention text default '',
  wardrobe_continuity text default '',
  continuity_in text default '',
  continuity_out text default '',
  mood text default '',
  production_script text default ''
);
create index if not exists scenes_project_idx on video_ia_studio.scenes(project_id, number);

create table if not exists video_ia_studio.characters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references video_ia_studio.projects(id) on delete cascade,
  client_id text default '',
  ord int not null default 0,
  name text not null default '',
  role text default '',
  prompt text default '',
  appearance text default '',
  wardrobe text default '',
  voice_type text default '',
  image text default ''
);
create index if not exists characters_project_idx on video_ia_studio.characters(project_id, ord);

create table if not exists video_ia_studio.locations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references video_ia_studio.projects(id) on delete cascade,
  ord int not null default 0,
  name text not null default '',
  time_of_day text default '',
  description text default '',
  lighting text default '',
  atmosphere text default ''
);
create index if not exists locations_project_idx on video_ia_studio.locations(project_id, ord);

-- Lista para la fase del motor: los trabajos de generacion viviran aqui.
create table if not exists video_ia_studio.render_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references video_ia_studio.projects(id) on delete cascade,
  scene_client_id text default '',
  status text not null default 'queued',
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table video_ia_studio.projects enable row level security;
alter table video_ia_studio.scenes enable row level security;
alter table video_ia_studio.characters enable row level security;
alter table video_ia_studio.locations enable row level security;
alter table video_ia_studio.render_jobs enable row level security;

-- Permisos para los roles de la API (sin esto: 403 permission denied for schema).
-- El RLS sigue cerrado: sin politicas, anon/authenticated no ven datos;
-- solo service_role (servidor) lee y escribe saltando el RLS.
grant usage on schema video_ia_studio to anon, authenticated, service_role;
grant all on all tables in schema video_ia_studio to anon, authenticated, service_role;
grant all on all sequences in schema video_ia_studio to anon, authenticated, service_role;
alter default privileges in schema video_ia_studio grant all on tables to anon, authenticated, service_role;
