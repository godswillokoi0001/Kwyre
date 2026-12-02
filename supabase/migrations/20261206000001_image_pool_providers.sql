-- ===========================================================================
-- Kwyre — 4-Provider Image Pool, Unsplash, and Author/Brand Footer Support
-- Idempotent: safe to run multiple times without breaking existing rows.
-- ===========================================================================

-- Remove any legacy Pexels keys before tightening the provider constraint.
delete from public.workspace_provider_keys
where provider = 'pexels';

alter table public.workspace_provider_keys
  drop constraint if exists workspace_provider_keys_provider_check;

alter table public.workspace_provider_keys
  add constraint workspace_provider_keys_provider_check check (
    provider in (
      'google', 'groq', 'cerebras', 'nvidia', 'openrouter', 'cloudflare',
      'tavily', 'exa', 'serper', 'firecrawl', 'apify', 'whop', 'youtube',
      'pollinations', 'huggingface', 'unsplash'
    )
  );

alter table public.ebook_projects
  add column if not exists author_name text;

comment on column public.ebook_projects.author_name is
  'Optional author or brand name displayed on the cover and running PDF footer instead of internal app branding.';
comment on column public.ebook_projects.cover_image_source is
  'Where the current cover art came from: nvidia, flux, huggingface, pollinations, unsplash, upload, or typographic.';
comment on column public.ebook_chapters.feature_image_source is
  'Where this chapter banner came from: nvidia, flux, huggingface, pollinations, unsplash, upload, or typographic.';
