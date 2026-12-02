-- ===========================================================================
-- Digital Product Suite — Sprint 1 core schema
-- Idempotent: safe to run more than once in the Supabase SQL editor.
-- Every table has RLS enabled and scoped to auth.uid().
-- ===========================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.dps_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. workspace_provider_keys
--    Provider credentials, encrypted with AES-256-GCM before they ever leave
--    the server (ENCRYPTION_SECRET). One active key per provider per workspace.
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_provider_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (
    provider in (
      'google', 'groq', 'cerebras', 'nvidia', 'openrouter', 'cloudflare',
      'tavily', 'exa', 'serper', 'firecrawl', 'apify', 'whop'
    )
  ),
  label text,
  api_key_encrypted text not null,
  account_id text,
  is_active boolean not null default true,
  cooldown_until timestamptz,
  last_tested_at timestamptz,
  last_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspace_provider_keys_user_provider_key unique (user_id, provider)
);

create index if not exists workspace_provider_keys_user_idx
  on public.workspace_provider_keys (user_id);

alter table public.workspace_provider_keys enable row level security;

drop policy if exists "provider keys are owned by their user" on public.workspace_provider_keys;
create policy "provider keys are owned by their user"
  on public.workspace_provider_keys
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists workspace_provider_keys_updated_at on public.workspace_provider_keys;
create trigger workspace_provider_keys_updated_at
  before update on public.workspace_provider_keys
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. ai_execution_logs
--    One receipt per provider attempt, so the user can verify exactly which
--    free engine ran each step and why a hop happened.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_execution_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid,
  provider text not null,
  model text not null,
  seat text not null check (seat in ('fast', 'balanced', 'smart')),
  task_name text not null,
  latency_ms integer not null default 0,
  status text not null check (status in ('success', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists ai_execution_logs_user_created_idx
  on public.ai_execution_logs (user_id, created_at desc);

alter table public.ai_execution_logs enable row level security;

drop policy if exists "execution logs are owned by their user" on public.ai_execution_logs;
create policy "execution logs are owned by their user"
  on public.ai_execution_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 3. ebook_projects
-- ---------------------------------------------------------------------------
create table if not exists public.ebook_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'researching' check (
    status in ('researching', 'planned', 'writing', 'designed', 'ready')
  ),
  niche_query text,
  selected_topic text,
  target_buyer text,
  core_promise text,
  before_state text,
  after_state text,
  research_json jsonb,
  outline_json jsonb,
  design_theme text not null default 'editorial_serif' check (
    design_theme in ('editorial_serif', 'modern_minimal', 'bold_playbook')
  ),
  cover_image_url text,
  pdf_storage_path text,
  pdf_public_url text,
  word_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ebook_projects_user_updated_idx
  on public.ebook_projects (user_id, updated_at desc);

alter table public.ebook_projects enable row level security;

drop policy if exists "ebook projects are owned by their user" on public.ebook_projects;
create policy "ebook projects are owned by their user"
  on public.ebook_projects
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists ebook_projects_updated_at on public.ebook_projects;
create trigger ebook_projects_updated_at
  before update on public.ebook_projects
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. ebook_chapters
-- ---------------------------------------------------------------------------
create table if not exists public.ebook_chapters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ebook_projects (id) on delete cascade,
  chapter_index integer not null,
  title text not null,
  summary text,
  content_markdown text,
  key_takeaways jsonb not null default '[]'::jsonb,
  action_checklist jsonb not null default '[]'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (
    status in ('pending', 'writing', 'done')
  ),
  updated_at timestamptz not null default now(),
  constraint ebook_chapters_project_index_key unique (project_id, chapter_index)
);

create index if not exists ebook_chapters_project_idx
  on public.ebook_chapters (project_id, chapter_index);

alter table public.ebook_chapters enable row level security;

drop policy if exists "ebook chapters follow their project owner" on public.ebook_chapters;
create policy "ebook chapters follow their project owner"
  on public.ebook_chapters
  for all
  using (
    exists (
      select 1 from public.ebook_projects p
      where p.id = ebook_chapters.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.ebook_projects p
      where p.id = ebook_chapters.project_id and p.user_id = auth.uid()
    )
  );

drop trigger if exists ebook_chapters_updated_at on public.ebook_chapters;
create trigger ebook_chapters_updated_at
  before update on public.ebook_chapters
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Storage bucket for exported PDFs
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('ebooks', 'ebooks', true)
on conflict (id) do nothing;
