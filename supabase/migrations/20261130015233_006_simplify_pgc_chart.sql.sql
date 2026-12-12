/*
# Simplify PGC Chart of Accounts - Add descricao, conta_pai_id, incluir_no_dfc

## What this does

Simplifies the pgc_accounts table to support the new "one concept only" model:
the user sees PGC accounts, and the DFC classification is derived automatically.

## New columns on `pgc_accounts`

1. `descricao` (text, nullable) — short description of the account, editable by the user.
2. `conta_pai_id` (uuid, nullable, FK to pgc_accounts.id) — optional parent account,
   used when creating sub-accounts (e.g. "31.1 - Clientes Nacionais" under "31 - Clientes").
   Sub-accounts inherit the parent's DFC classification automatically.
3. `incluir_no_dfc` (boolean, default true) — controls whether an account appears in the
   DFC report. Accounts like "18 - Amortizações" and "74 - Amortizações" default to false.
   They still appear in the Balancete. The user can toggle this in the Edit modal.

## Modified tables

- `pgc_accounts`: adds the three columns above. Existing columns (codigo_dfc, classe_dfc,
  natureza, tipo_fluxo, conta_pgc) are kept as-is for backward compatibility — the frontend
  will stop showing them, but existing data is preserved.

## Security

- No new RLS policies needed. The existing team_select_own_company / team_insert_own_company /
  team_update_own_company policies on pgc_accounts already cover the new columns.
- No new grants needed — existing grants cover all columns.

## Important notes

1. This migration is safe to re-run (uses DO $$ ... IF NOT EXISTS ... END $$).
2. No data is lost. Existing rows get `incluir_no_dfc = true` by default (the column default).
3. The `conta_pai_id` foreign key uses ON DELETE SET NULL so deleting a parent doesn't break children.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pgc_accounts' AND column_name = 'descricao') THEN
    ALTER TABLE pgc_accounts ADD COLUMN descricao text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pgc_accounts' AND column_name = 'conta_pai_id') THEN
    ALTER TABLE pgc_accounts ADD COLUMN conta_pai_id uuid REFERENCES pgc_accounts(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pgc_accounts' AND column_name = 'incluir_no_dfc') THEN
    ALTER TABLE pgc_accounts ADD COLUMN incluir_no_dfc boolean NOT NULL DEFAULT true;
  END IF;
END $$;

-- Index for parent-account lookups
CREATE INDEX IF NOT EXISTS idx_pgc_accounts_conta_pai_id ON pgc_accounts(conta_pai_id);

-- Update existing Amortização accounts to not appear in DFC
UPDATE pgc_accounts SET incluir_no_dfc = false WHERE codigo_pgc IN ('18', '74');
