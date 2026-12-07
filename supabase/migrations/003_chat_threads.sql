create table if not exists chat_threads (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_threads_trip_updated
  on chat_threads(trip_id, updated_at desc, id desc);

alter table chat_threads enable row level security;

alter table chat_messages
  add column if not exists thread_id text;

with existing_trips as (
  select
    m.trip_id,
    min(m.created_at) as first_at,
    max(m.created_at) as last_at,
    coalesce(
      nullif(
        left(
          trim(
            regexp_replace(
              coalesce(
                (
                  select u.content
                  from chat_messages u
                  where u.trip_id = m.trip_id
                    and u.thread_id is null
                    and u.role = 'user'
                  order by u.created_at asc, u.id asc
                  limit 1
                ),
                ''
              ),
              '\s+',
              ' ',
              'g'
            )
          ),
          40
        ),
        ''
      ),
      '이전 대화'
    ) as initial_title
  from chat_messages m
  where m.thread_id is null
  group by m.trip_id
)
insert into chat_threads (id, trip_id, title, created_at, updated_at)
select
  'thr-migrated-' || trip_id,
  trip_id,
  initial_title,
  first_at,
  last_at
from existing_trips
on conflict (id) do nothing;

update chat_messages
set thread_id = 'thr-migrated-' || trip_id
where thread_id is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chat_messages_thread_id_fkey'
      and conrelid = 'public.chat_messages'::regclass
  ) then
    alter table chat_messages
      add constraint chat_messages_thread_id_fkey
      foreign key (thread_id) references chat_threads(id) on delete cascade;
  end if;
end
$$;

alter table chat_messages
  alter column thread_id set not null;

create index if not exists idx_chat_messages_thread
  on chat_messages(thread_id, created_at asc);
