-- Limite global de leituras: 50 reservas em 24 horas, somando todos os
-- usuários. O login é anônimo, então os limites por usuário sozinhos podem ser
-- contornados com a criação de novas contas.

-- ocr_attempts_user_created_idx começa por user_id e não atende a contagem
-- global por período.
create index ocr_attempts_created_idx
  on public.ocr_attempts (created_at desc);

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
  v_global_count integer;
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

  -- Sempre depois do lock por usuário: a ordem fixa evita deadlock. O lock
  -- vale até o fim da transação, então a contagem abaixo já enxerga as
  -- reservas confirmadas por quem o segurava antes.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('mesajusta.ocr_attempts.global', 0)
  );

  select count(*)::integer
  into v_global_count
  from public.ocr_attempts as oa
  where oa.created_at >= pg_catalog.now() - interval '24 hours';

  if v_global_count >= 50 then
    raise exception using message = 'OCR_GLOBAL_LIMIT_REACHED';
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

revoke execute on function public.reserve_ocr_attempt(uuid, text) from public;
revoke execute on function public.reserve_ocr_attempt(uuid, text) from anon;
grant execute on function public.reserve_ocr_attempt(uuid, text)
  to authenticated;

notify pgrst, 'reload schema';
