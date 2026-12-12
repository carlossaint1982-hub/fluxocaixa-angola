/*
# Seed PGC accounts for a company (server-side helper function)

1. Plain-English explanation

Creates `seed_pgc_for_company(p_company_id uuid)`: inserts every official
PGC Angola account (from `pgc_angola_template`) that the company does not
have yet. Used by the edge functions when creating a company (automatic
seed) and by the Super Admin safety-net "Carregar PGC" action. Never
duplicates: accounts whose codigo_pgc already exists for the company are
skipped.

2. Tables modified

- None. New function only. Reads `pgc_angola_template`, writes `pgc_accounts`.

3. Security changes

- SECURITY DEFINER, fixed search_path.
- Execute granted to `service_role` only (edge functions). Revoked from
  PUBLIC and anon. The browser-facing path is `ensure_pgc_for_company`,
  which validates membership.

4. Important notes

- Safe to re-run; uses ON CONFLICT DO NOTHING plus NOT EXISTS guard.
- Returns the number of accounts inserted.
*/

CREATE OR REPLACE FUNCTION seed_pgc_for_company(p_company_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted integer := 0;
BEGIN
  INSERT INTO pgc_accounts
    (company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
     conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system)
  SELECT
    p_company_id,
    t.codigo,
    NULL,
    t.nome,
    t.classe_dfc,
    t.natureza,
    t.tipo_fluxo,
    NULL,
    t.descricao,
    t.incluir_no_dfc,
    true,
    true,
    true
  FROM pgc_angola_template t
  WHERE NOT EXISTS (
    SELECT 1 FROM pgc_accounts p
    WHERE p.company_id = p_company_id AND p.codigo_pgc = t.codigo
  )
  ON CONFLICT (company_id, codigo_pgc) DO NOTHING;

  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;

REVOKE EXECUTE ON FUNCTION seed_pgc_for_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION seed_pgc_for_company(uuid) TO service_role;
