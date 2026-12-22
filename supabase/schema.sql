-- Tizè — Schema Supabase (SQL)
-- Kopye epi egzekite fichye sa a nan SQL Editor Supabase ou a.

create extension if not exists "pgcrypto";

-- 1. Pwofil Jwè yo (profiles)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  balance integer not null default 1000 check (balance >= 0),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Pwofil piblik pou lekti"
  on public.profiles for select
  using (true);

create policy "Jwè ka kreye pwòp pwofil li"
  on public.profiles for insert
  with check (auth.uid() = id and is_admin = false);

create policy "Jwè ka modifye non itilizatè li sèlman"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id and balance = (select balance from public.profiles where id = auth.uid()) and is_admin = (select is_admin from public.profiles where id = auth.uid()));

-- 2. Chanm Pari Enliy yo (rooms)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid references public.profiles(id) on delete set null,
  host_username text not null,
  guest_username text,
  stake integer not null check (stake >= 250),
  pot integer not null check (pot = stake * 2),
  fee integer not null default 0,
  winner_payout integer not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  moves jsonb not null default '[]'::jsonb,
  current_turn integer not null default 1 check (current_turn in (1, 2)),
  winner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rooms enable row level security;

create policy "Tout jwè otantifye ka li chanm yo"
  on public.rooms for select
  using (auth.uid() is not null);

create policy "Jwè ka kreye chanm"
  on public.rooms for insert
  with check (auth.uid() = host_id and stake >= 250);

create policy "Jwè nan chanm ka mete l ajou"
  on public.rooms for update
  using (auth.uid() = host_id or auth.uid() = guest_id or (status = 'waiting' and guest_id is null));

-- Aktive Realtime sou tab rooms
alter publication supabase_realtime add table public.rooms;

-- 3. Tranzaksyon MonCash / NatCash (transactions)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('deposit', 'withdraw')),
  provider text not null check (provider in ('MonCash', 'NatCash')),
  phone text not null,
  amount integer not null check (amount >= 250),
  reference text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.transactions enable row level security;

create policy "Jwè ka wè pwòp tranzaksyon li oswa admin ka wè tout"
  on public.transactions for select
  using (
    auth.uid() = user_id
    or exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

create policy "Jwè ka soumèt demann an atant"
  on public.transactions for insert
  with check (auth.uid() = user_id and status = 'pending' and amount >= 250);

create policy "Admin ka rejte oswa mete demann ajou"
  on public.transactions for update
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 4. RPC: finish_match(p_room_id, p_winner_id)
-- Regle balans ganyan an ak frè 10% Tizè sou sèvè a (atomik).
create or replace function public.finish_match(
  p_room_id uuid,
  p_winner_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
  v_pot integer;
  v_fee integer;
  v_payout integer;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Chanm nan pa egziste.';
  end if;

  if v_room.status = 'finished' then
    return jsonb_build_object('status', 'already_finished', 'winner_id', v_room.winner_id);
  end if;

  if auth.uid() is distinct from v_room.host_id and auth.uid() is distinct from v_room.guest_id then
    raise exception 'Ou pa gen otorizasyon pou fini chanm sa a.';
  end if;

  v_pot := v_room.stake * 2;
  v_fee := round(v_pot * 0.10);
  v_payout := v_pot - v_fee;

  if p_winner_id is null then
    -- Egalite: okenn chanjman sou balans si miz la pa te rezève davans
    null;
  else
    if p_winner_id is distinct from v_room.host_id and p_winner_id is distinct from v_room.guest_id then
      raise exception 'Ganyan an pa nan chanm sa a.';
    end if;
    -- Retranche miz pèdan an epi bay ganyan an pwofi nèt li (90% pòt la - miz li)
    if p_winner_id = v_room.host_id then
      update public.profiles set balance = balance + (v_payout - v_room.stake) where id = v_room.host_id;
      if v_room.guest_id is not null then
        update public.profiles set balance = greatest(0, balance - v_room.stake) where id = v_room.guest_id;
      end if;
    else
      update public.profiles set balance = balance + (v_payout - v_room.stake) where id = v_room.guest_id;
      update public.profiles set balance = greatest(0, balance - v_room.stake) where id = v_room.host_id;
    end if;
  end if;

  update public.rooms
  set status = 'finished',
      winner_id = p_winner_id,
      pot = v_pot,
      fee = v_fee,
      winner_payout = v_payout,
      updated_at = now()
  where id = p_room_id;

  return jsonb_build_object(
    'status', 'finished',
    'winner_id', p_winner_id,
    'pot', v_pot,
    'fee', v_fee,
    'winner_payout', v_payout
  );
end;
$$;

-- 5. RPC: approve_deposit(p_tx_id)
-- Sèlman admin ka apwouve yon depo MonCash / NatCash epi ajoute montan an sou balans lan.
create or replace function public.approve_deposit(p_tx_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.transactions%rowtype;
  v_is_admin boolean;
begin
  select is_admin into v_is_admin
  from public.profiles
  where id = auth.uid();

  if coalesce(v_is_admin, false) is false then
    raise exception 'Sèlman administratè ki ka apwouve depo yo.';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_tx_id
  for update;

  if not found then
    raise exception 'Tranzaksyon an pa egziste.';
  end if;

  if v_tx.status <> 'pending' then
    raise exception 'Tranzaksyon sa a deja trete.';
  end if;

  if v_tx.type <> 'deposit' then
    raise exception 'Fonksyon sa a rezève pou depo sèlman.';
  end if;

  update public.profiles
  set balance = balance + v_tx.amount
  where id = v_tx.user_id;

  update public.transactions
  set status = 'approved',
      updated_at = now()
  where id = p_tx_id;

  return jsonb_build_object(
    'status', 'approved',
    'amount', v_tx.amount,
    'user_id', v_tx.user_id
  );
end;
$$;
