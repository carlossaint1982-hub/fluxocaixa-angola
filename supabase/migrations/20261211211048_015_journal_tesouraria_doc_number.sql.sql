/*
# Diário de Caixa: conta de tesouraria + nº de documento automático

1. Alterações em `journal_entries`
- Nova coluna `pgc_account_tesouraria_id` (uuid, ligação a pgc_accounts): a conta de
  Tesouraria (Caixa 43.1.x / Bancos 43.2.x / 45.x) por onde o valor entrou ou saiu.
- Novas colunas `doc_ano`, `doc_mes`, `doc_seq` (inteiros): estrutura do nº de documento
  automático, sequencial por empresa + ano + mês (recomeça em 0001 a cada mês).
- Constraint UNIQUE (company_id, doc_ano, doc_mes, doc_seq): impede duplicação de números
  mesmo com gravações concorrentes. Lançamentos anulados nunca são apagados, por isso
  os números nunca são reutilizados (buracos na sequência são intencionais).

2. Novas funções (SECURITY DEFINER, com verificação de membership)
- `preview_doc_seq(p_company_id, p_data)`: devolve o próximo nº sequencial para o
  mês da data (pré-visualização no formulário; não reserva nada).
- `create_journal_entry(p_company_id, p_contrapartida, p_tesouraria, p_data, p_descricao,
  p_valor, p_tipo_fluxo)`: cria o lançamento atribuindo o nº de documento de forma
  atómica (pg_advisory_xact_lock por empresa) — formato `DC-AAAA-MM-SEQ`.
  Valida: valor > 0, tipo de fluxo válido, contas de movimento pertencentes à empresa
  e ativas, tesouraria ≠ contrapartida.

3. Backfill
- Lançamentos existentes recebem doc_ano/doc_mes/doc_seq por ordem cronológica
  (data, created_at), sequência por empresa + ano + mês.

4. Segurança
- Colunas novas ficam cobertas pelos GRANTs de tabela existentes.
- REVOKE EXECUTE das funções a PUBLIC/anon; GRANT EXECUTE a authenticated.
- RLS de `journal_entries` e `pgc_accounts` mantém-se inalterado.
*/

ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS pgc_account_tesouraria_id uuid REFERENCES pgc_accounts(id);
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS doc_ano integer;
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS doc_mes integer;
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS doc_seq integer;

-- Backfill: números em ordem cronológica, sequência por empresa + ano + mês
WITH ordered AS (
  SELECT id,
    EXTRACT(YEAR FROM data)::int AS ano,
    EXTRACT(MONTH FROM data)::int AS mes,
    ROW_NUMBER() OVER (
      PARTITION BY company_id, EXTRACT(YEAR FROM data), EXTRACT(MONTH FROM data)
      ORDER BY data, created_at, id
    ) AS rn
  FROM journal_entries
  WHERE doc_seq IS NULL
)
UPDATE journal_entries j
SET doc_ano = o.ano, doc_mes = o.mes, doc_seq = o.rn
FROM ordered o
WHERE j.id = o.id;

-- Unicidade do nº de documento por empresa + ano + mês + sequência
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'journal_entries_doc_seq_unique' AND conrelid = 'journal_entries'::regclass
  ) THEN
    ALTER TABLE journal_entries
      ADD CONSTRAINT journal_entries_doc_seq_unique
      UNIQUE (company_id, doc_ano, doc_mes, doc_seq);
  END IF;
END $$;

-- Pré-visualização do próximo número (não reserva)
CREATE OR REPLACE FUNCTION public.preview_doc_seq(p_company_id uuid, p_data date)
RETURNS integer
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (is_member_of_company(p_company_id) OR is_super_admin()) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO';
  END IF;
  RETURN COALESCE((
    SELECT MAX(doc_seq) FROM journal_entries
    WHERE company_id = p_company_id
      AND doc_ano = EXTRACT(YEAR FROM p_data)::int
      AND doc_mes = EXTRACT(MONTH FROM p_data)::int
  ), 0) + 1;
END $$;

-- Criação atómica com atribuição do nº de documento
CREATE OR REPLACE FUNCTION public.create_journal_entry(
  p_company_id uuid,
  p_pgc_account_id uuid,
  p_tesouraria_id uuid,
  p_data date,
  p_descricao text,
  p_valor numeric,
  p_tipo_fluxo text
)
RETURNS TABLE (id uuid, documento text)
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
BEGIN
  IF NOT (is_member_of_company(p_company_id) OR is_super_admin()) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'VALOR_INVALIDO';
  END IF;
  IF p_tipo_fluxo NOT IN ('entrada', 'saida') THEN
    RAISE EXCEPTION 'FLUXO_INVALIDO';
  END IF;
  IF p_pgc_account_id IS NULL OR p_tesouraria_id IS NULL THEN
    RAISE EXCEPTION 'CONTA_OBRIGATORIA';
  END IF;
  IF p_tesouraria_id = p_pgc_account_id THEN
    RAISE EXCEPTION 'CONTAS_IGUAIS';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pgc_accounts
    WHERE id = p_pgc_account_id AND company_id = p_company_id AND is_movement AND ativa
  ) THEN
    RAISE EXCEPTION 'CONTA_INVALIDA';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pgc_accounts
    WHERE id = p_tesouraria_id AND company_id = p_company_id AND is_movement AND ativa
  ) THEN
    RAISE EXCEPTION 'TESOURARIA_INVALIDA';
  END IF;

  v_user := auth.uid();
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company_id::text, 0));
  v_ano := EXTRACT(YEAR FROM p_data)::int;
  v_mes := EXTRACT(MONTH FROM p_data)::int;
  SELECT COALESCE(MAX(doc_seq), 0) + 1 INTO v_seq
  FROM journal_entries
  WHERE company_id = p_company_id AND doc_ano = v_ano AND doc_mes = v_mes;
  v_doc := 'DC-' || v_ano || '-' || lpad(v_mes::text, 2, '0') || '-' || lpad(v_seq::text, 4, '0');

  INSERT INTO journal_entries
    (company_id, pgc_account_id, pgc_account_tesouraria_id, data, descricao, valor,
     tipo_fluxo, documento, doc_ano, doc_mes, doc_seq, created_by, anulado_em)
  VALUES
    (p_company_id, p_pgc_account_id, p_tesouraria_id, p_data, p_descricao, p_valor,
     p_tipo_fluxo, v_doc, v_ano, v_mes, v_seq, v_user, null)
  RETURNING journal_entries.id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, v_doc;
END $$;

REVOKE EXECUTE ON FUNCTION public.preview_doc_seq(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_doc_seq(uuid, date) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.create_journal_entry(uuid, uuid, uuid, date, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_journal_entry(uuid, uuid, uuid, date, text, numeric, text) TO authenticated;
