-- ===========================================================================
-- Digital Product Suite — Sprint 3 schema
-- Micro-creator leads, verified contact enrichment, and outreach pitches.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
-- Every table has RLS enabled and scoped to auth.uid().
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. creator_leads
--    One row per real public creator profile. Emails are only ever written after
--    they were found on a fetched public page; follower counts are only written
--    when a source stated them. Nothing here is guessed.
-- ---------------------------------------------------------------------------
create table if not exists public.creator_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ebook_project_id uuid references public.ebook_projects (id) on delete set null,
  name text not null default '',
  handle text not null default '',
  platform text not null check (
    platform in ('instagram', 'youtube', 'tiktok', 'newsletter')
  ),
  profile_url text not null,
  bio_snippet text not null default '',
  niche text not null default '',
  follower_hint text,
  follower_count integer,
  fit_score integer not null default 0 check (fit_score between 0 and 100),
  email text,
  email_type text check (email_type in ('direct', 'role_inbox')),
  mx_verified boolean not null default false,
  website text,
  contact_source_url text,
  contact_status text not null default 'dm_only' check (
    contact_status in ('verified_email', 'unverified', 'dm_only')
  ),
  outreach_status text not null default 'found' check (
    outreach_status in ('found', 'pitched', 'replied', 'partnered', 'passed')
  ),
  pitch_json jsonb,
  discovered_via text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creator_leads_user_profile_key unique (user_id, profile_url)
);

create index if not exists creator_leads_user_fit_idx
  on public.creator_leads (user_id, fit_score desc);
create index if not exists creator_leads_user_status_idx
  on public.creator_leads (user_id, outreach_status);
create index if not exists creator_leads_project_idx
  on public.creator_leads (ebook_project_id);

alter table public.creator_leads enable row level security;

drop policy if exists "creator leads are owned by their user" on public.creator_leads;
create policy "creator leads are owned by their user"
  on public.creator_leads
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists creator_leads_updated_at on public.creator_leads;
create trigger creator_leads_updated_at
  before update on public.creator_leads
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. workspace_provider_keys: allow the optional YouTube Data API key.
--    Discovery works without it, so this is an additive constraint change only.
-- ---------------------------------------------------------------------------
alter table public.workspace_provider_keys
  drop constraint if exists workspace_provider_keys_provider_check;

alter table public.workspace_provider_keys
  add constraint workspace_provider_keys_provider_check check (
    provider in (
      'google', 'groq', 'cerebras', 'nvidia', 'openrouter', 'cloudflare',
      'tavily', 'exa', 'serper', 'firecrawl', 'apify', 'whop', 'youtube'
    )
  );
