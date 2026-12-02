-- ===========================================================================
-- Digital Product Suite — Sprint 4 schema
-- Three $0-friendly side-hustle studios: Airbnb photos, local ad remakes, and
-- faceless YouTube Shorts. Idempotent; RLS scoped to auth.uid().
-- ===========================================================================

create table if not exists public.side_hustle_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  module_type text not null check (module_type in ('airbnb', 'ads', 'shorts')),
  title text not null default '',
  status text not null default 'draft' check (status in ('draft', 'ready', 'published')),
  input_json jsonb not null default '{}'::jsonb,
  output_json jsonb,
  outreach_copy_json jsonb,
  whop_listing_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists side_hustle_projects_user_idx
  on public.side_hustle_projects (user_id, updated_at desc);
create index if not exists side_hustle_projects_module_idx
  on public.side_hustle_projects (user_id, module_type);

alter table public.side_hustle_projects enable row level security;

drop policy if exists "side hustle projects are owned by their user" on public.side_hustle_projects;
create policy "side hustle projects are owned by their user"
  on public.side_hustle_projects
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists side_hustle_projects_updated_at on public.side_hustle_projects;
create trigger side_hustle_projects_updated_at
  before update on public.side_hustle_projects
  for each row execute function public.dps_set_updated_at();

-- Optional free Pexels key for Shorts stock visuals.
alter table public.workspace_provider_keys
  drop constraint if exists workspace_provider_keys_provider_check;

alter table public.workspace_provider_keys
  add constraint workspace_provider_keys_provider_check check (
    provider in (
      'google', 'groq', 'cerebras', 'nvidia', 'openrouter', 'cloudflare',
      'tavily', 'exa', 'serper', 'firecrawl', 'apify', 'whop', 'youtube', 'pexels'
    )
  );
