-- ===========================================================================
-- Final polish — topic-matched, WCAG-checked art direction per ebook project
-- Idempotent: safe to run after the core and visual migrations.
-- ===========================================================================

alter table public.ebook_projects
  add column if not exists art_direction_json jsonb;

comment on column public.ebook_projects.art_direction_json is
  'Auto-matched or curated preset art direction: topic-matched palette, WCAG-AA contrast values, and the Google font pairing used by the print template. Null means auto-match from the book topic at render time.';
