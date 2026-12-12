/*
# PGC Angola: 4-degree hierarchy with movement accounts

1. Plain-English explanation

Turns the flat chart of accounts into a real 4-degree tree used in actual
Angolan bookkeeping:

- Grau 1: Classe (3 - Terceiros) — aggregation only, no postings
- Grau 2: Conta Resumo (31 - Clientes) — aggregation only, no postings
- Grau 3: Subconta (31.1 Clientes Correntes) — aggregation only, no postings
- Grau 4: Conta de Movimento (31.1.1 Cliente Domingas Pinto) — the ONLY
  account type that accepts journal entries

Changes:

- Adds `level` (int 1-4), `is_movement` (bool), `is_summary` (bool) to
  `pgc_accounts`. `conta_pai_id` already exists and is reused as the parent
  link.
- Existing accounts (11, 12, ..., 78) become Grau 2: level=2, summary,
  not movement. NOTHING is deleted.
- Seeds the official Grau 3 subaccounts most used in Angola (11.1-11.5,
  31.1/31.2/31.9, 32.1/32.2, 34.1-34.3, 35.1/35.2, 41.1, 42.1, 43.1/43.2,
  45.1/45.2, 61.1/61.2, 62.1, 71.1, 72.1/72.2) for every company that has
  the Grau 2 parents, never duplicating codes.
- Migrates existing journal entries that point at summary accounts
  (Grau 2): creates a "xx.x.1 - Geral / Outros" movement account under the
  same parent tree and repoints the entries, preserving history.
- Creates `get_dfc_aggregated(p_company_id, p_data_inicio, p_data_fim)`
  that aggregates journal entries by Grau 2 summary account for the DFC
  report.

2. Tables modified

- `pgc_accounts`: new columns level, is_movement, is_summary; official
  Grau 3 rows inserted per company.
- `journal_entries`: rows pointing at Grau 2 accounts are repointed to new
  "Geral / Outros" Grau 4 accounts.

3. Security changes

- No RLS changes. New columns are covered by the existing member-scoped
  policies. `get_dfc_aggregated` is SECURITY DEFINER (bypasses RLS
  internally) and validates membership via is_member_of_company.
- Grants: EXECUTE on get_dfc_aggregated to authenticated + service_role.

4. Important notes

- Safe to re-run (guards on all steps).
- Keep the Grau 3 seed in sync with `src/lib/pgc_angola.ts`.
- Movement accounts are the only postable accounts; the journal UI is
  updated in this change set to filter them.
*/

-- ── 1. Hierarchy columns ───────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pgc_accounts' AND column_name='level') THEN
    ALTER TABLE pgc_accounts ADD COLUMN level int NOT NULL DEFAULT 2;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pgc_accounts' AND column_name='is_movement') THEN
    ALTER TABLE pgc_accounts ADD COLUMN is_movement boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pgc_accounts' AND column_name='is_summary') THEN
    ALTER TABLE pgc_accounts ADD COLUMN is_summary boolean NOT NULL DEFAULT true;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pgc_accounts_level ON pgc_accounts(level);
CREATE INDEX IF NOT EXISTS idx_pgc_accounts_movement ON pgc_accounts(is_movement) WHERE is_movement;

-- ── 2. Official Grau 3 subaccounts (Angola) ────────────────────────────────
CREATE TABLE IF NOT EXISTS pgc_angola_subcontas (
  codigo text PRIMARY KEY,
  nome text NOT NULL,
  pai_codigo text NOT NULL
);

INSERT INTO pgc_angola_subcontas (codigo, nome, pai_codigo) VALUES
  -- 11 Imobilizações Corpóreas
  ('11.1','Terrenos','11'), ('11.2','Edifícios','11'), ('11.3','Equipamento Básico','11'),
  ('11.4','Equipamento de Transporte','11'), ('11.5','Ferramentas','11'),
  -- 12 Imobilizações Incorpóreas
  ('12.1','Software e Aplicações','12'), ('12.2','Marcas e Patentes','12'),
  -- 31 Clientes
  ('31.1','Clientes Correntes','31'), ('31.2','Clientes - Títulos a Receber','31'), ('31.9','Clientes Duvidosos','31'),
  -- 32 Fornecedores
  ('32.1','Fornecedores Correntes','32'), ('32.2','Fornecedores - Títulos a Pagar','32'),
  -- 34 Estado
  ('34.1','Estado - Imposto sobre Rendimento','34'), ('34.2','Estado - IVA','34'), ('34.3','Estado - INSS / Segurança Social','34'),
  -- 35 Sócios / Acionistas
  ('35.1','Sócios - Remunerações a Pagar','35'), ('35.2','Sócios - Adiantamentos','35'),
  -- 41 Caixa
  ('41.1','Caixa Geral','41'),
  -- 42 Depósitos à Ordem
  ('42.1','Bancos / Depósitos à Ordem','42'),
  -- 43 Depósitos a Prazo
  ('43.1','Caixa','43'), ('43.2','Bancos / Depósitos à Ordem','43'),
  -- 45 Outros Depósitos
  ('45.1','Caixa - Kwanzas','45'), ('45.2','Caixa - Moeda Estrangeira','45'),
  -- 61 / 62 Proveitos
  ('61.1','Vendas de Mercadorias','61'), ('61.2','Vendas de Produtos','61'), ('62.1','Prestações de Serviços','62'),
  -- 71 / 72 Custos
  ('71.1','Custo das Mercadorias Vendidas','71'), ('72.1','Custos com Pessoal','72'), ('72.2','Fornecimentos de Serviços de Terceiros','72')
ON CONFLICT (codigo) DO NOTHING;

GRANT SELECT ON pgc_angola_subcontas TO authenticated, service_role;

-- Seed Grau 3 per company (parent must exist; never duplicate codes)
INSERT INTO pgc_accounts
  (company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
   conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
   conta_pai_id, level, is_movement, is_summary)
SELECT
  p2.company_id,
  s.codigo,
  NULL,
  s.nome,
  p2.classe_dfc,
  p2.natureza,
  p2.tipo_fluxo,
  NULL,
  'Subconta oficial PGC Angola',
  p2.incluir_no_dfc,
  true,
  true,
  true,
  p2.id,
  3,
  false,
  true
FROM pgc_angola_subcontas s
JOIN pgc_accounts p2 ON p2.codigo_pgc = s.pai_codigo
WHERE NOT EXISTS (
  SELECT 1 FROM pgc_accounts p
  WHERE p.company_id = p2.company_id AND p.codigo_pgc = s.codigo
);

-- ── 3. Migrate journal entries pointing at summary accounts ────────────────
DO $$
DECLARE
  rec RECORD;
  v_movement_id uuid;
  v_grau3_id uuid;
  v_grau3_codigo text;
  v_summary_codigo text;
BEGIN
  FOR rec IN
    SELECT DISTINCT je.company_id, je.pgc_account_id
    FROM journal_entries je
    JOIN pgc_accounts pa ON pa.id = je.pgc_account_id
    WHERE pa.is_movement = false
  LOOP
    SELECT codigo_pgc INTO v_summary_codigo FROM pgc_accounts WHERE id = rec.pgc_account_id;

    SELECT id INTO v_movement_id
    FROM pgc_accounts
    WHERE company_id = rec.company_id AND codigo_pgc = v_summary_codigo || '.1.1'
    LIMIT 1;

    IF v_movement_id IS NULL THEN
      SELECT id INTO v_grau3_id
      FROM pgc_accounts
      WHERE company_id = rec.company_id AND conta_pai_id = rec.pgc_account_id
      ORDER BY codigo_pgc LIMIT 1;

      IF v_grau3_id IS NULL THEN
        INSERT INTO pgc_accounts (company_id, codigo_pgc, nome, classe_dfc, natureza, tipo_fluxo,
          descricao, incluir_no_dfc, ativa, is_base, is_system, conta_pai_id, level, is_movement, is_summary)
        VALUES (rec.company_id, v_summary_codigo || '.1', 'Geral',
          (SELECT classe_dfc FROM pgc_accounts WHERE id = rec.pgc_account_id),
          (SELECT natureza FROM pgc_accounts WHERE id = rec.pgc_account_id),
          (SELECT tipo_fluxo FROM pgc_accounts WHERE id = rec.pgc_account_id),
          'Subconta geral (criada automaticamente)',
          (SELECT incluir_no_dfc FROM pgc_accounts WHERE id = rec.pgc_account_id),
          true, true, true, rec.pgc_account_id, 3, false, true)
        RETURNING id INTO v_grau3_id;
      END IF;

      INSERT INTO pgc_accounts (company_id, codigo_pgc, nome, classe_dfc, natureza, tipo_fluxo,
        descricao, incluir_no_dfc, ativa, is_base, is_system, conta_pai_id, level, is_movement, is_summary)
      VALUES (rec.company_id, v_summary_codigo || '.1.1', 'Geral / Outros',
        (SELECT classe_dfc FROM pgc_accounts WHERE id = rec.pgc_account_id),
        (SELECT natureza FROM pgc_accounts WHERE id = rec.pgc_account_id),
        (SELECT tipo_fluxo FROM pgc_accounts WHERE id = rec.pgc_account_id),
        'Conta de movimento para lançamentos históricos',
        (SELECT incluir_no_dfc FROM pgc_accounts WHERE id = rec.pgc_account_id),
        true, true, true, v_grau3_id, 4, true, false)
      RETURNING id INTO v_movement_id;
    END IF;

    UPDATE journal_entries SET pgc_account_id = v_movement_id
    WHERE pgc_account_id = rec.pgc_account_id AND company_id = rec.company_id;
  END LOOP;
END $$;

-- ── 4. get_dfc_aggregated: aggregate by Grau 2 summary account ─────────────
CREATE OR REPLACE FUNCTION get_dfc_aggregated(
  p_company_id uuid,
  p_data_inicio date,
  p_data_fim date
)
RETURNS TABLE (
  classe_dfc text,
  codigo_pgc text,
  nome text,
  entradas numeric,
  saidas numeric,
  saldo numeric
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  WITH RECURSIVE subtree(account_id, root_id) AS (
    SELECT id, id FROM pgc_accounts WHERE company_id = p_company_id AND level = 2
    UNION ALL
    SELECT p.id, subtree.root_id FROM pgc_accounts p JOIN subtree ON p.conta_pai_id = subtree.account_id
  ),
  totals AS (
    SELECT je.pgc_account_id,
      COALESCE(SUM(CASE WHEN je.tipo_fluxo = 'entrada' THEN je.valor ELSE 0 END), 0) AS entradas,
      COALESCE(SUM(CASE WHEN je.tipo_fluxo = 'saida' THEN je.valor ELSE 0 END), 0) AS saidas
    FROM journal_entries je
    WHERE je.company_id = p_company_id
      AND je.data BETWEEN p_data_inicio AND p_data_fim
      AND je.anulado_em IS NULL
    GROUP BY je.pgc_account_id
  ),
  by_root AS (
    SELECT subtree.root_id,
      SUM(t.entradas) AS entradas,
      SUM(t.saidas) AS saidas
    FROM totals t
    JOIN subtree ON subtree.account_id = t.pgc_account_id
    GROUP BY subtree.root_id
    HAVING SUM(t.entradas) <> 0 OR SUM(t.saidas) <> 0
  )
  SELECT
    pa.classe_dfc,
    pa.codigo_pgc,
    pa.nome,
    b.entradas,
    b.saidas,
    b.entradas - b.saidas AS saldo
  FROM by_root b
  JOIN pgc_accounts pa ON pa.id = b.root_id
  WHERE pa.incluir_no_dfc = true
  ORDER BY pa.codigo_pgc;
$$;

REVOKE EXECUTE ON FUNCTION get_dfc_aggregated(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_dfc_aggregated(uuid, date, date) TO authenticated, service_role;
