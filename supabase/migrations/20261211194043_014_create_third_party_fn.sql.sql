/*
# Função atómica de criação de terceiros (entidade + conta de movimento)

1. Resumo
- `create_third_party(p_company_id, p_tipo, p_nome, p_nif, p_telefone, p_email)` cria
  o terceiro E a sua conta de movimento (Grau 4) numa única transação, calculando o
  próximo código livre com padding de 4 dígitos sob a conta resumo correta:
  cliente → 31.1, fornecedor → 32.1, outro → 37.0.
- Impede dois terceiros com o mesmo nome+tipo na mesma empresa.
- Nunca bloqueia por quantidade: se existir 31.1.9999, cria 31.1.10000.

2. Segurança
- SECURITY DEFINER com search_path fixo; valida que o utilizador é membro da empresa
  ou super admin (mesma verificação das restantes funções).
- EXECUTE apenas para authenticated (anon e PUBLIC revogados).
- O RLS de pgc_accounts/third_parties não é afetado.

3. Notas
- A conta criada herda classe_dfc, natureza, tipo_fluxo e incluir_no_dfc da conta pai.
- Erros: 'SEM_PERMISSAO', 'PAI_NAO_ENCONTRADO' (lançados como exceção).
*/

CREATE OR REPLACE FUNCTION public.create_third_party(
  p_company_id uuid,
  p_tipo text,
  p_nome text,
  p_nif text DEFAULT NULL,
  p_telefone text DEFAULT NULL,
  p_email text DEFAULT NULL
)
RETURNS TABLE(party_id uuid, account_id uuid, codigo_conta text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_user_id uuid := auth.uid();
v_parent_id uuid;
v_parent_codigo text;
v_max_num bigint;
v_next_num bigint;
v_new_code text;
v_account_id uuid;
v_party_id uuid;
v_classe text; v_natureza text; v_fluxo text; v_incluir boolean;
BEGIN
IF v_user_id IS NULL OR NOT is_member_of_company(p_company_id) THEN
  RAISE EXCEPTION 'SEM_PERMISSAO';
END IF;

-- Conta resumo onde a entidade se pendura
v_parent_codigo := CASE p_tipo WHEN 'cliente' THEN '31.1' WHEN 'fornecedor' THEN '32.1' ELSE '37.0' END;

SELECT id, classe_dfc, natureza, tipo_fluxo, incluir_no_dfc
INTO v_parent_id, v_classe, v_natureza, v_fluxo, v_incluir
FROM pgc_accounts
WHERE company_id = p_company_id AND codigo_pgc = v_parent_codigo AND level = 3
LIMIT 1;

IF v_parent_id IS NULL THEN
  RAISE EXCEPTION 'PAI_NAO_ENCONTRADO';
END IF;

-- Impede duplicado (mesmo tipo + mesmo nome, ativo ou inativo)
IF EXISTS (
  SELECT 1 FROM third_parties
  WHERE company_id = p_company_id AND tipo = p_tipo AND lower(nome) = lower(p_nome)
) THEN
  RAISE EXCEPTION 'TERCEIRO_DUPLICADO';
END IF;

-- Próximo número livre sob o pai (padding de 4 dígitos, sem limite rígido)
SELECT COALESCE(max((split_part(codigo_pgc, '.', 3))::bigint), 0)
INTO v_max_num
FROM pgc_accounts
WHERE company_id = p_company_id AND conta_pai_id = v_parent_id;

v_next_num := v_max_num + 1;
LOOP
  v_new_code := v_parent_codigo || '.' || lpad(v_next_num::text, 4, '0');
  EXIT WHEN NOT EXISTS (
    SELECT 1 FROM pgc_accounts
    WHERE company_id = p_company_id AND codigo_pgc = v_new_code
  );
  v_next_num := v_next_num + 1;
END LOOP;

-- Cria a conta de movimento (Grau 4)
INSERT INTO pgc_accounts
(company_id, codigo_pgc, codigo_dfc, nome, classe_dfc, natureza, tipo_fluxo,
 conta_pgc, descricao, incluir_no_dfc, ativa, is_base, is_system,
 conta_pai_id, level, is_movement, is_summary)
VALUES
(p_company_id, v_new_code, NULL, p_nome, v_classe, v_natureza, v_fluxo,
 NULL, 'Conta de movimento de terceiro', v_incluir, true, false, false,
 v_parent_id, 4, true, false)
RETURNING id INTO v_account_id;

-- Cria o terceiro ligado à conta
INSERT INTO third_parties
(company_id, tipo, nome, nif, telefone, email, pgc_account_id, ativa)
VALUES
(p_company_id, p_tipo, p_nome, p_nif, p_telefone, p_email, v_account_id, true)
RETURNING id INTO v_party_id;

RETURN QUERY SELECT v_party_id, v_account_id, v_new_code;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_third_party(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_third_party(uuid, text, text, text, text, text) TO authenticated;