import { DIRECTIONS, inBounds } from './gomoku-core';
import { BOARD_SIZE, BotDifficulty, Player } from './types';

interface CandidateMove {
  row: number;
  col: number;
  score: number;
  attackScore: number;
  defenseScore: number;
  win: boolean;
  openFour: boolean;
  fours: number;
  openThrees: number;
}

interface LineThreat {
  score: number;
  win: boolean;
  openFour: boolean;
  closedFour: boolean;
  openThree: boolean;
  closedThree: boolean;
  openTwo: boolean;
}

const SCORE_WIN = 100_000_000;
const SCORE_OPEN_FOUR = 10_000_000;
const SCORE_DOUBLE_THREAT = 8_000_000;
const SCORE_FOUR_THREE = 6_000_000;
const SCORE_DOUBLE_THREE = 2_500_000;
const SCORE_CLOSED_FOUR = 450_000;
const SCORE_OPEN_THREE = 120_000;
const SCORE_CLOSED_THREE = 14_000;
const SCORE_OPEN_TWO = 5_500;
const SCORE_CLOSED_TWO = 650;
const SCORE_ONE = 90;

/**
 * Evaluates a single line axis (dr, dc) if `player` places a stone at (row, col).
 * Inspects a window of 4 cells on each side (length 9) and detects both solid
 * and single-gap forcing shapes (e.g., X_XXX, XX_XX, _X_XX_).
 */
function evaluateAxisAt(
  board: Int8Array,
  row: number,
  col: number,
  dr: number,
  dc: number,
  player: Player
): LineThreat {
  let count = 1;
  let openEnds = 0;

  // Forward contiguous
  let r = row + dr;
  let c = col + dc;
  while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
    count++;
    r += dr;
    c += dc;
  }
  const fwdEndOpen = inBounds(r, c) && board[r * BOARD_SIZE + c] === 0;
  if (fwdEndOpen) openEnds++;

  // Forward lookahead beyond single empty gap
  let fwdGapCount = 0;
  let fwdGapOpenEnd = false;
  if (fwdEndOpen) {
    let r2 = r + dr;
    let c2 = c + dc;
    while (inBounds(r2, c2) && board[r2 * BOARD_SIZE + c2] === player) {
      fwdGapCount++;
      r2 += dr;
      c2 += dc;
    }
    fwdGapOpenEnd = inBounds(r2, c2) && board[r2 * BOARD_SIZE + c2] === 0;
  }

  // Backward contiguous
  r = row - dr;
  c = col - dc;
  while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
    count++;
    r -= dr;
    c -= dc;
  }
  const bwdEndOpen = inBounds(r, c) && board[r * BOARD_SIZE + c] === 0;
  if (bwdEndOpen) openEnds++;

  // Backward lookahead beyond single empty gap
  let bwdGapCount = 0;
  let bwdGapOpenEnd = false;
  if (bwdEndOpen) {
    let r2 = r - dr;
    let c2 = c - dc;
    while (inBounds(r2, c2) && board[r2 * BOARD_SIZE + c2] === player) {
      bwdGapCount++;
      r2 -= dr;
      c2 -= dc;
    }
    bwdGapOpenEnd = inBounds(r2, c2) && board[r2 * BOARD_SIZE + c2] === 0;
  }

  // Space check: can 5 stones even fit in this axis window?
  let space = count;
  let sr = row + dr;
  let sc = col + dc;
  while (inBounds(sr, sc) && board[sr * BOARD_SIZE + sc] !== (player === 1 ? 2 : 1) && space < 9) {
    if (board[sr * BOARD_SIZE + sc] === 0 || (sr - row) / (dr || 1) > 0) {
      space++;
    }
    sr += dr;
    sc += dc;
  }
  // Exact total contiguous non-opponent space (cap at 10 for speed)
  let totalSpan = 1;
  let tr = row + dr;
  let tc = col + dc;
  for (let i = 0; i < 4; i++) {
    if (!inBounds(tr, tc) || board[tr * BOARD_SIZE + tc] === (player === 1 ? 2 : 1)) break;
    totalSpan++;
    tr += dr;
    tc += dc;
  }
  tr = row - dr;
  tc = col - dc;
  for (let i = 0; i < 4; i++) {
    if (!inBounds(tr, tc) || board[tr * BOARD_SIZE + tc] === (player === 1 ? 2 : 1)) break;
    totalSpan++;
    tr -= dr;
    tc -= dc;
  }

  if (count >= 5) {
    return {
      score: SCORE_WIN,
      win: true,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  if (totalSpan < 5) {
    return {
      score: 0,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  // Check single-gap 4 (e.g. X_XXX, XX_XX, XXX_X)
  const gapFourFwd = fwdGapCount > 0 && count + fwdGapCount >= 4;
  const gapFourBwd = bwdGapCount > 0 && count + bwdGapCount >= 4;

  if (count === 4) {
    if (openEnds === 2) {
      return {
        score: SCORE_OPEN_FOUR,
        win: false,
        openFour: true,
        closedFour: false,
        openThree: false,
        closedThree: false,
        openTwo: false,
      };
    }
    if (openEnds === 1) {
      return {
        score: SCORE_CLOSED_FOUR,
        win: false,
        openFour: false,
        closedFour: true,
        openThree: false,
        closedThree: false,
        openTwo: false,
      };
    }
  }

  // Double-sided gapped four creates an unstoppable threat similar to an open four
  if (gapFourFwd && gapFourBwd) {
    return {
      score: SCORE_OPEN_FOUR * 0.9,
      win: false,
      openFour: true,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  if (gapFourFwd || gapFourBwd) {
    return {
      score: SCORE_CLOSED_FOUR * 0.95,
      win: false,
      openFour: false,
      closedFour: true,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  // Open three (contiguous _XXX_ or single-gap _X_XX_ / _XX_X_)
  if (count === 3 && openEnds === 2) {
    return {
      score: totalSpan >= 6 ? SCORE_OPEN_THREE : SCORE_CLOSED_THREE,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: totalSpan >= 6,
      closedThree: totalSpan < 6,
      openTwo: false,
    };
  }

  const gapThreeFwd =
    fwdGapCount > 0 && count + fwdGapCount === 3 && bwdEndOpen && fwdGapOpenEnd;
  const gapThreeBwd =
    bwdGapCount > 0 && count + bwdGapCount === 3 && fwdEndOpen && bwdGapOpenEnd;

  if (gapThreeFwd || gapThreeBwd) {
    return {
      score: SCORE_OPEN_THREE * 0.88,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: true,
      closedThree: false,
      openTwo: false,
    };
  }

  if (count === 3 && openEnds === 1) {
    return {
      score: SCORE_CLOSED_THREE,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: true,
      openTwo: false,
    };
  }

  if (
    (fwdGapCount > 0 && count + fwdGapCount === 3 && (bwdEndOpen || fwdGapOpenEnd)) ||
    (bwdGapCount > 0 && count + bwdGapCount === 3 && (fwdEndOpen || bwdGapOpenEnd))
  ) {
    return {
      score: SCORE_CLOSED_THREE * 0.85,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: true,
      openTwo: false,
    };
  }

  if (count === 2 && openEnds === 2) {
    return {
      score: SCORE_OPEN_TWO,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: true,
    };
  }

  if (
    (fwdGapCount > 0 && count + fwdGapCount === 2 && bwdEndOpen && fwdGapOpenEnd) ||
    (bwdGapCount > 0 && count + bwdGapCount === 2 && fwdEndOpen && bwdGapOpenEnd)
  ) {
    return {
      score: SCORE_OPEN_TWO * 0.78,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: true,
    };
  }

  if (count === 2 && openEnds === 1) {
    return {
      score: SCORE_CLOSED_TWO,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  if (count === 1 && openEnds === 2) {
    return {
      score: SCORE_ONE,
      win: false,
      openFour: false,
      closedFour: false,
      openThree: false,
      closedThree: false,
      openTwo: false,
    };
  }

  return {
    score: 20,
    win: false,
    openFour: false,
    closedFour: false,
    openThree: false,
    closedThree: false,
    openTwo: false,
  };
}

function evaluatePointForPlayer(
  board: Int8Array,
  row: number,
  col: number,
  player: Player
) {
  let totalScore = 0;
  let win = false;
  let openFour = false;
  let fours = 0;
  let openThrees = 0;
  let closedThrees = 0;
  let openTwos = 0;

  for (const [dr, dc] of DIRECTIONS) {
    const res = evaluateAxisAt(board, row, col, dr, dc, player);
    totalScore += res.score;
    if (res.win) win = true;
    if (res.openFour) {
      openFour = true;
      fours++;
    } else if (res.closedFour) {
      fours++;
    }
    if (res.openThree) openThrees++;
    if (res.closedThree) closedThrees++;
    if (res.openTwo) openTwos++;
  }

  // Fork / multi-threat bonuses
  if (fours >= 2) {
    totalScore += SCORE_DOUBLE_THREAT;
  } else if (fours >= 1 && openThrees >= 1) {
    totalScore += SCORE_FOUR_THREE;
  } else if (openThrees >= 2) {
    totalScore += SCORE_DOUBLE_THREE;
  } else if (openThrees >= 1 && closedThrees >= 1) {
    totalScore += 95_000;
  } else if (openThrees >= 1 && openTwos >= 1) {
    totalScore += 35_000;
  } else if (openTwos >= 2) {
    totalScore += 18_000;
  }

  // Subtle center tie-breaker
  const centerDist = Math.abs(row - 24.5) + Math.abs(col - 24.5);
  totalScore += Math.max(0, 60 - centerDist);

  return {
    score: totalScore,
    win,
    openFour,
    fours,
    openThrees,
  };
}

function collectCandidates(
  board: Int8Array,
  radius: number
): Array<{ row: number; col: number }> {
  const seen = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const candidates: Array<{ row: number; col: number }> = [];
  let hasStone = false;

  for (let r = 0; r < BOARD_SIZE; r++) {
    const rowOffset = r * BOARD_SIZE;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[rowOffset + c] !== 0) {
        hasStone = true;
        const rMin = Math.max(0, r - radius);
        const rMax = Math.min(BOARD_SIZE - 1, r + radius);
        const cMin = Math.max(0, c - radius);
        const cMax = Math.min(BOARD_SIZE - 1, c + radius);

        for (let nr = rMin; nr <= rMax; nr++) {
          const nRowOffset = nr * BOARD_SIZE;
          for (let nc = cMin; nc <= cMax; nc++) {
            const idx = nRowOffset + nc;
            if (board[idx] === 0 && seen[idx] === 0) {
              seen[idx] = 1;
              candidates.push({ row: nr, col: nc });
            }
          }
        }
      }
    }
  }

  if (!hasStone) {
    return [{ row: 25, col: 25 }];
  }

  return candidates;
}

function rankCandidates(
  board: Int8Array,
  player: Player,
  radius: number,
  defenseWeight: number
): CandidateMove[] {
  const opponent: Player = player === 1 ? 2 : 1;
  const raw = collectCandidates(board, radius);
  const scored: CandidateMove[] = [];

  for (const cell of raw) {
    const atk = evaluatePointForPlayer(board, cell.row, cell.col, player);
    const def = evaluatePointForPlayer(board, cell.row, cell.col, opponent);

    let combined = atk.score * 1.08 + def.score * defenseWeight;

    // Escalate immediate forcing threats in ranking
    if (atk.win) combined = SCORE_WIN * 4;
    else if (def.win) combined = SCORE_WIN * 2.5;
    else if (atk.openFour || atk.fours >= 2 || (atk.fours >= 1 && atk.openThrees >= 1)) {
      combined = Math.max(combined, SCORE_OPEN_FOUR * 2 + atk.score * 0.1);
    } else if (def.openFour || def.fours >= 2 || (def.fours >= 1 && def.openThrees >= 1)) {
      combined = Math.max(combined, SCORE_OPEN_FOUR * 1.4 + def.score * 0.1);
    } else if (atk.openThrees >= 2) {
      combined = Math.max(combined, SCORE_DOUBLE_THREE * 1.8);
    } else if (def.openThrees >= 2) {
      combined = Math.max(combined, SCORE_DOUBLE_THREE * 1.35);
    }

    scored.push({
      row: cell.row,
      col: cell.col,
      score: combined,
      attackScore: atk.score,
      defenseScore: def.score,
      win: atk.win,
      openFour: atk.openFour,
      fours: atk.fours,
      openThrees: atk.openThrees,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Finds the best immediate forcing square to block an opponent's four.
 */
function findImmediateWinCell(board: Int8Array, player: Player): { row: number; col: number } | null {
  const candidates = collectCandidates(board, 2);
  for (const cell of candidates) {
    const evalRes = evaluatePointForPlayer(board, cell.row, cell.col, player);
    if (evalRes.win) return cell;
  }
  return null;
}

/**
 * Victory by Continuous Four (VCF) search.
 * Tries sequences where `attacker` plays forcing four threats and `defender`
 * must reply to the single winning square.
 */
function searchVCF(
  board: Int8Array,
  attacker: Player,
  depth: number,
  deadline: number
): { row: number; col: number } | null {
  if (depth <= 0 || Date.now() > deadline) return null;
  const defender: Player = attacker === 1 ? 2 : 1;

  const winNow = findImmediateWinCell(board, attacker);
  if (winNow) return winNow;

  // Don't ignore opponent's immediate win
  if (findImmediateWinCell(board, defender)) return null;

  const candidates = rankCandidates(board, attacker, 2, 0.7);
  const forcing = candidates
    .filter((c) => c.openFour || c.fours >= 2 || (c.fours >= 1 && c.openThrees >= 1) || c.fours >= 1)
    .slice(0, 6);

  for (const move of forcing) {
    if (Date.now() > deadline) break;

    if (move.openFour || move.fours >= 2 || (move.fours >= 1 && move.openThrees >= 1)) {
      return { row: move.row, col: move.col };
    }

    const idx = move.row * BOARD_SIZE + move.col;
    board[idx] = attacker;

    // Defender must block attacker's immediate winning threat
    const defenseSpot = findImmediateWinCell(board, attacker);
    if (!defenseSpot) {
      board[idx] = 0;
      continue;
    }

    const defIdx = defenseSpot.row * BOARD_SIZE + defenseSpot.col;
    board[defIdx] = defender;

    const deeper = searchVCF(board, attacker, depth - 1, deadline);

    board[defIdx] = 0;
    board[idx] = 0;

    if (deeper) {
      return { row: move.row, col: move.col };
    }
  }

  return null;
}

/**
 * Evaluates board advantage strictly around active candidate moves (fast & sharp on 50×50).
 */
function evaluateBoardHeuristic(board: Int8Array, aiPlayer: Player): number {
  const opp: Player = aiPlayer === 1 ? 2 : 1;
  const candidates = collectCandidates(board, 2);

  let aiBest = 0;
  let aiSecond = 0;
  let aiThreats = 0;

  let oppBest = 0;
  let oppSecond = 0;
  let oppThreats = 0;

  for (const c of candidates) {
    const a = evaluatePointForPlayer(board, c.row, c.col, aiPlayer);
    const o = evaluatePointForPlayer(board, c.row, c.col, opp);

    if (a.win) return SCORE_WIN;
    if (o.win) return -SCORE_WIN;

    if (a.score > aiBest) {
      aiSecond = aiBest;
      aiBest = a.score;
    } else if (a.score > aiSecond) {
      aiSecond = a.score;
    }

    if (o.score > oppBest) {
      oppSecond = oppBest;
      oppBest = o.score;
    } else if (o.score > oppSecond) {
      oppSecond = o.score;
    }

    if (a.openFour || a.fours >= 2) aiThreats += 4;
    else if (a.openThrees >= 1) aiThreats += 1;

    if (o.openFour || o.fours >= 2) oppThreats += 4;
    else if (o.openThrees >= 1) oppThreats += 1;
  }

  return (
    aiBest * 1.15 +
    aiSecond * 0.35 +
    aiThreats * 22_000 -
    (oppBest * 1.25 + oppSecond * 0.38 + oppThreats * 24_000)
  );
}

function alphaBeta(
  board: Int8Array,
  depth: number,
  alpha: number,
  beta: number,
  currentPlayer: Player,
  aiPlayer: Player,
  branchWidth: number,
  deadline: number
): number {
  if (depth === 0 || Date.now() > deadline) {
    return evaluateBoardHeuristic(board, aiPlayer);
  }

  const opponent: Player = currentPlayer === 1 ? 2 : 1;
  const isMaximizing = currentPlayer === aiPlayer;
  const candidates = rankCandidates(board, currentPlayer, 2, 1.05).slice(0, branchWidth);

  if (candidates.length === 0) return 0;

  if (candidates[0].win) {
    return isMaximizing ? SCORE_WIN + depth * 1000 : -(SCORE_WIN + depth * 1000);
  }

  // If opponent threatens win on next ply, restrict to blocking moves only
  const oppWin = findImmediateWinCell(board, opponent);
  const movesToSearch = oppWin
    ? candidates.filter((m) => m.row === oppWin.row && m.col === oppWin.col).length > 0
      ? [{ ...candidates[0], row: oppWin.row, col: oppWin.col }]
      : candidates.slice(0, 1)
    : candidates;

  if (isMaximizing) {
    let best = -Infinity;
    for (const move of movesToSearch) {
      const idx = move.row * BOARD_SIZE + move.col;
      board[idx] = currentPlayer;
      const val = alphaBeta(
        board,
        depth - 1,
        alpha,
        beta,
        opponent,
        aiPlayer,
        Math.max(4, branchWidth - 2),
        deadline
      );
      board[idx] = 0;

      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha || Date.now() > deadline) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of movesToSearch) {
      const idx = move.row * BOARD_SIZE + move.col;
      board[idx] = currentPlayer;
      const val = alphaBeta(
        board,
        depth - 1,
        alpha,
        beta,
        opponent,
        aiPlayer,
        Math.max(4, branchWidth - 2),
        deadline
      );
      board[idx] = 0;

      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha || Date.now() > deadline) break;
    }
    return best;
  }
}

/**
 * Selects the next move for the Bot according to difficulty level.
 * Uses a defensive copy of the board to prevent side effects.
 */
export function computeBotMove(
  sourceBoard: Int8Array,
  botPlayer: Player,
  difficulty: BotDifficulty
): { row: number; col: number } {
  const board = new Int8Array(sourceBoard);
  const opponent: Player = botPlayer === 1 ? 2 : 1;

  // Check if board is empty or has only 1 stone for snappy opening
  let stoneCount = 0;
  let lastR = 25;
  let lastC = 25;
  for (let r = 0; r < BOARD_SIZE; r++) {
    const off = r * BOARD_SIZE;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[off + c] !== 0) {
        stoneCount++;
        lastR = r;
        lastC = c;
      }
    }
  }

  if (stoneCount === 0) {
    return { row: 25, col: 25 };
  }

  if (stoneCount === 1) {
    // Aggressive diagonal response right next to opponent's first stone
    const offsets: ReadonlyArray<readonly [number, number]> =
      difficulty === 'easy'
        ? [
            [0, 1],
            [1, 0],
            [1, 1],
            [-1, 1],
          ]
        : [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
          ];
    const [dr, dc] = offsets[Math.floor(Math.random() * offsets.length)];
    const nr = Math.min(BOARD_SIZE - 1, Math.max(0, lastR + dr));
    const nc = Math.min(BOARD_SIZE - 1, Math.max(0, lastC + dc));
    if (board[nr * BOARD_SIZE + nc] === 0) {
      return { row: nr, col: nc };
    }
  }

  // 1. Immediate winning move
  const botWin = findImmediateWinCell(board, botPlayer);
  if (botWin && (difficulty !== 'easy' || Math.random() > 0.25)) {
    return botWin;
  }

  // 2. Immediate forced block (never miss in Hard / Extreme / Unbeatable)
  const oppWin = findImmediateWinCell(board, opponent);
  if (oppWin && (difficulty !== 'easy' || Math.random() > 0.35)) {
    return oppWin;
  }

  // Rank candidates
  const defenseWeight =
    difficulty === 'easy'
      ? 0.72
      : difficulty === 'hard'
      ? 1.05
      : difficulty === 'extreme'
      ? 1.18
      : 1.24;

  const ranked = rankCandidates(board, botPlayer, 2, defenseWeight);
  if (ranked.length === 0) {
    return { row: 25, col: 25 };
  }

  // EASY: Friendly casual play with realistic mistakes
  if (difficulty === 'easy') {
    const pool = ranked.slice(0, Math.min(6, ranked.length));
    const pick =
      Math.random() < 0.45
        ? pool[0]
        : pool[Math.floor(Math.random() * pool.length)];
    return { row: pick.row, col: pick.col };
  }

  // 3. Immediate winning fork for Bot (Open Four, Double Four, Four+Three)
  if (
    ranked[0].openFour ||
    ranked[0].fours >= 2 ||
    (ranked[0].fours >= 1 && ranked[0].openThrees >= 1)
  ) {
    return { row: ranked[0].row, col: ranked[0].col };
  }

  // HARD: Sharp 1-ply heuristic with tactical awareness
  if (difficulty === 'hard') {
    const top = ranked.slice(0, Math.min(2, ranked.length));
    if (top.length > 1 && top[0].score < SCORE_OPEN_THREE && Math.random() < 0.2) {
      return { row: top[1].row, col: top[1].col };
    }
    return { row: top[0].row, col: top[0].col };
  }

  // EXTREME & UNBEATABLE: VCF + Multi-ply Alpha-Beta Search
  const isUnbeatable = difficulty === 'unbeatable';
  const now = Date.now();
  const vcfDeadline = now + (isUnbeatable ? 210 : 90);
  const vcfMove = searchVCF(board, botPlayer, isUnbeatable ? 6 : 4, vcfDeadline);
  if (vcfMove) {
    return vcfMove;
  }

  // Check if opponent has a winning VCF that we must preempt
  const oppVcfThreat = searchVCF(board, opponent, isUnbeatable ? 5 : 3, Date.now() + (isUnbeatable ? 120 : 60));
  if (oppVcfThreat) {
    // Only take it if blocking it is strictly strong (don't blindly abandon own killer fork)
    const oppThreatEval = evaluatePointForPlayer(board, oppVcfThreat.row, oppVcfThreat.col, opponent);
    if (oppThreatEval.openFour || oppThreatEval.fours >= 2 || oppThreatEval.openThrees >= 1) {
      return oppVcfThreat;
    }
  }

  // Run alpha-beta over top local candidates
  const rootWidth = isUnbeatable ? 11 : 8;
  const searchDepth = isUnbeatable ? 2 : 1; // 2 plies after bot's move = 3-ply deep lookahead
  const abDeadline = Date.now() + (isUnbeatable ? 420 : 180);

  const rootCandidates = ranked.slice(0, rootWidth);
  let bestMove = rootCandidates[0];
  let bestVal = -Infinity;

  for (const move of rootCandidates) {
    if (Date.now() > abDeadline) break;

    const idx = move.row * BOARD_SIZE + move.col;
    board[idx] = botPlayer;
    const score = alphaBeta(
      board,
      searchDepth,
      -Infinity,
      Infinity,
      opponent,
      botPlayer,
      isUnbeatable ? 8 : 6,
      abDeadline
    );
    board[idx] = 0;

    // Combine deep evaluation with local tactical bias for crisp tie-breaking
    const blended = score + move.score * 0.002;
    if (blended > bestVal) {
      bestVal = blended;
      bestMove = move;
    }
  }

  return { row: bestMove.row, col: bestMove.col };
}
