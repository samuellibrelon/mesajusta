create table public.ocr_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'reserved',
  mode text not null,
  provider text,
  model text,
  image_bytes integer,
  duration_ms integer,
  detected_items integer,
  error_code text,
  constraint ocr_attempts_user_request_unique unique (user_id, request_id),
  constraint ocr_attempts_status_valid
    check (status in ('reserved', 'succeeded', 'failed')),
  constraint ocr_attempts_mode_valid
    check (mode in ('standard', 'advanced')),
  constraint ocr_attempts_image_bytes_valid
    check (image_bytes is null or image_bytes between 0 and 3670016),
  constraint ocr_attempts_duration_valid
    check (duration_ms is null or duration_ms between 0 and 120000),
  constraint ocr_attempts_detected_items_valid
    check (detected_items is null or detected_items between 0 and 50),
  constraint ocr_attempts_provider_length
    check (provider is null or char_length(provider) between 1 and 40),
  constraint ocr_attempts_model_length
    check (model is null or char_length(model) between 1 and 80),
  constraint ocr_attempts_error_length
    check (error_code is null or char_length(error_code) between 1 and 80)
);

create index ocr_attempts_user_created_idx
  on public.ocr_attempts (user_id, created_at desc);

alter table public.ocr_attempts enable row level security;
revoke all on public.ocr_attempts from public, anon, authenticated;

create or replace function public.reserve_ocr_attempt(
  p_request_id uuid,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_existing public.ocr_attempts%rowtype;
  v_hour_count integer;
  v_day_count integer;
  v_attempt_id uuid;
begin
  if v_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if p_request_id is null then
    raise exception using message = 'INVALID_REQUEST_ID';
  end if;
  if p_mode not in ('standard', 'advanced') then
    raise exception using message = 'INVALID_MODE';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  select oa.*
  into v_existing
  from public.ocr_attempts as oa
  where oa.user_id = v_user_id
    and oa.request_id = p_request_id;

  if v_existing.id is not null then
    return jsonb_build_object(
      'attempt_id', v_existing.id,
      'remaining_hour', 0,
      'remaining_day', 0,
      'is_new', false,
      'status', v_existing.status
    );
  end if;

  select count(*)::integer
  into v_hour_count
  from public.ocr_attempts as oa
  where oa.user_id = v_user_id
    and oa.created_at >= pg_catalog.now() - interval '1 hour';

  select count(*)::integer
  into v_day_count
  from public.ocr_attempts as oa
  where oa.user_id = v_user_id
    and oa.created_at >= pg_catalog.now() - interval '24 hours';

  if v_hour_count >= 5 or v_day_count >= 20 then
    raise exception using message = 'OCR_RATE_LIMITED';
  end if;

  insert into public.ocr_attempts as oa (
    user_id,
    request_id,
    status,
    mode
  )
  values (
    v_user_id,
    p_request_id,
    'reserved',
    p_mode
  )
  returning oa.id into v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'remaining_hour', greatest(0, 5 - v_hour_count - 1),
    'remaining_day', greatest(0, 20 - v_day_count - 1),
    'is_new', true,
    'status', 'reserved'
  );
end;
$$;

create or replace function public.finish_ocr_attempt(
  p_attempt_id uuid,
  p_status text,
  p_provider text,
  p_model text,
  p_image_bytes integer,
  p_duration_ms integer,
  p_detected_items integer,
  p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception using message = 'AUTH_REQUIRED';
  end if;
  if p_status not in ('succeeded', 'failed') then
    raise exception using message = 'INVALID_ATTEMPT_STATUS';
  end if;
  if p_image_bytes is not null and p_image_bytes not between 0 and 3670016 then
    raise exception using message = 'INVALID_IMAGE_BYTES';
  end if;
  if p_duration_ms is not null and p_duration_ms not between 0 and 120000 then
    raise exception using message = 'INVALID_DURATION';
  end if;
  if p_detected_items is not null and p_detected_items not between 0 and 50 then
    raise exception using message = 'INVALID_DETECTED_ITEMS';
  end if;

  update public.ocr_attempts as oa
  set
    status = p_status,
    completed_at = pg_catalog.now(),
    provider = nullif(pg_catalog.left(p_provider, 40), ''),
    model = nullif(pg_catalog.left(p_model, 80), ''),
    image_bytes = p_image_bytes,
    duration_ms = p_duration_ms,
    detected_items = p_detected_items,
    error_code = nullif(pg_catalog.left(p_error_code, 80), '')
  where oa.id = p_attempt_id
    and oa.user_id = v_user_id
    and oa.status = 'reserved';

  if not found then
    raise exception using message = 'OCR_ATTEMPT_NOT_FOUND';
  end if;
end;
$$;

revoke execute on function public.reserve_ocr_attempt(uuid, text) from public;
revoke execute on function public.reserve_ocr_attempt(uuid, text) from anon;
grant execute on function public.reserve_ocr_attempt(uuid, text)
  to authenticated;

revoke execute on function public.finish_ocr_attempt(
  uuid, text, text, text, integer, integer, integer, text
) from public;
revoke execute on function public.finish_ocr_attempt(
  uuid, text, text, text, integer, integer, integer, text
) from anon;
grant execute on function public.finish_ocr_attempt(
  uuid, text, text, text, integer, integer, integer, text
) to authenticated;

notify pgrst, 'reload schema';
