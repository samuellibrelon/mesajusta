-- Recreate allocation RPCs with parameter names that cannot conflict with
-- item_allocations columns. The argument types (and therefore the PostgreSQL
-- signatures) remain unchanged.

drop function if exists public.set_my_shared_selection(uuid, boolean);
drop function if exists public.set_my_unit_allocation(uuid, integer);

create function public.set_my_shared_selection(
  p_item_id uuid,
  p_selected boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid := (select auth.uid());
  v_item_id uuid;
  v_room_id uuid;
  v_split_mode text;
  v_room_status text;
  v_room_expires_at timestamptz;
  v_participant_id uuid;
begin
  if v_current_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if p_selected is null then
    raise exception using message = 'INVALID_SELECTION';
  end if;

  select
    bi.id,
    bi.room_id,
    bi.split_mode
  into
    v_item_id,
    v_room_id,
    v_split_mode
  from public.bill_items as bi
  where bi.id = p_item_id
  for update;

  if v_item_id is null or v_split_mode <> 'shared' then
    raise exception using message = 'INVALID_SHARED_ITEM';
  end if;

  select
    r.status,
    r.expires_at
  into
    v_room_status,
    v_room_expires_at
  from public.rooms as r
  where r.id = v_room_id
  for update;

  if v_room_expires_at <= pg_catalog.now() then
    raise exception using message = 'ROOM_EXPIRED';
  end if;
  if v_room_status = 'locked' then
    raise exception using message = 'ROOM_LOCKED';
  end if;
  if v_room_status = 'closed' then
    raise exception using message = 'ROOM_CLOSED';
  end if;
  if v_room_status <> 'open' then
    raise exception using message = 'ROOM_LOCKED';
  end if;

  select rp.id
  into v_participant_id
  from public.room_participants as rp
  where rp.room_id = v_room_id
    and rp.user_id = v_current_user_id
    and rp.removed_at is null;

  if v_participant_id is null then
    raise exception using message = 'NOT_PARTICIPANT';
  end if;

  if p_selected then
    insert into public.item_allocations as allocation (
      room_id,
      item_id,
      participant_id,
      quantity
    )
    values (
      v_room_id,
      v_item_id,
      v_participant_id,
      1
    )
    on conflict on constraint item_allocations_item_participant_unique
    do update
      set quantity = excluded.quantity,
          updated_at = pg_catalog.now();
  else
    delete from public.item_allocations as ia
    where ia.item_id = v_item_id
      and ia.participant_id = v_participant_id;
  end if;
end;
$$;

create function public.set_my_unit_allocation(
  p_item_id uuid,
  p_desired_quantity integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid := (select auth.uid());
  v_item_id uuid;
  v_room_id uuid;
  v_split_mode text;
  v_item_quantity integer;
  v_room_status text;
  v_room_expires_at timestamptz;
  v_participant_id uuid;
  v_other_quantity integer;
begin
  if v_current_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if p_desired_quantity is null or p_desired_quantity < 0 then
    raise exception using message = 'INVALID_QUANTITY';
  end if;

  select
    bi.id,
    bi.room_id,
    bi.split_mode,
    bi.quantity
  into
    v_item_id,
    v_room_id,
    v_split_mode,
    v_item_quantity
  from public.bill_items as bi
  where bi.id = p_item_id
  for update;

  if v_item_id is null or v_split_mode <> 'unit' then
    raise exception using message = 'INVALID_UNIT_ITEM';
  end if;

  select
    r.status,
    r.expires_at
  into
    v_room_status,
    v_room_expires_at
  from public.rooms as r
  where r.id = v_room_id
  for update;

  if v_room_expires_at <= pg_catalog.now() then
    raise exception using message = 'ROOM_EXPIRED';
  end if;
  if v_room_status = 'locked' then
    raise exception using message = 'ROOM_LOCKED';
  end if;
  if v_room_status = 'closed' then
    raise exception using message = 'ROOM_CLOSED';
  end if;
  if v_room_status <> 'open' then
    raise exception using message = 'ROOM_LOCKED';
  end if;

  select rp.id
  into v_participant_id
  from public.room_participants as rp
  where rp.room_id = v_room_id
    and rp.user_id = v_current_user_id
    and rp.removed_at is null;

  if v_participant_id is null then
    raise exception using message = 'NOT_PARTICIPANT';
  end if;

  select coalesce(sum(ia.quantity), 0)::integer
  into v_other_quantity
  from public.item_allocations as ia
  where ia.item_id = v_item_id
    and ia.participant_id <> v_participant_id;

  if v_other_quantity + p_desired_quantity > v_item_quantity then
    raise exception using message = 'QUANTITY_CONFLICT';
  end if;

  if p_desired_quantity = 0 then
    delete from public.item_allocations as ia
    where ia.item_id = v_item_id
      and ia.participant_id = v_participant_id;
  else
    insert into public.item_allocations as allocation (
      room_id,
      item_id,
      participant_id,
      quantity
    )
    values (
      v_room_id,
      v_item_id,
      v_participant_id,
      p_desired_quantity
    )
    on conflict on constraint item_allocations_item_participant_unique
    do update
      set quantity = excluded.quantity,
          updated_at = pg_catalog.now();
  end if;
end;
$$;

revoke execute on function public.set_my_shared_selection(uuid, boolean)
  from public;
revoke execute on function public.set_my_shared_selection(uuid, boolean)
  from anon;
grant execute on function public.set_my_shared_selection(uuid, boolean)
  to authenticated;

revoke execute on function public.set_my_unit_allocation(uuid, integer)
  from public;
revoke execute on function public.set_my_unit_allocation(uuid, integer)
  from anon;
grant execute on function public.set_my_unit_allocation(uuid, integer)
  to authenticated;

notify pgrst, 'reload schema';
