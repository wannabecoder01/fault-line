-- Fault Line (Standalone HYROX Coach) Supabase Schema
-- Paste into Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Error logs (client crashes, camera/upload issues, server exceptions)
create table if not exists public.error_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source text not null,
  severity text not null default 'error',
  error_code text,
  message text not null,
  context jsonb default '{}'::jsonb
);

-- 2. Saved HYROX sessions (all 8 stations)
create table if not exists public.hyrox_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  station_id text not null,
  station_name text not null,
  source text not null default 'video',
  duration_sec integer not null default 0,
  total_reps integer not null default 0,
  clean_reps integer not null default 0,
  risk_reps integer not null default 0,
  estimated_penalty_sec integer not null default 0,
  efficiency_tips jsonb default '[]'::jsonb,
  top_issues jsonb default '[]'::jsonb,
  device_type text
);

-- 3. Athlete feedback (Good / Bad + optional note)
create table if not exists public.hyrox_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_ref text,
  station_id text not null,
  station_name text not null,
  rating text not null check (rating in ('good', 'bad')),
  reason_tags jsonb default '[]'::jsonb,
  note text
);

-- 4. Product analytics & web vitals (clicks, station usage, device split, load timings)
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  event_name text not null,
  session_id text,
  page_path text default '/',
  station_id text,
  device_type text,
  properties jsonb default '{}'::jsonb
);

-- Indexes for fast /admin dashboard queries
create index if not exists idx_error_logs_created_at on public.error_logs (created_at desc);
create index if not exists idx_hyrox_sessions_created_at on public.hyrox_sessions (created_at desc);
create index if not exists idx_hyrox_feedback_created_at on public.hyrox_feedback (created_at desc);
create index if not exists idx_analytics_events_created_at on public.analytics_events (created_at desc);
create index if not exists idx_analytics_events_name on public.analytics_events (event_name);

-- Lock tables with RLS (Next.js server routes use SUPABASE_SERVICE_ROLE_KEY)
alter table public.error_logs enable row level security;
alter table public.hyrox_sessions enable row level security;
alter table public.hyrox_feedback enable row level security;
alter table public.analytics_events enable row level security;

grant all privileges on table public.error_logs to service_role;
grant all privileges on table public.hyrox_sessions to service_role;
grant all privileges on table public.hyrox_feedback to service_role;
grant all privileges on table public.analytics_events to service_role;
