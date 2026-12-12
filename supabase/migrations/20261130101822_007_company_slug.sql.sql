/*
# Add slug column to companies table

1. New Columns
- `companies.slug` (text, unique) — URL-friendly identifier derived from company name.
  Used to construct permanent access links: /login?empresa=<slug>

2. Backfill
- Generates slugs for all existing companies from their names (lowercase, non-alphanumeric
  replaced with hyphens, trimmed). Ensures uniqueness by appending a short suffix if needed.

3. Security
- No RLS policy changes (existing company policies still apply).
- GRANT UPDATE on companies to service_role is already covered by existing grants;
  the column is readable by authenticated users via the existing SELECT policy.
*/

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS slug text;

-- Backfill slugs for existing companies
DO $$
DECLARE
  rec RECORD;
  base_slug text;
  final_slug text;
  counter int;
BEGIN
  FOR rec IN SELECT id, nome FROM companies WHERE slug IS NULL LOOP
    base_slug := lower(rec.nome);
    base_slug := regexp_replace(base_slug, '[^a-z0-9]+', '-', 'g');
    base_slug := trim(both '-' from base_slug);
    IF base_slug = '' OR base_slug IS NULL THEN
      base_slug := 'empresa';
    END IF;

    final_slug := base_slug;
    counter := 1;
    WHILE EXISTS (SELECT 1 FROM companies WHERE slug = final_slug AND id <> rec.id) LOOP
      final_slug := base_slug || '-' || counter::text;
      counter := counter + 1;
    END LOOP;

    UPDATE companies SET slug = final_slug WHERE id = rec.id;
  END LOOP;
END $$;

-- Add unique index on slug (excluding NULLs, which are allowed for any not-yet-slugged rows)
CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_key ON companies (slug) WHERE slug IS NOT NULL;
