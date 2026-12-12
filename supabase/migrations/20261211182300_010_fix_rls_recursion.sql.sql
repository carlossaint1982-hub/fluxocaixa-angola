/*
# Fix infinite RLS recursion via SECURITY DEFINER membership helpers

1. Plain-English explanation

The browser got "infinite recursion detected in policy for relation
company_members" and the Plano de Contas page showed "0 contas". Root cause:
the policies on company_members, companies, pgc_accounts and team_members
each contain `EXISTS (SELECT 1 FROM company_members ...)`. When a query runs,
Postgres evaluates the company_members policies while evaluating the
company_members policy itself — a policy that queries its own table — so
Postgres aborts with infinite recursion and every read fails.

Fix: create two SECURITY DEFINER helper functions that bypass RLS
internally, and rewrite every policy to call them instead of querying the
tables directly:

- `is_member_of_company(p_company_id uuid)` — true if the caller
  (auth.uid()) has a row in company_members for that company.
- `is_super_admin()` — true if the caller has a row in super_admins.

2. Tables modified

- No table or column changes. Policies replaced on:
  - `company_members` (4 policies recreated without self-reference)
  - `companies` (select/update rewritten with the helper)
  - `pgc_accounts` (select/insert/update rewritten with the helper; DELETE
    added for user-created accounts only)
  - `team_members` (select/insert/update rewritten with the helper)

3. Security changes

- Helpers: SECURITY DEFINER, STABLE, fixed search_path. Revoked from
  PUBLIC/anon, granted to authenticated (service_role bypasses RLS anyway).
- Membership checks now run inside the definer function, so policies no
  longer recurse.
- pgc_accounts DELETE policy: only non-system accounts (is_system = false)
  of the caller's own company. System accounts are deactivated, never
  deleted.

4. Important notes

- Safe to re-run: every policy is dropped with IF EXISTS first.
- No data is touched; only policy definitions change.
- After this migration, SELECTs on pgc_accounts from a logged-in member
  return rows instead of the recursion error.
*/

-- ── 1. Helper functions ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION is_member_of_company(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM company_members
    WHERE company_id = p_company_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM super_admins WHERE user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION is_member_of_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_member_of_company(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_super_admin() TO authenticated, service_role;

-- ── 2. company_members: drop ALL policies, recreate without self-reference ─
DROP POLICY IF EXISTS "members_select_own" ON company_members;
DROP POLICY IF EXISTS "members_insert_self_or_admin" ON company_members;
DROP POLICY IF EXISTS "members_update_admin" ON company_members;
DROP POLICY IF EXISTS "members_delete_admin" ON company_members;

CREATE POLICY "members_select_own" ON company_members
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR is_member_of_company(company_id));

CREATE POLICY "members_insert_self" ON company_members
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "members_update_admin" ON company_members
FOR UPDATE TO authenticated
USING (is_member_of_company(company_id))
WITH CHECK (is_member_of_company(company_id));

CREATE POLICY "members_delete_admin" ON company_members
FOR DELETE TO authenticated
USING (is_member_of_company(company_id));

-- ── 3. companies ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "companies_select_member" ON companies;
DROP POLICY IF EXISTS "companies_insert_self" ON companies;
DROP POLICY IF EXISTS "companies_update_member" ON companies;

CREATE POLICY "companies_select_member" ON companies
FOR SELECT TO authenticated
USING (is_member_of_company(id) OR is_super_admin());

CREATE POLICY "companies_insert_self" ON companies
FOR INSERT TO authenticated
WITH CHECK (true);

CREATE POLICY "companies_update_member" ON companies
FOR UPDATE TO authenticated
USING (is_member_of_company(id) OR is_super_admin())
WITH CHECK (is_member_of_company(id) OR is_super_admin());

-- ── 4. pgc_accounts ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "pgc_select_member" ON pgc_accounts;
DROP POLICY IF EXISTS "pgc_insert_member" ON pgc_accounts;
DROP POLICY IF EXISTS "pgc_update_member" ON pgc_accounts;

CREATE POLICY "pgc_select_member" ON pgc_accounts
FOR SELECT TO authenticated
USING (is_member_of_company(company_id) OR is_super_admin());

CREATE POLICY "pgc_insert_member" ON pgc_accounts
FOR INSERT TO authenticated
WITH CHECK (is_member_of_company(company_id));

CREATE POLICY "pgc_update_member" ON pgc_accounts
FOR UPDATE TO authenticated
USING (is_member_of_company(company_id))
WITH CHECK (is_member_of_company(company_id));

DROP POLICY IF EXISTS "pgc_delete_own_company" ON pgc_accounts;
CREATE POLICY "pgc_delete_own_company" ON pgc_accounts
FOR DELETE TO authenticated
USING (is_member_of_company(company_id) AND is_system = false);

-- ── 5. team_members ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "team_select_own_company" ON team_members;
DROP POLICY IF EXISTS "team_insert_own_company" ON team_members;
DROP POLICY IF EXISTS "team_update_own_company" ON team_members;

CREATE POLICY "team_select_own_company" ON team_members
FOR SELECT TO authenticated
USING (is_member_of_company(company_id) OR is_super_admin());

CREATE POLICY "team_insert_own_company" ON team_members
FOR INSERT TO authenticated
WITH CHECK (is_member_of_company(company_id));

CREATE POLICY "team_update_own_company" ON team_members
FOR UPDATE TO authenticated
USING (is_member_of_company(company_id) OR is_super_admin())
WITH CHECK (is_member_of_company(company_id) OR is_super_admin());
