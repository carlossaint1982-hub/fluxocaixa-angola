/*
# Códigos de conta com padding de 4 dígitos + tabela de terceiros (entidades)

1. Resumo
- O último nível (Grau 4, contas de movimento) passa a usar códigos com 4 dígitos:
  31.1.1 → 31.1.0001, 37.0.1 → 37.0.0001. Permite até 9999 contas de movimento
  por subconta (ex: mais de 100 clientes em 31.1).
- Cria a tabela `third_parties` (terceiros: clientes, fornecedores, outros),
  ligando cada entidade à sua conta de movimento.

2. Alterações
- `pgc_angola_subcontas`: adiciona a subconta 37.0 "Outros Terceiros" (para futuras empresas).
- `pgc_accounts`: cria 37.0 (Grau 3) por empresa; o lançamento de contas 37.0.1 existentes
  passa a ficar sob 37.0; códigos Grau 4 convertidos com padding de 4 dígitos no último
  segmento (resolução de conflitos por incrementação — sem perda de dados).
- `pgc_accounts`: nova restrição de formato do código (regex hierárquico, até 4 níveis,
  segmentos de até 4 dígitos).
- `seed_pgc_for_company(uuid)`: reescrita para gerir códigos Grau 4 com padding .0001.
- Nova tabela `third_parties`: id, company_id, tipo (cliente/fornecedor/outro), nome, nif,
  telefone, email, pgc_account_id (FK → pgc_accounts), ativa, created_at.

3. Segurança
- RLS ativado em `third_parties`; 4 políticas (SELECT/INSERT/UPDATE/DELETE) para
  authenticated usando os auxiliares `is_member_of_company(company_id)` e `is_super_admin()`
  (mesmo padrão anti-recursão das restantes tabelas).
- GRANT SELECT/INSERT/UPDATE/DELETE em `third_parties` para authenticated.

4. Notas
- Os lançamentos (journal_entries) referem as contas por UUID (pgc_account_id), pelo que a
  alteração de códigos NÃO afeta o histórico nem os saldos.
- Nenhum dado é eliminado.
*/

-- 1. Subconta 37.0 no template para futuras empresas
INSERT INTO pgc_angola_subcontas (codigo, nome, pai_codigo)
SELECT '37.0', 'Outros Terceiros', '37'
WHERE NOT EXISTS (SELECT 1 FROM pgc_angola_subcontas WHERE codigo = '37.0');

-- 2. Criar 37.0 (Grau 3) em todas as empresas que tenham a conta 37
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
 conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
 conta_pai_id, level, is_movement, is_summary)
SELECT p.company_id, '37.0', NULL, 'Outros Terceiros', p.classe_dfc, p.natureza, p.tipo_fluxo,
 NULL, 'Terceiros diversos (entidades)', p.incluir_no_dfc, true, true, true,
 p.id, 3, false, true
FROM pgc_accounts p
WHERE p.codigo_pgc = '37' AND p.level = 2
  AND NOT EXISTS (
    SELECT 1 FROM pgc_accounts c
    WHERE c.company_id = p.company_id AND c.codigo_pgc = '37.0'
  );

-- 3. Contas 37.0.1 existentes passam a ficar sob a nova 37.0
UPDATE pgc_accounts m
SET conta_pai_id = g.id
FROM pgc_accounts g
WHERE g.codigo_pgc = '37.0' AND g.level = 3
  AND m.codigo_pgc = '37.0.1' AND m.level = 4
  AND m.company_id = g.company_id
  AND m.conta_pai_id = g.conta_pai_id;

-- 4. Padding de 4 dígitos no último segmento das contas de movimento (Grau 4)
DO $$
DECLARE
  rec RECORD;
  parts text[];
  last_idx int;
  prefix text;
  num int;
  new_code text;
BEGIN
  FOR rec IN SELECT id, company_id, codigo_pgc FROM pgc_accounts WHERE level = 4 LOOP
    parts := string_to_array(rec.codigo_pgc, '.');
    last_idx := array_length(parts, 1);
    IF length(parts[last_idx]) < 4 AND parts[last_idx] ~ '^\d+$' THEN
      prefix := array_to_string(parts[1:last_idx-1], '.');
      num := parts[last_idx]::int;
      new_code := prefix || '.' || lpad(num::text, 4, '0');
      WHILE EXISTS (
        SELECT 1 FROM pgc_accounts
        WHERE company_id = rec.company_id AND codigo_pgc = new_code AND id <> rec.id
      ) LOOP
        num := num + 1;
        new_code := prefix || '.' || lpad(num::text, 4, '0');
      END LOOP;
      UPDATE pgc_accounts SET codigo_pgc = new_code WHERE id = rec.id;
    END IF;
  END LOOP;
END $$;

-- 5. Restrição de formato do código (hierárquico, até 4 níveis, segmentos de 1 a 4 dígitos)
ALTER TABLE pgc_accounts
  DROP CONSTRAINT IF EXISTS pgc_accounts_codigo_format_check;
ALTER TABLE pgc_accounts
  ADD CONSTRAINT pgc_accounts_codigo_format_check
  CHECK (codigo_pgc ~ '^\d{1,2}(\.\d{1,4}){0,3}$');

-- 6. seed_pgc_for_company com códigos Grau 4 em .0001
CREATE OR REPLACE FUNCTION public.seed_pgc_for_company(p_company_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
inserted integer := 0;
g2 integer; g3 integer; g4 integer;
BEGIN
-- Grau 2: contas base do template
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
conta_pai_id, level, is_movement, is_summary)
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
true,
NULL,
2,
false,
true
FROM pgc_angola_template t
WHERE NOT EXISTS (
SELECT 1 FROM pgc_accounts p
WHERE p.company_id = p_company_id AND p.codigo_pgc = t.codigo
)
ON CONFLICT (company_id, codigo_pgc) DO NOTHING;

GET DIAGNOSTICS g2 = ROW_COUNT;
inserted := inserted + g2;

-- Grau 3: subcontas oficiais
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
conta_pai_id, level, is_movement, is_summary)
SELECT
p_company_id,
s.codigo,
NULL,
s.nome,
p2.classe_dfc,
p2.natureza,
p2.tipo_fluxo,
NULL,
p2.descricao,
p2.incluir_no_dfc,
true,
true,
true,
p2.id,
3,
false,
true
FROM pgc_angola_subcontas s
JOIN pgc_accounts p2 ON p2.company_id = p_company_id AND p2.codigo_pgc = s.pai_codigo
WHERE NOT EXISTS (
SELECT 1 FROM pgc_accounts p
WHERE p.company_id = p_company_id AND p.codigo_pgc = s.codigo
)
ON CONFLICT (company_id, codigo_pgc) DO NOTHING;

GET DIAGNOSTICS g3 = ROW_COUNT;
inserted := inserted + g3;

-- Grau 4: conta de movimento "Geral" (.0001) sob cada Grau 3 e sob cada Grau 2 sem subcontas
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
conta_pai_id, level, is_movement, is_summary)
SELECT
p_company_id,
pai.codigo_pgc || '.0001',
NULL,
'Geral',
pai.classe_dfc,
pai.natureza,
pai.tipo_fluxo,
NULL,
'Conta de movimento padrão de ' || pai.nome,
pai.incluir_no_dfc,
true,
true,
true,
pai.id,
4,
true,
false
FROM pgc_accounts pai
WHERE pai.company_id = p_company_id
  AND pai.level IN (3, 2)
  AND (
    (pai.level = 3)
    OR (pai.level = 2 AND NOT EXISTS (
      SELECT 1 FROM pgc_angola_subcontas s WHERE s.pai_codigo = pai.codigo_pgc
    ))
  )
  AND NOT EXISTS (
SELECT 1 FROM pgc_accounts p
WHERE p.company_id = p_company_id AND p.conta_pai_id = pai.id
)
ON CONFLICT (company_id, codigo_pgc) DO NOTHING;

GET DIAGNOSTICS g4 = ROW_COUNT;
inserted := inserted + g4;

RETURN inserted;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.seed_pgc_for_company(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.seed_pgc_for_company(uuid) FROM PUBLIC, anon, authenticated;

-- 7. Tabela de terceiros (entidades)
CREATE TABLE IF NOT EXISTS third_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('cliente', 'fornecedor', 'outro')),
  nome text NOT NULL,
  nif text,
  telefone text,
  email text,
  pgc_account_id uuid REFERENCES pgc_accounts(id) ON DELETE SET NULL,
  ativa boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE third_parties ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON third_parties TO authenticated;

DROP POLICY IF EXISTS "third_parties_select_member" ON third_parties;
CREATE POLICY "third_parties_select_member" ON third_parties
FOR SELECT TO authenticated
USING (is_member_of_company(company_id) OR is_super_admin());

DROP POLICY IF EXISTS "third_parties_insert_member" ON third_parties;
CREATE POLICY "third_parties_insert_member" ON third_parties
FOR INSERT TO authenticated
WITH CHECK (is_member_of_company(company_id));

DROP POLICY IF EXISTS "third_parties_update_member" ON third_parties;
CREATE POLICY "third_parties_update_member" ON third_parties
FOR UPDATE TO authenticated
USING (is_member_of_company(company_id))
WITH CHECK (is_member_of_company(company_id));

DROP POLICY IF EXISTS "third_parties_delete_member" ON third_parties;
CREATE POLICY "third_parties_delete_member" ON third_parties
FOR DELETE TO authenticated
USING (is_member_of_company(company_id));