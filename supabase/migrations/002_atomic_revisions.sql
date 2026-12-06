create or replace function public.commit_trip_mutation(
  p_id text,
  p_expected_version integer,
  p_title text,
  p_destination text,
  p_theme text,
  p_data jsonb,
  p_updated_at timestamptz,
  p_revision_label text,
  p_revision_snapshot jsonb,
  p_max_revisions integer default 20
)
returns setof public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.trips%rowtype;
  v_keep integer := greatest(coalesce(p_max_revisions, 20), 1);
begin
  update public.trips
  set
    title = p_title,
    destination = p_destination,
    theme = p_theme,
    data = p_data,
    version = p_expected_version + 1,
    updated_at = p_updated_at
  where id = p_id
    and version = p_expected_version
  returning * into v_updated;

  if not found then
    return;
  end if;

  insert into public.trip_revisions (trip_id, version, label, snapshot)
  values (p_id, p_expected_version, p_revision_label, p_revision_snapshot);

  delete from public.trip_revisions
  where trip_id = p_id
    and id not in (
      select id
      from public.trip_revisions
      where trip_id = p_id
      order by id desc
      limit v_keep
    );

  return next v_updated;
end;
$$;

create or replace function public.undo_trip_revision(
  p_id text,
  p_expected_version integer,
  p_now timestamptz
)
returns table(status text, trip jsonb, label text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.trips%rowtype;
  v_rev public.trip_revisions%rowtype;
  v_updated public.trips%rowtype;
  v_data jsonb;
begin
  select *
  into v_current
  from public.trips
  where id = p_id
  for update;

  if not found then
    return query select 'trip_not_found'::text, null::jsonb, null::text;
    return;
  end if;

  if v_current.version <> p_expected_version then
    return query select 'conflict'::text, null::jsonb, null::text;
    return;
  end if;

  select *
  into v_rev
  from public.trip_revisions
  where trip_id = p_id
  order by id desc
  limit 1
  for update;

  if not found then
    return query select 'no_revision'::text, null::jsonb, null::text;
    return;
  end if;

  v_data := v_rev.snapshot - 'title' - 'destination' - 'theme';

  update public.trips
  set
    title = coalesce(nullif(v_rev.snapshot->>'title', ''), v_current.title),
    destination = coalesce(v_rev.snapshot->>'destination', v_current.destination),
    theme = coalesce(nullif(v_rev.snapshot->>'theme', ''), v_current.theme),
    data = v_data,
    version = v_current.version + 1,
    updated_at = p_now
  where id = p_id
    and version = v_current.version
  returning * into v_updated;

  delete from public.trip_revisions
  where id = v_rev.id;

  return query select 'ok'::text, to_jsonb(v_updated), v_rev.label;
end;
$$;

revoke all on function public.commit_trip_mutation(
  text, integer, text, text, text, jsonb, timestamptz, text, jsonb, integer
) from public, anon, authenticated;

grant execute on function public.commit_trip_mutation(
  text, integer, text, text, text, jsonb, timestamptz, text, jsonb, integer
) to service_role;

revoke all on function public.undo_trip_revision(
  text, integer, timestamptz
) from public, anon, authenticated;

grant execute on function public.undo_trip_revision(
  text, integer, timestamptz
) to service_role;
