export type PenaltyDifficulty = 'medium' | 'legend';
export type PenaltyMatchResult = 'win' | 'loss' | 'draw';
export type PenaltyCol = 'left' | 'center' | 'right';
export type PenaltyRow = 'high' | 'low';

export interface PenaltyZone {
  id: string;
  col: PenaltyCol;
  row: PenaltyRow;
  label: string;
  shortLabel: string;
  normX: number; // 0 = left post, 1 = right post
  normY: number; // 0 = crossbar, 1 = ground line
}

export const PENALTY_MIN_BET = 250;
export const PENALTY_PRESET_BETS = [250, 500, 1000, 2500] as const;
export const PENALTY_REGULATION_SHOTS = 5;

export const PENALTY_ZONES: PenaltyZone[] = [
  { id: 'left-high', col: 'left', row: 'high', label: 'Gòch Wo', shortLabel: 'GW', normX: 0.16, normY: 0.25 },
  { id: 'center-high', col: 'center', row: 'high', label: 'Sant Wo', shortLabel: 'SW', normX: 0.5, normY: 0.24 },
  { id: 'right-high', col: 'right', row: 'high', label: 'Dwat Wo', shortLabel: 'DW', normX: 0.84, normY: 0.25 },
  { id: 'left-low', col: 'left', row: 'low', label: 'Gòch Ba', shortLabel: 'GB', normX: 0.16, normY: 0.78 },
  { id: 'center-low', col: 'center', row: 'low', label: 'Sant Ba', shortLabel: 'SB', normX: 0.5, normY: 0.76 },
  { id: 'right-low', col: 'right', row: 'low', label: 'Dwat Ba', shortLabel: 'DB', normX: 0.84, normY: 0.78 },
];

export type PenaltyShotOutcome = 'goal' | 'saved' | 'miss' | 'post';

export interface PenaltyMatchHistoryItem {
  id: string;
  date: string;
  mode: 'free_bot' | 'bet_bot';
  difficulty: PenaltyDifficulty;
  myScore: number;
  botScore: number;
  result: PenaltyMatchResult;
  wentToSuddenDeath: boolean;
  betAmount: number;
  netChange: number;
  forfeited?: boolean;
}

export interface PenaltyDifficultyConfig {
  label: string;
  sweetSpotCenter: number;
  sweetSpotHalfWidth: number;
  meterSpeed: number;
  keeperSaveSameColProb: number;
  keeperExactZoneSaveProb: number;
  keeperTendencyWeight: number;
  botPerfectCornerProb: number;
  botMissProb: number;
  saveCountdownSec: number;
}

export const PENALTY_DIFFICULTIES: Record<PenaltyDifficulty, PenaltyDifficultyConfig> = {
  medium: {
    label: 'Mwayen',
    sweetSpotCenter: 0.64,
    sweetSpotHalfWidth: 0.16,
    meterSpeed: 1.08,
    keeperSaveSameColProb: 0.58,
    keeperExactZoneSaveProb: 0.82,
    keeperTendencyWeight: 0.2,
    botPerfectCornerProb: 0.68,
    botMissProb: 0.14,
    saveCountdownSec: 2.2,
  },
  legend: {
    label: 'Lejand',
    sweetSpotCenter: 0.68,
    sweetSpotHalfWidth: 0.105,
    meterSpeed: 1.48,
    keeperSaveSameColProb: 0.78,
    keeperExactZoneSaveProb: 0.94,
    keeperTendencyWeight: 0.58,
    botPerfectCornerProb: 0.9,
    botMissProb: 0.04,
    saveCountdownSec: 1.55,
  },
};

export function formatPenaltyDifficulty(diff: PenaltyDifficulty): string {
  return PENALTY_DIFFICULTIES[diff].label;
}

export function getZoneById(id: string): PenaltyZone {
  return PENALTY_ZONES.find((z) => z.id === id) ?? PENALTY_ZONES[3];
}

export function chooseBotDiveZone(
  difficulty: PenaltyDifficulty,
  playerRecentShots: string[]
): PenaltyZone {
  const cfg = PENALTY_DIFFICULTIES[difficulty];

  // Track column frequency for tendency reading (stronger on Legend)
  const counts: Record<PenaltyCol, number> = { left: 1, center: 0.7, right: 1 };
  const rowCounts: Record<PenaltyRow, number> = { high: 1, low: 1 };
  const recent = playerRecentShots.slice(-6);
  for (let i = 0; i < recent.length; i++) {
    const z = getZoneById(recent[i]);
    const recencyWeight = 1 + i * 0.22;
    counts[z.col] += recencyWeight;
    rowCounts[z.row] += recencyWeight;
  }

  let chosenCol: PenaltyCol = 'center';
  if (Math.random() < cfg.keeperTendencyWeight && recent.length >= 2) {
    // Pick the player's most frequent corner
    const entries: Array<[PenaltyCol, number]> = [
      ['left', counts.left],
      ['center', counts.center],
      ['right', counts.right],
    ];
    entries.sort((a, b) => b[1] - a[1]);
    chosenCol = entries[0][0];
  } else {
    const r = Math.random();
    if (r < 0.42) chosenCol = 'left';
    else if (r < 0.84) chosenCol = 'right';
    else chosenCol = 'center';
  }

  const highBias =
    Math.random() < cfg.keeperTendencyWeight && recent.length >= 2
      ? rowCounts.high / (rowCounts.high + rowCounts.low)
      : 0.48;
  const chosenRow: PenaltyRow = Math.random() < highBias ? 'high' : 'low';

  return (
    PENALTY_ZONES.find((z) => z.col === chosenCol && z.row === chosenRow) ??
    PENALTY_ZONES[3]
  );
}

export function chooseBotShot(
  difficulty: PenaltyDifficulty,
  playerRecentDives: PenaltyCol[]
): { zone: PenaltyZone; willMiss: boolean; willHitPost: boolean } {
  const cfg = PENALTY_DIFFICULTIES[difficulty];
  const roll = Math.random();
  const willMiss = roll < cfg.botMissProb * 0.65;
  const willHitPost = !willMiss && roll < cfg.botMissProb;

  // Legend avoids the player's favorite dive side
  const diveCounts: Record<PenaltyCol, number> = { left: 0, center: 0, right: 0 };
  for (const col of playerRecentDives.slice(-5)) {
    diveCounts[col] += 1;
  }

  let candidates = PENALTY_ZONES;
  if (difficulty === 'legend' && Math.random() < cfg.botPerfectCornerProb) {
    // Favor corners least dived by player
    const cornerCols: PenaltyCol[] = ['left', 'right'];
    const bestCol =
      diveCounts.left < diveCounts.right
        ? 'left'
        : diveCounts.right < diveCounts.left
        ? 'right'
        : cornerCols[Math.random() < 0.5 ? 0 : 1];
    candidates = PENALTY_ZONES.filter((z) => z.col === bestCol);
  } else if (Math.random() < cfg.botPerfectCornerProb) {
    candidates = PENALTY_ZONES.filter((z) => z.col !== 'center');
  }

  const zone = candidates[Math.floor(Math.random() * candidates.length)] ?? PENALTY_ZONES[0];
  return { zone, willMiss, willHitPost };
}

export function resolvePlayerShot(params: {
  difficulty: PenaltyDifficulty;
  target: PenaltyZone;
  keeperDive: PenaltyZone;
  power: number; // 0..1
}): {
  outcome: PenaltyShotOutcome;
  quality: 'perfect' | 'weak' | 'over';
  finalNormX: number;
  finalNormY: number;
} {
  const { difficulty, target, keeperDive, power } = params;
  const cfg = PENALTY_DIFFICULTIES[difficulty];
  const delta = power - cfg.sweetSpotCenter;
  const absDelta = Math.abs(delta);

  const isPerfect = absDelta <= cfg.sweetSpotHalfWidth;
  const isOver = delta > cfg.sweetSpotHalfWidth;
  const quality: 'perfect' | 'weak' | 'over' = isPerfect
    ? 'perfect'
    : isOver
    ? 'over'
    : 'weak';

  // Overpowered shot risks hitting crossbar or going wide/over
  if (isOver) {
    const overSeverity = Math.min(1, (absDelta - cfg.sweetSpotHalfWidth) / 0.24);
    const missChance = difficulty === 'legend' ? 0.52 + overSeverity * 0.4 : 0.34 + overSeverity * 0.45;
    if (Math.random() < missChance) {
      const hitPost = Math.random() < 0.38;
      return {
        outcome: hitPost ? 'post' : 'miss',
        quality,
        finalNormX:
          target.col === 'left'
            ? hitPost
              ? 0.02
              : -0.1
            : target.col === 'right'
            ? hitPost
              ? 0.98
              : 1.1
            : target.normX,
        finalNormY: hitPost ? 0.03 : -0.14,
      };
    }
  }

  // Slight spray when outside sweet spot
  const sprayX = isPerfect ? (Math.random() - 0.5) * 0.04 : (Math.random() - 0.5) * 0.14;
  const sprayY = isPerfect ? (Math.random() - 0.5) * 0.04 : (Math.random() - 0.5) * 0.14;
  const finalNormX = Math.max(0.06, Math.min(0.94, target.normX + sprayX));
  const finalNormY = Math.max(0.11, Math.min(0.88, target.normY + sprayY));

  const sameCol = target.col === keeperDive.col;
  const sameRow = target.row === keeperDive.row;

  if (sameCol) {
    let saveProb = sameRow ? cfg.keeperExactZoneSaveProb : cfg.keeperSaveSameColProb;
    if (quality === 'weak') saveProb = Math.min(0.96, saveProb + 0.22);
    if (quality === 'perfect' && target.col !== 'center') {
      saveProb = Math.max(0.18, saveProb - (difficulty === 'legend' ? 0.16 : 0.26));
    }
    if (Math.random() < saveProb) {
      return { outcome: 'saved', quality, finalNormX, finalNormY };
    }
  } else if (quality === 'weak' && target.col === 'center') {
    return { outcome: 'saved', quality, finalNormX, finalNormY };
  }

  return { outcome: 'goal', quality, finalNormX, finalNormY };
}

export function resolveBotShot(params: {
  difficulty: PenaltyDifficulty;
  target: PenaltyZone;
  playerDive: PenaltyZone;
  willMiss: boolean;
  willHitPost: boolean;
}): {
  outcome: PenaltyShotOutcome;
  finalNormX: number;
  finalNormY: number;
} {
  const { difficulty, target, playerDive, willMiss, willHitPost } = params;

  if (willMiss) {
    return {
      outcome: 'miss',
      finalNormX:
        target.col === 'left' ? -0.1 : target.col === 'right' ? 1.1 : 0.52,
      finalNormY: target.row === 'high' ? -0.15 : 0.08,
    };
  }
  if (willHitPost) {
    return {
      outcome: 'post',
      finalNormX: target.col === 'left' ? 0.02 : target.col === 'right' ? 0.98 : 0.5,
      finalNormY: target.col === 'center' ? 0.03 : 0.22,
    };
  }

  const sameCol = target.col === playerDive.col;
  const sameRow = target.row === playerDive.row;

  if (sameCol) {
    const saveChance = sameRow
      ? difficulty === 'legend'
        ? 0.86
        : 0.93
      : difficulty === 'legend'
      ? 0.48
      : 0.65;
    if (Math.random() < saveChance) {
      return {
        outcome: 'saved',
        finalNormX: target.normX,
        finalNormY: target.normY,
      };
    }
  }

  return {
    outcome: 'goal',
    finalNormX: target.normX,
    finalNormY: target.normY,
  };
}
