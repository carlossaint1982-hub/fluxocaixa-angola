/*
# Fix missing columns: user_id on team_members, is_active on company_members

## Problem
Edge functions insert/select `user_id` on `team_members` and update `is_active` on `company_members`,
but neither column exists in the live database. This causes:
"Could not find the 'user_id' column of 'team_members' in the schema cache"

## Changes
1. `team_members`: ADD COLUMN `user_id` (uuid, nullable) — links to the synthetic auth.users account
2. `company_members`: ADD COLUMN `is_active` (boolean, default true) — used by toggle/delete actions and AuthContext
3. `NOTIFY pgrst, 'reload schema'` — clears PostgREST schema cache so the error stops immediately

## Security
- No RLS policy changes
- No grants changes
- `user_id` on team_members is nullable (not all members may have a synthetic auth user)
*/

ALTER TABLE team_members
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE company_members
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Reload PostgREST schema cache so the new columns are recognized immediately
NOTIFY pgrst, 'reload schema';
