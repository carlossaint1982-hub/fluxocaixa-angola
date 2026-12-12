/*
# Super Admin: autenticação por código de 6 dígitos

## Alterações
1. Tabela `super_admins`:
   - Adicionada coluna `code` (text) — código de acesso em texto simples para visualização autorizada
   - Adicionada coluna `code_hash` (text) — hash SHA-256 do código para validação segura
   - Adicionada coluna `must_change_password` já existe; mantida para compatibilidade
2. Security
   - RLS mantida na tabela `super_admins` (nenhuma policy para anon/authenticated — acesso só via service_role)
   - Sem grants adicionais necessárias (super_admins só é lida via edge functions com service_role)
3. Notas
   - O código do Super Admin existente será gerado pela edge function setup-super-admin atualizada
   - O login do Super Admin passa a ser exclusivamente por código de 6 dígitos, igual às empresas
*/

ALTER TABLE super_admins
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS code_hash text;

CREATE INDEX IF NOT EXISTS idx_super_admins_code_hash ON super_admins(code_hash);
