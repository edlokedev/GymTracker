-- Gymmie: fixes for the Supabase security advisor warnings seen on 2026-12-19.
-- handle_new_user() only needs to run as the on_auth_user_created trigger.
-- EXECUTE is checked when a trigger is created, not when it fires.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
alter function public.handle_new_user() set search_path = '';

-- Pin search_path on the functions the advisor flags. Bodies use only
-- qualified public.* tables or built-ins, so behaviour is unchanged.
alter function public.set_updated_at() set search_path = '';
alter function public.exercises_freeze_identity() set search_path = '';
alter function public.repoint_workout_exercise(uuid, text, text) set search_path = '';
