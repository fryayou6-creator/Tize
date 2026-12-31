-- =========================================================================
-- Tizè — Pènalte 1v1 Multijwè (Pati Prive Gratis/Pari, Defi Piblik & Host Launch)
-- IZOLASYON TOTAL: Pa touche rooms, domino_rooms, basket_rooms,
-- basket_bot_matches, penalty_bot_matches, ni okenn lòt RPC!
-- IDEMPOTAN: Ou ka egzekite l san danje menm si ou te deja kreye tab penalty_rooms anvan.
-- =========================================================================

create table if not exists public.penalty_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid references public.profiles(id) on delete set null,
  host_username text not null default 'Jwè 1',
  guest_username text,
  host_avatar_url text,
  guest_avatar_url text,
  is_public boolean not null default false,
  is_free boolean not null default false,
  stake integer not null default 0 check (stake = 0 or stake >= 250),
  pot integer not null default 0 check (pot >= 0),
  fee integer not null default 0 check (fee >= 0),
  winner_payout integer not null default 0 check (winner_payout >= 0),
  status text not null default 'waiting'
    check (status in ('waiting', 'ready', 'playing', 'finished', 'cancelled', 'forfeited', 'draw')),
  host_score integer not null default 0 check (host_score >= 0),
  guest_score integer not null default 0 check (guest_score >= 0),
  went_to_sudden_death boolean not null default false,
  winner_id uuid references public.profiles(id) on delete set null,
  forfeited_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migrasyon san danje si tab penalty_rooms te deja egziste
alter table public.penalty_rooms add column if not exists host_avatar_url text;
alter table public.penalty_rooms add column if not exists guest_avatar_url text;
alter table public.penalty_rooms add column if not exists went_to_sudden_death boolean not null default false;

do $$
begin
  alter table public.penalty_rooms drop constraint if exists penalty_rooms_status_check;
  alter table public.penalty_rooms
    add constraint penalty_rooms_status_check
    check (status in ('waiting', 'ready', 'playing', 'finished', 'cancelled', 'forfeited', 'draw'));
exception
  when undefined_table then null;
end $$;

create index if not exists idx_penalty_rooms_status_public
  on public.penalty_rooms (status, is_public, created_at desc);

create index if not exists idx_penalty_rooms_participants
  on public.penalty_rooms (host_id, guest_id);

alter table public.penalty_rooms enable row level security;

drop policy if exists "Lekti chanm Pènalte piblik oswa pa jwè a" on public.penalty_rooms;
create policy "Lekti chanm Pènalte piblik oswa pa jwè a"
  on public.penalty_rooms for select
  using (
    (is_public = true and status = 'waiting')
    or auth.uid() = host_id
    or auth.uid() = guest_id
  );

-- Aktive Supabase Realtime sou tab penalty_rooms sèlman (INSERT & UPDATE)
do $$
begin
  alter table public.penalty_rooms replica identity full;
  alter publication supabase_realtime add table public.penalty_rooms;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- -------------------------------------------------------------------------
-- 1. Kreye yon chanm Pènalte (Prive Gratis / Prive Pari / Defi Piblik Pari)
--    Debi miz host la yon sèl fwa atomikman si p_is_free = false.
-- -------------------------------------------------------------------------
create or replace function public.create_penalty_room(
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
  v_clean_code text := upper(trim(coalesce(p_code, '')));
  v_stake integer := case when coalesce(p_is_free, false) then 0 else coalesce(p_stake, 0) end;
  v_pot integer := v_stake * 2;
  v_fee integer := case when v_stake > 0 then floor(v_pot * 0.10)::integer else 0 end;
  v_payout integer := v_pot - v_fee;
  v_room public.penalty_rooms%rowtype;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe konekte pou kreye yon chanm Pènalte.');
  end if;

  if length(v_clean_code) < 4 or length(v_clean_code) > 10 then
    return jsonb_build_object('ok', false, 'error', 'Kòd chanm nan pa valid.');
  end if;

  if not coalesce(p_is_free, false) and v_stake < 250 then
    return jsonb_build_object('ok', false, 'error', 'Miz minimòm lan se 250 HTG.');
  end if;

  if coalesce(p_is_public, false) and coalesce(p_is_free, false) then
    return jsonb_build_object('ok', false, 'error', 'Defi piblik Pènalte yo dwe gen miz HTG.');
  end if;

  -- Lock profile row atomically to prevent double-debit race conditions
  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Pwofil jwè a pa jwenn.');
  end if;

  -- Prevent duplicate active Penalty room
  if exists (
    select 1 from public.penalty_rooms
    where (host_id = v_uid or guest_id = v_uid)
      and status in ('waiting', 'ready', 'playing')
  ) then
    return jsonb_build_object('ok', false, 'error', 'Ou deja gen yon chanm Pènalte aktif. Fini l oswa anile l anvan.');
  end if;

  if v_stake > 0 and v_profile.balance < v_stake then
    return jsonb_build_object('ok', false, 'error', 'Balans ou ensifizan pou miz sa a.');
  end if;

  if v_stake > 0 then
    update public.profiles
    set balance = balance - v_stake
    where id = v_uid
    returning balance into v_new_balance;
  else
    v_new_balance := v_profile.balance;
  end if;

  insert into public.penalty_rooms (
    code, host_id, host_username, host_avatar_url,
    is_public, is_free, stake, pot, fee, winner_payout, status
  )
  values (
    v_clean_code,
    v_uid,
    coalesce(nullif(trim(v_profile.username), ''), 'Jwè 1'),
    v_profile.avatar_url,
    coalesce(p_is_public, false),
    coalesce(p_is_free, false),
    v_stake,
    v_pot,
    v_fee,
    v_payout,
    'waiting'
  )
  returning * into v_room;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 2. Rantre nan yon chanm Pènalte (pa ID oswa pa Kòd)
--    Debi miz guest la yon sèl fwa epi mete chanm nan an eta 'ready'
--    pou guest la tann kreyatè a peze "Jwe" (start_penalty_room).
-- -------------------------------------------------------------------------
create or replace function public.join_penalty_room(
  p_room_id uuid default null,
  p_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_room public.penalty_rooms%rowtype;
  v_new_balance integer;
  v_clean_code text := upper(trim(coalesce(p_code, '')));
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe konekte pou antre nan yon chanm Pènalte.');
  end if;

  if p_room_id is not null then
    select * into v_room
    from public.penalty_rooms
    where id = p_room_id
    for update;
  elsif v_clean_code <> '' then
    select * into v_room
    from public.penalty_rooms
    where code = v_clean_code
    order by created_at desc
    limit 1
    for update;
  else
    return jsonb_build_object('ok', false, 'error', 'Bay kòd oswa ID chanm Pènalte la.');
  end if;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chanm Pènalte sa a pa egziste.');
  end if;

  if v_room.status <> 'waiting' then
    return jsonb_build_object('ok', false, 'error', 'Chanm sa a pa disponib ankò.');
  end if;

  if v_room.host_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'Ou pa ka antre nan pwòp defi pa w.');
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Pwofil jwè a pa jwenn.');
  end if;

  -- Prevent joining if guest already has another active Penalty room
  if exists (
    select 1 from public.penalty_rooms
    where id <> v_room.id
      and (host_id = v_uid or guest_id = v_uid)
      and status in ('waiting', 'ready', 'playing')
  ) then
    return jsonb_build_object('ok', false, 'error', 'Ou deja gen yon lòt chanm Pènalte aktif.');
  end if;

  if v_room.stake > 0 and v_profile.balance < v_room.stake then
    return jsonb_build_object('ok', false, 'error', 'Balans ou ensifizan pou aksepte miz sa a.');
  end if;

  if v_room.stake > 0 then
    update public.profiles
    set balance = balance - v_room.stake
    where id = v_uid
    returning balance into v_new_balance;
  else
    v_new_balance := v_profile.balance;
  end if;

  update public.penalty_rooms
  set
    guest_id = v_uid,
    guest_username = coalesce(nullif(trim(v_profile.username), ''), 'Jwè 2'),
    guest_avatar_url = v_profile.avatar_url,
    status = 'ready',
    updated_at = now()
  where id = v_room.id
  returning * into v_room;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 3. Lanse match Pènalte la (Host sèlman: 'ready' -> 'playing')
--    Tou de jwè yo demare match Pènalte 1v1 la an menm tan atravè Realtime.
-- -------------------------------------------------------------------------
create or replace function public.start_penalty_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.penalty_rooms%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_room
  from public.penalty_rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chanm Pènalte sa a pa jwenn.');
  end if;

  if v_room.host_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Se kreyatè a sèlman ki ka lanse match la.');
  end if;

  -- Idempotent guard if already playing
  if v_room.status = 'playing' then
    return jsonb_build_object('ok', true, 'already_started', true, 'room', to_jsonb(v_room));
  end if;

  if v_room.status <> 'ready' or v_room.guest_id is null then
    return jsonb_build_object('ok', false, 'error', 'Ap tann advèsè a antre anvan ou lanse.');
  end if;

  update public.penalty_rooms
  set
    status = 'playing',
    started_at = now(),
    updated_at = now()
  where id = v_room.id
  returning * into v_room;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room)
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 4. Anile / Kite yon chanm Pènalte ki 'waiting' oswa 'ready'
--    - Host anile ('waiting' -> 'cancelled'): ranbouse miz Host.
--    - Host anile ('ready' -> 'cancelled'): ranbouse tou de (Host ak Guest).
--    - Guest kite ('ready' -> 'waiting'): ranbouse Guest, libere chanm lan pou Host.
-- -------------------------------------------------------------------------
create or replace function public.cancel_penalty_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.penalty_rooms%rowtype;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_room
  from public.penalty_rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chanm Pènalte sa a pa jwenn.');
  end if;

  if v_uid <> v_room.host_id and v_uid <> v_room.guest_id then
    return jsonb_build_object('ok', false, 'error', 'Ou pa otorize pou anile chanm sa a.');
  end if;

  -- Idempotent guard if already closed/playing
  if v_room.status not in ('waiting', 'ready') then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'already_closed', true,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  -- Case A: Guest leaves while waiting for Host launch -> refund guest & reopen room
  if v_uid = v_room.guest_id and v_room.status = 'ready' then
    update public.penalty_rooms
    set
      guest_id = null,
      guest_username = null,
      guest_avatar_url = null,
      status = 'waiting',
      updated_at = now()
    where id = v_room.id
    returning * into v_room;

    if v_room.stake > 0 then
      update public.profiles
      set balance = balance + v_room.stake
      where id = v_uid
      returning balance into v_new_balance;
    else
      select balance into v_new_balance from public.profiles where id = v_uid;
    end if;

    return jsonb_build_object(
      'ok', true,
      'guest_left', true,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  -- Case B: Host cancels ('waiting' or 'ready') -> refund host (and guest if joined)
  if v_uid <> v_room.host_id then
    return jsonb_build_object('ok', false, 'error', 'Se kreyatè a sèlman ki ka anile chanm sa a.');
  end if;

  update public.penalty_rooms
  set status = 'cancelled', finished_at = now(), updated_at = now()
  where id = v_room.id
  returning * into v_room;

  if v_room.stake > 0 then
    update public.profiles
    set balance = balance + v_room.stake
    where id = v_room.host_id;

    if v_room.guest_id is not null then
      update public.profiles
      set balance = balance + v_room.stake
      where id = v_room.guest_id;
    end if;
  end if;

  select balance into v_new_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 5. Fini yon match Pènalte multijwè & peye ganyan an (90% pòt) oswa ranbouse si egalite
--    Idempotan: yon sèl peman / ranbousman posib pa match.
-- -------------------------------------------------------------------------
create or replace function public.finish_penalty_room(
  p_room_id uuid,
  p_host_score integer,
  p_guest_score integer,
  p_sudden_death boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.penalty_rooms%rowtype;
  v_h integer := greatest(0, coalesce(p_host_score, 0));
  v_g integer := greatest(0, coalesce(p_guest_score, 0));
  v_winner uuid := null;
  v_status text;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_room
  from public.penalty_rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chanm Pènalte sa a pa jwenn.');
  end if;

  if v_uid <> v_room.host_id and v_uid <> v_room.guest_id then
    return jsonb_build_object('ok', false, 'error', 'Ou pa patisipe nan match sa a.');
  end if;

  -- Idempotent guard
  if v_room.status <> 'playing' then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'already_settled', true,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  if v_h > v_g then
    v_winner := v_room.host_id;
    v_status := 'finished';
  elsif v_g > v_h then
    v_winner := v_room.guest_id;
    v_status := 'finished';
  else
    v_winner := null;
    v_status := 'draw';
  end if;

  update public.penalty_rooms
  set
    host_score = v_h,
    guest_score = v_g,
    went_to_sudden_death = coalesce(p_sudden_death, false),
    winner_id = v_winner,
    status = v_status,
    finished_at = now(),
    updated_at = now()
  where id = v_room.id
  returning * into v_room;

  if v_room.stake > 0 then
    if v_status = 'draw' then
      update public.profiles set balance = balance + v_room.stake where id = v_room.host_id;
      if v_room.guest_id is not null then
        update public.profiles set balance = balance + v_room.stake where id = v_room.guest_id;
      end if;
    elsif v_winner is not null then
      update public.profiles set balance = balance + v_room.winner_payout where id = v_winner;
    end if;
  end if;

  select balance into v_new_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

-- -------------------------------------------------------------------------
-- 6. Abandòn otomatik (Forfeit) nan match Pènalte multijwè
--    Advèsè a genyen otomatikman & touche winner_payout (90% pòt) si gen miz.
--    Idempotan: peye yon sèl fwa sèlman.
-- -------------------------------------------------------------------------
create or replace function public.forfeit_penalty_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.penalty_rooms%rowtype;
  v_winner uuid;
  v_new_balance integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sesyon pa valid.');
  end if;

  select * into v_room
  from public.penalty_rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Chanm Pènalte sa a pa jwenn.');
  end if;

  if v_uid <> v_room.host_id and v_uid <> v_room.guest_id then
    return jsonb_build_object('ok', false, 'error', 'Ou pa patisipe nan match sa a.');
  end if;

  if v_room.status <> 'playing' then
    select balance into v_new_balance from public.profiles where id = v_uid;
    return jsonb_build_object(
      'ok', true,
      'already_settled', true,
      'room', to_jsonb(v_room),
      'new_balance', v_new_balance
    );
  end if;

  v_winner := case when v_uid = v_room.host_id then v_room.guest_id else v_room.host_id end;

  update public.penalty_rooms
  set
    status = 'forfeited',
    winner_id = v_winner,
    forfeited_by = v_uid,
    finished_at = now(),
    updated_at = now()
  where id = v_room.id
  returning * into v_room;

  if v_room.stake > 0 and v_winner is not null then
    update public.profiles
    set balance = balance + v_room.winner_payout
    where id = v_winner;
  end if;

  select balance into v_new_balance from public.profiles where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'room', to_jsonb(v_room),
    'new_balance', v_new_balance
  );
end;
$$;

revoke all on function public.create_penalty_room(integer, text, boolean, boolean) from public;
grant execute on function public.create_penalty_room(integer, text, boolean, boolean) to authenticated;

revoke all on function public.join_penalty_room(uuid, text) from public;
grant execute on function public.join_penalty_room(uuid, text) to authenticated;

revoke all on function public.start_penalty_room(uuid) from public;
grant execute on function public.start_penalty_room(uuid) to authenticated;

revoke all on function public.cancel_penalty_room(uuid) from public;
grant execute on function public.cancel_penalty_room(uuid) to authenticated;

revoke all on function public.finish_penalty_room(uuid, integer, integer, boolean) from public;
grant execute on function public.finish_penalty_room(uuid, integer, integer, boolean) to authenticated;

revoke all on function public.forfeit_penalty_room(uuid) from public;
grant execute on function public.forfeit_penalty_room(uuid) to authenticated;
