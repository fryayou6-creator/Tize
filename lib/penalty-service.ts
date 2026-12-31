'use client';

import {
  PenaltyConfirmEvent,
  PenaltyMatchHistoryItem,
  PenaltyMatchResult,
  PenaltyOnlineMatchEvent,
  PenaltyRoom,
  PenaltyRoomStatus,
  normalizePenaltyRoomCode,
  penaltyRoomToHistoryItem,
} from './penalty';
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';

let penaltyChannelSeq = 0;

function extractNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return undefined;
}

function formatPenaltyRpcError(message?: string): string {
  const lower = (message || '').toLowerCase();
  if (
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist')
  ) {
    return 'Fonksyon Pari Pènalte la poko enstale sou Supabase. Egzekite fichye supabase/penalty_bot_bet.sql nan SQL Editor la.';
  }
  return message || 'Erè sèvè pou Pari Pènalte la.';
}

export async function startPenaltyBotBet(betAmount: number): Promise<{
  ok: boolean;
  matchId?: string;
  betAmount?: number;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Sèvè Supabase poko konfigire. Ou ka jwe nan Mòd Gratis kont Bot.',
    };
  }

  const safeAmount = Math.round(betAmount);
  const { data, error } = await supabase.rpc('start_penalty_bot_bet', {
    p_bet_amount: safeAmount,
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true || typeof rec.match_id !== 'string') {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab lanse pari Pènalte la.',
    };
  }

  return {
    ok: true,
    matchId: rec.match_id,
    betAmount: extractNumber(rec.bet_amount) ?? safeAmount,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function settlePenaltyBotBet(params: {
  matchId: string;
  result: PenaltyMatchResult;
  myScore: number;
  botScore: number;
  wentToSuddenDeath: boolean;
}): Promise<{
  ok: boolean;
  status?: string;
  payout?: number;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Sèvè Supabase poko konfigire.' };
  }

  const { data, error } = await supabase.rpc('settle_penalty_bot_bet', {
    p_match_id: params.matchId,
    p_result: params.result,
    p_my_score: Math.max(0, Math.round(params.myScore)),
    p_bot_score: Math.max(0, Math.round(params.botScore)),
    p_sudden_death: Boolean(params.wentToSuddenDeath),
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string'
          ? rec.error
          : 'Erè lè n ap peye match Pènalte la.',
    };
  }

  return {
    ok: true,
    status: typeof rec.status === 'string' ? rec.status : undefined,
    payout: extractNumber(rec.payout),
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function forfeitPenaltyBotBet(matchId: string): Promise<{
  ok: boolean;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !matchId) {
    return { ok: false, error: 'Match pa valid.' };
  }

  const { data, error } = await supabase.rpc('forfeit_penalty_bot_bet', {
    p_match_id: matchId,
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Erè pandan abandòn match la.',
    };
  }

  return {
    ok: true,
    newBalance: extractNumber(rec.new_balance),
  };
}

/**
 * Fire-and-forget keepalive call for pagehide / beforeunload / hidden visibility
 * ONLY during active Penalty Bet ("Lejand") matches.
 */
export function forfeitPenaltyBotBetKeepalive(
  matchId: string,
  accessToken: string | null
): void {
  if (!matchId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_penalty_bot_bet`;
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ p_match_id: matchId }),
    }).catch(() => {});
  } catch {
    // ignore unload fetch failures
  }
}

// =========================================================================
// PENALTY 1v1 MULTIPLAYER (Isolated: public.penalty_rooms + penalty_* RPCs)
// Zero interaction with rooms, domino_rooms, basket_rooms, or bot matches.
// =========================================================================

export function isPenaltyMpMissingError(message?: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('could not find the function') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist') ||
    lower.includes('42p01') ||
    lower.includes('pgrst205') ||
    lower.includes('penalty_rooms')
  );
}

function formatPenaltyMpError(message?: string): string {
  if (isPenaltyMpMissingError(message)) {
    return 'Multijwè Pènalte la poko enstale sou Supabase. Egzekite fichye supabase/penalty_multiplayer.sql nan SQL Editor la.';
  }
  return message || 'Erè sèvè pou chanm Pènalte la.';
}

const VALID_ROOM_STATUSES: ReadonlySet<string> = new Set([
  'waiting',
  'ready',
  'playing',
  'finished',
  'cancelled',
  'forfeited',
  'draw',
]);

export function normalizePenaltyRoomRow(raw: unknown): PenaltyRoom | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.code !== 'string' || typeof r.host_id !== 'string') {
    return null;
  }
  const statusStr =
    typeof r.status === 'string' && VALID_ROOM_STATUSES.has(r.status)
      ? (r.status as PenaltyRoomStatus)
      : 'waiting';

  return {
    id: r.id,
    code: r.code,
    host_id: r.host_id,
    guest_id: typeof r.guest_id === 'string' ? r.guest_id : null,
    host_username:
      typeof r.host_username === 'string' && r.host_username.trim()
        ? r.host_username
        : 'Jwè 1',
    guest_username:
      typeof r.guest_username === 'string' && r.guest_username.trim()
        ? r.guest_username
        : null,
    host_avatar_url: typeof r.host_avatar_url === 'string' ? r.host_avatar_url : null,
    guest_avatar_url: typeof r.guest_avatar_url === 'string' ? r.guest_avatar_url : null,
    is_public: Boolean(r.is_public),
    is_free: Boolean(r.is_free),
    stake: extractNumber(r.stake) ?? 0,
    pot: extractNumber(r.pot) ?? 0,
    fee: extractNumber(r.fee) ?? 0,
    winner_payout: extractNumber(r.winner_payout) ?? 0,
    status: statusStr,
    host_score: extractNumber(r.host_score) ?? 0,
    guest_score: extractNumber(r.guest_score) ?? 0,
    went_to_sudden_death: Boolean(r.went_to_sudden_death),
    winner_id: typeof r.winner_id === 'string' ? r.winner_id : null,
    forfeited_by: typeof r.forfeited_by === 'string' ? r.forfeited_by : null,
    started_at: typeof r.started_at === 'string' ? r.started_at : null,
    finished_at: typeof r.finished_at === 'string' ? r.finished_at : null,
    created_at:
      typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : null,
  };
}

export async function createPenaltyRoom(params: {
  stake: number;
  code: string;
  isPublic: boolean;
  isFree: boolean;
}): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  newBalance?: number;
  missingSql?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Sèvè Supabase poko konfigire.' };
  }

  const cleanCode = normalizePenaltyRoomCode(params.code);
  const { data, error } = await supabase.rpc('create_penalty_room', {
    p_stake: params.isFree ? 0 : Math.round(params.stake),
    p_code: cleanCode,
    p_is_public: Boolean(params.isPublic),
    p_is_free: Boolean(params.isFree),
  });

  if (error) {
    return {
      ok: false,
      missingSql: isPenaltyMpMissingError(error.message),
      error: formatPenaltyMpError(error.message),
    };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizePenaltyRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab kreye chanm Pènalte la.',
    };
  }

  return {
    ok: true,
    room,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function joinPenaltyRoom(params: {
  roomId?: string;
  code?: string;
}): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  newBalance?: number;
  missingSql?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Sèvè Supabase poko konfigire.' };
  }

  const cleanCode = params.code ? normalizePenaltyRoomCode(params.code) : null;
  const { data, error } = await supabase.rpc('join_penalty_room', {
    p_room_id: params.roomId ?? null,
    p_code: cleanCode,
  });

  if (error) {
    return {
      ok: false,
      missingSql: isPenaltyMpMissingError(error.message),
      error: formatPenaltyMpError(error.message),
    };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizePenaltyRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab antre nan chanm Pènalte la.',
    };
  }

  return {
    ok: true,
    room,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function startPenaltyRoom(roomId: string): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  missingSql?: boolean;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Pènalte pa valid.' };
  }

  const { data, error } = await supabase.rpc('start_penalty_room', {
    p_room_id: roomId,
  });

  if (error) {
    return {
      ok: false,
      missingSql: isPenaltyMpMissingError(error.message),
      error: formatPenaltyMpError(error.message),
    };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizePenaltyRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab lanse match Pènalte la.',
    };
  }

  return { ok: true, room };
}

export async function cancelPenaltyRoom(roomId: string): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  guestLeft?: boolean;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Pènalte pa valid.' };
  }

  const { data, error } = await supabase.rpc('cancel_penalty_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: formatPenaltyMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab anile chanm Pènalte la.',
    };
  }

  return {
    ok: true,
    room: normalizePenaltyRoomRow(rec.room) ?? undefined,
    guestLeft: Boolean(rec.guest_left),
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function finishPenaltyRoom(params: {
  roomId: string;
  hostScore: number;
  guestScore: number;
  wentToSuddenDeath: boolean;
}): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !params.roomId) {
    return { ok: false, error: 'Chanm Pènalte pa valid.' };
  }

  const { data, error } = await supabase.rpc('finish_penalty_room', {
    p_room_id: params.roomId,
    p_host_score: Math.max(0, Math.round(params.hostScore)),
    p_guest_score: Math.max(0, Math.round(params.guestScore)),
    p_sudden_death: Boolean(params.wentToSuddenDeath),
  });

  if (error) {
    return { ok: false, error: formatPenaltyMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Erè lè n ap fini match Pènalte la.',
    };
  }

  return {
    ok: true,
    room: normalizePenaltyRoomRow(rec.room) ?? undefined,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function forfeitPenaltyRoom(roomId: string): Promise<{
  ok: boolean;
  room?: PenaltyRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Pènalte pa valid.' };
  }

  const { data, error } = await supabase.rpc('forfeit_penalty_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: formatPenaltyMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string'
          ? rec.error
          : 'Erè pandan abandòn match Pènalte la.',
    };
  }

  return {
    ok: true,
    room: normalizePenaltyRoomRow(rec.room) ?? undefined,
    newBalance: extractNumber(rec.new_balance),
  };
}

export function forfeitPenaltyRoomKeepalive(
  roomId: string,
  accessToken: string | null
): void {
  if (!roomId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_penalty_room`;
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ p_room_id: roomId }),
    }).catch(() => {});
  } catch {
    // ignore teardown errors
  }
}

export async function fetchPublicPenaltyChallenges(): Promise<{
  rooms: PenaltyRoom[];
  missingSql: boolean;
}> {
  if (!supabase) return { rooms: [], missingSql: false };
  const { data, error } = await supabase
    .from('penalty_rooms')
    .select('*')
    .eq('is_public', true)
    .eq('status', 'waiting')
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    return {
      rooms: [],
      missingSql: isPenaltyMpMissingError(`${error.code || ''} ${error.message || ''}`),
    };
  }
  if (!Array.isArray(data)) return { rooms: [], missingSql: false };
  return {
    rooms: data
      .map((row) => normalizePenaltyRoomRow(row))
      .filter((room): room is PenaltyRoom => room !== null),
    missingSql: false,
  };
}

export async function fetchPenaltyRoomById(roomId: string): Promise<PenaltyRoom | null> {
  if (!supabase || !roomId) return null;
  const { data, error } = await supabase
    .from('penalty_rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (error || !data) return null;
  return normalizePenaltyRoomRow(data);
}

export async function fetchMyActivePenaltyRoom(
  userId: string
): Promise<PenaltyRoom | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from('penalty_rooms')
    .select('*')
    .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
    .in('status', ['waiting', 'ready', 'playing'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return normalizePenaltyRoomRow(data);
}

export interface PenaltyPlayerProfile {
  id: string;
  username: string;
  avatar_url: string | null;
}

export async function fetchPenaltyProfilesByIds(
  userIds: string[]
): Promise<Record<string, PenaltyPlayerProfile>> {
  if (!supabase || userIds.length === 0) return {};
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, avatar_url')
    .in('id', uniqueIds);

  if (error || !Array.isArray(data)) return {};
  const map: Record<string, PenaltyPlayerProfile> = {};
  for (const row of data) {
    const r = row as Record<string, unknown>;
    if (typeof r.id !== 'string') continue;
    map[r.id] = {
      id: r.id,
      username:
        typeof r.username === 'string' && r.username.trim() ? r.username : 'Jwè Tizè',
      avatar_url: typeof r.avatar_url === 'string' ? r.avatar_url : null,
    };
  }
  return map;
}

export async function fetchMyPenaltyMatchHistory(
  userId: string
): Promise<PenaltyMatchHistoryItem[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from('penalty_rooms')
    .select('*')
    .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
    .in('status', ['finished', 'forfeited', 'draw'])
    .order('finished_at', { ascending: false })
    .limit(50);

  if (error || !Array.isArray(data)) return [];
  const items: PenaltyMatchHistoryItem[] = [];
  for (const row of data) {
    const room = normalizePenaltyRoomRow(row);
    if (!room) continue;
    const item = penaltyRoomToHistoryItem(room, userId);
    if (item) items.push(item);
  }
  return items;
}

export interface PenaltyPublicRoomEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRoom: PenaltyRoom | null;
  oldId: string | null;
}

export function subscribeToPublicPenaltyChallenges(
  onEvent: (event: PenaltyPublicRoomEvent) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel(`penalty-public-lobby-${++penaltyChannelSeq}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'penalty_rooms' },
      (payload) => {
        const eventType =
          payload.eventType === 'INSERT' ||
          payload.eventType === 'UPDATE' ||
          payload.eventType === 'DELETE'
            ? payload.eventType
            : 'UPDATE';
        const oldRec = payload.old as Record<string, unknown> | null;
        onEvent({
          eventType,
          newRoom: normalizePenaltyRoomRow(payload.new),
          oldId: oldRec && typeof oldRec.id === 'string' ? oldRec.id : null,
        });
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeToPenaltyRoom(
  roomId: string,
  onRoomUpdate: (room: PenaltyRoom) => void
): () => void {
  if (!supabase || !roomId) return () => {};
  const client = supabase;
  const channel = client
    .channel(`penalty-room-watch-${roomId}-${++penaltyChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'penalty_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        const room = normalizePenaltyRoomRow(payload.new);
        if (room) onRoomUpdate(room);
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export interface PenaltyConfirmChannelHandle {
  send: (event: PenaltyConfirmEvent) => Promise<void>;
  close: () => void;
}

export function openPenaltyConfirmChannel(
  roomId: string,
  onEvent: (event: PenaltyConfirmEvent) => void,
  onSubscribed?: () => void
): PenaltyConfirmChannelHandle {
  if (!supabase || !roomId) {
    return { send: async () => {}, close: () => {} };
  }

  const client = supabase;
  let subscribed = false;
  let closed = false;
  const pendingQueue: PenaltyConfirmEvent[] = [];

  const channel = client
    .channel(`penalty-confirm-${roomId}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on('broadcast', { event: 'confirm' }, ({ payload }) => {
      if (closed || !payload || typeof payload !== 'object') return;
      const evt = payload as PenaltyConfirmEvent;
      if (evt.roomId !== roomId) return;
      onEvent(evt);
    })
    .subscribe((status) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        subscribed = true;
        while (pendingQueue.length > 0) {
          const next = pendingQueue.shift();
          if (next) {
            void channel.send({
              type: 'broadcast',
              event: 'confirm',
              payload: next,
            });
          }
        }
        onSubscribed?.();
      }
    });

  return {
    send: async (event: PenaltyConfirmEvent) => {
      if (closed) return;
      if (!subscribed) {
        pendingQueue.push(event);
        return;
      }
      await channel.send({
        type: 'broadcast',
        event: 'confirm',
        payload: event,
      });
    },
    close: () => {
      if (closed) return;
      closed = true;
      pendingQueue.length = 0;
      void client.removeChannel(channel);
    },
  };
}

export interface PenaltyMatchChannelHandle {
  send: (event: PenaltyOnlineMatchEvent) => Promise<void>;
  close: () => void;
}

export function openPenaltyMatchChannel(
  roomId: string,
  onEvent: (event: PenaltyOnlineMatchEvent) => void,
  onSubscribed?: () => void
): PenaltyMatchChannelHandle {
  if (!supabase || !roomId) {
    return { send: async () => {}, close: () => {} };
  }

  const client = supabase;
  let subscribed = false;
  let closed = false;
  const pendingQueue: PenaltyOnlineMatchEvent[] = [];

  const channel = client
    .channel(`penalty-match-${roomId}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on('broadcast', { event: 'turn' }, ({ payload }) => {
      if (closed || !payload || typeof payload !== 'object') return;
      const evt = payload as PenaltyOnlineMatchEvent;
      if (evt.roomId !== roomId) return;
      onEvent(evt);
    })
    .subscribe((status) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        subscribed = true;
        while (pendingQueue.length > 0) {
          const next = pendingQueue.shift();
          if (next) {
            void channel.send({
              type: 'broadcast',
              event: 'turn',
              payload: next,
            });
          }
        }
        onSubscribed?.();
      }
    });

  return {
    send: async (event: PenaltyOnlineMatchEvent) => {
      if (closed) return;
      if (!subscribed) {
        pendingQueue.push(event);
        return;
      }
      await channel.send({
        type: 'broadcast',
        event: 'turn',
        payload: event,
      });
    },
    close: () => {
      if (closed) return;
      closed = true;
      pendingQueue.length = 0;
      void client.removeChannel(channel);
    },
  };
}
