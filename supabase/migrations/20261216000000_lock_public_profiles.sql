-- public_profiles (select id, name, avatar_url, house_affinity from users) was
-- made in the dashboard so chat can read other users' names (ChatRoom.jsx).
-- It is owned by postgres without security_invoker and is auto-updatable, so
-- a write through it is checked as postgres and skips users' RLS: with the
-- anon key anyone could rename, re-avatar or delete any users row.
-- Reads stay as they are; only the write grants go.
--
-- Safe to re-run.

revoke insert, update, delete, truncate on public.public_profiles from anon, authenticated;
