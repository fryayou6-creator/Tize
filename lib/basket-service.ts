'use client';

import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';
import {
  BasketConfirmEvent,
  BasketMatchHistoryItem,
  BasketMatchResult,
  BasketRoom,
  BasketRoomStatus,
  basketRoomToHistoryItem,
  normalizeBasketRoomCode,
} from './basket';

let basketChannelSeq = 0;

function extractNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return undefined;
}

function formatBasketRpcError(message?: string): string {
  const lower = (message || '').toLowerCase();
  if (
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist')
  ) {
    return 'Fonksyon Pari Basket la poko enstale sou Supabase. Egzekite fichye supabase/basket_bot_bet.sql nan SQL Editor la.';
  }
  return message || 'Erè sèvè pou Pari Basket la.';
}

export async function startBasketBotBet(betAmount: number): Promise<{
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
  const { data, error } = await supabase.rpc('start_basket_bot_bet', {
    p_bet_amount: safeAmount,
  });

  if (error) {
    return { ok: false, error: formatBasketRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true || typeof rec.match_id !== 'string') {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Pa kapab lanse pari Basket la.',
    };
  }

  return {
    ok: true,
    matchId: rec.match_id,
    betAmount: extractNumber(rec.bet_amount) ?? safeAmount,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function settleBasketBotBet(params: {
  matchId: string;
  result: BasketMatchResult;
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

  const { data, error } = await supabase.rpc('settle_basket_bot_bet', {
    p_match_id: params.matchId,
    p_result: params.result,
    p_my_score: Math.max(0, Math.round(params.myScore)),
    p_bot_score: Math.max(0, Math.round(params.botScore)),
    p_sudden_death: Boolean(params.wentToSuddenDeath),
  });

  if (error) {
    return { ok: false, error: formatBasketRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Erè lè n ap peye match Basket la.',
    };
  }

  return {
    ok: true,
    status: typeof rec.status === 'string' ? rec.status : undefined,
    payout: extractNumber(rec.payout),
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function forfeitBasketBotBet(matchId: string): Promise<{
  ok: boolean;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !matchId) {
    return { ok: false, error: 'Match pa valid.' };
  }

  const { data, error } = await supabase.rpc('forfeit_basket_bot_bet', {
    p_match_id: matchId,
  });

  if (error) {
    return { ok: false, error: formatBasketRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Erè pandan abandòn match la.',
    };
  }

  return {
    ok: true,
    newBalance: extractNumber(rec.new_balance),
  };
}

/**
 * Fire-and-forget keepalive call for pagehide / beforeunload / hidden visibility
 * ONLY during active Basket Bet ("Lejand") matches.
 */
export function forfeitBasketBotBetKeepalive(
  matchId: string,
  accessToken: string | null
): void {
  if (!matchId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_basket_bot_bet`;
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ p_match_id: matchId }),
    }).catch(() => {
      // ignore teardown errors
    });
  } catch {
    // ignore teardown errors
  }
}

// =========================================================================
// BASKET 1v1 MULTIPLAYER (Isolated: public.basket_rooms + basket_* RPCs)
// Zero interaction with rooms, domino_rooms, or basket_bot_matches.
// =========================================================================

function formatBasketMpError(message?: string): string {
  const lower = (message || '').toLowerCase();
  if (
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist') ||
    lower.includes('basket_rooms')
  ) {
    return 'Multijwè Basket la poko enstale sou Supabase. Egzekite fichye supabase/basket_multiplayer.sql nan SQL Editor la.';
  }
  return message || 'Erè sèvè pou chanm Basket la.';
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

export function normalizeBasketRoomRow(raw: unknown): BasketRoom | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.code !== 'string' || typeof r.host_id !== 'string') {
    return null;
  }
  const statusStr = typeof r.status === 'string' && VALID_ROOM_STATUSES.has(r.status)
    ? (r.status as BasketRoomStatus)
    : 'waiting';

  return {
    id: r.id,
    code: r.code,
    host_id: r.host_id,
    guest_id: typeof r.guest_id === 'string' ? r.guest_id : null,
    host_username: typeof r.host_username === 'string' && r.host_username.trim()
      ? r.host_username
      : 'Jwè 1',
    guest_username: typeof r.guest_username === 'string' && r.guest_username.trim()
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
    winner_id: typeof r.winner_id === 'string' ? r.winner_id : null,
    forfeited_by: typeof r.forfeited_by === 'string' ? r.forfeited_by : null,
    started_at: typeof r.started_at === 'string' ? r.started_at : null,
    finished_at: typeof r.finished_at === 'string' ? r.finished_at : null,
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : null,
  };
}

export async function createBasketRoom(params: {
  stake: number;
  code: string;
  isPublic: boolean;
  isFree: boolean;
}): Promise<{
  ok: boolean;
  room?: BasketRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Sèvè Supabase poko konfigire.',
    };
  }

  const cleanCode = normalizeBasketRoomCode(params.code);
  const { data, error } = await supabase.rpc('create_basket_room', {
    p_stake: params.isFree ? 0 : Math.round(params.stake),
    p_code: cleanCode,
    p_is_public: Boolean(params.isPublic),
    p_is_free: Boolean(params.isFree),
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizeBasketRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Pa kapab kreye chanm Basket la.',
    };
  }

  return {
    ok: true,
    room,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function joinBasketRoom(params: {
  roomId?: string;
  code?: string;
}): Promise<{
  ok: boolean;
  room?: BasketRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Sèvè Supabase poko konfigire.' };
  }

  const cleanCode = params.code ? normalizeBasketRoomCode(params.code) : null;
  const { data, error } = await supabase.rpc('join_basket_room', {
    p_room_id: params.roomId ?? null,
    p_code: cleanCode,
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizeBasketRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Pa kapab antre nan chanm Basket la.',
    };
  }

  return {
    ok: true,
    room,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function startBasketRoom(roomId: string): Promise<{
  ok: boolean;
  room?: BasketRoom;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Basket pa valid.' };
  }

  const { data, error } = await supabase.rpc('start_basket_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  const room = normalizeBasketRoomRow(rec.room);
  if (rec.ok !== true || !room) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Pa kapab lanse match Basket la.',
    };
  }

  return { ok: true, room };
}

export async function cancelBasketRoom(roomId: string): Promise<{
  ok: boolean;
  room?: BasketRoom;
  guestLeft?: boolean;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Basket pa valid.' };
  }

  const { data, error } = await supabase.rpc('cancel_basket_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Pa kapab anile chanm Basket la.',
    };
  }

  return {
    ok: true,
    room: normalizeBasketRoomRow(rec.room) ?? undefined,
    guestLeft: Boolean(rec.guest_left),
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function finishBasketRoom(params: {
  roomId: string;
  hostScore: number;
  guestScore: number;
}): Promise<{
  ok: boolean;
  room?: BasketRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !params.roomId) {
    return { ok: false, error: 'Chanm Basket pa valid.' };
  }

  const { data, error } = await supabase.rpc('finish_basket_room', {
    p_room_id: params.roomId,
    p_host_score: Math.max(0, Math.round(params.hostScore)),
    p_guest_score: Math.max(0, Math.round(params.guestScore)),
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Erè lè n ap fini match Basket la.',
    };
  }

  return {
    ok: true,
    room: normalizeBasketRoomRow(rec.room) ?? undefined,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function forfeitBasketRoom(roomId: string): Promise<{
  ok: boolean;
  room?: BasketRoom;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !roomId) {
    return { ok: false, error: 'Chanm Basket pa valid.' };
  }

  const { data, error } = await supabase.rpc('forfeit_basket_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: formatBasketMpError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error: typeof rec.error === 'string' ? rec.error : 'Erè pandan abandòn match Basket la.',
    };
  }

  return {
    ok: true,
    room: normalizeBasketRoomRow(rec.room) ?? undefined,
    newBalance: extractNumber(rec.new_balance),
  };
}

/**
 * Fire-and-forget keepalive forfeit for pagehide / beforeunload / hidden visibility
 * during active online Basket PvP matches.
 */
export function forfeitBasketRoomKeepalive(
  roomId: string,
  accessToken: string | null
): void {
  if (!roomId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_basket_room`;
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
      // ignore teardown errors
    });
  } catch {
    // ignore teardown errors
  }
}

export async function fetchPublicBasketChallenges(): Promise<BasketRoom[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('basket_rooms')
    .select('*')
    .eq('is_public', true)
    .eq('status', 'waiting')
    .order('created_at', { ascending: false })
    .limit(40);

  if (error || !Array.isArray(data)) return [];
  return data
    .map((row) => normalizeBasketRoomRow(row))
    .filter((room): room is BasketRoom => room !== null);
}

export async function fetchBasketRoomById(roomId: string): Promise<BasketRoom | null> {
  if (!supabase || !roomId) return null;
  const { data, error } = await supabase
    .from('basket_rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (error || !data) return null;
  return normalizeBasketRoomRow(data);
}

export async function fetchMyActiveBasketRoom(userId: string): Promise<BasketRoom | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from('basket_rooms')
    .select('*')
    .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
    .in('status', ['waiting', 'ready', 'playing'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return normalizeBasketRoomRow(data);
}

export interface BasketPlayerProfile {
  id: string;
  username: string;
  avatar_url: string | null;
}

export async function fetchBasketProfilesByIds(
  userIds: string[]
): Promise<Record<string, BasketPlayerProfile>> {
  if (!supabase || userIds.length === 0) return {};
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, avatar_url')
    .in('id', uniqueIds);

  if (error || !Array.isArray(data)) return {};
  const map: Record<string, BasketPlayerProfile> = {};
  for (const row of data) {
    const r = row as Record<string, unknown>;
    if (typeof r.id !== 'string') continue;
    map[r.id] = {
      id: r.id,
      username: typeof r.username === 'string' && r.username.trim() ? r.username : 'Jwè Tizè',
      avatar_url: typeof r.avatar_url === 'string' ? r.avatar_url : null,
    };
  }
  return map;
}

export async function fetchMyBasketMatchHistory(
  userId: string
): Promise<BasketMatchHistoryItem[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from('basket_rooms')
    .select('*')
    .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
    .in('status', ['finished', 'forfeited', 'draw'])
    .order('finished_at', { ascending: false })
    .limit(50);

  if (error || !Array.isArray(data)) return [];
  const items: BasketMatchHistoryItem[] = [];
  for (const row of data) {
    const room = normalizeBasketRoomRow(row);
    if (!room) continue;
    const item = basketRoomToHistoryItem(room, userId);
    if (item) items.push(item);
  }
  return items;
}

export interface BasketPublicRoomEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRoom: BasketRoom | null;
  oldId: string | null;
}

export function subscribeToPublicBasketChallenges(
  onEvent: (event: BasketPublicRoomEvent) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel(`basket-public-lobby-${++basketChannelSeq}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'basket_rooms' },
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
          newRoom: normalizeBasketRoomRow(payload.new),
          oldId: oldRec && typeof oldRec.id === 'string' ? oldRec.id : null,
        });
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeToBasketRoom(
  roomId: string,
  onRoomUpdate: (room: BasketRoom) => void
): () => void {
  if (!supabase || !roomId) return () => {};
  const client = supabase;
  const channel = client
    .channel(`basket-room-watch-${roomId}-${++basketChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'basket_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        const room = normalizeBasketRoomRow(payload.new);
        if (room) onRoomUpdate(room);
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export interface BasketConfirmChannelHandle {
  send: (event: BasketConfirmEvent) => Promise<void>;
  close: () => void;
}

// Dedicated Realtime broadcast channel for instant 2-step Basket public challenge
// confirmation (DEFI PIBLIK · AN ATANT / KONFIMASYON) — isolated from Gomoku & Domino.
export function openBasketConfirmChannel(
  roomId: string,
  onEvent: (event: BasketConfirmEvent) => void,
  onSubscribed?: () => void
): BasketConfirmChannelHandle {
  if (!supabase || !roomId) {
    return {
      send: async () => {},
      close: () => {},
    };
  }

  const client = supabase;
  let subscribed = false;
  let closed = false;
  const pendingQueue: BasketConfirmEvent[] = [];

  const channel = client
    .channel(`basket-confirm-${roomId}`, {
      config: {
        broadcast: { self: false, ack: false },
      },
    })
    .on('broadcast', { event: 'confirm' }, ({ payload }) => {
      if (closed || !payload || typeof payload !== 'object') return;
      const evt = payload as BasketConfirmEvent;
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
    send: async (event: BasketConfirmEvent) => {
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
