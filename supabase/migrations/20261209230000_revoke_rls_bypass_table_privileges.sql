-- Remove non-application table privileges that bypass or expand RLS boundaries.
-- TRUNCATE is not filtered by row-level security and can erase an entire table.
-- REFERENCES, TRIGGER, and MAINTAIN are not needed by the browser client.
begin;

revoke truncate, references, trigger, maintain
on all tables in schema public
from anon, authenticated;

-- Prevent future tables created by the migration owner from receiving these grants.
alter default privileges for role postgres in schema public
revoke truncate, references, trigger, maintain on tables
from anon, authenticated;

-- The project postgres role cannot alter supabase_admin's default ACL.
-- Any future table created explicitly as supabase_admin must include an
-- equivalent REVOKE in its own migration before it is exposed through PostgREST.

commit;
