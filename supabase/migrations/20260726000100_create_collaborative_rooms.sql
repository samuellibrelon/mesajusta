create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_user_id uuid not null references auth.users(id) on delete cascade,
  establishment_name text,
  status text not null default 'open',
  total_cents integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint rooms_code_format check (
    code = upper(code) and code ~ '^[A-HJ-NP-Z2-9]{8}$'
  ),
  constraint rooms_status_valid check (status in ('open', 'locked', 'closed')),
  constraint rooms_total_valid check (
    total_cents >= 0 and total_cents <= 10000000
  ),
  constraint rooms_establishment_length check (
    establishment_name is null or
    char_length(btrim(establishment_name)) between 1 and 80
  ),
  constraint rooms_expiry_valid check (expires_at > created_at)
);

create table public.room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_key text not null,
  role text not null,
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint room_participants_room_id_id_unique unique (room_id, id),
  constraint room_participants_user_unique unique (room_id, user_id),
  constraint room_participants_name_length check (
    char_length(btrim(display_name)) between 1 and 30
    and display_name = btrim(display_name)
  ),
  constraint room_participants_avatar_valid check (
    avatar_key in ('green', 'orange', 'pink', 'blue', 'purple', 'yellow', 'teal', 'red')
  ),
  constraint room_participants_role_valid check (role in ('host', 'guest'))
);

create unique index room_participants_active_name_unique
  on public.room_participants (room_id, lower(display_name))
  where removed_at is null;
create index room_participants_active_user_idx
  on public.room_participants (user_id, room_id)
  where removed_at is null;

create table public.bill_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  split_mode text not null,
  quantity integer not null,
  unit_price_cents integer,
  total_cents integer not null,
  position integer not null,
  created_at timestamptz not null default now(),
  constraint bill_items_room_id_id_unique unique (room_id, id),
  constraint bill_items_name_length check (
    char_length(btrim(name)) between 1 and 80 and name = btrim(name)
  ),
  constraint bill_items_split_mode_valid check (split_mode in ('unit', 'shared')),
  constraint bill_items_quantity_valid check (quantity between 1 and 99),
  constraint bill_items_position_valid check (position between 0 and 49),
  constraint bill_items_total_valid check (
    total_cents > 0 and total_cents <= 10000000
  ),
  constraint bill_items_mode_values_valid check (
    (
      split_mode = 'unit'
      and unit_price_cents is not null
      and unit_price_cents > 0
      and total_cents = quantity * unit_price_cents
    )
    or
    (
      split_mode = 'shared'
      and quantity = 1
      and (unit_price_cents is null or unit_price_cents = total_cents)
    )
  ),
  constraint bill_items_room_position_unique unique (room_id, position)
);

create index bill_items_room_idx on public.bill_items (room_id, position);

create table public.item_allocations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  item_id uuid not null,
  participant_id uuid not null,
  quantity integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_allocations_item_participant_unique unique (item_id, participant_id),
  constraint item_allocations_quantity_valid check (quantity >= 0),
  constraint item_allocations_item_room_fk
    foreign key (room_id, item_id)
    references public.bill_items(room_id, id)
    on delete cascade,
  constraint item_allocations_participant_room_fk
    foreign key (room_id, participant_id)
    references public.room_participants(room_id, id)
    on delete cascade
);

create index item_allocations_room_idx on public.item_allocations (room_id);
create index item_allocations_participant_idx
  on public.item_allocations (participant_id, item_id);

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger rooms_touch_updated_at
before update on public.rooms
for each row execute function private.touch_updated_at();

create trigger item_allocations_touch_updated_at
before update on public.item_allocations
for each row execute function private.touch_updated_at();

create or replace function private.is_active_room_participant(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_participants rp
    where rp.room_id = target_room_id
      and rp.user_id = (select auth.uid())
      and rp.removed_at is null
  );
$$;

create or replace function private.is_room_host(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rooms r
    where r.id = target_room_id
      and r.host_user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_active_room_participant(uuid) from public, anon;
revoke all on function private.is_room_host(uuid) from public, anon;
grant execute on function private.is_active_room_participant(uuid) to authenticated;
grant execute on function private.is_room_host(uuid) to authenticated;

alter table public.rooms enable row level security;
alter table public.room_participants enable row level security;
alter table public.bill_items enable row level security;
alter table public.item_allocations enable row level security;

create policy rooms_select_active_participants
on public.rooms for select to authenticated
using ((select private.is_active_room_participant(id)));

create policy room_participants_select_same_room
on public.room_participants for select to authenticated
using ((select private.is_active_room_participant(room_id)));

create policy bill_items_select_same_room
on public.bill_items for select to authenticated
using ((select private.is_active_room_participant(room_id)));

create policy item_allocations_select_same_room
on public.item_allocations for select to authenticated
using ((select private.is_active_room_participant(room_id)));

revoke all on public.rooms from anon, authenticated;
revoke all on public.room_participants from anon, authenticated;
revoke all on public.bill_items from anon, authenticated;
revoke all on public.item_allocations from anon, authenticated;

grant select on public.rooms to authenticated;
grant select on public.room_participants to authenticated;
grant select on public.bill_items to authenticated;
grant select on public.item_allocations to authenticated;

create or replace function private.generate_room_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random_bytes bytea := extensions.gen_random_bytes(8);
  generated text := '';
  index_value integer;
begin
  for index_value in 0..7 loop
    generated := generated ||
      substr(alphabet, (get_byte(random_bytes, index_value) % char_length(alphabet)) + 1, 1);
  end loop;
  return generated;
end;
$$;

revoke all on function private.generate_room_code() from public, anon, authenticated;

create or replace function public.create_room_with_items(
  host_display_name text,
  establishment_name text,
  items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  normalized_name text := regexp_replace(btrim(host_display_name), '\s+', ' ', 'g');
  normalized_establishment text :=
    nullif(regexp_replace(btrim(coalesce(establishment_name, '')), '\s+', ' ', 'g'), '');
  room_id_value uuid := gen_random_uuid();
  participant_id_value uuid := gen_random_uuid();
  code_value text;
  item_entry record;
  item_mode text;
  item_name text;
  item_quantity integer;
  item_unit_price integer;
  item_total integer;
  bill_total bigint := 0;
  inserted boolean := false;
  attempt integer := 0;
begin
  if current_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if char_length(normalized_name) not between 1 and 30 then
    raise exception using message = 'INVALID_DISPLAY_NAME';
  end if;
  if normalized_establishment is not null
    and char_length(normalized_establishment) > 80 then
    raise exception using message = 'INVALID_ESTABLISHMENT';
  end if;
  if jsonb_typeof(items) <> 'array'
    or jsonb_array_length(items) not between 1 and 50 then
    raise exception using message = 'INVALID_ITEMS';
  end if;

  for item_entry in
    select value, ordinality
    from jsonb_array_elements(items) with ordinality
  loop
    item_name := regexp_replace(btrim(coalesce(item_entry.value->>'name', '')), '\s+', ' ', 'g');
    item_mode := item_entry.value->>'split_mode';
    if coalesce(item_entry.value->>'quantity', '') !~ '^\d+$'
      or coalesce(item_entry.value->>'total_cents', '') !~ '^\d+$' then
      raise exception using message = 'INVALID_ITEM_VALUES';
    end if;
    item_quantity := (item_entry.value->>'quantity')::integer;
    item_total := (item_entry.value->>'total_cents')::integer;
    item_unit_price := case
      when item_entry.value->>'unit_price_cents' is null then null
      when item_entry.value->>'unit_price_cents' ~ '^\d+$'
        then (item_entry.value->>'unit_price_cents')::integer
      else -1
    end;

    if char_length(item_name) not between 1 and 80
      or item_mode not in ('unit', 'shared')
      or item_quantity not between 1 and 99
      or item_total not between 1 and 10000000 then
      raise exception using message = 'INVALID_ITEM_VALUES';
    end if;
    if item_mode = 'unit'
      and (item_unit_price is null or item_unit_price <= 0
        or item_total <> item_quantity * item_unit_price) then
      raise exception using message = 'INVALID_UNIT_ITEM';
    end if;
    if item_mode = 'shared'
      and (item_quantity <> 1
        or (item_unit_price is not null and item_unit_price <> item_total)) then
      raise exception using message = 'INVALID_SHARED_ITEM';
    end if;
    bill_total := bill_total + item_total;
    if bill_total > 10000000 then
      raise exception using message = 'ROOM_TOTAL_TOO_HIGH';
    end if;
  end loop;

  while not inserted and attempt < 10 loop
    attempt := attempt + 1;
    code_value := private.generate_room_code();
    insert into public.rooms (
      id, code, host_user_id, establishment_name, status, total_cents
    )
    values (
      room_id_value, code_value, current_user_id, normalized_establishment, 'open', bill_total::integer
    )
    on conflict (code) do nothing;
    inserted := found;
  end loop;
  if not inserted then
    raise exception using message = 'ROOM_CODE_GENERATION_FAILED';
  end if;

  insert into public.room_participants (
    id, room_id, user_id, display_name, avatar_key, role
  )
  values (
    participant_id_value, room_id_value, current_user_id, normalized_name, 'green', 'host'
  );

  for item_entry in
    select value, ordinality
    from jsonb_array_elements(items) with ordinality
  loop
    item_name := regexp_replace(btrim(item_entry.value->>'name'), '\s+', ' ', 'g');
    item_mode := item_entry.value->>'split_mode';
    item_quantity := (item_entry.value->>'quantity')::integer;
    item_total := (item_entry.value->>'total_cents')::integer;
    item_unit_price := case
      when item_entry.value->>'unit_price_cents' is null then null
      else (item_entry.value->>'unit_price_cents')::integer
    end;
    insert into public.bill_items (
      room_id, name, split_mode, quantity, unit_price_cents,
      total_cents, position
    )
    values (
      room_id_value, item_name, item_mode, item_quantity, item_unit_price,
      item_total, item_entry.ordinality - 1
    );
  end loop;

  return jsonb_build_object(
    'room_id', room_id_value,
    'code', code_value,
    'participant_id', participant_id_value
  );
end;
$$;

create or replace function public.join_room(
  room_code text,
  display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  normalized_code text := regexp_replace(upper(room_code), '[[:space:]-]+', '', 'g');
  normalized_name text := regexp_replace(btrim(display_name), '\s+', ' ', 'g');
  room_row public.rooms%rowtype;
  participant_row public.room_participants%rowtype;
  active_count integer;
  avatar_values constant text[] :=
    array['green', 'orange', 'pink', 'blue', 'purple', 'yellow', 'teal', 'red'];
begin
  if current_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if normalized_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    raise exception using message = 'ROOM_NOT_FOUND';
  end if;
  if char_length(normalized_name) not between 1 and 30 then
    raise exception using message = 'INVALID_DISPLAY_NAME';
  end if;

  select * into room_row
  from public.rooms r
  where r.code = normalized_code
  for update;
  if not found then raise exception using message = 'ROOM_NOT_FOUND'; end if;
  if room_row.expires_at <= now() then raise exception using message = 'ROOM_EXPIRED'; end if;
  if room_row.status = 'closed' then raise exception using message = 'ROOM_CLOSED'; end if;
  if room_row.status = 'locked' then raise exception using message = 'ROOM_LOCKED'; end if;

  select * into participant_row
  from public.room_participants rp
  where rp.room_id = room_row.id and rp.user_id = current_user_id;
  if found then
    if participant_row.removed_at is not null then
      raise exception using message = 'NOT_PARTICIPANT';
    end if;
    return jsonb_build_object(
      'room_id', room_row.id,
      'code', room_row.code,
      'participant_id', participant_row.id
    );
  end if;

  if exists (
    select 1 from public.room_participants rp
    where rp.room_id = room_row.id
      and rp.removed_at is null
      and lower(rp.display_name) = lower(normalized_name)
  ) then
    raise exception using message = 'NAME_TAKEN';
  end if;

  select count(*) into active_count
  from public.room_participants rp
  where rp.room_id = room_row.id and rp.removed_at is null;
  if active_count >= 8 then raise exception using message = 'ROOM_FULL'; end if;

  insert into public.room_participants (
    room_id, user_id, display_name, avatar_key, role
  )
  values (
    room_row.id, current_user_id, normalized_name,
    avatar_values[(active_count % 8) + 1], 'guest'
  )
  returning * into participant_row;

  return jsonb_build_object(
    'room_id', room_row.id,
    'code', room_row.code,
    'participant_id', participant_row.id
  );
end;
$$;

create or replace function public.set_my_unit_allocation(
  item_id uuid,
  desired_quantity integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  item_row public.bill_items%rowtype;
  room_row public.rooms%rowtype;
  participant_row public.room_participants%rowtype;
  other_quantity integer;
begin
  if current_user_id is null then raise exception using message = 'AUTH_REQUIRED'; end if;
  if desired_quantity < 0 then raise exception using message = 'INVALID_QUANTITY'; end if;

  select * into item_row from public.bill_items bi where bi.id = item_id for update;
  if not found or item_row.split_mode <> 'unit' then
    raise exception using message = 'INVALID_UNIT_ITEM';
  end if;
  select * into room_row from public.rooms r where r.id = item_row.room_id;
  if room_row.expires_at <= now() then raise exception using message = 'ROOM_EXPIRED'; end if;
  if room_row.status = 'locked' then raise exception using message = 'ROOM_LOCKED'; end if;
  if room_row.status = 'closed' then raise exception using message = 'ROOM_CLOSED'; end if;

  select * into participant_row
  from public.room_participants rp
  where rp.room_id = item_row.room_id
    and rp.user_id = current_user_id
    and rp.removed_at is null;
  if not found then raise exception using message = 'NOT_PARTICIPANT'; end if;

  select coalesce(sum(ia.quantity), 0)::integer into other_quantity
  from public.item_allocations ia
  where ia.item_id = item_row.id
    and ia.participant_id <> participant_row.id;
  if other_quantity + desired_quantity > item_row.quantity then
    raise exception using message = 'QUANTITY_CONFLICT';
  end if;

  insert into public.item_allocations (
    room_id, item_id, participant_id, quantity
  )
  values (
    item_row.room_id, item_row.id, participant_row.id, desired_quantity
  )
  on conflict (item_id, participant_id)
  do update set quantity = excluded.quantity, updated_at = now();
end;
$$;

create or replace function public.set_my_shared_selection(
  item_id uuid,
  selected boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  item_row public.bill_items%rowtype;
  room_row public.rooms%rowtype;
  participant_row public.room_participants%rowtype;
begin
  if current_user_id is null then raise exception using message = 'AUTH_REQUIRED'; end if;
  select * into item_row from public.bill_items bi where bi.id = item_id for update;
  if not found or item_row.split_mode <> 'shared' then
    raise exception using message = 'INVALID_SHARED_ITEM';
  end if;
  select * into room_row from public.rooms r where r.id = item_row.room_id;
  if room_row.expires_at <= now() then raise exception using message = 'ROOM_EXPIRED'; end if;
  if room_row.status = 'locked' then raise exception using message = 'ROOM_LOCKED'; end if;
  if room_row.status = 'closed' then raise exception using message = 'ROOM_CLOSED'; end if;

  select * into participant_row
  from public.room_participants rp
  where rp.room_id = item_row.room_id
    and rp.user_id = current_user_id
    and rp.removed_at is null;
  if not found then raise exception using message = 'NOT_PARTICIPANT'; end if;

  insert into public.item_allocations (
    room_id, item_id, participant_id, quantity
  )
  values (
    item_row.room_id, item_row.id, participant_row.id, case when selected then 1 else 0 end
  )
  on conflict (item_id, participant_id)
  do update set quantity = excluded.quantity, updated_at = now();
end;
$$;

create or replace function public.remove_room_participant(
  participant_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  participant_row public.room_participants%rowtype;
  room_row public.rooms%rowtype;
begin
  if current_user_id is null then raise exception using message = 'AUTH_REQUIRED'; end if;
  select * into participant_row
  from public.room_participants rp
  where rp.id = participant_id
  for update;
  if not found or participant_row.removed_at is not null then
    raise exception using message = 'NOT_PARTICIPANT';
  end if;
  select * into room_row
  from public.rooms r where r.id = participant_row.room_id for update;
  if room_row.host_user_id <> current_user_id then
    raise exception using message = 'NOT_HOST';
  end if;
  if participant_row.role = 'host' then
    raise exception using message = 'CANNOT_REMOVE_HOST';
  end if;
  if room_row.status = 'closed' then raise exception using message = 'ROOM_CLOSED'; end if;
  if room_row.expires_at <= now() then raise exception using message = 'ROOM_EXPIRED'; end if;

  update public.room_participants rp
  set removed_at = now()
  where rp.id = participant_row.id;
  update public.item_allocations ia
  set quantity = 0, updated_at = now()
  where ia.participant_id = participant_row.id and ia.quantity <> 0;
end;
$$;

create or replace function public.set_room_status(
  target_room_id uuid,
  new_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  room_row public.rooms%rowtype;
  distributed_cents bigint;
begin
  if current_user_id is null then raise exception using message = 'AUTH_REQUIRED'; end if;
  if new_status not in ('open', 'locked', 'closed') then
    raise exception using message = 'INVALID_TRANSITION';
  end if;

  select * into room_row
  from public.rooms r
  where r.id = target_room_id
  for update;
  if not found or room_row.host_user_id <> current_user_id then
    raise exception using message = 'NOT_HOST';
  end if;
  if room_row.status = 'closed' then raise exception using message = 'ROOM_CLOSED'; end if;
  if room_row.expires_at <= now() then raise exception using message = 'ROOM_EXPIRED'; end if;
  if not (
    (room_row.status = 'open' and new_status = 'locked')
    or (room_row.status = 'locked' and new_status = 'open')
    or (room_row.status = 'locked' and new_status = 'closed')
  ) then
    raise exception using message = 'INVALID_TRANSITION';
  end if;

  if new_status in ('locked', 'closed') then
    select coalesce(sum(item_distribution.amount), 0)
    into distributed_cents
    from (
      select case
        when bi.split_mode = 'unit'
          then coalesce(sum(ia.quantity), 0) * bi.unit_price_cents
        when coalesce(max(ia.quantity), 0) > 0
          then bi.total_cents
        else 0
      end as amount
      from public.bill_items bi
      left join public.item_allocations ia
        on ia.item_id = bi.id and ia.quantity > 0
      where bi.room_id = room_row.id
      group by bi.id
    ) item_distribution;
    if distributed_cents <> room_row.total_cents then
      raise exception using message = 'ROOM_INCOMPLETE';
    end if;
  end if;

  update public.rooms r
  set status = new_status, updated_at = now()
  where r.id = room_row.id;
end;
$$;

revoke all on function public.create_room_with_items(text, text, jsonb) from public, anon;
revoke all on function public.join_room(text, text) from public, anon;
revoke all on function public.set_my_unit_allocation(uuid, integer) from public, anon;
revoke all on function public.set_my_shared_selection(uuid, boolean) from public, anon;
revoke all on function public.remove_room_participant(uuid) from public, anon;
revoke all on function public.set_room_status(uuid, text) from public, anon;

grant execute on function public.create_room_with_items(text, text, jsonb) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.set_my_unit_allocation(uuid, integer) to authenticated;
grant execute on function public.set_my_shared_selection(uuid, boolean) to authenticated;
grant execute on function public.remove_room_participant(uuid) to authenticated;
grant execute on function public.set_room_status(uuid, text) to authenticated;

alter table public.rooms replica identity full;
alter table public.room_participants replica identity full;
alter table public.bill_items replica identity full;
alter table public.item_allocations replica identity full;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'rooms', 'room_participants', 'bill_items', 'item_allocations'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;
