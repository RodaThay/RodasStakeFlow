begin;

create or replace function public.print_request_quota(consume boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  daily_limit constant integer := 100;
  used integer;
  allowed boolean := false;
begin
  if account_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if consume then
    insert into public.print_quotas as q (user_id, quota_date, requests)
      values (account_id, today, 1)
    on conflict (user_id) do update
      set quota_date = today, requests = case when q.quota_date = today then q.requests + 1 else 1 end
      where q.quota_date <> today or q.requests < daily_limit
    returning q.requests into used;

    allowed := found;
  end if;

  if not allowed then
    select q.requests into used from public.print_quotas q
      where q.user_id = account_id and q.quota_date = today;
  end if;

  return jsonb_build_object('allowed', allowed, 'used', coalesce(used, 0), 'limit', daily_limit);
end;
$$;

-- Keep the original RPC signature for deployed clients during the rollout.
create or replace function public.claim_print_request()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return false; end if;
  return (public.print_request_quota(true)->>'allowed')::boolean;
end;
$$;

revoke execute on function public.print_request_quota(boolean), public.claim_print_request() from public, anon;
grant execute on function public.print_request_quota(boolean), public.claim_print_request() to authenticated;

commit;
