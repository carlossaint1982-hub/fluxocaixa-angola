/*
# Semear contas de movimento (Grau 4) sob cada subconta Grau 3

1. Resumo
- O Plano de Contas de 4 graus exige que apenas o Grau 4 aceite lançamentos.
- Cada empresa precisa de pelo menos uma conta de movimento por subconta Grau 3,
  caso contrário o Diário de Caixa fica sem contas utilizáveis.
- Esta migração cria uma conta "Geral" (Grau 4, is_movement = true) sob cada
  subconta Grau 3 de todas as empresas, herdando a classificação DFC da conta pai.
- Código Gerado: "pai.x.1" (ex: 31.1.1). Idempotente (só cria se não existir).

2. Alterações
- Atualiza `seed_pgc_for_company(uuid)` para semear Grau 2 + Grau 3 + Grau 4 (Geral)
  em empresas novas, garantindo `level`, `is_movement`, `is_summary` e `conta_pai_id`
  corretos em todos os graus.

3. Segurança
- Nenhuma alteração a RLS. Mantém-se SECURITY DEFINER com search_path fixo.
- Permissões existentes de service_role mantidas.

4. Notas
- Nenhum lançamento é alterado ou eliminado.
- Contas criadas com is_system = true (não elimináveis, apenas desativáveis).
*/

-- Repovoar contas Grau 3 que faltem (empresas antigas ou novas)
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
 conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
 conta_pai_id, level, is_movement, is_summary)
SELECT
  p.company_id,
  s.codigo,
  NULL,
  s.nome,
  p.classe_dfc,
  p.natureza,
  p.tipo_fluxo,
  NULL,
  p.descricao,
  p.incluir_no_dfc,
  true,
  true,
  true,
  p.id,
  3,
  false,
  true
FROM pgc_angola_subcontas s
JOIN pgc_accounts p ON p.codigo_pgc = s.pai_codigo AND p.level = 2
WHERE NOT EXISTS (
  SELECT 1 FROM pgc_accounts existing
  WHERE existing.company_id = p.company_id AND existing.codigo_pgc = s.codigo
)
ON CONFLICT (company_id, codigo_pgc) DO NOTHING;

-- Criar conta "Geral" (Grau 4, movimento) sob cada subconta Grau 3
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
 conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
 conta_pai_id, level, is_movement, is_summary)
SELECT
  g.company_id,
  g.codigo_pgc || '.1',
  NULL,
  'Geral',
  g.classe_dfc,
  g.natureza,
  g.tipo_fluxo,
  NULL,
  'Conta de movimento padrão de ' || g.nome,
  g.incluir_no_dfc,
  true,
  true,
  true,
  g.id,
  4,
  true,
  false
FROM pgc_accounts g
WHERE g.level = 3
  AND NOT EXISTS (
    SELECT 1 FROM pgc_accounts child
    WHERE child.company_id = g.company_id AND child.conta_pai_id = g.id
  );

-- Garantir Grau 2 sem subcontas Grau 3 também têm uma conta de movimento "Geral"
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
 conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
 conta_pai_id, level, is_movement, is_summary)
SELECT
  r.company_id,
  r.codigo_pgc || '.0.1',
  NULL,
  'Geral / Outros',
  r.classe_dfc,
  r.natureza,
  r.tipo_fluxo,
  NULL,
  'Conta de movimento padrão de ' || r.nome,
  r.incluir_no_dfc,
  true,
  true,
  true,
  r.id,
  4,
  true,
  false
FROM pgc_accounts r
WHERE r.level = 2
  AND NOT EXISTS (SELECT 1 FROM pgc_angola_subcontas s WHERE s.pai_codigo = r.codigo_pgc)
  AND NOT EXISTS (
    SELECT 1 FROM pgc_accounts child
    WHERE child.company_id = r.company_id AND child.conta_pai_id = r.id
  );

-- Atualizar seed_pgc_for_company para semear os 4 graus em empresas novas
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

-- Grau 4: conta de movimento "Geral" sob cada Grau 3 e sob cada Grau 2 sem subcontas
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
conta_pai_id, level, is_movement, is_summary)
SELECT
p_company_id,
pai.codigo_pgc || '.1',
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