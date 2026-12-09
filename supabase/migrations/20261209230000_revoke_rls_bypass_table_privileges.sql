-- Remove non-application table privileges that bypass or expand RLS boundaries.
-- TRUNCATE is not filtered by row-level security and can erase an entire table.
-- REFERENCES, TRIGGER, and MAINTAIN are not needed by the browser client.
begin;

revoke truncate, references, trigger, maintain
on all tables in schema public
from anon, authenticated;

-- Keep the same protection for tables created later by either schema owner.
alter default privileges for role postgres in schema public
revoke truncate, references, trigger, maintain on tables
from anon, authenticated;

alter default privileges for role supabase_admin in schema public
revoke truncate, references, trigger, maintain on tables
from anon, authenticated;

commit;
