export type BasketDifficulty = 'easy' | 'medium' | 'hard' | 'legend';

export type BasketMatchResult = 'win' | 'loss' | 'draw';

export interface BasketMatchHistoryItem {
  id: string;
  date: string;
  difficulty: BasketDifficulty;
  myScore: number;
  botScore: number;
  result: BasketMatchResult;
  wentToSuddenDeath: boolean;
  twoPointersMade: number;
  threePointersMade: number;
  isBetMatch?: boolean;
  isOnlineMatch?: boolean;
  roomCode?: string;
  opponentName?: string;
  betAmount?: number;
  payout?: number;
  netChange?: number;
  forfeited?: boolean;
}

export type BasketRoomStatus =
  | 'waiting'
  | 'ready'
  | 'playing'
  | 'finished'
  | 'cancelled'
  | 'forfeited'
  | 'draw';

export interface BasketRoom {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  host_username: string;
  guest_username: string | null;
  host_avatar_url?: string | null;
  guest_avatar_url?: string | null;
  is_public: boolean;
  is_free: boolean;
  stake: number;
  pot: number;
  fee: number;
  winner_payout: number;
  status: BasketRoomStatus;
  host_score: number;
  guest_score: number;
  winner_id: string | null;
  forfeited_by: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export type BasketConfirmEvent =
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

export const BASKET_MIN_BET = 250;
export const BASKET_PRESET_BETS = [250, 500, 1000, 2500] as const;

export function generateBasketRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function normalizeBasketRoomCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
}

export function basketRoomToHistoryItem(
  room: BasketRoom,
  myUserId: string
): BasketMatchHistoryItem | null {
  if (!['finished', 'forfeited', 'draw'].includes(room.status)) return null;
  const isHost = room.host_id === myUserId;
  const myScore = isHost ? room.host_score : room.guest_score;
  const oppScore = isHost ? room.guest_score : room.host_score;
  const opponentName = isHost
    ? room.guest_username || 'Advèsè'
    : room.host_username || 'Advèsè';

  const result: BasketMatchResult =
    room.status === 'draw'
      ? 'draw'
      : room.winner_id === myUserId
      ? 'win'
      : 'loss';

  const payout =
    room.is_free || room.stake <= 0
      ? 0
      : result === 'win'
      ? room.winner_payout
      : result === 'draw'
      ? room.stake
      : 0;

  return {
    id: room.id,
    date: room.finished_at || room.updated_at || room.created_at,
    difficulty: 'medium',
    myScore,
    botScore: oppScore,
    result,
    wentToSuddenDeath: false,
    twoPointersMade: 0,
    threePointersMade: 0,
    isBetMatch: !room.is_free && room.stake > 0,
    isOnlineMatch: true,
    roomCode: room.code,
    opponentName,
    betAmount: room.stake,
    payout,
    netChange: room.is_free ? 0 : payout - room.stake,
    forfeited: room.status === 'forfeited' && room.forfeited_by === myUserId,
  };
}

export function formatBasketDifficulty(diff: BasketDifficulty): string {
  switch (diff) {
    case 'easy':
      return 'Fasil';
    case 'medium':
      return 'Mwayen';
    case 'hard':
      return 'Difisil';
    case 'legend':
      return 'Lejand';
  }
}

export function formatBasketClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface BasketDifficultyConfig {
  label: string;
  description: string;
  botSpeed: number;
  botJumpChance: number;
  botReactionSec: number;
  /** How far off (in normalized power units) the bot can release from the ideal shot power */
  botPowerError: number;
  botThreePtChance: number;
  botStealRange: number;
}

export const BASKET_DIFFICULTIES: Record<BasketDifficulty, BasketDifficultyConfig> = {
  easy: {
    label: 'Fasil',
    description: 'Bot pi dousman, li rate souvan — bon pou pratike.',
    botSpeed: 138,
    botJumpChance: 0.25,
    botReactionSec: 0.42,
    botPowerError: 0.16,
    botThreePtChance: 0.28,
    botStealRange: 28,
  },
  medium: {
    label: 'Mwayen',
    description: 'Bot balanse nan defans, rebon ak atake.',
    botSpeed: 184,
    botJumpChance: 0.56,
    botReactionSec: 0.22,
    botPowerError: 0.095,
    botThreePtChance: 0.42,
    botStealRange: 34,
  },
  hard: {
    label: 'Difisil',
    description: 'Bot rapid, li blòke byen epi tir li presi.',
    botSpeed: 224,
    botJumpChance: 0.85,
    botReactionSec: 0.11,
    botPowerError: 0.052,
    botThreePtChance: 0.5,
    botStealRange: 40,
  },
  legend: {
    label: 'Lejand',
    description: 'Advèsè Mòd Pari: trè rapid, blokaj fò, tir 3 pts prèske pèfè.',
    botSpeed: 244,
    botJumpChance: 0.94,
    botReactionSec: 0.075,
    botPowerError: 0.028,
    botThreePtChance: 0.58,
    botStealRange: 44,
  },
};

// Logical portrait court dimensions (scaled crisply with DPR in Canvas 2D)
export const COURT = {
  width: 420,
  height: 540,
  floorY: 472,
  leftWallX: 16,
  rightWallX: 404,
  centerX: 210,

  // Match durations
  matchDurationSec: 90,
  suddenDeathSec: 30,

  // Physics
  gravityPlayer: 1220,
  gravityBall: 820,
  playerSpeed: 212,
  playerJumpVy: -520,
  playerRadius: 18,
  playerHeight: 62,
  ballRadius: 12,

  // Hoops (Player defends LEFT hoop & shoots at RIGHT hoop)
  rimY: 248,
  rimRadius: 4.5,
  rimOpening: 44, // tight enough that bad angles clang off the rims
  backboardTopY: 184,
  backboardBottomY: 266,
  backboardWidth: 8,

  // Left hoop (Bot scores here)
  leftBackboardX: 26,
  leftRimInnerX: 34,
  leftRimOuterX: 78,
  leftRimCenterX: 56,

  // Right hoop (Player scores here)
  rightBackboardX: 394,
  rightRimInnerX: 386,
  rightRimOuterX: 342,
  rightRimCenterX: 364,

  // 3-point threshold lines
  // Player shoots right: x <= 184 counts as 3 pts
  playerThreePtMaxX: 184,
  // Bot shoots left: x >= 236 counts as 3 pts
  botThreePtMinX: 236,
} as const;

/**
 * Real ballistic shot calculation driven by:
 * - horizontal distance to the target rim
 * - shooter release height (jumping elevates release & flattens the required arc)
 * - power (0..1 from holding the Shoot button / charge meter)
 *
 * Returns the exact launch velocity with NO aim-assist or hoop magnetism.
 */
export interface ShotSpec {
  vx: number;
  vy: number;
  /** The normalized charge value (0.15..0.92) that would drop closest to center rim */
  sweetSpot: number;
  /** Half-width of the sweet spot indicator band (tighter on 3-pointers) */
  sweetSpotHalfWidth: number;
  isThree: boolean;
}

export function computeIdealShotTime(dist: number, isThree: boolean): number {
  // Further shots need a taller, longer hang-time arc
  return Math.max(0.56, Math.min(1.16, 0.44 + dist * (isThree ? 0.00215 : 0.00192)));
}

export function computeShotSweetSpot(
  startX: number,
  targetX: number,
  isThree: boolean,
  isAirborne: boolean
): { sweetSpot: number; sweetSpotHalfWidth: number } {
  const dist = Math.abs(targetX - startX);
  // Ideal power rises cleanly with distance so close shots take a gentle tap
  // and deep 3-pointers require a confident hold!
  const raw = 0.24 + (dist / 360) * 0.62 - (isAirborne ? 0.035 : 0);
  const sweetSpot = Math.max(0.22, Math.min(0.86, raw));
  // 3-pointers demand tighter release timing
  const sweetSpotHalfWidth = isThree
    ? isAirborne
      ? 0.075
      : 0.06
    : isAirborne
    ? 0.105
    : 0.09;
  return { sweetSpot, sweetSpotHalfWidth };
}

export function computeBallisticShotFromCharge(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  power: number,
  gravity: number,
  isThree: boolean,
  isAirborne: boolean
): ShotSpec {
  const dx = targetX - startX;
  const dist = Math.abs(dx);
  const dir = dx >= 0 ? 1 : -1;

  const { sweetSpot, sweetSpotHalfWidth } = computeShotSweetSpot(
    startX,
    targetX,
    isThree,
    isAirborne
  );

  // Exact physics baseline that would arrive at (targetX, targetY)
  const flightT = computeIdealShotTime(dist, isThree);
  const idealVx = dx / flightT;
  const idealVy = (targetY - startY - 0.5 * gravity * flightT * flightT) / flightT;

  // Power delta: negative = too weak (short), positive = too strong (long/hard off backboard)
  const delta = power - sweetSpot;

  // Scale horizontal velocity and arc directly by the player's actual power!
  // Too weak -> ball drops short in front of the rim.
  // Too strong -> ball overshoots and slams backboard or flies over.
  const vxScale = Math.max(0.42, Math.min(1.55, 1 + delta * (isThree ? 0.96 : 0.85)));
  const vyScale = Math.max(0.62, Math.min(1.38, 1 + delta * (isThree ? 0.52 : 0.42)));

  // Slight horizontal wobble only when shooting a deep 3pt while flat-footed
  const vx = idealVx * vxScale + dir * delta * (isThree ? 38 : 22);
  const vy = idealVy * vyScale;

  return {
    vx,
    vy,
    sweetSpot,
    sweetSpotHalfWidth,
    isThree,
  };
}

export function createBasketHistoryId(): string {
  return `bsk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Deterministic 32-bit match seed shared by Host & Guest using the room ID
 * and server started_at timestamp (zero DB schema change required).
 */
export function deriveBasketMatchSeed(roomId: string, startedAt?: string | null): number {
  const input = `${roomId}:${startedAt || '0'}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

export type BasketOnlineSfxCode =
  | 'd' // dribble / floor bounce
  | 'r' // rim clank
  | 'b' // backboard hit
  | 'j' // jump
  | 'sh' // host shot release
  | 'sg' // guest shot release
  | 'st'; // steal

export interface BasketOnlinePopPacket {
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface BasketOnlineInputPacket {
  seq: number;
  left: boolean;
  right: boolean;
  shootHeld: boolean;
  jumpSeq: number;
  releaseSeq: number;
  tapSeq: number;
}

export interface BasketOnlineStatePacket {
  seq: number;
  seed: number;
  dur: number;
  h: [number, number, number, number, number, number, number, number, number]; // x, y, vx, facing, grounded, shootAnim, charging, chargePower, vy
  g: [number, number, number, number, number, number, number, number, number];
  b: [number, number, number, number, number, number, number]; // x, y, vx, vy, spin, owner(0/1/2), shotVal
  hs: number;
  gs: number;
  tl: number;
  sd: number;
  en: number;
  nl: number;
  nr: number;
  el: number;
  pops?: BasketOnlinePopPacket[];
  sfx?: BasketOnlineSfxCode[];
}

