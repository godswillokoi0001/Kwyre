-- ===========================================================================
-- Digital Product Suite — Sprint 2 schema
-- Creator Voice Profiles, 7-Day Launch Kits, and Whop Listings.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
-- Every table has RLS enabled and scoped to auth.uid().
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. creator_voice_profiles
--    One extracted voice profile per project: tone, cadence, vocabulary,
--    signature hooks, audience framing, and the chapters already adapted.
-- ---------------------------------------------------------------------------
create table if not exists public.creator_voice_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.ebook_projects (id) on delete cascade,
  handle text not null default '',
  name text not null default '',
  niche text not null default '',
  audience_notes text not null default '',
  tone_traits jsonb not null default '[]'::jsonb,
  cadence text not null default '',
  vocabulary jsonb not null default '[]'::jsonb,
  signature_phrases jsonb not null default '[]'::jsonb,
  hooks jsonb not null default '[]'::jsonb,
  audience_framing text not null default '',
  do_not_use jsonb not null default '[]'::jsonb,
  adapted_chapters jsonb not null default '[]'::jsonb,
  sample_count integer not null default 0,
  provider text,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creator_voice_profiles_user_project_key unique (user_id, project_id)
);

create index if not exists creator_voice_profiles_project_idx
  on public.creator_voice_profiles (project_id);
create index if not exists creator_voice_profiles_user_idx
  on public.creator_voice_profiles (user_id);

alter table public.creator_voice_profiles enable row level security;

drop policy if exists "voice profiles follow their project owner" on public.creator_voice_profiles;
create policy "voice profiles follow their project owner"
  on public.creator_voice_profiles
  for all
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = creator_voice_profiles.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = creator_voice_profiles.project_id and p.user_id = auth.uid()
    )
  );

drop trigger if exists creator_voice_profiles_updated_at on public.creator_voice_profiles;
create trigger creator_voice_profiles_updated_at
  before update on public.creator_voice_profiles
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. launch_kits
--    One structured 7-day launch bundle per project. Structured JSON columns
--    keep the plan, pitches, and copy assets editable without a reparse.
-- ---------------------------------------------------------------------------
create table if not exists public.launch_kits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.ebook_projects (id) on delete cascade,
  voice_handle text not null default '',
  days jsonb not null default '[]'::jsonb,
  pitches jsonb not null default '[]'::jsonb,
  assets jsonb not null default '{}'::jsonb,
  provider text,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint launch_kits_user_project_key unique (user_id, project_id)
);

create index if not exists launch_kits_project_idx on public.launch_kits (project_id);
create index if not exists launch_kits_user_idx on public.launch_kits (user_id);

alter table public.launch_kits enable row level security;

drop policy if exists "launch kits follow their project owner" on public.launch_kits;
create policy "launch kits follow their project owner"
  on public.launch_kits
  for all
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = launch_kits.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = launch_kits.project_id and p.user_id = auth.uid()
    )
  );

drop trigger if exists launch_kits_updated_at on public.launch_kits;
create trigger launch_kits_updated_at
  before update on public.launch_kits
  for each row execute function public.dps_set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. whop_listings
--    Staged preview listings and live Whop products. Sales figures are only
--    ever written from a real Whop API response, never invented locally.
-- ---------------------------------------------------------------------------
create table if not exists public.whop_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.ebook_projects (id) on delete cascade,
  title text not null default '',
  description text not null default '',
  access_note text not null default '',
  price numeric(10, 2) not null default 0,
  currency text not null default 'usd',
  mode text not null default 'preview' check (mode in ('preview', 'live')),
  status text not null default 'preview' check (
    status in ('preview', 'published', 'needs_attention')
  ),
  whop_product_id text,
  store_url text,
  checkout_url text,
  sales_count integer not null default 0,
  revenue numeric(12, 2),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whop_listings_user_project_key unique (user_id, project_id)
);

alter table public.whop_listings
  add column if not exists access_note text not null default '';

create index if not exists whop_listings_user_idx on public.whop_listings (user_id);
create index if not exists whop_listings_project_idx on public.whop_listings (project_id);

alter table public.whop_listings enable row level security;

drop policy if exists "whop listings follow their project owner" on public.whop_listings;
create policy "whop listings follow their project owner"
  on public.whop_listings
  for all
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = whop_listings.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ebook_projects p
      where p.id = whop_listings.project_id and p.user_id = auth.uid()
    )
  );

drop trigger if exists whop_listings_updated_at on public.whop_listings;
create trigger whop_listings_updated_at
  before update on public.whop_listings
  for each row execute function public.dps_set_updated_at();
