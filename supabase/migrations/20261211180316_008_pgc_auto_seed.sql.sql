/*
# PGC Angola: automatic seed, system accounts, backfill for existing companies

1. Plain-English explanation

Makes the PGC Angola chart of accounts fully automatic: every company (tenant)
always has the official chart pre-loaded, with no manual "load" button. This
migration adds the plumbing on the database side:

- Marks base PGC accounts as "system accounts" (they can be deactivated but
  never deleted by users).
- Adds the missing official accounts (Classe 5 - Capital e Reservas 51-59,
  plus 19, 24, 25, 48, 64, 65, 67, 68, 78) to every company that already has
  the base chart.
- Creates a SECURITY DEFINER function `ensure_pgc_for_company(p_company_id uuid)`
  that the app calls when opening the Plano de Contas page: if the company has
  no accounts, it inserts the full official chart. It never duplicates accounts.
  (Companies with zero accounts are filled on first page open, by the app.)

2. Tables and columns modified

- `pgc_accounts`:
  - New column `is_system` (boolean, NOT NULL, default false). true = official
    PGC account seeded by the platform; these can only be deactivated, never
    deleted. Existing `is_base` column is kept for compatibility and set to the
    same value.
- `pgc_angola_template` (new table): the official PGC Angola chart of accounts
  (Decreto n.º 82/2001), Classes 1-7, 50 accounts. Used by the backfill and by
  `ensure_pgc_for_company` so the seed source is single on the database side.

3. Security changes

- No change to RLS policies on `pgc_accounts`: the existing member-scoped
  policies (pgc_select_member / pgc_insert_member / pgc_update_member) already
  isolate every company's chart by company_id through company_members.
- `pgc_angola_template` is read-only reference data: SELECT granted to
  authenticated and service_role, RLS enabled with a read-for-authenticated
  policy (it contains no tenant data).
- New function `ensure_pgc_for_company(uuid)`:
  - SECURITY DEFINER so it can insert while RLS is on.
  - Validates the caller is a member of the target company OR a super admin —
    it cannot be used to fill another company's chart.
  - Revoked from PUBLIC/anon; granted to authenticated and service_role.

4. Important notes

- Safe to re-run: uses IF NOT EXISTS / DO $$ guards; inserts only accounts
  whose codigo_pgc does not yet exist for the company.
- No data is deleted. Existing accounts keep their ids; journal_entries
  references are untouched.
- The official account list (codigo, nome oficial, classe, tipo, natureza,
  descricao) mirrors `src/lib/pgc_angola.ts` and must be kept in sync.
- `natureza` column check constraint expects 'debito'/'credito' (devedora/
  credora equivalents in the app's vocabulary).
*/

-- ── 1. is_system column ────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pgc_accounts' AND column_name = 'is_system'
  ) THEN
    ALTER TABLE pgc_accounts ADD COLUMN is_system boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- Existing base accounts are system accounts
UPDATE pgc_accounts SET is_system = true WHERE is_base = true AND is_system = false;

-- ── 2. Official PGC Angola template (Classes 1-7, 50 accounts) ─────────────
CREATE TABLE IF NOT EXISTS pgc_angola_template (
  codigo text PRIMARY KEY,
  nome text NOT NULL,
  classe text NOT NULL,
  tipo text NOT NULL,
  natureza text NOT NULL,
  descricao text NOT NULL,
  classe_dfc text NOT NULL,
  tipo_fluxo text NOT NULL,
  incluir_no_dfc boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0
);

INSERT INTO pgc_angola_template
  (codigo, nome, classe, tipo, natureza, descricao, classe_dfc, tipo_fluxo, incluir_no_dfc, ordem)
VALUES
  -- Classe 1 — Meios Fixos e Investimentos (Ativo, Devedora)
  ('11','Imobilizações Corpóreas','1','ativo','debito','Terrenos, edifícios, equipamentos','investimento','saida',true,1),
  ('12','Imobilizações Incorpóreas','1','ativo','debito','Software, marcas, patentes','investimento','saida',true,2),
  ('13','Investimentos Financeiros','1','ativo','debito','Participações, títulos','investimento','saida',true,3),
  ('14','Imobilizações em Curso','1','ativo','debito','Investimentos em curso','investimento','saida',true,4),
  ('18','Amortizações Acumuladas','1','ativo','credito','Amortizações acumuladas do imobilizado','investimento','saida',false,5),
  ('19','Provisões para Investimentos','1','ativo','credito','Provisões do imobilizado','investimento','saida',false,6),
  -- Classe 2 — Existências (Ativo, Devedora)
  ('21','Matérias-Primas','2','ativo','debito','Matérias-primas e consumíveis','operacional','saida',true,1),
  ('22','Produtos em Curso','2','ativo','debito','Produção em curso','operacional','saida',true,2),
  ('23','Produtos Acabados','2','ativo','debito','Produtos acabados e intermédios','operacional','saida',true,3),
  ('24','Subprodutos, Resíduos e Devoluções','2','ativo','debito','Subprodutos, resíduos e devoluções','operacional','saida',true,4),
  ('25','Mercadorias em Trânsito','2','ativo','debito','Mercadorias em trânsito','operacional','saida',true,5),
  ('26','Mercadorias','2','ativo','debito','Mercadorias destinadas a venda','operacional','saida',true,6),
  -- Classe 3 — Terceiros (Passivo, Credora)
  ('31','Clientes','3','passivo','credito','Valores a receber de clientes','operacional','entrada',true,1),
  ('32','Fornecedores','3','passivo','credito','Valores a pagar a fornecedores','operacional','saida',true,2),
  ('33','Empréstimos Obtidos','3','passivo','credito','Empréstimos bancários obtidos','financiamento','entrada',true,3),
  ('34','Estado','3','passivo','credito','Impostos, IRT, IVA, INSS','operacional','saida',true,4),
  ('35','Sócios / Acionistas','3','passivo','credito','Contas com sócios e acionistas','financiamento','entrada',true,5),
  ('36','Pessoal','3','passivo','credito','Remunerações a pagar ao pessoal','operacional','saida',true,6),
  ('37','Outros Valores a Receber/Pagar','3','passivo','credito','Outros devedores e credores','operacional','entrada',true,7),
  ('38','Provisões','3','passivo','credito','Provisões para riscos e encargos','operacional','saida',false,8),
  ('39','Acréscimos e Diferimentos','3','passivo','credito','Acréscimos de proveitos e custos','operacional','saida',true,9),
  -- Classe 4 — Meios Monetários (Ativo, Devedora)
  ('41','Caixa','4','ativo','debito','Numerário em caixa','operacional','entrada',true,1),
  ('42','Depósitos à Ordem','4','ativo','debito','Contas bancárias à ordem','operacional','entrada',true,2),
  ('43','Depósitos a Prazo','4','ativo','debito','Depósitos a prazo bancários','operacional','entrada',true,3),
  ('45','Outros Depósitos Bancários','4','ativo','debito','Outros depósitos bancários','financiamento','entrada',true,4),
  ('48','Outros Meios Monetários','4','ativo','debito','Outros meios líquidos de pagamento','operacional','entrada',true,5),
  -- Classe 5 — Capital e Reservas (Passivo, Credora)
  ('51','Capital','5','passivo','credito','Capital social realizado','financiamento','entrada',true,1),
  ('52','Ações / Quotas Próprias','5','passivo','debito','Ações e quotas próprias','financiamento','saida',true,2),
  ('53','Prestações Suplementares','5','passivo','credito','Prestações suplementares de capital','financiamento','entrada',true,3),
  ('54','Prémios de Emissão','5','passivo','credito','Prémios de emissão de ações','financiamento','entrada',true,4),
  ('55','Reservas de Reavaliação','5','passivo','credito','Reservas de reavaliação','financiamento','entrada',true,5),
  ('56','Reservas','5','passivo','credito','Reservas legais e livres','financiamento','entrada',true,6),
  ('57','Resultados Transitados','5','passivo','credito','Resultados de exercícios anteriores','financiamento','entrada',true,7),
  ('58','Resultados Transitados do Período','5','passivo','credito','Resultados transitados do período','financiamento','entrada',true,8),
  ('59','Resultados do Período','5','passivo','credito','Resultados do exercício','financiamento','entrada',true,9),
  -- Classe 6 — Proveitos e Ganhos (Proveito, Credora)
  ('61','Vendas de Mercadorias','6','proveito','credito','Receitas de vendas','operacional','entrada',true,1),
  ('62','Prestação de Serviços','6','proveito','credito','Receitas de serviços prestados','operacional','entrada',true,2),
  ('63','Outros Proveitos Operacionais','6','proveito','credito','Proveitos operacionais diversos','operacional','entrada',true,3),
  ('64','Suprimentos / Reversões de Custos','6','proveito','credito','Suprimentos e reversões de custos','operacional','entrada',true,4),
  ('65','Ganhos e Proveitos Financeiros','6','proveito','credito','Juros obtidos, proveitos financeiros','financiamento','entrada',true,5),
  ('66','Outros Proveitos e Ganhos','6','proveito','credito','Proveitos não operacionais','operacional','entrada',true,6),
  ('67','Proveitos por Acréscimos','6','proveito','credito','Proveitos por acréscimos','operacional','entrada',true,7),
  ('68','Proveitos e Ganhos Extraordinários','6','proveito','credito','Proveitos extraordinários','operacional','entrada',true,8),
  -- Classe 7 — Custos e Perdas (Custo, Devedora)
  ('71','Custo das Mercadorias Vendidas','7','custo','debito','CMV','operacional','saida',true,1),
  ('72','Fornecimentos e Serviços Externos','7','custo','debito','FSE — rendas, água, luz, etc.','operacional','saida',true,2),
  ('73','Custos com Pessoal','7','custo','debito','Salários, encargos sociais','operacional','saida',true,3),
  ('74','Amortizações','7','custo','debito','Amortizações do exercício','operacional','saida',false,4),
  ('75','Outros Custos Operacionais','7','custo','debito','Custos operacionais diversos','operacional','saida',true,5),
  ('76','Custos Financeiros','7','custo','debito','Juros pagos, custos financeiros','financiamento','saida',true,6),
  ('77','Impostos','7','custo','debito','Impostos sobre o rendimento','operacional','saida',true,7),
  ('78','Custos e Perdas Extraordinários','7','custo','debito','Custos extraordinários','operacional','saida',true,8)
ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE pgc_angola_template ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "template_select_all" ON pgc_angola_template;
CREATE POLICY "template_select_all" ON pgc_angola_template
FOR SELECT TO authenticated USING (true);

GRANT SELECT ON pgc_angola_template TO authenticated, service_role;

-- ── 3. Backfill: top up ALL companies with any missing template accounts ───
INSERT INTO pgc_accounts
  (company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
   conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system)
SELECT
  c.id,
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
FROM companies c
CROSS JOIN pgc_angola_template t
WHERE NOT EXISTS (
  SELECT 1 FROM pgc_accounts p
  WHERE p.company_id = c.id AND p.codigo_pgc = t.codigo
);

-- ── 4. ensure_pgc_for_company(p_company_id) ────────────────────────────────
CREATE OR REPLACE FUNCTION ensure_pgc_for_company(p_company_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted integer := 0;
BEGIN
  -- Caller must be a member of the company or a super admin
  IF NOT EXISTS (
    SELECT 1 FROM company_members m
    WHERE m.company_id = p_company_id AND m.user_id = auth.uid()
  ) AND NOT EXISTS (
    SELECT 1 FROM super_admins s WHERE s.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;

  -- Seed if and only if the company has zero accounts
  IF NOT EXISTS (SELECT 1 FROM pgc_accounts WHERE company_id = p_company_id) THEN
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
    );
    GET DIAGNOSTICS inserted = ROW_COUNT;
  END IF;

  RETURN inserted;
END;
$$;

REVOKE EXECUTE ON FUNCTION ensure_pgc_for_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ensure_pgc_for_company(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION ensure_pgc_for_company(uuid) TO service_role;
