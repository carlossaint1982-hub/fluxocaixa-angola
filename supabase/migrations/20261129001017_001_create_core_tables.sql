/*
# FluxoCaixa Angola PRO - Tabelas Centrais (Multi-Empresa)

1. Novas Tabelas
- `companies` — Empresas registadas no SaaS (NIF, nome, logotipo, endereço, telefone, email).
- `company_members` — Associação utilizador ↔ empresa com perfil de acesso.
- `subscriptions` — Subscrições por empresa (tipo, datas, estado, comprovativo).
- `audit_log` — Log de auditoria (quem, quando, operação, valor anterior/novo).
- `pgc_accounts` — Plano de Contas PGC Angola editável por empresa.
- `budgets` — Orçamento / fluxo planificado por rubrica e período.
- `journal_entries` — Lançamentos no diário de caixa (soft-delete via anulado_em).
2. Segurança
- RLS ativado em todas as tabelas com isolamento por company_id.
- Políticas separadas por verbo (SELECT/INSERT/UPDATE/DELETE) scoped to authenticated members of the company.
- Grants mínimos a `authenticated`.
3. Notas
- Multi-tenant: todas as tabelas de dados têm company_id; isolamento via RLS.
- Soft-delete: journal_entries e budgets usam `anulado_em` (timestamp). Nada é apagado fisicamente.
- Moeda: valores em DECIMAL(18,2). Formatação só na apresentação (Kz).
*/

-- ============ COMPANIES ============
CREATE TABLE IF NOT EXISTS companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nif text NOT NULL,
  nome text NOT NULL,
  logotipo_url text,
  endereco text,
  telefone text,
  email text,
  created_at timestamptz DEFAULT now()
);

-- ============ COMPANY_MEMBERS ============
CREATE TABLE IF NOT EXISTS company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  perfil text NOT NULL CHECK (perfil IN ('admin_empresa','contabilista','visualizador','super_admin')),
  created_at timestamptz DEFAULT now(),
  UNIQUE (company_id, user_id)
);

-- ============ SUBSCRIPTIONS ============
CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('mensal','trimestral','anual')),
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  estado text NOT NULL CHECK (estado IN ('pendente','aprovado','expirado','recusado')) DEFAULT 'pendente',
  metodo_pagamento text,
  comprovativo_url text,
  created_at timestamptz DEFAULT now()
);

-- ============ AUDIT_LOG ============
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  tabela text NOT NULL,
  registo_id uuid,
  operacao text NOT NULL CHECK (operacao IN ('criar','editar','anular')),
  valor_anterior jsonb,
  valor_novo jsonb,
  descricao text,
  created_at timestamptz DEFAULT now()
);

-- ============ PGC_ACCOUNTS ============
CREATE TABLE IF NOT EXISTS pgc_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  codigo_pgc text NOT NULL,
  codigo_dfc text,
  nome text NOT NULL,
  classe_dfc text NOT NULL CHECK (classe_dfc IN ('operacional','investimento','financiamento')),
  natureza text NOT NULL CHECK (natureza IN ('debito','credito')),
  tipo_fluxo text NOT NULL CHECK (tipo_fluxo IN ('entrada','saida')),
  conta_pgc text,
  ativa boolean DEFAULT true,
  is_base boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE (company_id, codigo_pgc)
);

-- ============ BUDGETS ============
CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  pgc_account_id uuid NOT NULL REFERENCES pgc_accounts(id) ON DELETE CASCADE,
  ano integer NOT NULL,
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  valor decimal(18,2) NOT NULL DEFAULT 0,
  observacoes text,
  created_at timestamptz DEFAULT now(),
  anulado_em timestamptz,
  UNIQUE (company_id, pgc_account_id, ano, mes)
);

-- ============ JOURNAL_ENTRIES ============
CREATE TABLE IF NOT EXISTS journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  pgc_account_id uuid NOT NULL REFERENCES pgc_accounts(id) ON DELETE CASCADE,
  data date NOT NULL,
  descricao text NOT NULL,
  valor decimal(18,2) NOT NULL,
  tipo_fluxo text NOT NULL CHECK (tipo_fluxo IN ('entrada','saida')),
  documento text,
  created_at timestamptz DEFAULT now(),
  anulado_em timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ============ INDEXES ============
CREATE INDEX IF NOT EXISTS idx_company_members_user ON company_members(user_id);
CREATE INDEX IF NOT EXISTS idx_company_members_company ON company_members(company_id);
CREATE INDEX IF NOT EXISTS idx_pgc_company ON pgc_accounts(company_id);
CREATE INDEX IF NOT EXISTS idx_budgets_company ON budgets(company_id);
CREATE INDEX IF NOT EXISTS idx_journal_company ON journal_entries(company_id);
CREATE INDEX IF NOT EXISTS idx_audit_company ON audit_log(company_id);
CREATE INDEX IF NOT EXISTS idx_journal_data ON journal_entries(data);
CREATE INDEX IF NOT EXISTS idx_budgets_period ON budgets(company_id, ano, mes);

-- ============ RLS + POLICIES ============

-- COMPANIES
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON companies TO authenticated;

DROP POLICY IF EXISTS "companies_select_member" ON companies;
CREATE POLICY "companies_select_member" ON companies FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = companies.id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "companies_insert_self" ON companies;
CREATE POLICY "companies_insert_self" ON companies FOR INSERT
TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "companies_update_member" ON companies;
CREATE POLICY "companies_update_member" ON companies FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = companies.id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = companies.id AND m.user_id = auth.uid())
);

-- COMPANY_MEMBERS
ALTER TABLE company_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON company_members TO authenticated;

DROP POLICY IF EXISTS "members_select_own" ON company_members;
CREATE POLICY "members_select_own" ON company_members FOR SELECT
TO authenticated USING (
  company_id IN (SELECT m2.company_id FROM company_members m2 WHERE m2.user_id = auth.uid())
  OR user_id = auth.uid()
);
DROP POLICY IF EXISTS "members_insert_self_or_admin" ON company_members;
CREATE POLICY "members_insert_self_or_admin" ON company_members FOR INSERT
TO authenticated WITH CHECK (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = company_members.company_id AND m.user_id = auth.uid() AND m.perfil = 'admin_empresa')
);
DROP POLICY IF EXISTS "members_update_admin" ON company_members;
CREATE POLICY "members_update_admin" ON company_members FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = company_members.company_id AND m.user_id = auth.uid() AND m.perfil = 'admin_empresa')
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = company_members.company_id AND m.user_id = auth.uid() AND m.perfil = 'admin_empresa')
);
DROP POLICY IF EXISTS "members_delete_admin" ON company_members;
CREATE POLICY "members_delete_admin" ON company_members FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = company_members.company_id AND m.user_id = auth.uid() AND m.perfil = 'admin_empresa')
);

-- SUBSCRIPTIONS
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON subscriptions TO authenticated;

DROP POLICY IF EXISTS "subs_select_member" ON subscriptions;
CREATE POLICY "subs_select_member" ON subscriptions FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = subscriptions.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "subs_insert_member" ON subscriptions;
CREATE POLICY "subs_insert_member" ON subscriptions FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = subscriptions.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "subs_update_member" ON subscriptions;
CREATE POLICY "subs_update_member" ON subscriptions FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = subscriptions.company_id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = subscriptions.company_id AND m.user_id = auth.uid())
);

-- AUDIT_LOG
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON audit_log TO authenticated;

DROP POLICY IF EXISTS "audit_select_member" ON audit_log;
CREATE POLICY "audit_select_member" ON audit_log FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = audit_log.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "audit_insert_member" ON audit_log;
CREATE POLICY "audit_insert_member" ON audit_log FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = audit_log.company_id AND m.user_id = auth.uid())
);

-- PGC_ACCOUNTS
ALTER TABLE pgc_accounts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON pgc_accounts TO authenticated;

DROP POLICY IF EXISTS "pgc_select_member" ON pgc_accounts;
CREATE POLICY "pgc_select_member" ON pgc_accounts FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = pgc_accounts.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "pgc_insert_member" ON pgc_accounts;
CREATE POLICY "pgc_insert_member" ON pgc_accounts FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = pgc_accounts.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "pgc_update_member" ON pgc_accounts;
CREATE POLICY "pgc_update_member" ON pgc_accounts FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = pgc_accounts.company_id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = pgc_accounts.company_id AND m.user_id = auth.uid())
);

-- BUDGETS
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON budgets TO authenticated;

DROP POLICY IF EXISTS "budgets_select_member" ON budgets;
CREATE POLICY "budgets_select_member" ON budgets FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = budgets.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "budgets_insert_member" ON budgets;
CREATE POLICY "budgets_insert_member" ON budgets FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = budgets.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "budgets_update_member" ON budgets;
CREATE POLICY "budgets_update_member" ON budgets FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = budgets.company_id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = budgets.company_id AND m.user_id = auth.uid())
);

-- JOURNAL_ENTRIES
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON journal_entries TO authenticated;

DROP POLICY IF EXISTS "journal_select_member" ON journal_entries;
CREATE POLICY "journal_select_member" ON journal_entries FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = journal_entries.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "journal_insert_member" ON journal_entries;
CREATE POLICY "journal_insert_member" ON journal_entries FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = journal_entries.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "journal_update_member" ON journal_entries;
CREATE POLICY "journal_update_member" ON journal_entries FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = journal_entries.company_id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = journal_entries.company_id AND m.user_id = auth.uid())
);
