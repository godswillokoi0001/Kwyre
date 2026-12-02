-- ===========================================================================
-- Kwyre — Master Idempotent Visual & Editorial Design Schema Sync
-- Guarantees every column read or written by SupabaseStore exists on
-- ebook_projects and ebook_chapters, then forces PostgREST schema reload.
-- Safe to run multiple times in Supabase SQL Editor.
-- ===========================================================================

alter table public.ebook_projects
  add column if not exists status text not null default 'researching',
  add column if not exists niche_query text,
  add column if not exists selected_topic text,
  add column if not exists target_buyer text,
  add column if not exists core_promise text,
  add column if not exists before_state text,
  add column if not exists after_state text,
  add column if not exists research_json jsonb,
  add column if not exists outline_json jsonb,
  add column if not exists design_theme text not null default 'editorial_serif',
  add column if not exists design_archetype text,
  add column if not exists design_spec_json jsonb,
  add column if not exists design_status text not null default 'idle',
  add column if not exists author_name text,
  add column if not exists art_direction_json jsonb,
  add column if not exists visual_style text not null default 'editorial_photo',
  add column if not exists cover_image_url text,
  add column if not exists cover_image_source text,
  add column if not exists cover_image_prompt text,
  add column if not exists pdf_storage_path text,
  add column if not exists pdf_public_url text,
  add column if not exists word_count integer not null default 0;

alter table public.ebook_chapters
  add column if not exists summary text,
  add column if not exists content_markdown text,
  add column if not exists key_takeaways jsonb not null default '[]'::jsonb,
  add column if not exists action_checklist jsonb not null default '[]'::jsonb,
  add column if not exists citations jsonb not null default '[]'::jsonb,
  add column if not exists visual_svg text,
  add column if not exists feature_image_url text,
  add column if not exists feature_caption text,
  add column if not exists feature_image_style text,
  add column if not exists feature_image_prompt text,
  add column if not exists feature_image_source text,
  add column if not exists hero_image_url text,
  add column if not exists hero_image_source text,
  add column if not exists chapter_visuals_json jsonb not null default '[]'::jsonb,
  add column if not exists status text not null default 'pending';

comment on column public.ebook_projects.design_archetype is
  'Editorial archetype id: glossy_magazine, modern_playbook, editorial_monograph, bold_bestseller, or visual_zine.';
comment on column public.ebook_projects.design_spec_json is
  'Locked design specification JSON ({ archetype, eyebrow, palette, displayFont, bodyFont, seed, note }).';
comment on column public.ebook_projects.design_status is
  'Auto-design pipeline status: idle, designing, ready, or error.';
comment on column public.ebook_projects.cover_image_prompt is
  'Art-directed prompt used by the Autonomous Creative Director to render the cover.';
comment on column public.ebook_chapters.hero_image_url is
  'Primary chapter hero image data URI compressed via sharp.';
comment on column public.ebook_chapters.hero_image_source is
  'Source provider for the primary chapter hero image (flux, pixabay, unsplash, pollinations, typographic).';
comment on column public.ebook_chapters.chapter_visuals_json is
  'Ordered JSON array of autonomous inline chapter visuals ({ id, afterHeadingIndex, source, kind, dataUrl, caption, attribution }).';

NOTIFY pgrst, 'reload schema';
