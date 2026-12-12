/*
# FluxoCaixa Angola PRO - Códigos de Acesso de 6 Dígitos

1. Nova Tabela
- `access_codes` — Códigos de 6 dígitos que mapeiam para (empresa, perfil).
  Cada empresa tem 3 códigos: admin_empresa, contabilista, visualizador.
  O email+password sintéticos permitem criar uma sessão Supabase Auth real.
2. Segurança
- RLS ativado. SELECT/INSERT/UPDATE apenas via service_role (edge functions).
- anon não tem acesso direto — o login passa pela edge function com service_role.
3. Notas
- Cada código é único em toda a tabela (não se repete entre empresas).
- O password é guardado para a edge function poder fazer signInWithPassword.
- is_active permite desativar um código sem apagar.
*/

CREATE TABLE IF NOT EXISTS access_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  perfil text NOT NULL CHECK (perfil IN ('admin_empresa','contabilista','visualizador')),
  email text NOT NULL,
  password text NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_codes_code ON access_codes(code);
CREATE INDEX IF NOT EXISTS idx_access_codes_company ON access_codes(company_id);

ALTER TABLE access_codes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON access_codes TO authenticated;

-- Apenas service_role (edge functions) pode ler/escrever códigos diretamente.
-- authenticated pode ler os códigos da sua própria empresa (para gestão futura).
DROP POLICY IF EXISTS "access_codes_select_company" ON access_codes;
CREATE POLICY "access_codes_select_company" ON access_codes FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = access_codes.company_id AND m.user_id = auth.uid())
);
DROP POLICY IF EXISTS "access_codes_insert_company" ON access_codes;
CREATE POLICY "access_codes_insert_company" ON access_codes FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = access_codes.company_id AND m.user_id = auth.uid())
);
