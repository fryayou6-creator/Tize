'use client';

import { computeBetBreakdown } from './gomoku-core';
import { supabase, SUPABASE_MISSING_CONFIG_MSG } from './supabase';
import {
  INITIAL_BALANCE,
  MIN_BET,
  OnlineRoomMove,
  Player,
  SupabaseRoom,
  SupabaseTransaction,
  UserProfile,
  WalletProvider,
  WalletRequestType,
} from './types';

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Imèl oswa modpas la pa kòrèk.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'Imèl sa a deja gen yon kont Tizè.';
  }
  if (lower.includes('password should be at least')) {
    return 'Modpas la dwe gen omwen 6 karaktè.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tanpri konfime imèl ou anvan ou konekte.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Adrès imèl sa a pa valid.';
  }
  return message || 'Yon erè rive. Tanpri eseye ankò.';
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  username: string
): Promise<{ profile: UserProfile | null; needsConfirmation?: boolean; error?: string }> {
  if (!supabase) return { profile: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const cleanUsername = username.trim().slice(0, 28);
  if (cleanUsername.length < 2) {
    return { profile: null, error: 'Non jwè a dwe gen omwen 2 karaktè.' };
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { username: cleanUsername },
    },
  });

  if (error) {
    return { profile: null, error: translateAuthError(error.message) };
  }

  if (!data.user) {
    return { profile: null, error: 'Nou pa rive kreye kont lan. Eseye ankò.' };
  }

  if (!data.session) {
    return { profile: null, needsConfirmation: true };
  }

  const profile = await loadOrCreateProfile(data.user.id, data.user.email, cleanUsername);
  if (!profile) {
    return { profile: null, error: 'Kont lan kreye, men nou pa ka chaje pwofil la.' };
  }

  return { profile };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ profile: UserProfile | null; error?: string }> {
  if (!supabase) return { profile: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { profile: null, error: translateAuthError(error.message) };
  }

  if (!data.user) {
    return { profile: null, error: 'Nou pa ka konekte ak kont sa a.' };
  }

  const fallbackName =
    (data.user.user_metadata?.username as string | undefined) ||
    data.user.email?.split('@')[0] ||
    'Jwè Tizè';

  const profile = await loadOrCreateProfile(data.user.id, data.user.email, fallbackName);
  if (!profile) {
    return { profile: null, error: 'Nou pa ka chaje pwofil ou nan Supabase.' };
  }

  return { profile };
}

export async function signOutAccount(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function fetchProfileById(
  userId: string,
  email?: string
): Promise<UserProfile | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, balance, is_admin')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: String(data.id),
    username: String(data.username || 'Jwè Tizè'),
    balance: Number(data.balance ?? 0),
    is_admin: Boolean(data.is_admin),
    email,
  };
}

export async function loadOrCreateProfile(
  userId: string,
  email?: string,
  preferredUsername?: string
): Promise<UserProfile | null> {
  if (!supabase) return null;

  const existing = await fetchProfileById(userId, email);
  if (existing) return existing;

  const username = (
    preferredUsername ||
    email?.split('@')[0] ||
    `Jwè_${userId.slice(0, 4)}`
  )
    .trim()
    .slice(0, 28);

  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      username,
      balance: INITIAL_BALANCE,
      is_admin: false,
    })
    .select('id, username, balance, is_admin')
    .single();

  if (error || !data) {
    // Retry read in case a DB trigger already created the row concurrently
    return fetchProfileById(userId, email);
  }

  return {
    id: String(data.id),
    username: String(data.username),
    balance: Number(data.balance ?? INITIAL_BALANCE),
    is_admin: Boolean(data.is_admin),
    email,
  };
}

// =========================================================================
// REAL-TIME ONLINE BETTING ROOMS (rooms table)
// =========================================================================

function normalizeRoomRow(row: Record<string, unknown>): SupabaseRoom {
  const rawMoves = Array.isArray(row.moves) ? row.moves : [];
  const moves: OnlineRoomMove[] = rawMoves
    .filter(
      (m): m is Record<string, unknown> =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as Record<string, unknown>).row === 'number' &&
        typeof (m as Record<string, unknown>).col === 'number'
    )
    .map((m) => ({
      row: Number(m.row),
      col: Number(m.col),
      player: Number(m.player) === 2 ? 2 : 1,
      moveNumber: Number(m.moveNumber ?? 0),
      timestamp: Number(m.timestamp ?? Date.now()),
    }));

  const statusVal = String(row.status || 'waiting');
  const status: 'waiting' | 'playing' | 'finished' =
    statusVal === 'playing' || statusVal === 'finished' ? statusVal : 'waiting';

  return {
    id: String(row.id),
    code: String(row.code || '').toUpperCase(),
    host_id: String(row.host_id),
    guest_id: row.guest_id ? String(row.guest_id) : null,
    host_username: String(row.host_username || 'Nwa'),
    guest_username: row.guest_username ? String(row.guest_username) : null,
    stake: Number(row.stake ?? MIN_BET),
    pot: Number(row.pot ?? Number(row.stake ?? MIN_BET) * 2),
    fee: Number(row.fee ?? 0),
    winner_payout: Number(row.winner_payout ?? 0),
    status,
    moves,
    current_turn: Number(row.current_turn) === 2 ? 2 : 1,
    winner_id: row.winner_id ? String(row.winner_id) : null,
    turn_started_at: row.turn_started_at ? String(row.turn_started_at) : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function createSupabaseRoom(
  profile: UserProfile,
  stake: number
): Promise<{ room: SupabaseRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const safeStake = Math.floor(stake);
  if (!Number.isFinite(safeStake) || safeStake < MIN_BET) {
    return { room: null, error: `Miz minimòm nan se ${MIN_BET} HTG.` };
  }
  if (safeStake > profile.balance) {
    return { room: null, error: 'Ou pa gen ase kòb nan balans ou pou miz sa a.' };
  }

  const breakdown = computeBetBreakdown(safeStake, true);
  const code = generateRoomCode();

  const { data, error } = await supabase
    .from('rooms')
    .insert({
      code,
      host_id: profile.id,
      host_username: profile.username,
      stake: breakdown.stake,
      pot: breakdown.pot,
      fee: breakdown.fee,
      winner_payout: breakdown.winnerPayout,
      status: 'waiting',
      moves: [],
      current_turn: 1,
    })
    .select('*')
    .single();

  if (error || !data) {
    return {
      room: null,
      error: error?.message || 'Nou pa rive kreye chanm nan sou sèvè a.',
    };
  }

  return { room: normalizeRoomRow(data as Record<string, unknown>) };
}

export async function joinSupabaseRoom(
  code: string,
  profile: UserProfile
): Promise<{ room: SupabaseRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const normalized = code.trim().toUpperCase();
  if (normalized.length < 4) {
    return { room: null, error: 'Kòd chanm nan dwe gen omwen 4 karaktè.' };
  }

  const { data: found, error: findError } = await supabase
    .from('rooms')
    .select('*')
    .eq('code', normalized)
    .maybeSingle();

  if (findError) {
    return { room: null, error: findError.message };
  }

  if (!found) {
    return {
      room: null,
      error: 'Nou pa jwenn chanm sa a. Verifye kòd la oswa kreye yon nouvo chanm.',
    };
  }

  const existing = normalizeRoomRow(found as Record<string, unknown>);

  // Host rejoining own room
  if (existing.host_id === profile.id) {
    return { room: existing };
  }

  // Guest rejoining own room
  if (existing.guest_id === profile.id) {
    return { room: existing };
  }

  if (existing.guest_id && existing.guest_id !== profile.id) {
    return { room: null, error: 'Chanm sa a deja plen (2 jwè).' };
  }

  if (existing.status !== 'waiting') {
    return { room: null, error: 'Pati nan chanm sa a deja kòmanse oswa fini.' };
  }

  if (existing.stake > profile.balance) {
    return {
      room: null,
      error: `Chanm sa a mande ${existing.stake} HTG, men balans ou se ${profile.balance} HTG.`,
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from('rooms')
    .update({
      guest_id: profile.id,
      guest_username: profile.username,
      status: 'playing',
      updated_at: new Date().toISOString(),
    })
    .eq('id', existing.id)
    .is('guest_id', null)
    .select('*')
    .single();

  if (updateError || !updated) {
    return {
      room: null,
      error: 'Nou pa rive antre nan chanm nan. Petèt yon lòt jwè deja pran plas la.',
    };
  }

  return { room: normalizeRoomRow(updated as Record<string, unknown>) };
}

export async function appendSupabaseMove(
  roomId: string,
  nextMoves: OnlineRoomMove[],
  nextTurn: Player
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { error } = await supabase
    .from('rooms')
    .update({
      moves: nextMoves,
      current_turn: nextTurn,
      updated_at: new Date().toISOString(),
    })
    .eq('id', roomId);

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function finishSupabaseMatch(
  roomId: string,
  winnerId: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { error } = await supabase.rpc('finish_match', {
    p_room_id: roomId,
    p_winner_id: winnerId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export function subscribeToSupabaseRoom(
  code: string,
  onRoomEvent: (room: SupabaseRoom) => void
): () => void {
  if (!supabase) return () => {};
  const normalized = code.trim().toUpperCase();

  const channel = supabase
    .channel(`tize-room-${normalized}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'rooms',
        filter: `code=eq.${normalized}`,
      },
      (payload) => {
        if (payload.new) {
          onRoomEvent(normalizeRoomRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'rooms',
        filter: `code=eq.${normalized}`,
      },
      (payload) => {
        if (payload.new) {
          onRoomEvent(normalizeRoomRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

// =========================================================================
// TRANSACTIONS & ADMIN PANEL (transactions table + approve_deposit RPC)
// =========================================================================

export async function submitSupabaseTransaction(params: {
  userId: string;
  type: WalletRequestType;
  provider: WalletProvider;
  phone: string;
  amount: number;
  reference: string;
}): Promise<{ tx: SupabaseTransaction | null; error?: string }> {
  if (!supabase) return { tx: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const safeAmount = Math.floor(params.amount);
  if (!Number.isFinite(safeAmount) || safeAmount < MIN_BET) {
    return { tx: null, error: `Montan minimòm nan se ${MIN_BET} HTG.` };
  }

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      user_id: params.userId,
      type: params.type,
      provider: params.provider,
      phone: params.phone,
      amount: safeAmount,
      reference: params.reference,
      status: 'pending',
    })
    .select('*')
    .single();

  if (error || !data) {
    return {
      tx: null,
      error: error?.message || 'Nou pa rive voye demann lan. Eseye ankò.',
    };
  }

  return { tx: data as SupabaseTransaction };
}

export async function fetchMySupabaseTransactions(
  userId: string
): Promise<SupabaseTransaction[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) return [];
  return data as SupabaseTransaction[];
}

export async function fetchPendingAdminTransactions(): Promise<{
  items: SupabaseTransaction[];
  error?: string;
}> {
  if (!supabase) return { items: [], error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase
    .from('transactions')
    .select('*, profiles(username)')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (error) {
    return { items: [], error: error.message };
  }

  return { items: (data ?? []) as SupabaseTransaction[] };
}

export async function approveDepositRpc(
  txId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { error } = await supabase.rpc('approve_deposit', {
    p_tx_id: txId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function updateTransactionStatus(
  txId: string,
  status: 'approved' | 'rejected'
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { error } = await supabase
    .from('transactions')
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', txId)
    .eq('status', 'pending');

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}
