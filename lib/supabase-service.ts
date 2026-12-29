'use client';

import { computeBetBreakdown } from './gomoku-core';
import {
  supabase,
  supabaseAnonKey,
  supabaseUrl,
  SUPABASE_MISSING_CONFIG_MSG,
} from './supabase';
import {
  INITIAL_BALANCE,
  MIN_BET,
  OnlineRoomMove,
  Player,
  PlayerBadgeInfo,
  SupabaseRoom,
  SupabaseTransaction,
  UserProfile,
  WalletProvider,
  WalletRequestType,
} from './types';

let realtimeChannelSeq = 0;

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
    .select('id, username, balance, is_admin, avatar_url')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    const lower = (error.message || '').toLowerCase();
    // Safe fallback if avatar_url column hasn't been migrated yet
    if (lower.includes('avatar_url')) {
      const retry = await supabase
        .from('profiles')
        .select('id, username, balance, is_admin')
        .eq('id', userId)
        .maybeSingle();
      if (retry.error || !retry.data) return null;
      return {
        id: String(retry.data.id),
        username: String(retry.data.username || 'Jwè Tizè'),
        balance: Number(retry.data.balance ?? 0),
        is_admin: Boolean(retry.data.is_admin),
        email,
        avatar_url: null,
      };
    }
    return null;
  }

  if (!data) return null;

  return {
    id: String(data.id),
    username: String(data.username || 'Jwè Tizè'),
    balance: Number(data.balance ?? 0),
    is_admin: Boolean(data.is_admin),
    email,
    avatar_url: data.avatar_url ? String(data.avatar_url) : null,
  };
}

export async function fetchProfilesByIds(
  userIds: string[]
): Promise<Record<string, PlayerBadgeInfo>> {
  const result: Record<string, PlayerBadgeInfo> = {};
  if (!supabase) return result;

  const uniqueIds = Array.from(
    new Set(userIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return result;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, avatar_url')
    .in('id', uniqueIds);

  if (error) {
    const lower = (error.message || '').toLowerCase();
    if (lower.includes('avatar_url')) {
      console.warn('[Tizè fetchProfilesByIds] Kolòn avatar_url poko egziste nan profiles.');
      const retry = await supabase
        .from('profiles')
        .select('id, username')
        .in('id', uniqueIds);
      if (!retry.error && Array.isArray(retry.data)) {
        for (const row of retry.data) {
          const id = String(row.id);
          result[id] = {
            id,
            username: String(row.username || 'Jwè Tizè'),
            avatar_url: null,
          };
        }
      }
      return result;
    }
    console.error('[Tizè fetchProfilesByIds] Erè:', error);
    return result;
  }

  if (Array.isArray(data)) {
    for (const row of data) {
      const id = String(row.id);
      result[id] = {
        id,
        username: String(row.username || 'Jwè Tizè'),
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
      };
    }
  }

  return result;
}

export async function updateProfileDetails(
  userId: string,
  updates: { username?: string; avatar_url?: string | null },
  email?: string
): Promise<{ profile: UserProfile | null; error?: string }> {
  if (!supabase) return { profile: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const payload: Record<string, unknown> = {};
  if (updates.username !== undefined) {
    const cleanName = updates.username.trim();
    if (cleanName.length < 2) {
      return {
        profile: null,
        error: 'Non itilizatè (username) la pa ka vid (minimòm 2 karaktè).',
      };
    }
    if (cleanName.length > 28) {
      return {
        profile: null,
        error: 'Non itilizatè (username) la pa ka depase 28 karaktè.',
      };
    }
    payload.username = cleanName;
  }
  if (updates.avatar_url !== undefined) {
    payload.avatar_url = updates.avatar_url;
  }

  if (Object.keys(payload).length === 0) {
    return { profile: null, error: 'Pa gen okenn chanjman pou sove.' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select('id, username, balance, is_admin, avatar_url')
    .single();

  if (error || !data) {
    console.error('[Tizè updateProfileDetails] Erè Supabase:', error);
    return {
      profile: null,
      error:
        error?.message ||
        'Nou pa rive mete pwofil la ajou sou Supabase. Verifye RLS tab profiles la.',
    };
  }

  return {
    profile: {
      id: String(data.id),
      username: String(data.username || 'Jwè Tizè'),
      balance: Number(data.balance ?? 0),
      is_admin: Boolean(data.is_admin),
      email,
      avatar_url: data.avatar_url ? String(data.avatar_url) : null,
    },
  };
}

const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export async function uploadProfileAvatar(
  userId: string,
  file: File,
  email?: string
): Promise<{ profile: UserProfile | null; publicUrl?: string; error?: string }> {
  if (!supabase) return { profile: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const ext = ALLOWED_AVATAR_TYPES[file.type];
  if (!ext) {
    return {
      profile: null,
      error: 'Fòma imaj la pa sipòte. Chwazi JPG, PNG, WEBP oswa GIF.',
    };
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return {
      profile: null,
      error: 'Imaj la twò gwo. Gwosè maksimòm lan se 5 MB.',
    };
  }

  const filePath = `${userId}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    console.error('[Tizè uploadProfileAvatar] Erè Storage avatars:', uploadError);
    return {
      profile: null,
      error:
        uploadError.message ||
        'Nou pa rive upload foto profil la nan Storage bucket "avatars" la.',
    };
  }

  const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const publicUrl = urlData?.publicUrl?.trim();
  if (!publicUrl) {
    return {
      profile: null,
      error: 'Nou pa rive jwenn lyen piblik (publicUrl) foto profil la.',
    };
  }

  const updated = await updateProfileDetails(
    userId,
    { avatar_url: publicUrl },
    email
  );
  if (updated.error || !updated.profile) {
    return {
      profile: null,
      error:
        updated.error ||
        'Foto a upload men nou pa rive sove avatar_url la nan tab profiles la.',
    };
  }

  return { profile: updated.profile, publicUrl };
}

export function subscribeToMyProfile(
  userId: string,
  onBalanceUpdate: (newBalance: number) => void
): () => void {
  if (!supabase || !userId) return () => {};

  const channel = supabase
    .channel(`tize-profile-${userId}-${++realtimeChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | null;
        if (!nextRow) return;
        const parsed = Number(nextRow.balance);
        if (Number.isFinite(parsed)) {
          onBalanceUpdate(parsed);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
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
    .select('id, username, balance, is_admin, avatar_url')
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
    avatar_url: data.avatar_url ? String(data.avatar_url) : null,
  };
}

// =========================================================================
// REAL-TIME ONLINE BETTING ROOMS (rooms table + atomic RPCs)
// =========================================================================

export function normalizeRoomCode(code: string): string {
  return code.trim().replace(/\s+/g, '').toUpperCase();
}

function formatRoomRpcError(
  error: { code?: string; message?: string } | null | undefined,
  rpcName: string,
  fallbackMsg: string
): string {
  const raw = error?.message || '';
  const lower = raw.toLowerCase();

  if (
    error?.code === 'PGRST202' ||
    error?.code === '42883' ||
    lower.includes('could not find the function')
  ) {
    return `Fonksyon Supabase "${rpcName}" poko kreye nan baz done a. Tanpri kouri script supabase/schema.sql la nan Supabase SQL Editor.`;
  }

  if (
    lower.includes("could not find the 'fee' column") ||
    lower.includes("could not find the 'winner_payout' column") ||
    lower.includes("could not find the 'winner_username' column") ||
    lower.includes("could not find the 'payout' column") ||
    lower.includes("could not find the 'finished_at' column") ||
    lower.includes("could not find the 'pot' column")
  ) {
    return `Estrikti tab "rooms" nan Supabase bezwen mete ajou. Tanpri kouri migrasyon supabase/schema.sql la nan Supabase SQL Editor. (${raw})`;
  }

  if (error?.code === 'PGRST301' || lower.includes('jwt') || lower.includes('not authenticated')) {
    return 'Sesyon ou ekspire. Tanpri rekonekte anvan ou kontinye.';
  }

  return raw || fallbackMsg;
}

function extractRpcNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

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
  const status:
    | 'waiting'
    | 'pending_host'
    | 'playing'
    | 'finished'
    | 'cancelled'
    | 'expired' =
    statusVal === 'pending_host' ||
    statusVal === 'playing' ||
    statusVal === 'finished' ||
    statusVal === 'cancelled' ||
    statusVal === 'expired'
      ? statusVal
      : 'waiting';

  const stake = Number(row.stake ?? MIN_BET);
  const breakdown = computeBetBreakdown(stake, true);
  const rawPot = extractRpcNumber(row.pot);
  const rawFee = extractRpcNumber(row.fee);
  const rawWinnerPayout = extractRpcNumber(row.winner_payout);
  const rawPayout = extractRpcNumber(row.payout);
  const resolvedPayout =
    rawWinnerPayout !== null && rawWinnerPayout > 0
      ? rawWinnerPayout
      : rawPayout !== null && rawPayout > 0
      ? rawPayout
      : breakdown.winnerPayout;

  // Never allow guest_id / player_o to overwrite host_id / player_x
  const hostId = String(row.host_id || row.player_x || '').trim();
  const candidateGuestId = row.guest_id
    ? String(row.guest_id).trim()
    : row.player_o
    ? String(row.player_o).trim()
    : '';
  const guestId =
    candidateGuestId.length > 0 && candidateGuestId !== hostId
      ? candidateGuestId
      : null;

  const hostUsername = String(row.host_username || 'Nwa').trim() || 'Nwa';
  const guestUsername =
    guestId && row.guest_username
      ? String(row.guest_username).trim() || 'Wouj'
      : guestId
      ? 'Wouj'
      : null;

  const winnerId =
    row.winner_id && String(row.winner_id).trim().length > 0
      ? String(row.winner_id).trim()
      : null;
  const rawWinnerUsername =
    row.winner_username && String(row.winner_username).trim().length > 0
      ? String(row.winner_username).trim()
      : null;
  const winnerUsername =
    rawWinnerUsername ??
    (winnerId && winnerId === hostId
      ? hostUsername
      : winnerId && guestId && winnerId === guestId
      ? guestUsername
      : null);

  const rawFinishedAt =
    row.finished_at && String(row.finished_at).trim().length > 0
      ? String(row.finished_at).trim()
      : null;

  return {
    id: String(row.id),
    code: normalizeRoomCode(String(row.code || '')),
    host_id: hostId,
    guest_id: guestId,
    host_username: hostUsername,
    guest_username: guestUsername,
    stake: breakdown.stake,
    pot: rawPot !== null && rawPot > 0 ? rawPot : breakdown.pot,
    fee: rawFee !== null && rawFee > 0 ? rawFee : breakdown.fee,
    winner_payout: resolvedPayout,
    payout: resolvedPayout,
    status,
    is_public: Boolean(row.is_public),
    expires_at: row.expires_at ? String(row.expires_at) : null,
    moves,
    current_turn: Number(row.current_turn) === 2 ? 2 : 1,
    winner_id: winnerId,
    winner_username: winnerUsername,
    finished_at: rawFinishedAt,
    turn_started_at: row.turn_started_at ? String(row.turn_started_at) : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function parseRoomRpcResponse(data: unknown): {
  room: SupabaseRoom | null;
  newBalance: number | null;
  rejoined?: boolean;
} {
  if (!data || typeof data !== 'object') {
    return { room: null, newBalance: null };
  }
  const rec = data as Record<string, unknown>;
  const newBalance = extractRpcNumber(rec.new_balance ?? rec.balance);
  const rejoined = typeof rec.rejoined === 'boolean' ? rec.rejoined : undefined;

  if (rec.room && typeof rec.room === 'object') {
    return {
      room: normalizeRoomRow(rec.room as Record<string, unknown>),
      newBalance,
      rejoined,
    };
  }

  if (rec.id && rec.code) {
    return {
      room: normalizeRoomRow(rec),
      newBalance,
      rejoined,
    };
  }

  return { room: null, newBalance, rejoined };
}

export async function createSupabaseRoom(
  profile: UserProfile,
  stake: number,
  isPublic = false
): Promise<{ room: SupabaseRoom | null; newBalance?: number | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const safeStake = Math.floor(stake);
  const isFreePrivate = !isPublic && safeStake === 0;
  if (!isFreePrivate && (!Number.isFinite(safeStake) || safeStake < MIN_BET)) {
    return { room: null, error: `Miz minimòm nan se ${MIN_BET} HTG.` };
  }
  if (!isFreePrivate && safeStake > profile.balance) {
    return { room: null, error: 'Ou pa gen ase kòb nan balans ou pou miz sa a.' };
  }

  let lastError: { code?: string; message?: string } | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateRoomCode();
    const { data, error: rpcErr } = await supabase.rpc('create_room', {
      p_stake: isFreePrivate ? 0 : safeStake,
      p_code: code,
      p_is_public: isPublic,
      p_is_free: isFreePrivate,
    });
    let finalData = data;
    let error = rpcErr;

    // Single safe compatibility fallback ONLY if DB schema still has old 3-arg create_room
    if (error) {
      const lower = (error.message || '').toLowerCase();
      if (lower.includes('p_is_free') || error.code === 'PGRST202') {
        const retry = await supabase.rpc('create_room', {
          p_stake: isFreePrivate ? 0 : safeStake,
          p_code: code,
          p_is_public: isPublic,
        });
        finalData = retry.data;
        error = retry.error;
      }
    }

    if (!error) {
      if (finalData && typeof finalData === 'object') {
        const rec = finalData as Record<string, unknown>;
        if (rec.ok === false) {
          const rpcErrorMsg =
            typeof rec.error === 'string' && rec.error.trim().length > 0
              ? rec.error.trim()
              : 'Nou pa rive kreye chanm nan sou sèvè a.';
          console.error('[Tizè create_room] data.error:', rec);
          return {
            room: null,
            error: rpcErrorMsg,
          };
        }
      }
      const parsed = parseRoomRpcResponse(finalData);
      if (parsed.room) {
        return { room: parsed.room, newBalance: parsed.newBalance };
      }
      console.error('[Tizè create_room] Repons RPC pa gen chanm valid:', finalData);
      return {
        room: null,
        error: 'Sèvè a pa retounen enfòmasyon chanm nan. Eseye ankò.',
      };
    }

    lastError = error;
    // Retry only on unique room code collision
    if (error.code === '23505') {
      continue;
    }
    break;
  }

  console.error('[Tizè create_room] Erè RPC:', lastError);
  const rawLastMsg = (lastError?.message || '').toLowerCase();
  if (
    isFreePrivate &&
    (rawLastMsg.includes('250') ||
      rawLastMsg.includes('rooms_stake_check') ||
      rawLastMsg.includes('stake'))
  ) {
    return {
      room: null,
      error:
        'Baz done Supabase la poko mete ajou pou Pati Prive Gratis (0 HTG). Kouri nouvo script supabase/schema.sql la nan Supabase SQL Editor.',
    };
  }
  return {
    room: null,
    error: formatRoomRpcError(
      lastError,
      'create_room',
      'Nou pa rive kreye chanm nan sou sèvè a.'
    ),
  };
}

export async function joinSupabaseRoom(
  code: string,
  _profile: UserProfile
): Promise<{
  ok: boolean;
  room: SupabaseRoom | null;
  newBalance?: number | null;
  rejoined?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const normalized = normalizeRoomCode(code);
  if (normalized.length < 4) {
    return { ok: false, room: null, error: 'Kòd chanm nan dwe gen omwen 4 karaktè.' };
  }

  const { data, error } = await supabase.rpc('join_room_by_code', {
    p_code: normalized,
  });

  if (error) {
    console.error('[Tizè join_room_by_code] Erè Supabase/RPC:', error);
    return {
      ok: false,
      room: null,
      error: error.message || 'Erè Supabase pandan apèl join_room_by_code.',
    };
  }

  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (rec.ok === false) {
      const rpcErrorMsg =
        typeof rec.error === 'string' && rec.error.trim().length > 0
          ? rec.error
          : 'Erè: join_room_by_code retounen ok=false san mesaj.';
      console.error('[Tizè join_room_by_code] data.error:', rec);
      return {
        ok: false,
        room: null,
        error: rpcErrorMsg,
      };
    }
  }

  const parsed = parseRoomRpcResponse(data);
  if (!parsed.room) {
    const fallbackDataErr =
      data && typeof data === 'object' && typeof (data as Record<string, unknown>).error === 'string'
        ? String((data as Record<string, unknown>).error)
        : 'Nou pa rive li enfòmasyon chanm nan nan repons join_room_by_code.';
    console.error('[Tizè join_room_by_code] Repons RPC pa gen chanm valid:', data);
    return {
      ok: false,
      room: null,
      error: fallbackDataErr,
    };
  }

  return {
    ok: true,
    room: parsed.room,
    newBalance: parsed.newBalance,
    rejoined: parsed.rejoined,
  };
}

export async function cancelSupabaseRoom(
  roomId: string,
  nextStatus: 'cancelled' | 'expired' = 'cancelled'
): Promise<{ ok: boolean; newBalance?: number | null; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  let { data, error } = await supabase.rpc('cancel_waiting_room', {
    p_room_id: roomId,
    p_next_status: nextStatus,
  });

  if (error) {
    const lower = (error.message || '').toLowerCase();
    if (lower.includes('p_next_status') || lower.includes('could not find the function')) {
      const retry = await supabase.rpc('cancel_waiting_room', {
        p_room_id: roomId,
      });
      data = retry.data;
      error = retry.error;
    }
  }

  if (error) {
    console.error('[Tizè cancel_waiting_room] Erè RPC:', error);
    return {
      ok: false,
      error: formatRoomRpcError(
        error,
        'cancel_waiting_room',
        'Nou pa rive anile chanm datant lan.'
      ),
    };
  }

  const newBalance =
    data && typeof data === 'object'
      ? extractRpcNumber((data as Record<string, unknown>).new_balance)
      : null;

  return { ok: true, newBalance };
}

export async function respondToPublicChallenge(
  roomId: string,
  accept: boolean
): Promise<{
  ok: boolean;
  room?: SupabaseRoom | null;
  newBalance?: number | null;
  status?: string;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.rpc('respond_to_challenge', {
    p_room_id: roomId,
    p_accept: accept,
  });

  if (error) {
    console.error('[Tizè respond_to_challenge] Erè RPC:', error);
    return {
      ok: false,
      error: formatRoomRpcError(
        error,
        'respond_to_challenge',
        error.message || 'Nou pa rive reponn defi piblik la.'
      ),
    };
  }

  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (rec.ok === false) {
      const msg =
        typeof rec.error === 'string' && rec.error.trim().length > 0
          ? rec.error.trim()
          : 'Nou pa rive reponn defi piblik la.';
      return { ok: false, error: msg };
    }

    const parsed = parseRoomRpcResponse(data);
    return {
      ok: true,
      room: parsed.room,
      newBalance: parsed.newBalance,
      status: typeof rec.status === 'string' ? rec.status : undefined,
    };
  }

  return { ok: true };
}

export async function fetchActivePublicChallenges(
  excludeUserId: string
): Promise<SupabaseRoom[] | null> {
  if (!supabase) return null;

  try {
    // Do NOT filter in SQL on optional columns (like is_public or expires_at) that may not exist
    // on older schemas. Query strictly status = 'waiting' + guest_id IS NULL, then filter safely.
    const { data, error } = await supabase
      .from('rooms')
      .select('*')
      .eq('status', 'waiting')
      .is('guest_id', null)
      .neq('host_id', excludeUserId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.warn('[Tizè fetchActivePublicChallenges] Erè:', error.message);
      return null;
    }

    if (!Array.isArray(data)) return null;
    const results: SupabaseRoom[] = [];

    for (const raw of data) {
      const row = raw as Record<string, unknown>;
      // Ensure neither guest_id nor legacy player_o is assigned
      const hasGuest = Boolean(row.guest_id && String(row.guest_id).trim().length > 0);
      const hasPlayerO = Boolean(row.player_o && String(row.player_o).trim().length > 0);
      if (hasGuest || hasPlayerO) continue;

      // Only skip if is_public column exists AND is explicitly false.
      // Keep rows where is_public is undefined, null, or true.
      const hasIsPublicCol = Object.prototype.hasOwnProperty.call(row, 'is_public');
      if (hasIsPublicCol && row.is_public === false) continue;

      const normalized = normalizeRoomRow(row);
      if (
        normalized.status !== 'waiting' ||
        normalized.guest_id ||
        normalized.host_id === excludeUserId
      ) {
        continue;
      }

      results.push(
        normalized.is_public === true ? normalized : { ...normalized, is_public: true }
      );
    }

    return results;
  } catch (err) {
    console.warn('[Tizè fetchActivePublicChallenges] Eksepsyon:', err);
    return null;
  }
}

export async function fetchMyActivePublicChallenge(
  userId: string
): Promise<SupabaseRoom | null> {
  if (!supabase || !userId) return null;

  // Do NOT filter by client clock expires_at in SQL; rely on DB status + server time check
  const { data, error } = await supabase
    .from('rooms')
    .select('*')
    .eq('host_id', userId)
    .eq('is_public', true)
    .in('status', ['waiting', 'pending_host'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    const lower = (error.message || '').toLowerCase();
    if (lower.includes('is_public') || lower.includes('expires_at')) {
      return null;
    }
    console.warn('[Tizè fetchMyActivePublicChallenge] Erè:', error.message);
    return null;
  }

  if (!data) return null;
  const normalized = normalizeRoomRow(data as Record<string, unknown>);
  if (
    normalized.is_public !== true ||
    normalized.host_id !== userId ||
    (normalized.status !== 'waiting' && normalized.status !== 'pending_host')
  ) {
    return null;
  }

  // Only hide by expires_at when authoritative server time confirms it is expired
  if (normalized.expires_at) {
    const serverOffsetMs = await fetchSupabaseServerTimeOffsetMs();
    if (
      serverOffsetMs !== null &&
      new Date(normalized.expires_at).getTime() <= Date.now() + serverOffsetMs
    ) {
      return null;
    }
  }
  return normalized;
}

export async function fetchMyActiveRoom(
  userId: string
): Promise<SupabaseRoom | null> {
  if (!supabase || !userId) return null;

  const { data, error } = await supabase
    .from('rooms')
    .select('*')
    .eq('host_id', userId)
    .in('status', ['waiting', 'pending_host', 'playing'])
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    console.warn('[Tizè fetchMyActiveRoom] Erè:', error.message);
    return null;
  }

  if (!Array.isArray(data) || data.length === 0) return null;

  const serverOffsetMs = await fetchSupabaseServerTimeOffsetMs();
  for (const raw of data) {
    const normalized = normalizeRoomRow(raw as Record<string, unknown>);
    if (normalized.host_id !== userId) continue;
    if (
      normalized.status !== 'waiting' &&
      normalized.status !== 'pending_host' &&
      normalized.status !== 'playing'
    ) {
      continue;
    }
    const isExpiredPublic =
      normalized.is_public === true &&
      Boolean(normalized.expires_at) &&
      serverOffsetMs !== null &&
      new Date(normalized.expires_at!).getTime() <= Date.now() + serverOffsetMs;
    if (isExpiredPublic) continue;
    return normalized;
  }

  return null;
}

export async function checkPublicRoomAvailabilityById(
  roomId: string
): Promise<{
  available: boolean;
  status?: string;
  expiresAt?: string | null;
}> {
  if (!supabase || !roomId) {
    return { available: false };
  }

  const { data, error } = await supabase
    .from('rooms')
    .select('id, status, expires_at')
    .eq('id', roomId)
    .single();

  if (error || !data) {
    return { available: false };
  }

  const status = String(data.status || '');
  const expiresAt = data.expires_at ? String(data.expires_at) : null;
  let isExpired = false;
  if (expiresAt) {
    const serverOffsetMs = await fetchSupabaseServerTimeOffsetMs();
    if (serverOffsetMs !== null) {
      isExpired = new Date(expiresAt).getTime() <= Date.now() + serverOffsetMs;
    }
  }

  if (status !== 'waiting' || isExpired) {
    return { available: false, status, expiresAt };
  }

  return { available: true, status, expiresAt };
}

export async function fetchSupabaseRoomByCode(
  code: string
): Promise<{ room: SupabaseRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const normalized = normalizeRoomCode(code);
  if (normalized.length < 4) return { room: null };

  const { data, error } = await supabase
    .from('rooms')
    .select('*')
    .eq('code', normalized)
    .maybeSingle();

  if (error) {
    console.error('[Tizè fetchSupabaseRoomByCode] Erè:', error);
    return { room: null, error: error.message };
  }

  if (!data) return { room: null };
  return { room: normalizeRoomRow(data as Record<string, unknown>) };
}

let cachedServerOffsetMs: number | null = null;
let cachedServerOffsetAtMs = 0;

export async function fetchSupabaseServerTimeOffsetMs(
  forceRefresh = false
): Promise<number | null> {
  if (!supabaseUrl || !supabaseAnonKey || typeof fetch !== 'function') {
    return null;
  }

  if (
    !forceRefresh &&
    cachedServerOffsetMs !== null &&
    Date.now() - cachedServerOffsetAtMs < 30_000
  ) {
    return cachedServerOffsetMs;
  }

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/`;
    const t0 = Date.now();
    const res = await fetch(endpoint, {
      method: 'HEAD',
      cache: 'no-store',
      headers: {
        apikey: supabaseAnonKey,
      },
    });
    const t1 = Date.now();
    const dateHeader = res.headers.get('date');
    if (!dateHeader) return cachedServerOffsetMs;
    const serverMs = Date.parse(dateHeader);
    if (!Number.isFinite(serverMs) || serverMs <= 0) return cachedServerOffsetMs;
    const localMid = (t0 + t1) / 2;
    const offset = Math.round(serverMs - localMid);
    cachedServerOffsetMs = offset;
    cachedServerOffsetAtMs = t1;
    return offset;
  } catch {
    return cachedServerOffsetMs;
  }
}

export async function appendSupabaseMove(
  roomId: string,
  nextMoves: OnlineRoomMove[],
  nextTurn: Player
): Promise<{
  ok: boolean;
  error?: string;
  serverTurnStartedAt?: string | null;
  serverUpdatedAt?: string | null;
}> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  // Do NOT send client-side turn_started_at / updated_at; let Supabase set now() server-side
  const { data, error } = await supabase
    .from('rooms')
    .update({
      moves: nextMoves,
      current_turn: nextTurn,
    })
    .eq('id', roomId)
    .select('turn_started_at, updated_at')
    .maybeSingle();

  if (error) {
    const lower = (error.message || '').toLowerCase();
    // Fallback if turn_started_at column hasn't been added yet
    if (lower.includes('turn_started_at')) {
      const { data: retryData, error: retryError } = await supabase
        .from('rooms')
        .update({
          moves: nextMoves,
          current_turn: nextTurn,
        })
        .eq('id', roomId)
        .select('updated_at')
        .maybeSingle();
      if (retryError) {
        console.error('[Tizè appendSupabaseMove retry] Erè:', retryError);
        return { ok: false, error: retryError.message };
      }
      const retryRow = retryData as Record<string, unknown> | null;
      return {
        ok: true,
        serverUpdatedAt: retryRow?.updated_at ? String(retryRow.updated_at) : null,
      };
    }
    console.error('[Tizè appendSupabaseMove] Erè:', error);
    return { ok: false, error: error.message };
  }

  const row = data as Record<string, unknown> | null;
  return {
    ok: true,
    serverTurnStartedAt: row?.turn_started_at ? String(row.turn_started_at) : null,
    serverUpdatedAt: row?.updated_at ? String(row.updated_at) : null,
  };
}

export async function settleSupabaseRoom(
  roomId: string,
  winnerId: string | null,
  winnerUsername: string | null,
  movesCount: number,
  reason: 'five_in_a_row' | 'timeout' | 'draw' = 'five_in_a_row'
): Promise<{
  ok: boolean;
  alreadyFinished?: boolean;
  winnerId?: string | null;
  winnerUsername?: string | null;
  winnerPayout?: number | null;
  payout?: number | null;
  finishedAt?: string | null;
  newBalance?: number | null;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const cleanWinnerId = winnerId && winnerId.trim().length > 0 ? winnerId.trim() : null;
  const cleanWinnerUsername =
    winnerUsername && winnerUsername.trim().length > 0 ? winnerUsername.trim() : null;

  if (reason === 'timeout') {
    if (!cleanWinnerId || !cleanWinnerUsername || movesCount < 1) {
      console.warn('[Tizè settle_room] Bloke forfè prematire (0 kou oswa san ganyan):', {
        roomId,
        winnerId: cleanWinnerId,
        winnerUsername: cleanWinnerUsername,
        movesCount,
      });
      return {
        ok: false,
        error: 'Pa ka deklare forfè tan fini anvan premye kou a jwe oswa san ganyan.',
      };
    }
  } else if (reason === 'five_in_a_row') {
    if (!cleanWinnerId || !cleanWinnerUsername || movesCount < 9) {
      console.warn('[Tizè settle_room] Bloke apèl prematire (< 9 kou oswa san ganyan):', {
        roomId,
        winnerId: cleanWinnerId,
        winnerUsername: cleanWinnerUsername,
        movesCount,
      });
      return {
        ok: false,
        error: `Enposib pou fini match la ak ${movesCount} kou (minimòm 9 kou nesesè).`,
      };
    }
  } else if (reason === 'draw' && movesCount < 2500) {
    console.warn('[Tizè settle_room] Bloke egalite prematire (< 2500 kou):', {
      roomId,
      movesCount,
    });
    return {
      ok: false,
      error: `Match la poko fini (${movesCount}/2500 kou).`,
    };
  }

  const { data, error } = await supabase.rpc('settle_room', {
    p_room_id: roomId,
    p_winner_id: cleanWinnerId,
    p_winner_username: cleanWinnerUsername,
  });

  if (error) {
    console.error('[Tizè settle_room] Erè RPC:', error);
    return {
      ok: false,
      error: formatRoomRpcError(
        error,
        'settle_room',
        error.message || 'Nou pa rive finalize rezilta pari a sou sèvè a.'
      ),
    };
  }

  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (rec.ok === false) {
      const msg =
        typeof rec.error === 'string' && rec.error.trim().length > 0
          ? rec.error.trim()
          : 'Nou pa rive finalize rezilta pari a sou sèvè a.';
      console.error('[Tizè settle_room] Refize pa sèvè a:', rec);
      return { ok: false, error: msg };
    }

    const payoutVal =
      extractRpcNumber(rec.payout) ?? extractRpcNumber(rec.winner_payout);

    return {
      ok: true,
      alreadyFinished: rec.status === 'already_finished',
      winnerId:
        typeof rec.winner_id === 'string'
          ? rec.winner_id
          : rec.winner_id === null
          ? null
          : cleanWinnerId,
      winnerUsername:
        typeof rec.winner_username === 'string'
          ? rec.winner_username
          : rec.winner_username === null
          ? null
          : cleanWinnerUsername,
      winnerPayout: payoutVal,
      payout: payoutVal,
      finishedAt:
        typeof rec.finished_at === 'string' && rec.finished_at.trim().length > 0
          ? rec.finished_at.trim()
          : null,
      newBalance: extractRpcNumber(rec.new_balance ?? rec.balance),
    };
  }

  return { ok: true };
}

export async function forfeitSupabaseRoom(roomId: string): Promise<{
  ok: boolean;
  alreadyFinished?: boolean;
  winnerId?: string | null;
  winnerUsername?: string | null;
  payout?: number | null;
  finishedAt?: string | null;
  newBalance?: number | null;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };
  if (!roomId) return { ok: false, error: 'ID chanm nan manke.' };

  const { data, error } = await supabase.rpc('forfeit_room', {
    p_room_id: roomId,
  });

  if (error) {
    console.error('[Tizè forfeit_room] Erè RPC:', error);
    return {
      ok: false,
      error: formatRoomRpcError(
        error,
        'forfeit_room',
        error.message || 'Nou pa rive anrejistre abandòn pati a sou sèvè a.'
      ),
    };
  }

  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (rec.ok === false) {
      const msg =
        typeof rec.error === 'string' && rec.error.trim().length > 0
          ? rec.error.trim()
          : 'Nou pa rive anrejistre abandòn pati a sou sèvè a.';
      console.error('[Tizè forfeit_room] Refize pa sèvè a:', rec);
      return { ok: false, error: msg };
    }

    const payoutVal =
      extractRpcNumber(rec.payout) ?? extractRpcNumber(rec.winner_payout);

    return {
      ok: true,
      alreadyFinished: rec.status === 'already_finished',
      winnerId: typeof rec.winner_id === 'string' ? rec.winner_id : null,
      winnerUsername:
        typeof rec.winner_username === 'string' ? rec.winner_username : null,
      payout: payoutVal,
      finishedAt:
        typeof rec.finished_at === 'string' && rec.finished_at.trim().length > 0
          ? rec.finished_at.trim()
          : null,
      newBalance: extractRpcNumber(rec.new_balance ?? rec.balance),
    };
  }

  return { ok: true };
}

// Fire-and-forget keepalive call for pagehide / beforeunload on active online matches.
// Safe to call even if opponent also finishes simultaneously because forfeit_room is atomic & idempotent.
export function forfeitSupabaseRoomKeepalive(
  roomId: string,
  accessToken: string | null
): void {
  if (!roomId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_room`;
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ p_room_id: roomId }),
    }).catch(() => {
      // Ignore network abort during page teardown
    });
  } catch {
    // Ignore teardown exceptions
  }
}

// =========================================================================
// FREE PRIVATE ROOMS (stake = 0, is_public = false)
// Never call settle_room, forfeit_room, or cancel_waiting_room so no HTG
// balance transaction ever runs.
// =========================================================================

export async function cancelFreeSupabaseRoom(
  roomId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };
  if (!roomId) return { ok: false, error: 'ID chanm nan manke.' };

  const { error } = await supabase
    .from('rooms')
    .update({
      status: 'cancelled',
      winner_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', roomId)
    .eq('stake', 0)
    .eq('is_public', false)
    .eq('status', 'waiting');

  if (error) {
    console.error('[Tizè cancelFreeSupabaseRoom] Erè:', error);
    return {
      ok: false,
      error: error.message || 'Nou pa rive fèmen chanm gratis la.',
    };
  }

  return { ok: true };
}

export async function finishFreeSupabaseRoom(
  roomId: string,
  winnerId: string | null,
  winnerUsername: string | null
): Promise<{
  ok: boolean;
  alreadyFinished?: boolean;
  winnerId?: string | null;
  winnerUsername?: string | null;
  finishedAt?: string | null;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };
  if (!roomId) return { ok: false, error: 'ID chanm nan manke.' };

  const cleanWinnerId =
    winnerId && winnerId.trim().length > 0 ? winnerId.trim() : null;
  const cleanWinnerUsername =
    winnerUsername && winnerUsername.trim().length > 0
      ? winnerUsername.trim()
      : null;
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('rooms')
    .update({
      status: 'finished',
      winner_id: cleanWinnerId,
      winner_username: cleanWinnerUsername,
      pot: 0,
      fee: 0,
      winner_payout: 0,
      payout: 0,
      finished_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', roomId)
    .eq('stake', 0)
    .eq('is_public', false)
    .eq('status', 'playing')
    .select('id, status, winner_id, winner_username, finished_at')
    .maybeSingle();

  if (error) {
    console.error('[Tizè finishFreeSupabaseRoom] Erè:', error);
    return {
      ok: false,
      error: error.message || 'Nou pa rive fèmen pati gratis la.',
    };
  }

  if (!data) {
    return {
      ok: true,
      alreadyFinished: true,
      winnerId: cleanWinnerId,
      winnerUsername: cleanWinnerUsername,
      finishedAt: nowIso,
    };
  }

  return {
    ok: true,
    alreadyFinished: false,
    winnerId: data.winner_id ? String(data.winner_id) : cleanWinnerId,
    winnerUsername: data.winner_username
      ? String(data.winner_username)
      : cleanWinnerUsername,
    finishedAt: data.finished_at ? String(data.finished_at) : nowIso,
  };
}

export function forfeitFreeSupabaseRoomKeepalive(
  roomId: string,
  winnerId: string | null,
  winnerUsername: string | null,
  accessToken: string | null
): void {
  if (!roomId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  const nowIso = new Date().toISOString();
  try {
    const endpoint = `${supabaseUrl.replace(
      /\/$/,
      ''
    )}/rest/v1/rooms?id=eq.${encodeURIComponent(
      roomId
    )}&stake=eq.0&is_public=eq.false&status=eq.playing`;
    void fetch(endpoint, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        status: 'finished',
        winner_id: winnerId,
        winner_username: winnerUsername,
        pot: 0,
        fee: 0,
        winner_payout: 0,
        payout: 0,
        finished_at: nowIso,
        updated_at: nowIso,
      }),
    }).catch(() => {
      // Ignore network abort during page teardown
    });
  } catch {
    // Ignore teardown exceptions
  }
}

export function subscribeToSupabaseRoom(
  code: string,
  onRoomEvent: (room: SupabaseRoom) => void
): () => void {
  if (!supabase) return () => {};
  const normalized = normalizeRoomCode(code);

  const channel = supabase
    .channel(`tize-room-${normalized}-${++realtimeChannelSeq}`)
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
    void supabase?.removeChannel(channel);
  };
}

// Subscribe to ALL changes (INSERT, UPDATE, DELETE) on public.rooms WITHOUT filtering
// on optional columns like is_public. The caller re-fetches the authoritative waiting list
// and only removes a room immediately when payload.eventType === 'DELETE'.
export function subscribeToPublicChallenges(
  onAnyRoomChange: (deletedId?: string) => void
): () => void {
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`tize-public-challenges-${++realtimeChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rooms',
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldRow = payload.old as Record<string, unknown> | null;
          const deletedId =
            oldRow && oldRow.id !== undefined && oldRow.id !== null
              ? String(oldRow.id)
              : undefined;
          onAnyRoomChange(deletedId);
          return;
        }
        onAnyRoomChange();
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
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
