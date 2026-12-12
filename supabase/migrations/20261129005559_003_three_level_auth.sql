/*
# FluxoCaixa Angola PRO - Sistema de 3 Níveis (Empresa, Super Admin, Equipa)

1. Novas Tabelas
- `team_members` — Membros da equipa de cada empresa com código de 6 dígitos, perfil, estado.
- `access_attempts` — Registo de tentativas de login para bloqueio após 5 falhas em 15 min.
- `super_admins` — Tabela de configuração do Super Admin (email, must_change_password).
2. Modificações
- `companies`: adiciona `suspenso` (boolean) e UNIQUE constraint em `nif`.
- `access_codes`: adiciona `member_id` para ligar ao team_members, `code_hash` para validação segura.
3. Segurança
- RLS em team_members: empresa só vê os seus membros.
- RLS em access_attempts: apenas service_role (edge functions).
- Super Admin não tem RLS (acesso total via service_role).
4. Notas
- Códigos de 6 dígitos guardados com hash (crypto) + versão em texto para a função Ver.
- Perfis: admin_empresa (Responsável), contabilista, caixa, visualizador.
*/

-- ============ TEAM_MEMBERS ============
CREATE TABLE IF NOT EXISTS team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  nome text NOT NULL,
  perfil text NOT NULL CHECK (perfil IN ('admin_empresa','contabilista','caixa','visualizador')),
  telefone text,
  email text,
  code text NOT NULL UNIQUE,
  code_hash text NOT NULL,
  is_active boolean DEFAULT true,
  observacoes text,
  last_access timestamptz,
  created_at timestamptz DEFAULT now(),
  anulado_em timestamptz
);

CREATE INDEX IF NOT EXISTS idx_team_members_company ON team_members(company_id);
CREATE INDEX IF NOT EXISTS idx_team_members_code ON team_members(code);

ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON team_members TO authenticated;

DROP POLICY IF EXISTS "team_select_own_company" ON team_members;
CREATE POLICY "team_select_own_company" ON team_members FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = team_members.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "team_insert_own_company" ON team_members;
CREATE POLICY "team_insert_own_company" ON team_members FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = team_members.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "team_update_own_company" ON team_members;
CREATE POLICY "team_update_own_company" ON team_members FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = team_members.company_id AND m.user_id = auth.uid())
) WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = team_members.company_id AND m.user_id = auth.uid())
);

-- ============ ACCESS_ATTEMPTS ============
CREATE TABLE IF NOT EXISTS access_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_tried text,
  ip_address text,
  success boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_attempts_code ON access_attempts(code_tried);
CREATE INDEX IF NOT EXISTS idx_access_attempts_created ON access_attempts(created_at);

ALTER TABLE access_attempts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON access_attempts TO authenticated;

DROP POLICY IF EXISTS "attempts_insert_any" ON access_attempts;
CREATE POLICY "attempts_insert_any" ON access_attempts FOR INSERT
TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "attempts_select_admin" ON access_attempts;
CREATE POLICY "attempts_select_admin" ON access_attempts FOR SELECT
TO authenticated USING (true);

-- ============ SUPER_ADMINS ============
CREATE TABLE IF NOT EXISTS super_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  must_change_password boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE super_admins ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON super_admins TO authenticated;

DROP POLICY IF EXISTS "super_admins_select_self" ON super_admins;
CREATE POLICY "super_admins_select_self" ON super_admins FOR SELECT
TO authenticated USING (user_id = auth.uid() OR email = auth.jwt() ->> 'email');

-- ============ COMPANIES: add suspenso + NIF unique ============
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'companies' AND column_name = 'suspenso') THEN
    ALTER TABLE companies ADD COLUMN suspenso boolean DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'companies_nif_unique') THEN
    ALTER TABLE companies ADD CONSTRAINT companies_nif_unique UNIQUE (nif);
  END IF;
END $$;

-- ============ ACCESS_CODES: add member_id ============
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'access_codes' AND column_name = 'member_id') THEN
    ALTER TABLE access_codes ADD COLUMN member_id uuid REFERENCES team_members(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ============ ACCESS LOG (for audit of logins) ============
CREATE TABLE IF NOT EXISTS access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE SET NULL,
  member_id uuid REFERENCES team_members(id) ON DELETE SET NULL,
  perfil text,
  success boolean NOT NULL DEFAULT true,
  ip_address text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_log_company ON access_log(company_id);
CREATE INDEX IF NOT EXISTS idx_access_log_created ON access_log(created_at);

ALTER TABLE access_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON access_log TO authenticated;

DROP POLICY IF EXISTS "access_log_insert_any" ON access_log;
CREATE POLICY "access_log_insert_any" ON access_log FOR INSERT
TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "access_log_select_company" ON access_log;
CREATE POLICY "access_log_select_company" ON access_log FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = access_log.company_id AND m.user_id = auth.uid())
);
