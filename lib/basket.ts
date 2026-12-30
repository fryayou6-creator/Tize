export type BasketDifficulty = 'easy' | 'medium' | 'hard';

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
}

export function formatBasketDifficulty(diff: BasketDifficulty): string {
  switch (diff) {
    case 'easy':
      return 'Fasil';
    case 'medium':
      return 'Mwayen';
    case 'hard':
      return 'Difisil';
  }
}

export function formatBasketClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  if (clamped === 60) return '0:60';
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
  botShotError: number;
  botThreePtChance: number;
  botStealRange: number;
}

export const BASKET_DIFFICULTIES: Record<BasketDifficulty, BasketDifficultyConfig> = {
  easy: {
    label: 'Fasil',
    description: 'Bot pi dousman, bon pou pratike tire.',
    botSpeed: 138,
    botJumpChance: 0.25,
    botReactionSec: 0.42,
    botShotError: 0.145,
    botThreePtChance: 0.25,
    botStealRange: 30,
  },
  medium: {
    label: 'Mwayen',
    description: 'Bot balanse nan defans ak atake.',
    botSpeed: 182,
    botJumpChance: 0.55,
    botReactionSec: 0.22,
    botShotError: 0.085,
    botThreePtChance: 0.42,
    botStealRange: 35,
  },
  hard: {
    label: 'Difisil',
    description: 'Bot rapid, li bloke byen epi li presi.',
    botSpeed: 222,
    botJumpChance: 0.85,
    botReactionSec: 0.1,
    botShotError: 0.04,
    botThreePtChance: 0.52,
    botStealRange: 40,
  },
};

// Logical portrait court dimensions (scaled crisply with DPR in Canvas 2D)
export const COURT = {
  width: 420,
  height: 540,
  floorY: 486,
  leftWallX: 16,
  rightWallX: 404,
  centerX: 210,

  // Match durations
  matchDurationSec: 60,
  suddenDeathSec: 30,

  // Physics
  gravityPlayer: 1220,
  gravityBall: 760,
  playerSpeed: 215,
  playerJumpVy: -510,
  playerRadius: 18,
  playerHeight: 54,
  ballRadius: 12,

  // Hoops (Player defends LEFT hoop & shoots at RIGHT hoop)
  rimY: 256,
  rimRadius: 5,
  rimOpening: 46, // generous arcade opening width
  backboardTopY: 196,
  backboardBottomY: 274,
  backboardWidth: 8,

  // Left hoop (Bot scores here)
  leftBackboardX: 22,
  leftRimInnerX: 30,
  leftRimOuterX: 76,
  leftRimCenterX: 53,

  // Right hoop (Player scores here)
  rightBackboardX: 398,
  rightRimInnerX: 390,
  rightRimOuterX: 344,
  rightRimCenterX: 367,

  // 3-point threshold lines (shooting from behind opponent's half / your own line)
  // Player shoots right: x <= 185 counts as 3 pts
  playerThreePtMaxX: 185,
  // Bot shoots left: x >= 235 counts as 3 pts
  botThreePtMinX: 235,
} as const;

/**
 * Computes a clean parabolic velocity vector from (startX, startY) so the ball
 * passes directly through (targetX, targetY) with a pleasing high arc.
 */
export function computeArcShotVelocity(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  gravity: number,
  errorFactor: number
): { vx: number; vy: number } {
  const dx = targetX - startX;
  const dist = Math.abs(dx);

  // Choose apex height noticeably above both rim and shooter for clean swish entry
  const apexOffset = Math.min(138, Math.max(66, dist * 0.36 + 26));
  const apexY = Math.min(startY, targetY) - apexOffset;

  const heightUp = Math.max(20, startY - apexY);
  const heightDown = Math.max(20, targetY - apexY);

  const tUp = Math.sqrt((2 * heightUp) / gravity);
  const tDown = Math.sqrt((2 * heightDown) / gravity);
  const totalT = Math.max(0.45, tUp + tDown);

  const jitter = (Math.random() * 2 - 1) * errorFactor;
  const vx = (dx / totalT) * (1 + jitter);
  const vy = -gravity * tUp * (1 + jitter * 0.45);

  return { vx, vy };
}

export function createBasketHistoryId(): string {
  return `bsk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
