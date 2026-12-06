begin;

create table if not exists public.bankrolls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''),
  initial_balance numeric(14,2) not null check (initial_balance >= 0),
  current_balance numeric(14,2) not null default 0,
  balance_adjustment numeric(14,2) not null default 0,
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  unit_type text not null default 'percentage' check (unit_type in ('percentage','fixed')),
  unit_value numeric(14,2) not null default 2 check (unit_value > 0 and (unit_type <> 'percentage' or unit_value <= 100)),
  created_at timestamptz not null default now(),
  unique (id,user_id,currency)
);

create table if not exists public.bookmakers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''),
  aliases text[] not null default '{}',
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  initial_balance numeric(14,2) not null default 0 check (initial_balance >= 0),
  balance numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (id,user_id,currency)
);
create unique index if not exists bookmakers_name_user_unique on public.bookmakers (user_id, lower(btrim(name)));

create table if not exists public.bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  bankroll_id uuid not null,
  bookmaker_id uuid,
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  bookmaker_raw text not null default '',
  sport text not null default '',
  competition text not null default '',
  tipster text,
  match_title text not null check (btrim(match_title) <> ''),
  bet_type text not null check (bet_type in ('simples','multipla')),
  selections jsonb not null check (case when jsonb_typeof(selections) = 'array' then
    (bet_type = 'simples' and jsonb_array_length(selections) = 1) or
    (bet_type = 'multipla' and jsonb_array_length(selections) >= 2) else false end),
  match_date timestamptz,
  stake numeric(14,2) not null check (stake > 0),
  odds numeric(12,4) not null check (odds >= 1),
  potential_return numeric(14,2) not null check (potential_return >= 0),
  potential_return_explicit boolean,
  potential_profit numeric(14,2) generated always as (potential_return - stake) stored,
  payout_override numeric(14,2) check (payout_override >= 0),
  net_profit numeric(14,2) not null default 0,
  status text not null default 'pendente' check (status in ('pendente','ganha','perdida','meia_ganha','meia_perdida','anulada','cashout')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz,
  check (status <> 'cashout' or payout_override is not null),
  constraint bets_bankroll_id_user_id_currency_fkey foreign key (bankroll_id,user_id,currency)
    references public.bankrolls (id,user_id,currency) on delete cascade on update cascade,
  foreign key (bookmaker_id,user_id,currency) references public.bookmakers (id,user_id,currency)
);
alter table public.bankrolls add column if not exists balance_adjustment numeric(14,2) not null default 0;
alter table public.bets add column if not exists potential_return_explicit boolean;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bets'::regclass and conname = 'bets_bankroll_id_user_id_currency_fkey'
      and (confdeltype <> 'c' or confupdtype <> 'c')
  ) then
    alter table public.bets drop constraint bets_bankroll_id_user_id_currency_fkey;
    alter table public.bets add constraint bets_bankroll_id_user_id_currency_fkey
      foreign key (bankroll_id,user_id,currency) references public.bankrolls (id,user_id,currency)
      on delete cascade on update cascade;
  end if;
end;
$$;

create index if not exists bets_user_created on public.bets (user_id, created_at desc, id desc);
create index if not exists bets_bankroll on public.bets (bankroll_id);
create index if not exists bets_bookmaker on public.bets (bookmaker_id);
create index if not exists bets_pending_date on public.bets (match_date,id) where status = 'pendente';

alter table public.bankrolls enable row level security;
alter table public.bookmakers enable row level security;
alter table public.bets enable row level security;

drop policy if exists own_bankrolls on public.bankrolls;
create policy own_bankrolls on public.bankrolls for all to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists own_bookmakers on public.bookmakers;
create policy own_bookmakers on public.bookmakers for all to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists own_bets on public.bets;
create policy own_bets on public.bets for all to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.bankrolls, public.bookmakers, public.bets from anon, authenticated;
grant select, delete on public.bankrolls, public.bookmakers, public.bets to authenticated;
grant insert (name,initial_balance,currency,unit_type,unit_value,balance_adjustment), update (name,initial_balance,currency,unit_type,unit_value,balance_adjustment)
on public.bankrolls to authenticated;
grant insert (name,aliases,initial_balance,currency), update (name,aliases,initial_balance,currency) on public.bookmakers to authenticated;
grant insert (bankroll_id,bookmaker_id,currency,bookmaker_raw,sport,competition,tipster,match_title,bet_type,
 selections,match_date,stake,odds,potential_return,potential_return_explicit,payout_override,status,notes,created_at),
update (bankroll_id,bookmaker_id,currency,bookmaker_raw,sport,competition,tipster,match_title,bet_type,
 selections,match_date,stake,odds,potential_return,potential_return_explicit,payout_override,status,notes,created_at) on public.bets to authenticated;
grant select, update on public.bets to service_role;

create or replace function public.apply_initial_balance()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'bankrolls' then
    if tg_op = 'INSERT' then new.current_balance := new.initial_balance + new.balance_adjustment;
    else new.current_balance := old.current_balance + new.initial_balance - old.initial_balance
      + new.balance_adjustment - old.balance_adjustment; end if;
  else
    if tg_op = 'INSERT' then new.balance := new.initial_balance;
    else new.balance := old.balance + new.initial_balance - old.initial_balance; end if;
  end if;
  return new;
end;
$$;

create or replace function public.price_bet()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'UPDATE' then
    if row(new.stake,new.odds,new.potential_return,new.status,new.bet_type,new.payout_override)
      is not distinct from row(old.stake,old.odds,old.potential_return,old.status,old.bet_type,old.payout_override) then
      new.net_profit := old.net_profit;
      new.settled_at := old.settled_at;
      return new;
    end if;
  end if;
  new.net_profit := case
    when new.status in ('pendente','anulada') then 0
    when new.status = 'perdida' then -new.stake
    when new.status = 'cashout' then new.payout_override - new.stake
    when new.bet_type = 'multipla' and new.payout_override is not null then new.payout_override - new.stake
    when new.status = 'ganha' then new.potential_return - new.stake
    when new.status = 'meia_ganha' then round((new.stake / 2) * (new.odds - 1), 2)
    when new.status = 'meia_perdida' then round(-new.stake / 2, 2)
    else 0
  end;
  if new.status = 'pendente' then new.settled_at := null;
  elsif tg_op = 'INSERT' then new.settled_at := now();
  else new.settled_at := coalesce(old.settled_at, now()); end if;
  return new;
end;
$$;

create or replace function public.sync_bet_balances()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  previous_value numeric := 0;
  next_value numeric := 0;
  movement record;
  owner_id uuid;
  previous_bankroll uuid;
  next_bankroll uuid;
  previous_bookmaker uuid;
  next_bookmaker uuid;
begin
  if tg_op <> 'INSERT' then
    owner_id := old.user_id;
    previous_bankroll := old.bankroll_id;
    previous_bookmaker := old.bookmaker_id;
    previous_value := case when old.status = 'pendente' then -old.stake else old.net_profit end;
  end if;
  if tg_op <> 'DELETE' then
    owner_id := new.user_id;
    next_bankroll := new.bankroll_id;
    next_bookmaker := new.bookmaker_id;
    next_value := case when new.status = 'pendente' then -new.stake else new.net_profit end;
  end if;

  for movement in select id,sum(delta) as delta
    from (values (previous_bankroll,-previous_value),(next_bankroll,next_value)) as changes(id,delta)
    where id is not null group by id having sum(delta) <> 0 order by id
  loop
    update public.bankrolls set current_balance = current_balance + movement.delta
    where id = movement.id and user_id = owner_id;
  end loop;

  for movement in select id,sum(delta) as delta
    from (values (previous_bookmaker,-previous_value),(next_bookmaker,next_value)) as changes(id,delta)
    where id is not null group by id having sum(delta) <> 0 order by id
  loop
    update public.bookmakers set balance = balance + movement.delta
    where id = movement.id and user_id = owner_id;
  end loop;
  return null;
end;
$$;

drop trigger if exists bankroll_initial_balance on public.bankrolls;
create trigger bankroll_initial_balance before insert or update of initial_balance, balance_adjustment on public.bankrolls
for each row execute function public.apply_initial_balance();
drop trigger if exists bookmaker_initial_balance on public.bookmakers;
create trigger bookmaker_initial_balance before insert or update of initial_balance on public.bookmakers
for each row execute function public.apply_initial_balance();
drop trigger if exists bets_price on public.bets;
create trigger bets_price before insert or update on public.bets
for each row execute function public.price_bet();
drop trigger if exists bets_balances on public.bets;
create trigger bets_balances after insert or update or delete on public.bets
for each row execute function public.sync_bet_balances();

create or replace function public.save_bankroll(
  bank_id uuid, bank_name text, opening numeric, new_currency text, unit_kind text, unit_amount numeric,
  target_balance numeric default null
)
returns uuid language plpgsql set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  previous public.bankrolls%rowtype;
  adjustment numeric;
  saved_id uuid;
begin
  if owner_id is null then raise exception 'BANKROLL_NOT_FOUND' using errcode = '42501'; end if;
  if bank_id is null then
    insert into public.bankrolls (name,initial_balance,currency,unit_type,unit_value,balance_adjustment)
      values (btrim(bank_name),opening,new_currency,unit_kind,unit_amount,coalesce(target_balance - opening,0))
      returning id into saved_id;
    return saved_id;
  end if;

  select * into previous from public.bankrolls where id = bank_id and user_id = owner_id for update;
  if not found then raise exception 'BANKROLL_NOT_FOUND' using errcode = 'P0002'; end if;

  if previous.currency <> new_currency then
    update public.bets as b set bookmaker_id = null, bookmaker_raw = coalesce(nullif(btrim(b.bookmaker_raw),''),h.name)
      from public.bookmakers as h
      where b.bankroll_id = bank_id and b.user_id = owner_id and b.bookmaker_id = h.id
        and h.user_id = owner_id and h.currency <> new_currency;
  end if;

  adjustment := previous.balance_adjustment + coalesce(
    target_balance - (previous.current_balance + opening - previous.initial_balance), 0);
  update public.bankrolls set name = btrim(bank_name), initial_balance = opening, currency = new_currency,
    unit_type = unit_kind, unit_value = unit_amount, balance_adjustment = adjustment
    where id = bank_id and user_id = owner_id;
  return bank_id;
end;
$$;

create or replace function public.delete_bankroll(bank_id uuid, expected_count bigint)
returns void language plpgsql set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  linked_count bigint;
begin
  perform 1 from public.bankrolls where id = bank_id and user_id = owner_id for update;
  if not found then raise exception 'BANKROLL_NOT_FOUND' using errcode = 'P0002'; end if;
  select count(*) into linked_count from public.bets where bankroll_id = bank_id and user_id = owner_id;
  if linked_count is distinct from expected_count then
    raise exception 'BANKROLL_COUNT_CHANGED' using errcode = 'P0001';
  end if;
  delete from public.bankrolls where id = bank_id and user_id = owner_id;
end;
$$;

revoke execute on function public.save_bankroll(uuid,text,numeric,text,text,numeric,numeric),
  public.delete_bankroll(uuid,bigint) from public, anon;
grant execute on function public.save_bankroll(uuid,text,numeric,text,text,numeric,numeric),
  public.delete_bankroll(uuid,bigint) to authenticated;

create or replace function public.mutate_bankroll_bets(
  bank_id uuid, operation text, bet_ids uuid[] default null, expected_count bigint default null
)
returns bigint language plpgsql set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  linked_count bigint;
  affected bigint;
begin
  if owner_id is null then raise exception 'BANKROLL_NOT_FOUND' using errcode = '42501'; end if;
  if operation is null or operation not in ('delete','ganha','perdida') then
    raise exception 'INVALID_BET_OPERATION' using errcode = '22023';
  end if;

  if bet_ids is null then
    if operation <> 'delete' or expected_count is null then
      raise exception 'BET_TARGET_REQUIRED' using errcode = '22023';
    end if;
    perform 1 from public.bankrolls where id = bank_id and user_id = owner_id for update;
    if not found then raise exception 'BANKROLL_NOT_FOUND' using errcode = 'P0002'; end if;
    select count(*) into linked_count from public.bets where bankroll_id = bank_id and user_id = owner_id;
    if linked_count <> expected_count then
      raise exception 'BANKROLL_COUNT_CHANGED' using errcode = 'P0001';
    end if;
  end if;

  if operation = 'delete' then
    delete from public.bets where bankroll_id = bank_id and user_id = owner_id
      and (bet_ids is null or id = any(bet_ids));
  else
    update public.bets set status = operation, payout_override = null
      where bankroll_id = bank_id and user_id = owner_id and id = any(bet_ids) and status = 'pendente';
  end if;
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke execute on function public.mutate_bankroll_bets(uuid,text,uuid[],bigint) from public, anon;
grant execute on function public.mutate_bankroll_bets(uuid,text,uuid[],bigint) to authenticated;

create table if not exists public.print_quotas (
  user_id uuid primary key references auth.users on delete cascade,
  quota_date date not null,
  requests integer not null
);
alter table public.print_quotas enable row level security;
revoke all on public.print_quotas from anon, authenticated;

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
revoke execute on function public.apply_initial_balance(),public.price_bet(),public.sync_bet_balances()
 from public, anon, authenticated;

create table if not exists public.sports_result_cache (
  cache_key text primary key,
  payload jsonb,
  expires_at timestamptz not null
);
alter table public.sports_result_cache enable row level security;
create index if not exists sports_result_cache_expiry on public.sports_result_cache (expires_at);
revoke all on public.sports_result_cache from public, anon, authenticated;
grant select, insert, update, delete on public.sports_result_cache to service_role;

create or replace function public.claim_sports_result(result_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  lease_until timestamptz;
  cached jsonb;
begin
  insert into public.sports_result_cache as c (cache_key,expires_at)
    values (result_key,clock_timestamp() + interval '45 seconds')
  on conflict (cache_key) do update
    set expires_at = excluded.expires_at
    where c.expires_at <= clock_timestamp()
  returning expires_at into lease_until;

  if lease_until is not null then
    return jsonb_build_object('load',true,'lease',lease_until);
  end if;

  select payload into cached from public.sports_result_cache where cache_key = result_key;
  return jsonb_build_object('load',false,'payload',cached);
end;
$$;

revoke execute on function public.claim_sports_result(text) from public, anon, authenticated;
grant execute on function public.claim_sports_result(text) to service_role;

commit;
