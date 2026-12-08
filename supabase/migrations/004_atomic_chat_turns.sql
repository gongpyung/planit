begin;

create sequence public.chat_message_order_seq;
alter table public.chat_messages add column message_order bigint;

-- Preserve the order shown by the previous reader, including timestamp ties.
with ordered as (
  select id, row_number() over (order by thread_id, created_at, role desc, id) as position
  from public.chat_messages
)
update public.chat_messages m
set message_order = ordered.position
from ordered
where m.id = ordered.id;

select pg_catalog.setval(
  'public.chat_message_order_seq',
  coalesce((select max(message_order) from public.chat_messages), 0) + 1,
  false
);

alter sequence public.chat_message_order_seq owned by public.chat_messages.message_order;
alter table public.chat_messages
  alter column message_order set default nextval('public.chat_message_order_seq'),
  alter column message_order set not null;

grant usage on sequence public.chat_message_order_seq to service_role;

create index idx_chat_messages_thread_order
  on public.chat_messages(thread_id, message_order desc);

create function public.commit_chat_turn(
  p_trip_id text,
  p_thread_id text,
  p_title text,
  p_user_id text,
  p_user_content text,
  p_assistant jsonb
)
returns table (
  id text, trip_id text, title text, created_at timestamptz,
  updated_at timestamptz, message_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread public.chat_threads%rowtype;
  v_now timestamptz;
  v_assistant public.chat_messages%rowtype;
begin
  -- Lock the parent first to match a Trip deletion's cascade order.
  perform 1 from public.trips tr where tr.id = p_trip_id for key share;
  if not found then
    return;
  end if;

  if p_title is null then
    select t.* into v_thread
    from public.chat_threads t
    where t.trip_id = p_trip_id and t.id = p_thread_id
    for update;

    if not found then
      return;
    end if;
  end if;

  v_now := greatest(pg_catalog.clock_timestamp(), v_thread.updated_at);

  if p_title is not null then
    insert into public.chat_threads (id, trip_id, title, created_at, updated_at)
    values (p_thread_id, p_trip_id, p_title, v_now, v_now)
    returning * into v_thread;
  end if;

  insert into public.chat_messages (id, trip_id, thread_id, role, content, created_at)
  values (p_user_id, p_trip_id, p_thread_id, 'user', p_user_content, v_now);

  v_assistant := pg_catalog.jsonb_populate_record(null::public.chat_messages, p_assistant);
  insert into public.chat_messages (
    id, trip_id, thread_id, role, content, steps, sources, places,
    clarification, proposal, warnings, created_at
  ) values (
    v_assistant.id, p_trip_id, p_thread_id, 'assistant', v_assistant.content,
    v_assistant.steps, v_assistant.sources, v_assistant.places,
    v_assistant.clarification, v_assistant.proposal, v_assistant.warnings, v_now
  );

  update public.chat_threads t
  set updated_at = v_now
  where t.id = v_thread.id
  returning t.* into v_thread;

  return query
    select v_thread.id, v_thread.trip_id, v_thread.title, v_thread.created_at, v_thread.updated_at,
      (select count(*) from public.chat_messages m where m.thread_id = v_thread.id);
end;
$$;

create function public.update_chat_proposal_status(
  p_trip_id text, p_message_id text, p_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chat_messages m
  set proposal = pg_catalog.jsonb_set(m.proposal, '{status}', pg_catalog.to_jsonb(p_status))
  where m.trip_id = p_trip_id and m.id = p_message_id
    and pg_catalog.jsonb_typeof(m.proposal) = 'object';

  return found;
end;
$$;

revoke all on function public.commit_chat_turn(text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.commit_chat_turn(text, text, text, text, text, jsonb)
  to service_role;

revoke all on function public.update_chat_proposal_status(text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_chat_proposal_status(text, text, text)
  to service_role;

commit;
