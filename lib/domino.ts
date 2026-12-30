export type DominoMode = 'block' | 'draw';
export type DominoSide = 'left' | 'right';
export type DominoRoomStatus =
  | 'waiting'
  | 'playing'
  | 'finished'
  | 'completed'
  | 'settled'
  | 'forfeited'
  | 'draw'
  | 'cancelled'
  | 'expired';

export type DominoTile = [number, number];

export interface DominoRoom {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  host_username: string;
  guest_username: string | null;
  host_avatar_url?: string | null;
  guest_avatar_url?: string | null;
  mode: DominoMode;
  stake: number;
  pot: number;
  fee: number;
  winner_payout: number;
  is_public: boolean;
  is_free: boolean;
  status: DominoRoomStatus;
  board: DominoTile[];
  left_end: number | null;
  right_end: number | null;
  current_turn: string | null;
  current_turn_id: string | null;
  boneyard_count: number;
  host_score: number;
  guest_score: number;
  round_number: number;
  rounds_to_win: number;
  winner_id: string | null;
  winner_username: string | null;
  turn_started_at: string | null;
  turn_duration_seconds: number;
  ended_reason?: string | null;
  forfeited_by?: string | null;
  created_at: string | null;
  updated_at: string | null;
  finished_at: string | null;
  last_action?: string | null;
  consecutive_passes?: number;
}

export type DominoConfirmEvent =
  | {
      type: 'guest_pending';
      roomId: string;
      guestId: string;
      guestUsername: string;
      guestAvatarUrl?: string | null;
      sentAt: number;
    }
  | {
      type: 'guest_cancelled';
      roomId: string;
      guestId: string;
    }
  | {
      type: 'host_confirmed';
      roomId: string;
      hostId: string;
      guestId: string;
    }
  | {
      type: 'host_cancelled';
      roomId: string;
      hostId: string;
      guestId?: string;
    }
  | {
      type: 'guest_joined';
      roomId: string;
      guestId: string;
    }
  | {
      type: 'guest_join_failed';
      roomId: string;
      guestId: string;
      error: string;
    };

export function isDominoRoomActive(status: DominoRoomStatus | null | undefined): boolean {
  return status === 'waiting' || status === 'playing';
}

export function isDominoRoomEnded(status: DominoRoomStatus | null | undefined): boolean {
  return (
    status === 'finished' ||
    status === 'completed' ||
    status === 'settled' ||
    status === 'forfeited' ||
    status === 'draw' ||
    status === 'cancelled' ||
    status === 'expired'
  );
}

export interface DominoMatchHistoryItem {
  id: string;
  date: string;
  source: 'bot' | 'online';
  mode: DominoMode;
  myScore: number;
  opponentScore: number;
  roundsToWin: number;
  result: 'win' | 'loss' | 'draw';
  opponentName: string;
  stake: number;
  netChange: number;
  roomCode?: string;
  reason?: string | null;
}

export function dominoRoomToHistoryItem(
  room: DominoRoom,
  userId: string
): DominoMatchHistoryItem | null {
  if (
    room.status !== 'finished' &&
    room.status !== 'completed' &&
    room.status !== 'settled' &&
    room.status !== 'forfeited' &&
    room.status !== 'draw'
  ) {
    return null;
  }

  const isHost = room.host_id === userId;
  const myScore = isHost ? room.host_score : room.guest_score;
  const opponentScore = isHost ? room.guest_score : room.host_score;
  const opponentName = isHost
    ? room.guest_username || 'Advèsè'
    : room.host_username || 'Advèsè';

  const result: 'win' | 'loss' | 'draw' =
    room.status === 'draw'
      ? 'draw'
      : room.winner_id === userId
      ? 'win'
      : 'loss';

  const stake = room.is_free ? 0 : Math.max(0, room.stake);
  const netChange =
    stake === 0 || result === 'draw'
      ? 0
      : result === 'win'
      ? (room.winner_payout > 0 ? room.winner_payout : Math.round(stake * 2 * 0.9)) - stake
      : -stake;

  return {
    id: `online-${room.id}`,
    date:
      room.finished_at ||
      room.updated_at ||
      room.created_at ||
      new Date().toISOString(),
    source: 'online',
    mode: room.mode,
    myScore,
    opponentScore,
    roundsToWin: room.rounds_to_win || 2,
    result,
    opponentName,
    stake,
    netChange,
    roomCode: room.code || undefined,
    reason: room.ended_reason ?? (room.status === 'forfeited' ? 'forfeit' : null),
  };
}

export interface LocalDominoState {
  mode: DominoMode;
  roundNumber: number;
  roundsToWin: number;
  hostScore: number; // Player score
  guestScore: number; // Bot score
  board: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  playerHand: DominoTile[];
  botHand: DominoTile[];
  boneyard: DominoTile[];
  turn: 'player' | 'bot';
  consecutivePasses: number;
  status: 'playing' | 'round_over' | 'finished' | 'draw';
  roundWinner: 'player' | 'bot' | 'draw' | null;
  roundMessage: string;
  matchWinner: 'player' | 'bot' | 'draw' | null;
  lastRoundStarter: 'player' | 'bot';
  turnStartedAt: number;
}

export function formatDominoModeLabel(mode: DominoMode): string {
  return mode === 'draw' ? 'Domino Tire nan Pil' : 'Domino Bloke';
}

export function formatDominoModeShort(mode: DominoMode): string {
  return mode === 'draw' ? 'Tire nan Pil' : 'Bloke';
}

export function generateDominoRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'DM';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function normalizeDominoTile(raw: unknown): DominoTile | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const a = Number(raw[0]);
    const b = Number(raw[1]);
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a <= 6 && b >= 0 && b <= 6) {
      return [a, b];
    }
    return null;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const a = obj.a ?? obj.left ?? obj.first ?? obj.p1 ?? obj.top;
    const b = obj.b ?? obj.right ?? obj.second ?? obj.p2 ?? obj.bottom;
    const na = Number(a);
    const nb = Number(b);
    if (Number.isInteger(na) && Number.isInteger(nb) && na >= 0 && na <= 6 && nb >= 0 && nb <= 6) {
      return [na, nb];
    }
  }
  return null;
}

export function normalizeDominoTileList(raw: unknown): DominoTile[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return normalizeDominoTileList(parsed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const list: DominoTile[] = [];
  for (const item of raw) {
    const tile = normalizeDominoTile(item);
    if (tile) list.push(tile);
  }
  return list;
}

export function pipSum(hand: DominoTile[]): number {
  return hand.reduce((sum, [a, b]) => sum + a + b, 0);
}

export function getLegalSides(
  tile: DominoTile,
  leftEnd: number | null,
  rightEnd: number | null
): DominoSide[] {
  if (leftEnd === null || rightEnd === null) {
    return ['left'];
  }
  const [a, b] = tile;
  const sides: DominoSide[] = [];
  if (a === leftEnd || b === leftEnd) {
    sides.push('left');
  }
  if (a === rightEnd || b === rightEnd) {
    // Allow choosing left vs right whenever both ends match, even if leftEnd === rightEnd
    sides.push('right');
  }
  return sides;
}

export function hasAnyLegalMove(
  hand: DominoTile[],
  leftEnd: number | null,
  rightEnd: number | null
): boolean {
  return hand.some((t) => getLegalSides(t, leftEnd, rightEnd).length > 0);
}

export function orientTileForSide(
  tile: DominoTile,
  side: DominoSide,
  leftEnd: number | null,
  rightEnd: number | null
): DominoTile {
  const [a, b] = tile;
  if (leftEnd === null || rightEnd === null) return [a, b];
  if (side === 'left') {
    return b === leftEnd ? [a, b] : [b, a];
  }
  return a === rightEnd ? [a, b] : [b, a];
}

export function createFullDominoSet(): DominoTile[] {
  const set: DominoTile[] = [];
  for (let i = 0; i <= 6; i++) {
    for (let j = i; j <= 6; j++) {
      set.push([i, j]);
    }
  }
  return set;
}

export function shuffleTiles(tiles: DominoTile[]): DominoTile[] {
  const copy = [...tiles];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickStartingPlayer(
  playerHand: DominoTile[],
  botHand: DominoTile[],
  fallback?: 'player' | 'bot'
): 'player' | 'bot' {
  if (fallback) return fallback;
  let bestDouble = -1;
  let starter: 'player' | 'bot' = 'player';
  for (const [a, b] of playerHand) {
    if (a === b && a > bestDouble) {
      bestDouble = a;
      starter = 'player';
    }
  }
  for (const [a, b] of botHand) {
    if (a === b && a > bestDouble) {
      bestDouble = a;
      starter = 'bot';
    }
  }
  if (bestDouble >= 0) return starter;

  const maxP = Math.max(...playerHand.map(([a, b]) => a + b), 0);
  const maxB = Math.max(...botHand.map(([a, b]) => a + b), 0);
  return maxB > maxP ? 'bot' : 'player';
}

export function createLocalDominoRound(
  mode: DominoMode,
  existing?: {
    roundNumber: number;
    hostScore: number;
    guestScore: number;
    starter: 'player' | 'bot';
  }
): LocalDominoState {
  const deck = shuffleTiles(createFullDominoSet());
  const playerHand = deck.slice(0, 7);
  const botHand = deck.slice(7, 14);
  const boneyard = mode === 'draw' ? deck.slice(14) : [];
  const starter = pickStartingPlayer(playerHand, botHand, existing?.starter);

  return {
    mode,
    roundNumber: existing ? existing.roundNumber : 1,
    roundsToWin: 2,
    hostScore: existing ? existing.hostScore : 0,
    guestScore: existing ? existing.guestScore : 0,
    board: [],
    leftEnd: null,
    rightEnd: null,
    playerHand,
    botHand,
    boneyard,
    turn: starter,
    consecutivePasses: 0,
    status: 'playing',
    roundWinner: null,
    roundMessage: '',
    matchWinner: null,
    lastRoundStarter: starter,
    turnStartedAt: Date.now(),
  };
}

function finalizeLocalRound(
  state: LocalDominoState,
  roundWinner: 'player' | 'bot' | 'draw',
  reason: string
): LocalDominoState {
  const nextHostScore =
    roundWinner === 'player' ? state.hostScore + 1 : state.hostScore;
  const nextGuestScore =
    roundWinner === 'bot' ? state.guestScore + 1 : state.guestScore;

  if (nextHostScore >= state.roundsToWin) {
    return {
      ...state,
      hostScore: nextHostScore,
      guestScore: nextGuestScore,
      status: 'finished',
      roundWinner: 'player',
      matchWinner: 'player',
      roundMessage: `${reason} Ou genyen match la ${nextHostScore} - ${nextGuestScore}!`,
    };
  }

  if (nextGuestScore >= state.roundsToWin) {
    return {
      ...state,
      hostScore: nextHostScore,
      guestScore: nextGuestScore,
      status: 'finished',
      roundWinner: 'bot',
      matchWinner: 'bot',
      roundMessage: `${reason} Bot la genyen match la ${nextHostScore} - ${nextGuestScore}.`,
    };
  }

  if (roundWinner === 'draw' && state.roundNumber >= 3) {
    if (nextHostScore === nextGuestScore) {
      return {
        ...state,
        hostScore: nextHostScore,
        guestScore: nextGuestScore,
        status: 'draw',
        roundWinner: 'draw',
        matchWinner: 'draw',
        roundMessage: `${reason} Match la fini egalite (${nextHostScore} - ${nextGuestScore}).`,
      };
    }
    const mw = nextHostScore > nextGuestScore ? 'player' : 'bot';
    return {
      ...state,
      hostScore: nextHostScore,
      guestScore: nextGuestScore,
      status: 'finished',
      roundWinner: 'draw',
      matchWinner: mw,
      roundMessage: `${reason} Match la fini ${nextHostScore} - ${nextGuestScore}.`,
    };
  }

  return {
    ...state,
    hostScore: nextHostScore,
    guestScore: nextGuestScore,
    status: 'round_over',
    roundWinner,
    matchWinner: null,
    roundMessage: reason,
    lastRoundStarter:
      roundWinner === 'draw' ? state.lastRoundStarter : roundWinner,
  };
}

export function applyLocalPlay(
  state: LocalDominoState,
  actor: 'player' | 'bot',
  tileIndex: number,
  side: DominoSide
): LocalDominoState {
  if (state.status !== 'playing' || state.turn !== actor) return state;

  const hand = actor === 'player' ? state.playerHand : state.botHand;
  const tile = hand[tileIndex];
  if (!tile) return state;

  const legalSides = getLegalSides(tile, state.leftEnd, state.rightEnd);
  if (!legalSides.includes(side)) return state;

  const placed = orientTileForSide(tile, side, state.leftEnd, state.rightEnd);
  const nextBoard =
    state.board.length === 0
      ? [placed]
      : side === 'left'
      ? [placed, ...state.board]
      : [...state.board, placed];

  const nextLeft = nextBoard[0][0];
  const nextRight = nextBoard[nextBoard.length - 1][1];
  const nextHand = hand.filter((_, idx) => idx !== tileIndex);

  const updated: LocalDominoState = {
    ...state,
    board: nextBoard,
    leftEnd: nextLeft,
    rightEnd: nextRight,
    playerHand: actor === 'player' ? nextHand : state.playerHand,
    botHand: actor === 'bot' ? nextHand : state.botHand,
    consecutivePasses: 0,
    turn: actor === 'player' ? 'bot' : 'player',
    turnStartedAt: Date.now(),
  };

  if (nextHand.length === 0) {
    const label = actor === 'player' ? 'Ou poze tout zo ou yo!' : 'Bot la poze tout zo li yo!';
    return finalizeLocalRound(updated, actor, label);
  }

  return updated;
}

export function applyLocalDraw(
  state: LocalDominoState,
  actor: 'player' | 'bot'
): LocalDominoState {
  if (
    state.status !== 'playing' ||
    state.turn !== actor ||
    state.mode !== 'draw' ||
    state.boneyard.length === 0
  ) {
    return state;
  }

  const hand = actor === 'player' ? state.playerHand : state.botHand;
  if (hasAnyLegalMove(hand, state.leftEnd, state.rightEnd)) return state;

  const [drawn, ...rest] = state.boneyard;
  const nextHand = [...hand, drawn];

  return {
    ...state,
    playerHand: actor === 'player' ? nextHand : state.playerHand,
    botHand: actor === 'bot' ? nextHand : state.botHand,
    boneyard: rest,
    consecutivePasses: 0,
    turnStartedAt: Date.now(),
  };
}

export function applyLocalPass(
  state: LocalDominoState,
  actor: 'player' | 'bot'
): LocalDominoState {
  if (state.status !== 'playing' || state.turn !== actor) return state;

  const hand = actor === 'player' ? state.playerHand : state.botHand;
  if (hasAnyLegalMove(hand, state.leftEnd, state.rightEnd)) return state;
  if (state.mode === 'draw' && state.boneyard.length > 0) return state;

  const nextPasses = state.consecutivePasses + 1;
  if (nextPasses >= 2) {
    const pSum = pipSum(state.playerHand);
    const bSum = pipSum(state.botHand);
    if (pSum < bSum) {
      return finalizeLocalRound(
        { ...state, consecutivePasses: nextPasses },
        'player',
        `Manch bloke! Ou gen mwens pwen (${pSum} kont ${bSum}).`
      );
    }
    if (bSum < pSum) {
      return finalizeLocalRound(
        { ...state, consecutivePasses: nextPasses },
        'bot',
        `Manch bloke! Bot la gen mwens pwen (${bSum} kont ${pSum}).`
      );
    }
    return finalizeLocalRound(
      { ...state, consecutivePasses: nextPasses },
      'draw',
      `Manch bloke ak egalite (${pSum} - ${bSum}).`
    );
  }

  return {
    ...state,
    turn: actor === 'player' ? 'bot' : 'player',
    consecutivePasses: nextPasses,
    turnStartedAt: Date.now(),
  };
}

export function chooseBestBotDominoMove(
  hand: DominoTile[],
  leftEnd: number | null,
  rightEnd: number | null
): { tileIndex: number; side: DominoSide } | null {
  const candidates: Array<{ tileIndex: number; side: DominoSide; score: number }> = [];

  for (let i = 0; i < hand.length; i++) {
    const tile = hand[i];
    const sides = getLegalSides(tile, leftEnd, rightEnd);
    for (const side of sides) {
      const placed = orientTileForSide(tile, side, leftEnd, rightEnd);
      const nextLeft = leftEnd === null ? placed[0] : side === 'left' ? placed[0] : leftEnd;
      const nextRight = rightEnd === null ? placed[1] : side === 'right' ? placed[1] : rightEnd;

      const isDouble = tile[0] === tile[1];
      const pips = tile[0] + tile[1];

      // Favor unloading heavy tiles & doubles, and keeping numbers we hold in hand
      let suitSupport = 0;
      for (let j = 0; j < hand.length; j++) {
        if (j === i) continue;
        const [oa, ob] = hand[j];
        if (oa === nextLeft || ob === nextLeft) suitSupport += 2;
        if (oa === nextRight || ob === nextRight) suitSupport += 2;
      }

      const score = pips * 1.4 + (isDouble ? 5 : 0) + suitSupport;
      candidates.push({ tileIndex: i, side, score });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { tileIndex: candidates[0].tileIndex, side: candidates[0].side };
}
