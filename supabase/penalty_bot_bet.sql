-- =========================================================================
-- Tizè — Pènalte 1v1 kont Bot "Lejand" (Pari 2× brut, 0% frè)
-- IZOLASYON TOTAL: Pa touche rooms, domino_rooms, basket_bot_matches,
-- basket_rooms, ni okenn lòt RPC!
-- =========================================================================

create table if not exists public.penalty_bot_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bet_amount integer not null check (bet_amount >= 250),
  payout integer not null default 0 check (payout >= 0),
  status text not null default 'playing'
    check (status in ('playing', 'won', 'lost', 'draw', 'forfeited')),
  my_score integer not null default 0,
  bot_score integer not null default 0,
  went_to_sudden_death boolean not null default false,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists idx_penalty_bot_matches_user
  on public.penalty_bot_matches (user_id, created_at desc);

alter table public.penalty_bot_matches enable row level security;

drop policy if exists "Jwè ka li pwòp match Pènalte li yo" on public.penalty_bot_matches;
create policy "Jwè ka li pwòp match Pènalte li yo"
  on public.penalty_bot_matches for select
  using (auth.uid() = user_id);

-- -------------------------------------------------------------------------
-- 1. Kòmanse yon match Pari Pènalte kont Bot "Lejand"
--    Dedwi miz lan atomikman nan profiles.balance (1× bet_amount).
-- -------------------------------------------------------------------------
create or replace function public.start_penalty_bot_bet(p_bet_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_balance integer;
  v_new_balance integer;
  v_match_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe konekte pou lanse yon pari.');
  end if;

  if p_bet_amount is null or p_bet_amount < 250 then
    return jsonb_build_object('ok', false, 'error', 'Miz minimòm lan se 250 HTG.');
  end if;

  -- Lock profile row to prevent race conditions / double deductions
  select balance into v_balance
  from public.profiles
  where id = v_uid
  for update;

  if v_balance is null then
    return jsonb_build_object('ok', false, 'error', 'Pwofil jwè a pa jwenn.');
  end if;

  if v_balance < p_bet_amount then
    return jsonb_build_object('ok', false, 'error', 'Balans ou ensifizan pou miz sa a.');
  end if;

  -- Auto-forfeit any stale 'playing' Penalty bet matches for this user
  update public.penalty_bot_matches
  set status = 'forfeited', payout = 0, finished_at = now()
  where user_id = v_uid and status = 'playing';

  update public.profiles
  set balance = balance - p_bet_amount
  where id = v_uid
  returning balance into v_new_balance;

  insert into public.penalty_bot_matches (user_id, bet_amount, status)
  values (v_uid, p_bet_amount, 'playing')
  returning id into v_match_id;

  return jsonb_build_object(
    'ok', true,
    'match_id', v_match_id,
    'bet_amount', p_bet_amount,
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 2. Fini yon match Pari Pènalte kont Bot "Lejand"
--    Si jwè a genyen: kredite EGZAKTEMAN 2 × bet_amount (brut, 0% frè).
--    Si egalite: ranbouse 1 × bet_amount (sekirite).
--    Si pèdi oswa abandòne: payout = 0 (miz la rete dedwi).
-- -------------------------------------------------------------------------
create or replace function public.settle_penalty_bot_bet(
  p_match_id uuid,
  p_result text,
  p_my_score integer default 0,
  p_bot_score integer default 0,
  p_sudden_death boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.penalty_bot_matches%rowtype;
  v_payout integer := 0;
  v_status text;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_match
  from public.penalty_bot_matches
  where id = p_match_id and user_id = v_uid
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Match Pènalte sa a pa jwenn.');
  end if;

  -- Idempotent: if already settled or forfeited, return current state without paying twice
  if v_match.status <> 'playing' then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'already_settled', true,
      'status', v_match.status,
      'payout', v_match.payout,
      'new_balance', v_new_balance
    );
  end if;

  if p_result = 'win' then
    v_status := 'won';
    v_payout := v_match.bet_amount * 2;
  elsif p_result = 'draw' then
    v_status := 'draw';
    v_payout := v_match.bet_amount;
  else
    v_status := 'lost';
    v_payout := 0;
  end if;

  update public.penalty_bot_matches
  set
    status = v_status,
    payout = v_payout,
    my_score = greatest(0, coalesce(p_my_score, 0)),
    bot_score = greatest(0, coalesce(p_bot_score, 0)),
    went_to_sudden_death = coalesce(p_sudden_death, false),
    finished_at = now()
  where id = v_match.id;

  if v_payout > 0 then
    update public.profiles
    set balance = balance + v_payout
    where id = v_uid
    returning balance into v_new_balance;
  else
    select balance into v_new_balance from public.profiles where id = v_uid;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_status,
    'payout', v_payout,
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 3. Abandòn otomatik (Forfeit imedya) — miz la pa retounen
-- -------------------------------------------------------------------------
create or replace function public.forfeit_penalty_bot_bet(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.penalty_bot_matches%rowtype;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_match
  from public.penalty_bot_matches
  where id = p_match_id and user_id = v_uid
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Match Pènalte sa a pa jwenn.');
  end if;

  if v_match.status = 'playing' then
    update public.penalty_bot_matches
    set status = 'forfeited', payout = 0, finished_at = now()
    where id = v_match.id;
  end if;

  select balance into v_new_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'status', 'forfeited',
    'payout', 0,
    'new_balance', v_new_balance
  );
end;
$$;

revoke all on function public.start_penalty_bot_bet(integer) from public;
grant execute on function public.start_penalty_bot_bet(integer) to authenticated;

revoke all on function public.settle_penalty_bot_bet(uuid, text, integer, integer, boolean) from public;
grant execute on function public.settle_penalty_bot_bet(uuid, text, integer, integer, boolean) to authenticated;

revoke all on function public.forfeit_penalty_bot_bet(uuid) from public;
grant execute on function public.forfeit_penalty_bot_bet(uuid) to authenticated;
