-- Tizè — Schema Supabase (SQL)
-- Kopye epi egzekite fichye sa a nan SQL Editor Supabase ou a.

create extension if not exists "pgcrypto";

-- 1. Pwofil Jwè yo (profiles)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  avatar_url text,
  balance integer not null default 1000 check (balance >= 0),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists avatar_url text;

alter table public.profiles enable row level security;

drop policy if exists "Pwofil piblik pou lekti" on public.profiles;
create policy "Pwofil piblik pou lekti"
  on public.profiles for select
  using (true);

drop policy if exists "Jwè ka kreye pwòp pwofil li" on public.profiles;
create policy "Jwè ka kreye pwòp pwofil li"
  on public.profiles for insert
  with check (auth.uid() = id and is_admin = false);

drop policy if exists "Jwè ka modifye non itilizatè li sèlman" on public.profiles;
create policy "Jwè ka modifye non itilizatè li sèlman"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id and balance = (select balance from public.profiles where id = auth.uid()) and is_admin = (select is_admin from public.profiles where id = auth.uid()));

-- 1b. Storage bucket pou foto profil yo (avatars)
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Avatar piblik pou lekti" on storage.objects;
create policy "Avatar piblik pou lekti"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Jwè ka upload pwòp avatar li" on storage.objects;
create policy "Jwè ka upload pwòp avatar li"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Jwè ka modifye pwòp avatar li" on storage.objects;
create policy "Jwè ka modifye pwòp avatar li"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Jwè ka efase pwòp avatar li" on storage.objects;
create policy "Jwè ka efase pwòp avatar li"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2. Chanm Pari Enliy yo (rooms)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid references public.profiles(id) on delete set null,
  host_username text not null,
  guest_username text,
  stake integer not null check (stake >= 250),
  pot integer not null default 0,
  fee integer not null default 0,
  winner_payout integer not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  moves jsonb not null default '[]'::jsonb,
  current_turn integer not null default 1 check (current_turn in (1, 2)),
  winner_id uuid references public.profiles(id) on delete set null,
  winner_username text,
  payout integer not null default 0,
  finished_at timestamptz,
  turn_started_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migrasyon san danje pou tab `rooms` ki deja egziste (san efase done)
alter table public.rooms add column if not exists pot integer not null default 0;
alter table public.rooms add column if not exists fee integer not null default 0;
alter table public.rooms add column if not exists winner_payout integer not null default 0;
alter table public.rooms add column if not exists winner_username text;
alter table public.rooms add column if not exists payout integer not null default 0;
alter table public.rooms add column if not exists finished_at timestamptz;
alter table public.rooms add column if not exists turn_started_at timestamptz default now();
alter table public.rooms add column if not exists is_public boolean not null default false;
alter table public.rooms add column if not exists expires_at timestamptz;

-- Pèmèt status 'pending_host', 'cancelled' ak 'expired' pou Defi Piblik (5 minit + konfimasyon kreyatè)
alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms
  add constraint rooms_status_check
  check (status in ('waiting', 'pending_host', 'playing', 'finished', 'cancelled', 'expired'));

-- Pèmèt stake = 0 SÈLMAN pou Pati Prive Gratis (is_public = false); Defi Piblik rete >= 250 HTG
alter table public.rooms drop constraint if exists rooms_stake_check;
alter table public.rooms
  add constraint rooms_stake_check
  check ((coalesce(is_public, false) = false and stake = 0) or stake >= 250);

-- Ranpli pot/frè/peman/winner_username/finished_at pou ansyen chanm ki pa t gen kolòn sa yo
update public.rooms
set pot = case when pot > 0 then pot else stake * 2 end,
    fee = case when fee > 0 then fee else round((stake * 2) * 0.10) end,
    winner_payout = case when winner_payout > 0 then winner_payout else (stake * 2) - round((stake * 2) * 0.10) end,
    payout = case when payout > 0 then payout else (stake * 2) - round((stake * 2) * 0.10) end
where stake > 0 and (pot = 0 or winner_payout = 0 or payout = 0);

update public.rooms
set winner_username = coalesce(
      winner_username,
      case
        when winner_id = host_id then host_username
        when winner_id = guest_id then guest_username
        else null
      end
    ),
    finished_at = coalesce(finished_at, updated_at, now())
where status = 'finished'
  and (finished_at is null or (winner_id is not null and winner_username is null));

alter table public.rooms enable row level security;

drop policy if exists "Tout jwè otantifye ka li chanm yo" on public.rooms;
create policy "Tout jwè otantifye ka li chanm yo"
  on public.rooms for select
  using (auth.uid() is not null);

drop policy if exists "Jwè ka kreye chanm" on public.rooms;
create policy "Jwè ka kreye chanm"
  on public.rooms for insert
  with check (auth.uid() = host_id and ((coalesce(is_public, false) = false and stake = 0) or stake >= 250));

drop policy if exists "Jwè nan chanm ka mete l ajou" on public.rooms;
create policy "Jwè nan chanm ka mete l ajou"
  on public.rooms for update
  using (auth.uid() = host_id or auth.uid() = guest_id)
  with check (auth.uid() = host_id or auth.uid() = guest_id);

-- Aktive Realtime sou tab rooms ak profiles (san erè si yo deja ajoute)
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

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

drop policy if exists "Jwè ka wè pwòp tranzaksyon li oswa admin ka wè tout" on public.transactions;
create policy "Jwè ka wè pwòp tranzaksyon li oswa admin ka wè tout"
  on public.transactions for select
  using (
    auth.uid() = user_id
    or exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

drop policy if exists "Jwè ka soumèt demann an atant" on public.transactions;
create policy "Jwè ka soumèt demann an atant"
  on public.transactions for insert
  with check (auth.uid() = user_id and status = 'pending' and amount >= 250);

drop policy if exists "Admin ka rejte oswa mete demann ajou" on public.transactions;
create policy "Admin ka rejte oswa mete demann ajou"
  on public.transactions for update
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 4. RPC: create_room(p_stake, p_code, p_is_public, p_is_free)
-- Verifye balans lan, bloke miz jwè ki kreye chanm nan (atomik), epi kreye chanm nan.
-- Si p_is_public = true, li mete expires_at = now() + 5 minit (Defi Piblik — pari HTG sèlman).
-- Si p_is_public = false ak p_is_free = true, chanm prive a gratis (0 HTG, pa dedwi balans).
drop function if exists public.create_room(integer, text);
drop function if exists public.create_room(integer, text, boolean);

create or replace function public.create_room(
  p_stake integer,
  p_code text,
  p_is_public boolean default false,
  p_is_free boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_room public.rooms%rowtype;
  v_code text;
  v_stake integer;
  v_pot integer;
  v_fee integer;
  v_payout integer;
  v_new_balance integer;
  v_is_public boolean := coalesce(p_is_public, false);
  v_is_free boolean := coalesce(p_is_free, false) and not coalesce(p_is_public, false);
  v_expires_at timestamptz := case when v_is_public then now() + interval '5 minutes' else null end;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte anvan ou kreye yon chanm.';
  end if;

  v_stake := case when v_is_free then 0 else p_stake end;

  if v_is_public and (v_stake is null or v_stake < 250) then
    raise exception 'Miz minimòm nan pou Defi Piblik se 250 HTG.';
  end if;

  if not v_is_public and not v_is_free and (v_stake is null or (v_stake <> 0 and v_stake < 250)) then
    raise exception 'Miz minimòm nan se 250 HTG (oswa 0 HTG pou Pati Prive Gratis).';
  end if;

  if not v_is_public and v_stake = 0 then
    v_is_free := true;
  end if;

  v_code := upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', '', 'g'));
  if length(v_code) < 4 or length(v_code) > 12 then
    raise exception 'Kòd chanm nan pa valid.';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Pwofil ou pa jwenn. Tanpri rekonekte.';
  end if;

  -- Bloke kreyasyon yon lòt chanm si itilizatè a deja gen yon defi/chanm aktif
  if exists (
    select 1
    from public.rooms r
    where r.host_id = v_uid
      and r.status in ('waiting', 'pending_host', 'playing')
      and (
        coalesce(r.is_public, false) = false
        or r.expires_at is null
        or r.expires_at > now()
      )
  ) then
    raise exception 'Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.';
  end if;

  if not v_is_free and v_stake > 0 then
    if v_profile.balance < v_stake then
      raise exception 'Ou pa gen ase kòb nan balans ou (% HTG) pou miz sa a.', v_profile.balance;
    end if;

    v_pot := v_stake * 2;
    v_fee := round(v_pot * 0.10);
    v_payout := v_pot - v_fee;

    update public.profiles
    set balance = balance - v_stake
    where id = v_uid
    returning balance into v_new_balance;
  else
    -- Pati Prive Gratis (0 HTG): pa dedwi okenn balans HTG
    v_stake := 0;
    v_pot := 0;
    v_fee := 0;
    v_payout := 0;
    v_new_balance := v_profile.balance;
  end if;

  insert into public.rooms (
    code,
    host_id,
    host_username,
    stake,
    pot,
    fee,
    winner_payout,
    payout,
    status,
    is_public,
    expires_at,
    moves,
    current_turn,
    turn_started_at,
    updated_at
  )
  values (
    v_code,
    v_uid,
    coalesce(v_profile.username, 'Nwa'),
    v_stake,
    v_pot,
    v_fee,
    v_payout,
    v_payout,
    'waiting',
    v_is_public,
    v_expires_at,
    '[]'::jsonb,
    1,
    now(),
    now()
  )
  returning * into v_room;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

revoke execute on function public.create_room(integer, text, boolean, boolean) from public, anon;
grant execute on function public.create_room(integer, text, boolean, boolean) to authenticated;

-- 5. RPC: join_room_by_code(p_code)
-- Normalizasyon kòd la, verifikasyon balans + chanm plen/fèmen, debi atomik miz dezyèm jwè a (san doub debi).
-- Retounen { ok: true, room, new_balance, rejoined } oswa { ok: false, error }.
create or replace function public.join_room_by_code(
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_room public.rooms%rowtype;
  v_profile public.profiles%rowtype;
  v_new_balance integer;
  v_pot integer;
  v_fee integer;
  v_payout integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou dwe konekte anvan ou antre nan yon chanm.'
    );
  end if;

  v_code := upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', '', 'g'));
  if length(v_code) < 4 then
    return jsonb_build_object(
      'ok', false,
      'error', 'Kòd chanm nan dwe gen omwen 4 karaktè.'
    );
  end if;

  select * into v_room
  from public.rooms
  where upper(regexp_replace(trim(code), '\s+', '', 'g')) = v_code
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Nou pa jwenn chanm sa a. Verifye kòd la oswa kreye yon nouvo chanm.'
    );
  end if;

  -- Si host la oswa guest la ap rekonekte nan pwòp chanm li, pa retire miz la ankò (zero doub debi)
  if v_room.host_id = v_uid or v_room.guest_id = v_uid then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance,
      'rejoined', true
    );
  end if;

  if v_room.guest_id is not null then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm sa a deja plen (2 jwè).'
    );
  end if;

  if v_room.status = 'cancelled' then
    return jsonb_build_object(
      'ok', false,
      'error', 'Defi sa a envalid oswa li deja anile.'
    );
  end if;

  if v_room.status = 'expired' or (v_room.is_public = true and v_room.status = 'waiting' and v_room.expires_at is not null and v_room.expires_at <= now()) then
    if v_room.status = 'waiting' and v_room.guest_id is null then
      update public.profiles set balance = balance + v_room.stake where id = v_room.host_id;
      update public.rooms set status = 'expired', updated_at = now() where id = v_room.id and status = 'waiting';
    end if;
    return jsonb_build_object(
      'ok', false,
      'error', 'Defi sa a envalid oswa li deja anile.'
    );
  end if;

  if v_room.status = 'pending_host' then
    return jsonb_build_object(
      'ok', false,
      'error', 'Defi sa a envalid oswa gen yon lòt jwè ki deja ap tann konfimasyon.'
    );
  end if;

  if v_room.status <> 'waiting' then
    return jsonb_build_object(
      'ok', false,
      'error', case
        when v_room.is_public = true then 'Defi sa a envalid oswa li deja anile.'
        else 'Pati nan chanm sa a deja kòmanse oswa fini.'
      end
    );
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Pwofil ou pa jwenn nan baz done a. Tanpri rekonekte.'
    );
  end if;

  if v_profile.balance < v_room.stake then
    return jsonb_build_object(
      'ok', false,
      'error', format('Chanm sa a mande %s HTG, men balans ou se %s HTG.', v_room.stake, v_profile.balance)
    );
  end if;

  v_pot := v_room.stake * 2;
  v_fee := round(v_pot * 0.10);
  v_payout := v_pot - v_fee;

  -- Debi atomik yon sèl fwa sou tab profiles (dezyèm jwè a)
  update public.profiles
  set balance = balance - v_room.stake
  where id = v_uid
  returning balance into v_new_balance;

  -- Defi Piblik (is_public = true) ale nan 'pending_host' pou kreyatè a konfime anvan match la demare.
  -- Chanm prive ant zanmi (is_public = false) rete an 'playing' dirèkteman.
  update public.rooms
  set guest_id = v_uid,
      guest_username = coalesce(v_profile.username, 'Wouj'),
      pot = v_pot,
      fee = v_fee,
      winner_payout = v_payout,
      payout = v_payout,
      status = case when v_room.is_public = true then 'pending_host' else 'playing' end,
      current_turn = 1,
      turn_started_at = now(),
      updated_at = now()
  where id = v_room.id
    and guest_id is null
    and status = 'waiting'
  returning * into v_room;

  if not found then
    raise exception 'Defi sa a envalid oswa li deja anile.';
  end if;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance,
    'rejoined', false
  );
end;
$$;

revoke execute on function public.join_room_by_code(text) from public, anon;
grant execute on function public.join_room_by_code(text) to authenticated;

-- 6. RPC: cancel_waiting_room(p_room_id, p_next_status)
-- Ranbouse miz host la yon sèl fwa si okenn advèsè poko antre.
-- Sèvi ak 'cancelled' lè itilizatè a anile, oswa 'expired' lè 5 minit yo fini.
drop function if exists public.cancel_waiting_room(uuid);

create or replace function public.cancel_waiting_room(
  p_room_id uuid,
  p_next_status text default 'cancelled'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_new_balance integer;
  v_target_status text := case when lower(trim(coalesce(p_next_status, ''))) = 'expired' then 'expired' else 'cancelled' end;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte pou anile chanm sa a.';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Chanm nan pa egziste.';
  end if;

  if v_room.host_id is distinct from v_uid and v_room.guest_id is distinct from v_uid then
    raise exception 'Ou pa gen otorizasyon pou anile chanm sa a.';
  end if;

  if v_room.status in ('finished', 'cancelled', 'expired') then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'status', 'already_cancelled',
      'refunded', 0,
      'new_balance', v_new_balance
    );
  end if;

  if v_room.status = 'waiting' and v_room.host_id = v_uid and v_room.guest_id is null then
    update public.rooms
    set status = v_target_status,
        winner_id = null,
        updated_at = now()
    where id = p_room_id
      and status = 'waiting'
      and guest_id is null;

    if not found then
      select balance into v_new_balance from public.profiles where id = v_uid;
      return jsonb_build_object(
        'status', 'already_cancelled',
        'refunded', 0,
        'new_balance', v_new_balance
      );
    end if;

    update public.profiles
    set balance = balance + v_room.stake
    where id = v_uid
    returning balance into v_new_balance;

    return jsonb_build_object(
      'status', v_target_status,
      'refunded', v_room.stake,
      'new_balance', v_new_balance
    );
  end if;

  if v_room.status = 'pending_host' then
    update public.rooms
    set status = 'cancelled',
        winner_id = null,
        updated_at = now()
    where id = p_room_id
      and status = 'pending_host';

    if not found then
      select balance into v_new_balance from public.profiles where id = v_uid;
      return jsonb_build_object(
        'status', 'already_cancelled',
        'refunded', 0,
        'new_balance', v_new_balance
      );
    end if;

    update public.profiles
    set balance = balance + v_room.stake
    where id = v_room.host_id;

    if v_room.guest_id is not null and v_room.guest_id <> v_room.host_id then
      update public.profiles
      set balance = balance + v_room.stake
      where id = v_room.guest_id;
    end if;

    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'status', 'cancelled',
      'refunded', v_room.stake,
      'new_balance', v_new_balance
    );
  end if;

  raise exception 'Ou pa ka anile chanm sa a paske match la deja kòmanse.';
end;
$$;

revoke execute on function public.cancel_waiting_room(uuid, text) from public, anon;
grant execute on function public.cancel_waiting_room(uuid, text) to authenticated;

-- 6b. RPC: respond_to_challenge(p_room_id, p_accept)
-- Pou Defi Piblik (status = 'pending_host'):
--   - p_accept = true (kreyatè sèlman): mete status = 'playing' pou demare match la sou tou de ekran yo.
--   - p_accept = false (kreyatè oswa 2èm jwè): mete status = 'cancelled' epi ranbouse miz tou de jwè yo yon sèl fwa.
create or replace function public.respond_to_challenge(
  p_room_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou dwe konekte pou reponn defi sa a.'
    );
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm nan pa egziste.'
    );
  end if;

  if v_uid is distinct from v_room.host_id and v_uid is distinct from v_room.guest_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou pa gen otorizasyon pou reponn defi sa a.'
    );
  end if;

  if v_room.status = 'playing' and coalesce(p_accept, false) = true then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'playing',
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  if v_room.status in ('cancelled', 'expired') then
    select balance into v_new_balance from public.profiles where id = v_uid;
    if coalesce(p_accept, false) = true then
      return jsonb_build_object(
        'ok', false,
        'error', 'Defi sa a envalid oswa li deja anile.'
      );
    end if;
    return jsonb_build_object(
      'ok', true,
      'status', v_room.status,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  if v_room.status = 'waiting' and coalesce(p_accept, false) = false then
    if v_uid is distinct from v_room.host_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'Sèlman kreyatè defi a ki ka anile li pandan li an atant.'
      );
    end if;

    update public.rooms
    set status = 'cancelled',
        winner_id = null,
        updated_at = now()
    where id = p_room_id
      and status = 'waiting'
      and guest_id is null
    returning * into v_room;

    if not found then
      select balance into v_new_balance from public.profiles where id = v_uid;
      return jsonb_build_object(
        'ok', false,
        'error', 'Chanm sa pa disponib.'
      );
    end if;

    update public.profiles
    set balance = balance + v_room.stake
    where id = v_room.host_id
    returning balance into v_new_balance;

    return jsonb_build_object(
      'ok', true,
      'status', 'cancelled',
      'refunded', v_room.stake,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  if v_room.status <> 'pending_host' then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm sa pa disponib.'
    );
  end if;

  if coalesce(p_accept, false) = true then
    if v_uid is distinct from v_room.host_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'Sèlman kreyatè defi a ki ka konfime pou match la kòmanse.'
      );
    end if;

    if v_room.guest_id is null or v_room.guest_id = v_room.host_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'Pa gen okenn advèsè ki an atant nan defi sa a.'
      );
    end if;

    update public.rooms
    set status = 'playing',
        current_turn = 1,
        turn_started_at = now(),
        updated_at = now()
    where id = p_room_id
      and status = 'pending_host'
      and guest_id is not null
    returning * into v_room;

    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'playing',
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  else
    update public.rooms
    set status = 'cancelled',
        winner_id = null,
        updated_at = now()
    where id = p_room_id
      and status = 'pending_host'
    returning * into v_room;

    if not found then
      select balance into v_new_balance from public.profiles where id = v_uid;
      return jsonb_build_object(
        'ok', false,
        'error', 'Defi sa a pa ka anile ankò.'
      );
    end if;

    update public.profiles
    set balance = balance + v_room.stake
    where id = v_room.host_id;

    if v_room.guest_id is not null and v_room.guest_id <> v_room.host_id then
      update public.profiles
      set balance = balance + v_room.stake
      where id = v_room.guest_id;
    end if;

    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'cancelled',
      'refunded', v_room.stake,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;
end;
$$;

revoke execute on function public.respond_to_challenge(uuid, boolean) from public, anon;
grant execute on function public.respond_to_challenge(uuid, boolean) to authenticated;

-- 7. RPC: settle_room(p_room_id, p_winner_id, p_winner_username)
-- Regle yon chanm anliy yon sèl fwa sèlman (100% atomik & idempotent):
--   - Pa janm kite guest_id ranplase host_id.
--   - Mete status = 'finished', winner_id, winner_username, pot, fee, winner_payout, payout, finished_at.
--   - Kredite public.profiles.balance ganyan an 90% pòt la yon sèl fwa.
create or replace function public.settle_room(
  p_room_id uuid,
  p_winner_id uuid,
  p_winner_username text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_moves_count integer;
  v_on_turn_id uuid;
  v_turn_ref timestamptz;
  v_winner_username text;
  v_pot integer;
  v_fee integer;
  v_payout integer;
  v_finished_at timestamptz := now();
  v_caller_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou dwe konekte pou fini match sa a.'
    );
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm nan pa egziste.'
    );
  end if;

  if v_uid is distinct from v_room.host_id and v_uid is distinct from v_room.guest_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou pa gen otorizasyon pou fini chanm sa a.'
    );
  end if;

  if v_room.status = 'finished' then
    select balance into v_caller_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'already_finished',
      'winner_id', v_room.winner_id,
      'winner_username', v_room.winner_username,
      'winner_payout', v_room.winner_payout,
      'payout', coalesce(nullif(v_room.payout, 0), v_room.winner_payout),
      'finished_at', v_room.finished_at,
      'new_balance', v_caller_balance
    );
  end if;

  if v_room.status <> 'playing' or v_room.guest_id is null or v_room.guest_id = v_room.host_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm sa a poko gen 2 jwè diferan an dirèk. Sèvi ak anile chanm pou ranbousman.'
    );
  end if;

  v_moves_count := jsonb_array_length(coalesce(v_room.moves, '[]'::jsonb));

  if p_winner_id is not null then
    if p_winner_id is distinct from v_room.host_id and p_winner_id is distinct from v_room.guest_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'Ganyan an pa nan chanm sa a.'
      );
    end if;

    v_winner_username := coalesce(
      nullif(trim(p_winner_username), ''),
      case when p_winner_id = v_room.host_id then v_room.host_username else v_room.guest_username end,
      'Jwè'
    );

    if v_moves_count < 1 then
      return jsonb_build_object(
        'ok', false,
        'error', 'Pa ka fini match la anvan premye kou a jwe.'
      );
    end if;

    -- Pou mwens pase 9 kou, sèlman yon vrè forfè tan fini (>= 44s sou sèvè a) ki otorize
    if v_moves_count < 9 then
      v_on_turn_id := case when v_room.current_turn = 1 then v_room.host_id else v_room.guest_id end;
      v_turn_ref := coalesce(v_room.turn_started_at, v_room.updated_at);
      if p_winner_id = v_on_turn_id or now() < v_turn_ref + interval '44 seconds' then
        return jsonb_build_object(
          'ok', false,
          'error', format('Enposib pou deklare yon ganyan ak %s kou (minimòm 9 kou nesesè oswa 45s depase).', v_moves_count)
        );
      end if;
    end if;
  else
    if v_moves_count < 2500 then
      return jsonb_build_object(
        'ok', false,
        'error', format('Match la poko fini (%s/2500 kou).', v_moves_count)
      );
    end if;
    v_winner_username := null;
  end if;

  v_pot := v_room.stake * 2;
  v_fee := round(v_pot * 0.10);
  v_payout := v_pot - v_fee;

  -- Tranzisyon atomik ANVAN kredi (zero doub peman, zero payout=0, zero finished_at=null)
  update public.rooms
  set status = 'finished',
      winner_id = p_winner_id,
      winner_username = v_winner_username,
      pot = v_pot,
      fee = v_fee,
      winner_payout = v_payout,
      payout = v_payout,
      finished_at = v_finished_at,
      updated_at = v_finished_at
  where id = p_room_id
    and status = 'playing';

  if not found then
    select balance into v_caller_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'already_finished',
      'winner_id', v_room.winner_id,
      'winner_username', v_room.winner_username,
      'winner_payout', v_room.winner_payout,
      'payout', coalesce(nullif(v_room.payout, 0), v_room.winner_payout),
      'finished_at', v_room.finished_at,
      'new_balance', v_caller_balance
    );
  end if;

  if p_winner_id is null then
    update public.profiles set balance = balance + v_room.stake where id = v_room.host_id;
    update public.profiles set balance = balance + v_room.stake where id = v_room.guest_id;
  else
    update public.profiles set balance = balance + v_payout where id = p_winner_id;
  end if;

  select balance into v_caller_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'status', 'finished',
    'winner_id', p_winner_id,
    'winner_username', v_winner_username,
    'pot', v_pot,
    'fee', v_fee,
    'winner_payout', v_payout,
    'payout', v_payout,
    'finished_at', v_finished_at,
    'moves_count', v_moves_count,
    'new_balance', v_caller_balance
  );
end;
$$;

revoke execute on function public.settle_room(uuid, uuid, text) from public, anon;
grant execute on function public.settle_room(uuid, uuid, text) to authenticated;

-- 7b. Alyas konpatibilite finish_match -> settle_room (pou ansyen onglet ki poko rafrechi)
drop function if exists public.finish_match(uuid, uuid);

create or replace function public.finish_match(
  p_room_id uuid,
  p_winner_id uuid,
  p_reason text default 'five_in_a_row'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner_username text;
begin
  if p_winner_id is not null then
    select case
      when r.host_id = p_winner_id then r.host_username
      when r.guest_id = p_winner_id then r.guest_username
      else null
    end into v_winner_username
    from public.rooms r
    where r.id = p_room_id;
  end if;

  return public.settle_room(p_room_id, p_winner_id, v_winner_username);
end;
$$;

revoke execute on function public.finish_match(uuid, uuid, text) from public, anon;
grant execute on function public.finish_match(uuid, uuid, text) to authenticated;

-- 7c. RPC: forfeit_room(p_room_id)
-- Anti-abandone pou pati anliy (Defi Piblik & Pati Prive, status = 'playing'):
--   - Jwè ki rele fonksyon an pèdi pa forfè.
--   - Lòt jwè a pran viktwa a + pòt la (90%) imedyatman, yon sèl fwa sèlman.
create or replace function public.forfeit_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_winner_id uuid;
  v_winner_username text;
  v_pot integer;
  v_fee integer;
  v_payout integer;
  v_finished_at timestamptz := now();
  v_caller_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou dwe konekte pou abandone pati sa a.'
    );
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm nan pa egziste.'
    );
  end if;

  if v_uid is distinct from v_room.host_id and v_uid is distinct from v_room.guest_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'Ou pa gen otorizasyon pou abandone chanm sa a.'
    );
  end if;

  if v_room.status = 'finished' then
    select balance into v_caller_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'already_finished',
      'winner_id', v_room.winner_id,
      'winner_username', v_room.winner_username,
      'winner_payout', v_room.winner_payout,
      'payout', coalesce(nullif(v_room.payout, 0), v_room.winner_payout),
      'finished_at', v_room.finished_at,
      'new_balance', v_caller_balance
    );
  end if;

  if v_room.status <> 'playing' or v_room.guest_id is null or v_room.guest_id = v_room.host_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'Chanm sa a pa an kou. Sèvi ak bouton anile a.'
    );
  end if;

  if v_uid = v_room.host_id then
    v_winner_id := v_room.guest_id;
    v_winner_username := coalesce(nullif(trim(v_room.guest_username), ''), 'Wouj');
  else
    v_winner_id := v_room.host_id;
    v_winner_username := coalesce(nullif(trim(v_room.host_username), ''), 'Nwa');
  end if;

  v_pot := v_room.stake * 2;
  v_fee := round(v_pot * 0.10);
  v_payout := v_pot - v_fee;

  update public.rooms
  set status = 'finished',
      winner_id = v_winner_id,
      winner_username = v_winner_username,
      pot = v_pot,
      fee = v_fee,
      winner_payout = v_payout,
      payout = v_payout,
      finished_at = v_finished_at,
      updated_at = v_finished_at
  where id = p_room_id
    and status = 'playing';

  if not found then
    select balance into v_caller_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'status', 'already_finished',
      'winner_id', v_room.winner_id,
      'winner_username', v_room.winner_username,
      'winner_payout', v_room.winner_payout,
      'payout', coalesce(nullif(v_room.payout, 0), v_room.winner_payout),
      'finished_at', v_room.finished_at,
      'new_balance', v_caller_balance
    );
  end if;

  update public.profiles
  set balance = balance + v_payout
  where id = v_winner_id;

  select balance into v_caller_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'status', 'finished',
    'reason', 'forfeit',
    'winner_id', v_winner_id,
    'winner_username', v_winner_username,
    'pot', v_pot,
    'fee', v_fee,
    'winner_payout', v_payout,
    'payout', v_payout,
    'finished_at', v_finished_at,
    'new_balance', v_caller_balance
  );
end;
$$;

revoke execute on function public.forfeit_room(uuid) from public, anon;
grant execute on function public.forfeit_room(uuid) to authenticated;

-- 8. RPC: approve_deposit(p_tx_id)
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

-- Rechaje kach schema Supabase/PostgREST imedyatman
notify pgrst, 'reload schema';
