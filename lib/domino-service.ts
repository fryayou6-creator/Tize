import {
  DominoMode,
  DominoRoom,
  DominoRoomStatus,
  DominoSide,
  DominoTile,
  normalizeDominoTileList,
} from './domino';
import { supabase, SUPABASE_MISSING_CONFIG_MSG } from './supabase';

let dominoChannelSeq = 0;

function normalizeDominoStatus(raw: unknown): DominoRoomStatus {
  const s = String(raw ?? 'waiting').trim().toLowerCase();
  if (
    s === 'waiting' ||
    s === 'playing' ||
    s === 'finished' ||
    s === 'draw' ||
    s === 'cancelled' ||
    s === 'expired'
  ) {
    return s;
  }
  return 'waiting';
}

function normalizeDominoMode(raw: unknown): DominoMode {
  return String(raw ?? 'block').trim().toLowerCase() === 'draw' ? 'draw' : 'block';
}

export function normalizeDominoRoomRow(row: Record<string, unknown>): DominoRoom {
  const stake = Math.max(0, Number(row.stake ?? 0) || 0);
  const pot = Math.max(0, Number(row.pot ?? stake * 2) || 0);
  const fee = Math.max(0, Number(row.fee ?? (stake > 0 ? Math.round(pot * 0.1) : 0)) || 0);
  const winnerPayout = Math.max(
    0,
    Number(row.winner_payout ?? row.payout ?? (stake > 0 ? pot - fee : 0)) || 0
  );

  const board = normalizeDominoTileList(row.board);
  const leftEndRaw = row.left_end;
  const rightEndRaw = row.right_end;
  const leftEnd =
    leftEndRaw !== null && leftEndRaw !== undefined && Number.isFinite(Number(leftEndRaw))
      ? Number(leftEndRaw)
      : board.length > 0
      ? board[0][0]
      : null;
  const rightEnd =
    rightEndRaw !== null && rightEndRaw !== undefined && Number.isFinite(Number(rightEndRaw))
      ? Number(rightEndRaw)
      : board.length > 0
      ? board[board.length - 1][1]
      : null;

  const isFree =
    row.is_free === true || stake === 0;

  return {
    id: String(row.id ?? ''),
    code: String(row.code ?? '').toUpperCase(),
    host_id: String(row.host_id ?? ''),
    guest_id:
      row.guest_id && String(row.guest_id).trim().length > 0
        ? String(row.guest_id).trim()
        : null,
    host_username: String(row.host_username ?? 'Jwè'),
    guest_username: row.guest_username ? String(row.guest_username) : null,
    mode: normalizeDominoMode(row.mode),
    stake,
    pot: isFree ? 0 : pot,
    fee: isFree ? 0 : fee,
    winner_payout: isFree ? 0 : winnerPayout,
    is_public: row.is_public === true,
    is_free: isFree,
    status: normalizeDominoStatus(row.status),
    board,
    left_end: leftEnd,
    right_end: rightEnd,
    current_turn: row.current_turn ? String(row.current_turn) : null,
    boneyard_count: Math.max(0, Number(row.boneyard_count ?? 0) || 0),
    host_score: Math.max(0, Number(row.host_score ?? 0) || 0),
    guest_score: Math.max(0, Number(row.guest_score ?? 0) || 0),
    round_number: Math.max(1, Number(row.round_number ?? 1) || 1),
    rounds_to_win: Math.max(1, Number(row.rounds_to_win ?? 2) || 2),
    winner_id: row.winner_id ? String(row.winner_id) : null,
    winner_username: row.winner_username ? String(row.winner_username) : null,
    turn_started_at: row.turn_started_at
      ? String(row.turn_started_at)
      : row.updated_at
      ? String(row.updated_at)
      : null,
    created_at: row.created_at ? String(row.created_at) : null,
    updated_at: row.updated_at ? String(row.updated_at) : null,
    finished_at: row.finished_at ? String(row.finished_at) : null,
    last_action: row.last_action ? String(row.last_action) : null,
    consecutive_passes: Math.max(0, Number(row.consecutive_passes ?? 0) || 0),
  };
}

function extractRoomPayload(data: unknown): Record<string, unknown> | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    return data.length > 0 && typeof data[0] === 'object' && data[0] !== null
      ? (data[0] as Record<string, unknown>)
      : null;
  }
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.room && typeof obj.room === 'object' && obj.room !== null) {
      return obj.room as Record<string, unknown>;
    }
    if (obj.id) return obj;
  }
  return null;
}

export async function createDominoRoom(params: {
  stake: number;
  code: string;
  mode: DominoMode;
  isPublic: boolean;
  isFree: boolean;
}): Promise<{ room: DominoRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const safeStake = params.isFree ? 0 : Math.floor(params.stake);
  const safeCode = params.code.trim().toUpperCase();

  const { data, error } = await supabase.rpc('create_domino_room', {
    p_stake: safeStake,
    p_code: safeCode,
    p_mode: params.mode,
    p_is_public: params.isPublic,
    p_is_free: params.isFree,
  });

  if (error) {
    return {
      room: null,
      error: error.message || 'Pa rive kreye chanm Domino a.',
    };
  }

  const rawRoom = extractRoomPayload(data);
  if (rawRoom) {
    return { room: normalizeDominoRoomRow(rawRoom) };
  }

  // Fallback: fetch by code if RPC returned only the room id or void
  if (typeof data === 'string' && data.length > 10) {
    const fetched = await fetchDominoRoomById(data);
    if (fetched) return { room: fetched };
  }

  const { data: byCode } = await supabase
    .from('domino_rooms')
    .select('*')
    .eq('code', safeCode)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (byCode) {
    return { room: normalizeDominoRoomRow(byCode as Record<string, unknown>) };
  }

  return { room: null, error: 'Chanm nan kreye men nou pa rive chaje l.' };
}

export async function joinDominoRoom(
  roomId: string
): Promise<{ room: DominoRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.rpc('join_domino_room', {
    p_room_id: roomId,
  });

  if (error) {
    return {
      room: null,
      error: error.message || 'Pa rive antre nan chanm Domino a.',
    };
  }

  const rawRoom = extractRoomPayload(data);
  if (rawRoom) {
    return { room: normalizeDominoRoomRow(rawRoom) };
  }

  const fetched = await fetchDominoRoomById(roomId);
  if (fetched) return { room: fetched };

  return { room: null, error: 'Ou antre men nou pa rive chaje tablo Domino a.' };
}

export async function joinDominoRoomByCode(
  code: string
): Promise<{ room: DominoRoom | null; error?: string }> {
  if (!supabase) return { room: null, error: SUPABASE_MISSING_CONFIG_MSG };

  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) {
    return { room: null, error: 'Antre kòd chanm nan.' };
  }

  const { data, error } = await supabase
    .from('domino_rooms')
    .select('id, status')
    .eq('code', cleanCode)
    .eq('status', 'waiting')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return { room: null, error: error.message || 'Erè pandan n ap chèche chanm nan.' };
  }
  if (!data || !(data as Record<string, unknown>).id) {
    return { room: null, error: `Pa gen chanm Domino aktif ak kòd "${cleanCode}".` };
  }

  return joinDominoRoom(String((data as Record<string, unknown>).id));
}

export async function playDominoTile(
  roomId: string,
  tileIndex: number,
  side: DominoSide
): Promise<{ ok: boolean; room?: DominoRoom | null; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.rpc('play_domino_tile', {
    p_room_id: roomId,
    p_tile_index: tileIndex,
    p_side: side,
  });

  if (error) {
    return { ok: false, error: error.message || 'Kou a pa valab.' };
  }

  const rawRoom = extractRoomPayload(data);
  return {
    ok: true,
    room: rawRoom ? normalizeDominoRoomRow(rawRoom) : undefined,
  };
}

export async function drawDominoTile(
  roomId: string
): Promise<{ ok: boolean; room?: DominoRoom | null; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.rpc('draw_domino_tile', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: error.message || 'Pa rive tire zo nan pil la.' };
  }

  const rawRoom = extractRoomPayload(data);
  return {
    ok: true,
    room: rawRoom ? normalizeDominoRoomRow(rawRoom) : undefined,
  };
}

export async function passDominoTurn(
  roomId: string
): Promise<{ ok: boolean; room?: DominoRoom | null; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { data, error } = await supabase.rpc('pass_domino_turn', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: error.message || 'Pa rive pase tou a.' };
  }

  const rawRoom = extractRoomPayload(data);
  return {
    ok: true,
    room: rawRoom ? normalizeDominoRoomRow(rawRoom) : undefined,
  };
}

export async function cancelDominoRoom(
  roomId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: SUPABASE_MISSING_CONFIG_MSG };

  const { error } = await supabase.rpc('cancel_domino_room', {
    p_room_id: roomId,
  });

  if (error) {
    return { ok: false, error: error.message || 'Pa rive anile chanm Domino a.' };
  }

  return { ok: true };
}

export async function fetchDominoRoomById(roomId: string): Promise<DominoRoom | null> {
  if (!supabase || !roomId) return null;

  try {
    const { data, error } = await supabase
      .from('domino_rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle();

    if (error || !data) return null;
    return normalizeDominoRoomRow(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function fetchMyActiveDominoRoom(
  userId: string
): Promise<DominoRoom | null> {
  if (!supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from('domino_rooms')
      .select('*')
      .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
      .in('status', ['waiting', 'playing'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return normalizeDominoRoomRow(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function fetchDominoHand(
  roomId: string,
  userId: string
): Promise<DominoTile[] | null> {
  if (!supabase || !roomId || !userId) return null;

  try {
    const { data, error } = await supabase
      .from('domino_hands')
      .select('*')
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.warn('[Tizè Domino fetchDominoHand] Erè:', error.message);
      return null;
    }
    if (!data) return [];

    const row = data as Record<string, unknown>;
    return normalizeDominoTileList(row.tiles ?? row.hand ?? row.cards ?? []);
  } catch {
    return null;
  }
}

// Strict filter ONLY on status='waiting', guest_id IS NULL, is_public=true, host_id !== excludeUserId.
// NO expires_at / created_at filtering so clock skew between 2 phones never hides valid challenges.
// Returns null on error so callers preserve the last valid list.
export async function fetchActivePublicDominoChallenges(
  excludeUserId: string
): Promise<DominoRoom[] | null> {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('domino_rooms')
      .select('*')
      .eq('status', 'waiting')
      .is('guest_id', null)
      .eq('is_public', true)
      .neq('host_id', excludeUserId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.warn('[Tizè Domino fetchActivePublicDominoChallenges] Erè:', error.message);
      return null;
    }

    if (!Array.isArray(data)) return null;

    const results: DominoRoom[] = [];
    for (const raw of data) {
      const normalized = normalizeDominoRoomRow(raw as Record<string, unknown>);
      if (
        normalized.status === 'waiting' &&
        !normalized.guest_id &&
        normalized.is_public === true &&
        normalized.host_id !== excludeUserId
      ) {
        results.push(normalized);
      }
    }
    return results;
  } catch (err) {
    console.warn('[Tizè Domino fetchActivePublicDominoChallenges] Eksepsyon:', err);
    return null;
  }
}

export function subscribeToDominoPublicChallenges(
  onAnyChange: (deletedId?: string) => void
): () => void {
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`tize-domino-public-${++dominoChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'domino_rooms',
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldRow = payload.old as Record<string, unknown> | null;
          const deletedId =
            oldRow && oldRow.id !== undefined && oldRow.id !== null
              ? String(oldRow.id)
              : undefined;
          onAnyChange(deletedId);
          return;
        }
        onAnyChange();
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export function subscribeToDominoRoom(
  roomId: string,
  onRoomUpdate: (room: DominoRoom | null, deleted?: boolean) => void
): () => void {
  if (!supabase || !roomId) return () => {};

  const channel = supabase
    .channel(`tize-domino-room-${roomId}-${++dominoChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'domino_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          onRoomUpdate(null, true);
          return;
        }
        const nextRow = payload.new as Record<string, unknown> | null;
        if (nextRow && nextRow.id) {
          onRoomUpdate(normalizeDominoRoomRow(nextRow), false);
        } else {
          onRoomUpdate(null, false);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export function subscribeToDominoHand(
  roomId: string,
  userId: string,
  onHandChange: (tiles: DominoTile[] | null) => void
): () => void {
  if (!supabase || !roomId || !userId) return () => {};

  const channel = supabase
    .channel(`tize-domino-hand-${roomId}-${++dominoChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'domino_hands',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | null;
        if (nextRow && nextRow.user_id === userId) {
          const parsed = normalizeDominoTileList(
            nextRow.tiles ?? nextRow.hand ?? nextRow.cards ?? []
          );
          onHandChange(parsed);
          return;
        }
        onHandChange(null);
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}
