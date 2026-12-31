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
  mode: 'free_bot' | 'bet_bot' | 'private_free' | 'private_bet' | 'public_bet';
  difficulty: PenaltyDifficulty;
  myScore: number;
  botScore: number;
  result: PenaltyMatchResult;
  wentToSuddenDeath: boolean;
  betAmount: number;
  netChange: number;
  forfeited?: boolean;
  isOnlineMatch?: boolean;
  roomCode?: string;
  opponentName?: string;
  payout?: number;
}

export interface PenaltyDifficultyConfig {
  label: string;
  sweetSpotCenter: number;
  sweetSpotHalfWidth: number;
  meterSpeed: number;
  keeperBaseReadProb: number;
  keeperMaxReadProb: number;
  keeperSaveSameColProb: number;
  keeperExactZoneSaveProb: number;
  keeperTendencyWeight: number;
  botPerfectCornerProb: number;
  botMissProb: number;
  botExactSaveProb: number;
  botSameColSaveProb: number;
  saveCountdownSec: number;
}

export const PENALTY_DIFFICULTIES: Record<PenaltyDifficulty, PenaltyDifficultyConfig> = {
  medium: {
    label: 'Mwayen',
    sweetSpotCenter: 0.64,
    sweetSpotHalfWidth: 0.16,
    meterSpeed: 1.08,
    keeperBaseReadProb: 0.42,
    keeperMaxReadProb: 0.58,
    keeperSaveSameColProb: 0.36,
    keeperExactZoneSaveProb: 0.94,
    keeperTendencyWeight: 0.24,
    botPerfectCornerProb: 0.58,
    botMissProb: 0.11,
    botExactSaveProb: 0.92,
    botSameColSaveProb: 0.6,
    saveCountdownSec: 2.2,
  },
  legend: {
    label: 'Lejand',
    sweetSpotCenter: 0.68,
    sweetSpotHalfWidth: 0.105,
    meterSpeed: 1.48,
    keeperBaseReadProb: 0.62,
    keeperMaxReadProb: 0.82,
    keeperSaveSameColProb: 0.5,
    keeperExactZoneSaveProb: 0.96,
    keeperTendencyWeight: 0.62,
    botPerfectCornerProb: 0.88,
    botMissProb: 0.07,
    botExactSaveProb: 0.84,
    botSameColSaveProb: 0.42,
    saveCountdownSec: 1.55,
  },
};

export function formatPenaltyDifficulty(diff: PenaltyDifficulty): string {
  return PENALTY_DIFFICULTIES[diff].label;
}

export function getZoneById(id: string): PenaltyZone {
  return PENALTY_ZONES.find((z) => z.id === id) ?? PENALTY_ZONES[3];
}

function computeShotTendencyBonus(
  difficulty: PenaltyDifficulty,
  playerRecentShots: string[],
  target: PenaltyZone
): number {
  const recent = playerRecentShots.slice(-8);
  if (recent.length === 0) return 0;

  const isLegend = difficulty === 'legend';
  let bonus = 0;

  const lastZone = getZoneById(recent[recent.length - 1]);
  const prevZone = recent.length >= 2 ? getZoneById(recent[recent.length - 2]) : null;

  // Immediate repeat of exact zone or side/height
  if (lastZone.id === target.id) {
    bonus += isLegend ? 0.1 : 0.04;
  } else if (lastZone.col === target.col) {
    bonus += isLegend ? 0.05 : 0.02;
  }

  if (prevZone && prevZone.row === target.row && lastZone.row === target.row) {
    bonus += isLegend ? 0.04 : 0.015;
  }

  // Frequency memory across recent shots (weighted toward most recent)
  let exactHits = 0;
  let colWeight = 0;
  let rowWeight = 0;
  let totalWeight = 0;

  for (let i = 0; i < recent.length; i++) {
    const z = getZoneById(recent[i]);
    const w = 1 + i * 0.2;
    totalWeight += w;
    if (z.id === target.id) exactHits += 1;
    if (z.col === target.col) colWeight += w;
    if (z.row === target.row) rowWeight += w;
  }

  if (exactHits >= 2) {
    bonus += Math.min(isLegend ? 0.1 : 0.05, (exactHits - 1) * (isLegend ? 0.045 : 0.025));
  }

  if (recent.length >= 2 && totalWeight > 0) {
    const colShare = colWeight / totalWeight;
    if (colShare >= 0.5) {
      bonus += isLegend ? 0.06 + (colShare - 0.5) * 0.14 : 0.03 + (colShare - 0.5) * 0.06;
    }
    const rowShare = rowWeight / totalWeight;
    if (rowShare >= 0.65) {
      bonus += isLegend ? 0.04 : 0.015;
    }
  }

  return bonus;
}

export function chooseBotDiveZone(
  difficulty: PenaltyDifficulty,
  playerRecentShots: string[],
  currentTarget?: PenaltyZone
): PenaltyZone {
  const cfg = PENALTY_DIFFICULTIES[difficulty];
  const recent = playerRecentShots.slice(-8);

  // Track column/row frequency for realistic fallback dives when not reading exactly
  const counts: Record<PenaltyCol, number> = { left: 1, center: 0.75, right: 1 };
  const rowCounts: Record<PenaltyRow, number> = { high: 1, low: 1 };
  for (let i = 0; i < recent.length; i++) {
    const z = getZoneById(recent[i]);
    const recencyWeight = 1 + i * 0.22;
    counts[z.col] += recencyWeight;
    rowCounts[z.row] += recencyWeight;
  }

  if (currentTarget) {
    const tendencyBonus = computeShotTendencyBonus(difficulty, recent, currentTarget);
    const readProb = Math.min(
      cfg.keeperMaxReadProb,
      cfg.keeperBaseReadProb + tendencyBonus
    );

    if (Math.random() < readProb) {
      return currentTarget;
    }

    // Fallback dive: pick one of the other 5 zones so overall save rate stays balanced
    // and never drifts into unfair 100% blocking.
    const otherZones = PENALTY_ZONES.filter((z) => z.id !== currentTarget.id);
    if (Math.random() < cfg.keeperTendencyWeight && recent.length >= 2) {
      const weighted = otherZones.map((z) => ({
        zone: z,
        weight:
          Math.max(0.4, counts[z.col] * 0.7 + rowCounts[z.row] * 0.35),
      }));
      const total = weighted.reduce((acc, item) => acc + item.weight, 0);
      let r = Math.random() * total;
      for (const item of weighted) {
        r -= item.weight;
        if (r <= 0) return item.zone;
      }
      return weighted[0].zone;
    }

    return otherZones[Math.floor(Math.random() * otherZones.length)] ?? PENALTY_ZONES[3];
  }

  let chosenCol: PenaltyCol = 'center';
  if (Math.random() < cfg.keeperTendencyWeight && recent.length >= 2) {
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
  playerRecentDives: PenaltyCol[],
  playerRecentDiveZones?: string[]
): { zone: PenaltyZone; willMiss: boolean; willHitPost: boolean } {
  const cfg = PENALTY_DIFFICULTIES[difficulty];
  const roll = Math.random();
  const willMiss = roll < cfg.botMissProb * 0.65;
  const willHitPost = !willMiss && roll < cfg.botMissProb;

  const recentCols = playerRecentDives.slice(-8);
  const recentZones = (playerRecentDiveZones ?? []).slice(-8);

  const diveColWeight: Record<PenaltyCol, number> = { left: 0, center: 0, right: 0 };
  for (let i = 0; i < recentCols.length; i++) {
    diveColWeight[recentCols[i]] += 1 + i * 0.25;
  }

  const diveZoneWeight: Record<string, number> = {};
  for (let i = 0; i < recentZones.length; i++) {
    const zid = recentZones[i];
    diveZoneWeight[zid] = (diveZoneWeight[zid] ?? 0) + 1 + i * 0.28;
  }

  const lastDiveCol = recentCols.length > 0 ? recentCols[recentCols.length - 1] : null;
  const lastDiveZoneId = recentZones.length > 0 ? recentZones[recentZones.length - 1] : null;
  const centerNeglected =
    recentCols.length >= 3 && recentCols.slice(-3).every((c) => c !== 'center');

  if (Math.random() < cfg.botPerfectCornerProb) {
    // Score every zone lower = smarter target (keeper rarely dives here)
    const scored = PENALTY_ZONES.map((z) => {
      const colHeat = diveColWeight[z.col];
      const zoneHeat = diveZoneWeight[z.id] ?? 0;
      const lastColPenalty = lastDiveCol && z.col === lastDiveCol ? (difficulty === 'legend' ? 0.9 : 0.45) : 0;
      const lastZonePenalty = lastDiveZoneId && z.id === lastDiveZoneId ? (difficulty === 'legend' ? 1.1 : 0.5) : 0;
      // Slightly prefer corners unless player keeps abandoning the center
      const centerBias =
        z.col === 'center'
          ? centerNeglected && difficulty === 'legend'
            ? z.row === 'high'
              ? 0.08
              : 0.42
            : 0.85
          : 0;
      const jitter = Math.random() * (difficulty === 'legend' ? 0.42 : 0.72);
      return {
        zone: z,
        score: colHeat * 0.9 + zoneHeat * 1.15 + lastColPenalty + lastZonePenalty + centerBias + jitter,
      };
    });

    scored.sort((a, b) => a.score - b.score);
    const poolSize = difficulty === 'legend' ? 2 : 3;
    const picked = scored[Math.floor(Math.random() * Math.min(poolSize, scored.length))];
    if (picked) {
      return { zone: picked.zone, willMiss, willHitPost };
    }
  }

  // Natural non-smart shot still avoids repeating directly into the single most-dived corner on Medium/Legend
  const nonHotZones =
    recentCols.length >= 2
      ? PENALTY_ZONES.filter((z) => {
          const maxCol = Math.max(diveColWeight.left, diveColWeight.center, diveColWeight.right);
          return !(diveColWeight[z.col] === maxCol && maxCol > 0 && z.id === lastDiveZoneId);
        })
      : PENALTY_ZONES;

  const fallbackPool = nonHotZones.length > 0 ? nonHotZones : PENALTY_ZONES;
  const zone = fallbackPool[Math.floor(Math.random() * fallbackPool.length)] ?? PENALTY_ZONES[0];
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
    if (quality === 'weak') saveProb = Math.min(0.96, saveProb + 0.2);
    if (quality === 'perfect' && target.col !== 'center') {
      // Gentle corner edge so overall save rates stay exact: Medium ~40-45%, Legend ~60-65%
      saveProb = Math.max(0.24, saveProb - (difficulty === 'legend' ? 0.03 : 0.04));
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
  const cfg = PENALTY_DIFFICULTIES[difficulty];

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
    const saveChance = sameRow ? cfg.botExactSaveProb : cfg.botSameColSaveProb;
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

// =========================================================================
// PENALTY 1v1 MULTIPLAYER (Isolated types & pure deterministic helpers)
// Zero interaction with Gomoku, Domino, or Basket.
// =========================================================================

export type PenaltyRoomStatus =
  | 'waiting'
  | 'ready'
  | 'playing'
  | 'finished'
  | 'cancelled'
  | 'forfeited'
  | 'draw';

export interface PenaltyRoom {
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
  status: PenaltyRoomStatus;
  host_score: number;
  guest_score: number;
  went_to_sudden_death: boolean;
  winner_id: string | null;
  forfeited_by: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export type PenaltyConfirmEvent =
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

export type PenaltyOnlineMatchEvent =
  | {
      type: 'turn_pick';
      roomId: string;
      turnIndex: number;
      senderId: string;
      role: 'shooter' | 'keeper';
      zoneId: string;
      sentAt: number;
    }
  | {
      type: 'turn_resolve';
      roomId: string;
      turnIndex: number;
      shooterZoneId: string;
      keeperZoneId: string;
      outcome: 'goal' | 'saved';
      hostScore: number;
      guestScore: number;
      wentToSuddenDeath: boolean;
    };

export function generatePenaltyRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function normalizePenaltyRoomCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
}

/**
 * Pure deterministic PvP Penalty resolution (100% fair mind-game, zero RNG desync):
 * - Matching exact zone (1 of 6) => SAVED
 * - Any other zone => GOAL
 */
export function resolvePvpPenaltyShot(
  shooterZone: PenaltyZone,
  keeperZone: PenaltyZone
): 'goal' | 'saved' {
  return shooterZone.id === keeperZone.id ? 'saved' : 'goal';
}

export function penaltyRoomToHistoryItem(
  room: PenaltyRoom,
  myUserId: string
): PenaltyMatchHistoryItem | null {
  if (!['finished', 'forfeited', 'draw'].includes(room.status)) return null;
  const isHost = room.host_id === myUserId;
  const myScore = isHost ? room.host_score : room.guest_score;
  const oppScore = isHost ? room.guest_score : room.host_score;
  const opponentName = isHost
    ? room.guest_username || 'Advèsè'
    : room.host_username || 'Advèsè';

  const result: PenaltyMatchResult =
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

  const mode: PenaltyMatchHistoryItem['mode'] = room.is_public
    ? 'public_bet'
    : room.is_free
    ? 'private_free'
    : 'private_bet';

  return {
    id: room.id,
    date: room.finished_at || room.updated_at || room.created_at,
    mode,
    difficulty: 'medium',
    myScore,
    botScore: oppScore,
    result,
    wentToSuddenDeath: room.went_to_sudden_death,
    betAmount: room.stake,
    payout,
    netChange: room.is_free ? 0 : payout - room.stake,
    forfeited: room.status === 'forfeited' && room.forfeited_by === myUserId,
    isOnlineMatch: true,
    roomCode: room.code,
    opponentName,
  };
}
