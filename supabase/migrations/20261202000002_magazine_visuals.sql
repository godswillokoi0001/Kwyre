-- ===========================================================================
-- Sprint 1 visual upgrade — magazine feature images + inline framework SVGs
-- Idempotent: safe to run after the core migration.
-- ===========================================================================

alter table public.ebook_chapters
  add column if not exists visual_svg text,
  add column if not exists feature_image_url text,
  add column if not exists feature_caption text;

comment on column public.ebook_chapters.visual_svg is
  'Sanitized, self-contained inline SVG framework diagram generated with the chapter.';
comment on column public.ebook_chapters.feature_image_url is
  'Full-width editorial banner for the chapter opener: FLUX data URL or theme-matched SVG artwork.';
comment on column public.ebook_chapters.feature_caption is
  'Crisp HTML caption overlaid on the chapter feature image.';
