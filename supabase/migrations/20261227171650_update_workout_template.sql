-- Save an edited workout template in one step.
--
-- Replacing a template's exercises is a delete followed by an insert. As two
-- PostgREST requests, a failure between them left the template empty. A
-- function call is one transaction, so a failed save changes nothing.
--
-- SECURITY INVOKER: RLS on both template tables still enforces ownership. The
-- update of the parent row also locks it, so two saves of the same template
-- run one after the other.
--
--   p_patch      keys name, notes, is_archived; a missing key is left as it is
--   p_exercises  [{exercise_id, target_sets, notes}] in display order;
--                null leaves the exercises as they are, [] removes them all
--
--   GYM04  template missing -> 404 NotFound (also covers RLS-hidden)

create or replace function public.update_workout_template(
  p_template_id uuid,
  p_patch jsonb,
  p_exercises jsonb default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.workout_templates t
    set name = case when p_patch ? 'name' then p_patch->>'name' else t.name end,
        notes = case when p_patch ? 'notes' then p_patch->>'notes' else t.notes end,
        is_archived = case
          when p_patch ? 'is_archived' then (p_patch->>'is_archived')::boolean
          else t.is_archived
        end
    where t.id = p_template_id;
  if not found then
    raise exception 'workout template not found'
      using errcode = 'GYM04';
  end if;

  if p_exercises is not null then
    delete from public.workout_template_exercises
      where template_id = p_template_id;

    insert into public.workout_template_exercises
      (template_id, exercise_id, position, target_sets, notes)
    select p_template_id,
           e.item->>'exercise_id',
           e.position,
           (e.item->>'target_sets')::integer,
           e.item->>'notes'
      from jsonb_array_elements(p_exercises) with ordinality as e(item, position);
  end if;
end;
$$;

-- Postgres default-grants EXECUTE to PUBLIC; revoke before granting narrowly.
revoke all on function public.update_workout_template(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_workout_template(uuid, jsonb, jsonb) to authenticated;
