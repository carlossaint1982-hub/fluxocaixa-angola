/*
# Corrige create_journal_entry: conflito coluna/variável e nome da coluna de retorno

1. Alterações
- Remove e recria `create_journal_entry(uuid,uuid,uuid,date,text,numeric,text)`.
- Retorno renomeado de (id, documento) para (entry_id, documento) — "id" colidia com
  colunas em contextos PL/pgSQL e dificultava a leitura no cliente.
- Validações internas qualificam as colunas (p.id, p.company_id) e usam variáveis locais
  (v_company_id, v_pgc_account_id, v_tesouraria_id) para eliminar ambiguidade no PL/pgSQL.

2. Comportamento (inalterado)
- Cria o lançamento com nº de documento atómico `DC-AAAA-MM-SEQ` via advisory lock por
  empresa; valida valor > 0, fluxo válido, contas de movimento ativas da empresa e
  tesouraria ≠ contrapartida; registra created_by.

3. Segurança (inalterado)
- SECURITY DEFINER com verificação is_member_of_company/is_super_admin.
- REVOKE EXECUTE a PUBLIC/anon; GRANT EXECUTE a authenticated.
*/

DROP FUNCTION IF EXISTS public.create_journal_entry(uuid, uuid, uuid, date, text, numeric, text);

CREATE OR REPLACE FUNCTION public.create_journal_entry(
  p_company_id uuid,
  p_pgc_account_id uuid,
  p_tesouraria_id uuid,
  p_data date,
  p_descricao text,
  p_valor numeric,
  p_tipo_fluxo text
)
RETURNS TABLE (entry_id uuid, documento text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ano int;
  v_mes int;
  v_seq int;
  v_new_id uuid;
  v_doc text;
  v_user uuid;
  v_company_id uuid := p_company_id;
  v_pgc_account_id uuid := p_pgc_account_id;
  v_tesouraria_id uuid := p_tesouraria_id;
BEGIN
  IF NOT (is_member_of_company(v_company_id) OR is_super_admin()) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'VALOR_INVALIDO';
  END IF;
  IF p_tipo_fluxo NOT IN ('entrada', 'saida') THEN
    RAISE EXCEPTION 'FLUXO_INVALIDO';
  END IF;
  IF v_pgc_account_id IS NULL OR v_tesouraria_id IS NULL THEN
    RAISE EXCEPTION 'CONTA_OBRIGATORIA';
  END IF;
  IF v_tesouraria_id = v_pgc_account_id THEN
    RAISE EXCEPTION 'CONTAS_IGUAIS';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pgc_accounts p
    WHERE p.id = v_pgc_account_id AND p.company_id = v_company_id AND p.is_movement AND p.ativa
  ) THEN
    RAISE EXCEPTION 'CONTA_INVALIDA';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pgc_accounts p
    WHERE p.id = v_tesouraria_id AND p.company_id = v_company_id AND p.is_movement AND p.ativa
  ) THEN
    RAISE EXCEPTION 'TESOURARIA_INVALIDA';
  END IF;

  v_user := auth.uid();
  PERFORM pg_advisory_xact_lock(hashtextextended(v_company_id::text, 0));
  v_ano := EXTRACT(YEAR FROM p_data)::int;
  v_mes := EXTRACT(MONTH FROM p_data)::int;
  SELECT COALESCE(MAX(doc_seq), 0) + 1 INTO v_seq
  FROM journal_entries
  WHERE journal_entries.company_id = v_company_id AND doc_ano = v_ano AND doc_mes = v_mes;
  v_doc := 'DC-' || v_ano || '-' || lpad(v_mes::text, 2, '0') || '-' || lpad(v_seq::text, 4, '0');

  INSERT INTO journal_entries
    (company_id, pgc_account_id, pgc_account_tesouraria_id, data, descricao, valor,
     tipo_fluxo, documento, doc_ano, doc_mes, doc_seq, created_by, anulado_em)
  VALUES
    (v_company_id, v_pgc_account_id, v_tesouraria_id, p_data, p_descricao, p_valor,
     p_tipo_fluxo, v_doc, v_ano, v_mes, v_seq, v_user, null)
  RETURNING journal_entries.id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, v_doc;
END $$;

REVOKE EXECUTE ON FUNCTION public.create_journal_entry(uuid, uuid, uuid, date, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_journal_entry(uuid, uuid, uuid, date, text, numeric, text) TO authenticated;
