-- Video Workouts: a workout_sessions row marked by a Video Link, never with
-- sets. Additive: one nullable column, one row check, two invoker triggers.
-- See ADR-0008.

alter table public.workout_sessions
  add column video_url text,
  add constraint workout_sessions_video_workout_check
    check (
      video_url is null or (
            char_length(video_url) <= 2048
        and video_url ~* '^https?://[^/?#\s]+'
        and video_url !~ '\s'
        and name is not null and btrim(name) <> '' and char_length(name) <= 100
        and end_time is not null
        and end_time - start_time between interval '1 minute' and interval '10 hours'
      )
    );

-- Session kind is immutable: an ordinary session can never gain a link and a
-- Video Workout can never lose one. Changing one link to another is allowed.
-- security invoker (never definer) with an empty search_path.
create function public.enforce_workout_session_kind()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (old.video_url is null) is distinct from (new.video_url is null) then
    raise exception 'workout session kind cannot change' using errcode = 'GYM06';
  end if;
  return new;
end;
$$;

create trigger workout_sessions_enforce_kind
  before update on public.workout_sessions
  for each row execute function public.enforce_workout_session_kind();

-- No sets on a Video Workout. Runs as the invoker, so the parent lookup is
-- subject to RLS: another user's Video Workout is invisible here, the trigger
-- passes, and the set's RLS check rejects the insert as not-found instead of
-- leaking the session's existence and kind through a conflict error.
create function public.enforce_video_workout_has_no_sets()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.workout_sessions s
    where s.id = new.workout_id and s.video_url is not null
  ) then
    raise exception 'video workouts cannot have sets' using errcode = 'GYM05';
  end if;
  return new;
end;
$$;

create trigger workout_sets_enforce_no_video_sets
  before insert or update of workout_id on public.workout_sets
  for each row execute function public.enforce_video_workout_has_no_sets();
