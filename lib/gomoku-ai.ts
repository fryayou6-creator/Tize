import { DIRECTIONS, inBounds } from './gomoku-core';
import { BOARD_SIZE, BotDifficulty, Player } from './types';

const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

// Exact Pattern Scoring hierarchy (4 directions, contiguous + broken patterns)
const SCORE_FIVE = 10_000_000;
const SCORE_OPEN_FOUR = 100_000;
const SCORE_FOUR_THREE = 80_000;
const SCORE_DOUBLE_FOUR = 80_000;
const SCORE_DOUBLE_OPEN_THREE = 50_000;
const SCORE_CLOSED_FOUR = 15_000;
const SCORE_OPEN_THREE = 5_000;
const SCORE_CLOSED_THREE = 500;
const SCORE_OPEN_TWO = 120;
const SCORE_CLOSED_TWO = 20;
const SCORE_ONE = 5;

// Pattern categories stored in the precomputed 3^8 = 6,561 lookup table
const CAT_DEAD = 0;
const CAT_ONE = 1;
const CAT_CLOSED_TWO = 2;
const CAT_OPEN_TWO = 3;
const CAT_CLOSED_THREE = 4;
const CAT_OPEN_THREE = 5;
const CAT_CLOSED_FOUR = 6;
const CAT_OPEN_FOUR = 7;
const CAT_FIVE = 8;

// Threat bit flags per empty cell
const FLAG_FIVE = 1;
const FLAG_OPEN_FOUR = 2;
const FLAG_DOUBLE_FOUR = 4;
const FLAG_FOUR_THREE = 8;
const FLAG_DOUBLE_OPEN_THREE = 16;
const FLAG_CLOSED_FOUR = 32;
const FLAG_OPEN_THREE = 64;
const FLAG_OPEN_TWO = 128;

const KILLER_FOUR_MASK = FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR | FLAG_FOUR_THREE;
const OPP_FORK_MASK =
  FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR | FLAG_FOUR_THREE | FLAG_DOUBLE_OPEN_THREE;
const FORK_DEF_MASK =
  FLAG_FIVE |
  FLAG_OPEN_FOUR |
  FLAG_DOUBLE_FOUR |
  FLAG_FOUR_THREE |
  FLAG_DOUBLE_OPEN_THREE |
  FLAG_OPEN_THREE;

const POWERS_OF_3 = [1, 3, 9, 27, 81, 243, 729, 2187] as const;

let tablesInitialized = false;
const PATTERN_CAT = new Uint8Array(6561);
const PATTERN_SCORE = new Int32Array(6561);

// Fast 32-bit Zobrist hash tables (zero BigInt allocations)
const ZOBRIST_HI_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_HI_P2 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P2 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_TURN_HI = 0x5bd1e995 | 0;
const ZOBRIST_TURN_LO = 0x27d4eb2d | 0;

// Transposition Table (524,288 entries — ~12 MB typed arrays)
const TT_SIZE = 1 << 19;
const TT_MASK = TT_SIZE - 1;
const TT_EMPTY = 0;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const ttKeyHi = new Int32Array(TT_SIZE);
const ttKeyLo = new Int32Array(TT_SIZE);
const ttScore = new Float64Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttBest = new Int16Array(TT_SIZE);
let lastDifficulty: BotDifficulty | null = null;

// Preallocated undo stack (eliminates per-node GC allocations)
const MAX_STACK = 64;
const undoMinR = new Int16Array(MAX_STACK);
const undoMaxR = new Int16Array(MAX_STACK);
const undoMinC = new Int16Array(MAX_STACK);
const undoMaxC = new Int16Array(MAX_STACK);
const undoS1 = new Float64Array(MAX_STACK);
const undoS2 = new Float64Array(MAX_STACK);
const undoF1 = new Uint8Array(MAX_STACK);
const undoF2 = new Uint8Array(MAX_STACK);

// Killer move heuristic (2 slots per ply)
const killerMoveA = new Int16Array(MAX_STACK);
const killerMoveB = new Int16Array(MAX_STACK);

// Center positional bonus cache (+1 to +15 points)
const CENTER_BONUS = new Int8Array(TOTAL_CELLS);

function clearTT() {
  ttFlag.fill(TT_EMPTY);
}

function initZobristAndCenter() {
  let seed = 0x9e3779b9;
  const nextRand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed | 0;
  };
  for (let i = 0; i < TOTAL_CELLS; i++) {
    ZOBRIST_HI_P1[i] = nextRand();
    ZOBRIST_LO_P1[i] = nextRand();
    ZOBRIST_HI_P2[i] = nextRand();
    ZOBRIST_LO_P2[i] = nextRand();

    const r = (i / BOARD_SIZE) | 0;
    const c = i - r * BOARD_SIZE;
    const dist = Math.abs(r - 24.5) + Math.abs(c - 24.5);
    CENTER_BONUS[i] = Math.max(1, Math.round(15 - dist * 0.35));
  }
}

function hasFiveInWindow(line: number[]): boolean {
  let run = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] === 1) {
      run++;
      if (run >= 5) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

function maxPossibleSpan(line: number[]): number {
  let left = 0;
  for (let i = 3; i >= 0; i--) {
    if (line[i] === 2) break;
    left++;
  }
  let right = 0;
  for (let i = 5; i <= 8; i++) {
    if (line[i] === 2) break;
    right++;
  }
  return left + 1 + right;
}

function countImmediateWinSpots(line: number[]): number {
  let wins = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] !== 0) continue;
    line[i] = 1;
    if (hasFiveInWindow(line)) {
      wins++;
    }
    line[i] = 0;
    if (wins >= 2) return 2;
  }
  return wins;
}

function longestRunOfOnes(line: number[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] === 1) {
      run++;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

/**
 * Classifies a 9-cell centered axis window [offset -4..+4] with line[4] === 1
 * using exact recursive threat analysis — naturally catches ALL contiguous AND
 * broken/gapped patterns (`X_XXX`, `XX_XX`, `XXX_X`, `_X_XX_`, `_XX_X_`, `OX_XX_`, `_X_X_`, etc.):
 *   - FIVE:          5+ contiguous stones
 *   - OPEN_FOUR:     >= 2 distinct empty cells complete a 5 (`_XXXX_`)
 *   - CLOSED_FOUR:   1 empty cell completes a 5 (`OXXXX_`, `_XXXXO`, `XXX_X`, `XX_XX`, `X_XXX`)
 *   - OPEN_THREE:    >= 1 empty cell creates an OPEN_FOUR (`_XXX_`, `_X_XX_`, `_XX_X_`)
 *   - CLOSED_THREE:  >= 1 empty cell creates a CLOSED_FOUR (`OXXX__`, `OX_XX_`, ...)
 *   - OPEN_TWO:      >= 1 empty cell creates an OPEN_THREE (`__XX__`, `_X_X_`, ...)
 *   - CLOSED_TWO:    >= 1 empty cell creates a CLOSED_THREE
 */
function classifyLine(line: number[]): { cat: number; score: number } {
  if (hasFiveInWindow(line)) {
    return { cat: CAT_FIVE, score: SCORE_FIVE };
  }

  if (maxPossibleSpan(line) < 5) {
    return { cat: CAT_DEAD, score: 0 };
  }

  const winSpots = countImmediateWinSpots(line);
  if (winSpots >= 2) {
    return { cat: CAT_OPEN_FOUR, score: SCORE_OPEN_FOUR };
  }
  if (winSpots === 1) {
    const run = longestRunOfOnes(line);
    return {
      cat: CAT_CLOSED_FOUR,
      score: run >= 4 ? SCORE_CLOSED_FOUR : SCORE_CLOSED_FOUR - 200,
    };
  }

  let createsOpenFour = 0;
  let createsClosedFour = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] !== 0) continue;
    line[i] = 1;
    const w = countImmediateWinSpots(line);
    if (w >= 2) createsOpenFour++;
    else if (w === 1) createsClosedFour++;
    line[i] = 0;
  }

  if (createsOpenFour >= 1) {
    const run = longestRunOfOnes(line);
    // Solid _XXX_ slightly preferred over broken _X_XX_ / _XX_X_
    const bonus = (run >= 3 ? 120 : 0) + Math.min(createsOpenFour, 2) * 60;
    return { cat: CAT_OPEN_THREE, score: SCORE_OPEN_THREE + bonus };
  }

  if (createsClosedFour >= 1) {
    return {
      cat: CAT_CLOSED_THREE,
      score: SCORE_CLOSED_THREE + Math.min(createsClosedFour, 3) * 25,
    };
  }

  let createsOpenThree = 0;
  let createsClosedThree = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] !== 0) continue;
    line[i] = 1;
    let madeO4 = false;
    let madeC4 = false;
    for (let j = 0; j < 9; j++) {
      if (line[j] !== 0) continue;
      line[j] = 1;
      const w = countImmediateWinSpots(line);
      line[j] = 0;
      if (w >= 2) {
        madeO4 = true;
        break;
      }
      if (w === 1) {
        madeC4 = true;
      }
    }
    line[i] = 0;
    if (madeO4) createsOpenThree++;
    else if (madeC4) createsClosedThree++;
  }

  if (createsOpenThree >= 1) {
    return {
      cat: CAT_OPEN_TWO,
      score: SCORE_OPEN_TWO + Math.min(createsOpenThree, 3) * 15,
    };
  }

  if (createsClosedThree >= 1) {
    return {
      cat: CAT_CLOSED_TWO,
      score: SCORE_CLOSED_TWO + Math.min(createsClosedThree, 3) * 5,
    };
  }

  return { cat: CAT_ONE, score: SCORE_ONE };
}

function ensureTablesInitialized() {
  if (tablesInitialized) return;
  tablesInitialized = true;
  initZobristAndCenter();

  const line = [0, 0, 0, 0, 1, 0, 0, 0, 0];
  for (let code = 0; code < 6561; code++) {
    let tmp = code;
    for (let p = 0; p < 4; p++) {
      line[p] = tmp % 3;
      tmp = (tmp - line[p]) / 3;
    }
    for (let p = 5; p < 9; p++) {
      line[p] = tmp % 3;
      tmp = (tmp - line[p]) / 3;
    }
    const { cat, score } = classifyLine(line);
    PATTERN_CAT[code] = cat;
    PATTERN_SCORE[code] = score;
  }
}

function encodePointAxis(
  board: Int8Array,
  row: number,
  col: number,
  dr: number,
  dc: number,
  player: Player
): number {
  let code = 0;
  let p = 0;

  for (let step = -4; step <= -1; step++) {
    const r = row + dr * step;
    const c = col + dc * step;
    let val = 2; // board edge acts like opponent blocker
    if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
      const cell = board[r * BOARD_SIZE + c];
      val = cell === 0 ? 0 : cell === player ? 1 : 2;
    }
    code += val * POWERS_OF_3[p++];
  }

  for (let step = 1; step <= 4; step++) {
    const r = row + dr * step;
    const c = col + dc * step;
    let val = 2;
    if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
      const cell = board[r * BOARD_SIZE + c];
      val = cell === 0 ? 0 : cell === player ? 1 : 2;
    }
    code += val * POWERS_OF_3[p++];
  }

  return code;
}

/**
 * Evaluates a single empty cell (row, col) if `player` places a stone there,
 * summing all 4 directions and applying exact fork/combo bonuses + center bonus.
 */
function evaluateCellExact(
  board: Int8Array,
  row: number,
  col: number,
  idx: number,
  player: Player
): { score: number; flags: number } {
  let score = 0;
  let flags = 0;
  let fours = 0;
  let openThrees = 0;
  let closedThrees = 0;
  let openTwos = 0;

  for (let d = 0; d < 4; d++) {
    const [dr, dc] = DIRECTIONS[d];
    const code = encodePointAxis(board, row, col, dr, dc, player);
    const cat = PATTERN_CAT[code];
    score += PATTERN_SCORE[code];

    if (cat === CAT_FIVE) {
      flags |= FLAG_FIVE;
    } else if (cat === CAT_OPEN_FOUR) {
      flags |= FLAG_OPEN_FOUR;
      fours++;
    } else if (cat === CAT_CLOSED_FOUR) {
      flags |= FLAG_CLOSED_FOUR;
      fours++;
    } else if (cat === CAT_OPEN_THREE) {
      flags |= FLAG_OPEN_THREE;
      openThrees++;
    } else if (cat === CAT_CLOSED_THREE) {
      closedThrees++;
    } else if (cat === CAT_OPEN_TWO) {
      flags |= FLAG_OPEN_TWO;
      openTwos++;
    }
  }

  // Exact Fork / Combo bonuses
  if (fours >= 2) {
    flags |= FLAG_DOUBLE_FOUR;
    score += SCORE_DOUBLE_FOUR;
  } else if (fours >= 1 && openThrees >= 1) {
    flags |= FLAG_FOUR_THREE;
    score += SCORE_FOUR_THREE;
  } else if (openThrees >= 2) {
    flags |= FLAG_DOUBLE_OPEN_THREE;
    score += SCORE_DOUBLE_OPEN_THREE;
  } else if (openThrees >= 1 && closedThrees >= 1) {
    score += 2_600;
  } else if (openThrees >= 1 && openTwos >= 1) {
    score += 1_200;
  } else if (openTwos >= 2) {
    // Double open-two creates huge future 3-3 fork potential
    score += 650;
  } else if (openTwos >= 1 && closedThrees >= 1) {
    score += 280;
  }

  score += CENTER_BONUS[idx];
  return { score, flags };
}

interface SearchState {
  board: Int8Array;
  neighbors: Uint8Array;
  scores1: Float64Array;
  scores2: Float64Array;
  flags1: Uint8Array;
  flags2: Uint8Array;
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
  hashHi: number;
  hashLo: number;
  stoneCount: number;
  ply: number;
}

function createSearchState(sourceBoard: Int8Array): SearchState {
  const board = new Int8Array(sourceBoard);
  const neighbors = new Uint8Array(TOTAL_CELLS);
  const scores1 = new Float64Array(TOTAL_CELLS);
  const scores2 = new Float64Array(TOTAL_CELLS);
  const flags1 = new Uint8Array(TOTAL_CELLS);
  const flags2 = new Uint8Array(TOTAL_CELLS);

  let minR = BOARD_SIZE;
  let maxR = -1;
  let minC = BOARD_SIZE;
  let maxC = -1;
  let hashHi = 0;
  let hashLo = 0;
  let stoneCount = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    const off = r * BOARD_SIZE;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = off + c;
      const cell = board[idx];
      if (cell !== 0) {
        stoneCount++;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;

        if (cell === 1) {
          hashHi ^= ZOBRIST_HI_P1[idx];
          hashLo ^= ZOBRIST_LO_P1[idx];
        } else {
          hashHi ^= ZOBRIST_HI_P2[idx];
          hashLo ^= ZOBRIST_LO_P2[idx];
        }

        const r0 = r > 1 ? r - 2 : 0;
        const r1 = r < BOARD_SIZE - 2 ? r + 2 : BOARD_SIZE - 1;
        const c0 = c > 1 ? c - 2 : 0;
        const c1 = c < BOARD_SIZE - 2 ? c + 2 : BOARD_SIZE - 1;
        for (let nr = r0; nr <= r1; nr++) {
          const nOff = nr * BOARD_SIZE;
          for (let nc = c0; nc <= c1; nc++) {
            neighbors[nOff + nc]++;
          }
        }
      }
    }
  }

  if (stoneCount > 0) {
    const r0 = Math.max(0, minR - 2);
    const r1 = Math.min(BOARD_SIZE - 1, maxR + 2);
    const c0 = Math.max(0, minC - 2);
    const c1 = Math.min(BOARD_SIZE - 1, maxC + 2);
    for (let r = r0; r <= r1; r++) {
      const off = r * BOARD_SIZE;
      for (let c = c0; c <= c1; c++) {
        const idx = off + c;
        if (board[idx] === 0 && neighbors[idx] > 0) {
          const e1 = evaluateCellExact(board, r, c, idx, 1);
          const e2 = evaluateCellExact(board, r, c, idx, 2);
          scores1[idx] = e1.score;
          flags1[idx] = e1.flags;
          scores2[idx] = e2.score;
          flags2[idx] = e2.flags;
        }
      }
    }
  }

  return {
    board,
    neighbors,
    scores1,
    scores2,
    flags1,
    flags2,
    minR,
    maxR,
    minC,
    maxC,
    hashHi,
    hashLo,
    stoneCount,
    ply: 0,
  };
}

function updateScoresAround(state: SearchState, row: number, col: number) {
  const { board, neighbors, scores1, scores2, flags1, flags2 } = state;
  for (let d = 0; d < 4; d++) {
    const [dr, dc] = DIRECTIONS[d];
    for (let step = -4; step <= 4; step++) {
      if (step === 0) continue;
      const r = row + dr * step;
      const c = col + dc * step;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) continue;
      const idx = r * BOARD_SIZE + c;
      if (board[idx] === 0 && neighbors[idx] > 0) {
        const e1 = evaluateCellExact(board, r, c, idx, 1);
        const e2 = evaluateCellExact(board, r, c, idx, 2);
        scores1[idx] = e1.score;
        flags1[idx] = e1.flags;
        scores2[idx] = e2.score;
        flags2[idx] = e2.flags;
      }
    }
  }
}

function makeMove(state: SearchState, idx: number, player: Player) {
  const p = state.ply;
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  undoMinR[p] = state.minR;
  undoMaxR[p] = state.maxR;
  undoMinC[p] = state.minC;
  undoMaxC[p] = state.maxC;
  undoS1[p] = state.scores1[idx];
  undoS2[p] = state.scores2[idx];
  undoF1[p] = state.flags1[idx];
  undoF2[p] = state.flags2[idx];
  state.ply = p + 1;

  state.board[idx] = player;
  state.scores1[idx] = 0;
  state.scores2[idx] = 0;
  state.flags1[idx] = 0;
  state.flags2[idx] = 0;
  state.stoneCount++;

  if (r < state.minR) state.minR = r;
  if (r > state.maxR) state.maxR = r;
  if (c < state.minC) state.minC = c;
  if (c > state.maxC) state.maxC = c;

  if (player === 1) {
    state.hashHi ^= ZOBRIST_HI_P1[idx];
    state.hashLo ^= ZOBRIST_LO_P1[idx];
  } else {
    state.hashHi ^= ZOBRIST_HI_P2[idx];
    state.hashLo ^= ZOBRIST_LO_P2[idx];
  }

  const r0 = r > 1 ? r - 2 : 0;
  const r1 = r < BOARD_SIZE - 2 ? r + 2 : BOARD_SIZE - 1;
  const c0 = c > 1 ? c - 2 : 0;
  const c1 = c < BOARD_SIZE - 2 ? c + 2 : BOARD_SIZE - 1;
  for (let nr = r0; nr <= r1; nr++) {
    const nOff = nr * BOARD_SIZE;
    for (let nc = c0; nc <= c1; nc++) {
      const nIdx = nOff + nc;
      const prevN = state.neighbors[nIdx];
      state.neighbors[nIdx] = prevN + 1;
      if (prevN === 0 && state.board[nIdx] === 0) {
        const e1 = evaluateCellExact(state.board, nr, nc, nIdx, 1);
        const e2 = evaluateCellExact(state.board, nr, nc, nIdx, 2);
        state.scores1[nIdx] = e1.score;
        state.flags1[nIdx] = e1.flags;
        state.scores2[nIdx] = e2.score;
        state.flags2[nIdx] = e2.flags;
      }
    }
  }

  updateScoresAround(state, r, c);
}

function unmakeMove(state: SearchState, idx: number, player: Player) {
  const p = state.ply - 1;
  state.ply = p;
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  state.board[idx] = 0;
  state.scores1[idx] = undoS1[p];
  state.scores2[idx] = undoS2[p];
  state.flags1[idx] = undoF1[p];
  state.flags2[idx] = undoF2[p];
  state.stoneCount--;

  state.minR = undoMinR[p];
  state.maxR = undoMaxR[p];
  state.minC = undoMinC[p];
  state.maxC = undoMaxC[p];

  if (player === 1) {
    state.hashHi ^= ZOBRIST_HI_P1[idx];
    state.hashLo ^= ZOBRIST_LO_P1[idx];
  } else {
    state.hashHi ^= ZOBRIST_HI_P2[idx];
    state.hashLo ^= ZOBRIST_LO_P2[idx];
  }

  const r0 = r > 1 ? r - 2 : 0;
  const r1 = r < BOARD_SIZE - 2 ? r + 2 : BOARD_SIZE - 1;
  const c0 = c > 1 ? c - 2 : 0;
  const c1 = c < BOARD_SIZE - 2 ? c + 2 : BOARD_SIZE - 1;
  for (let nr = r0; nr <= r1; nr++) {
    const nOff = nr * BOARD_SIZE;
    for (let nc = c0; nc <= c1; nc++) {
      const nIdx = nOff + nc;
      const nextN = state.neighbors[nIdx] - 1;
      state.neighbors[nIdx] = nextN;
      if (nextN === 0 && state.board[nIdx] === 0) {
        state.scores1[nIdx] = 0;
        state.scores2[nIdx] = 0;
        state.flags1[nIdx] = 0;
        state.flags2[nIdx] = 0;
      }
    }
  }

  updateScoresAround(state, r, c);
}

interface ScoredCandidate {
  idx: number;
  orderScore: number;
  atkScore: number;
  defScore: number;
  atkFlags: number;
  defFlags: number;
}

/**
 * Generates and orders candidate moves within radius 2 of existing stones.
 * Uses `(score_ofansif + score_defansif * 1.4)` as base ordering, upgrading
 * defensive weight to `1.5x` whenever opponent threatens OPEN_THREE / BROKEN_THREE / fork.
 */
function generateOrderedMoves(
  state: SearchState,
  player: Player,
  baseDefWeight: number,
  maxCount: number,
  ttMoveIdx = -1,
  ply = 0
): { moves: ScoredCandidate[]; immediateWin: number; oppWin: number } {
  const myScores = player === 1 ? state.scores1 : state.scores2;
  const oppScores = player === 1 ? state.scores2 : state.scores1;
  const myFlags = player === 1 ? state.flags1 : state.flags2;
  const oppFlags = player === 1 ? state.flags2 : state.flags1;

  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  const kA = ply < MAX_STACK ? killerMoveA[ply] : -1;
  const kB = ply < MAX_STACK ? killerMoveB[ply] : -1;

  let immediateWin = -1;
  let oppWin = -1;
  const list: ScoredCandidate[] = [];

  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (state.board[idx] !== 0 || state.neighbors[idx] === 0) continue;

      const mf = myFlags[idx];
      const of = oppFlags[idx];
      const ms = myScores[idx];
      const os = oppScores[idx];

      if ((mf & FLAG_FIVE) !== 0) immediateWin = idx;
      if ((of & FLAG_FIVE) !== 0) oppWin = idx;

      // 1.5x fork-defense bonus whenever opponent has OPEN_THREE, BROKEN_THREE, or fork threat
      const effDefMult =
        (of & FORK_DEF_MASK) !== 0
          ? Math.max(baseDefWeight, 1.5)
          : baseDefWeight;
      let order = ms + os * effDefMult;

      if (idx === ttMoveIdx) order += 50_000_000;
      if ((mf & FLAG_FIVE) !== 0) order += 30_000_000;
      else if ((of & FLAG_FIVE) !== 0) order += 25_000_000;
      else if ((mf & KILLER_FOUR_MASK) !== 0) order += 3_000_000;
      else if ((of & (FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR)) !== 0) order += 2_600_000;
      else if ((of & FLAG_FOUR_THREE) !== 0) order += 2_300_000;
      else if ((of & FLAG_DOUBLE_OPEN_THREE) !== 0) order += 1_800_000;
      else if ((mf & FLAG_DOUBLE_OPEN_THREE) !== 0) order += 1_200_000;
      else if (idx === kA) order += 40_000;
      else if (idx === kB) order += 25_000;

      list.push({
        idx,
        orderScore: order,
        atkScore: ms,
        defScore: os,
        atkFlags: mf,
        defFlags: of,
      });
    }
  }

  list.sort((a, b) => b.orderScore - a.orderScore);
  return {
    moves: list.length > maxCount ? list.slice(0, maxCount) : list,
    immediateWin,
    oppWin,
  };
}

function collectFlagCells(
  state: SearchState,
  player: Player,
  opponent: Player,
  flagMask: number,
  defBias: number
): ScoredCandidate[] {
  const targetFlags = player === 1 ? state.flags1 : state.flags2;
  const targetScores = player === 1 ? state.scores1 : state.scores2;
  const otherFlags = opponent === 1 ? state.flags1 : state.flags2;
  const otherScores = opponent === 1 ? state.scores1 : state.scores2;

  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  const out: ScoredCandidate[] = [];
  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (state.board[idx] !== 0 || state.neighbors[idx] === 0) continue;
      if ((targetFlags[idx] & flagMask) === 0) continue;

      const ts = targetScores[idx];
      const os = otherScores[idx];
      out.push({
        idx,
        orderScore: ts * defBias + os,
        atkScore: os,
        defScore: ts,
        atkFlags: otherFlags[idx],
        defFlags: targetFlags[idx],
      });
    }
  }
  out.sort((a, b) => b.orderScore - a.orderScore);
  return out;
}

function findBestFlagCell(
  state: SearchState,
  player: Player,
  opponent: Player,
  flagMask: number,
  preferDefense = false
): number {
  const targetFlags = player === 1 ? state.flags1 : state.flags2;
  const targetScores = player === 1 ? state.scores1 : state.scores2;
  const otherScores = opponent === 1 ? state.scores1 : state.scores2;

  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  let bestIdx = -1;
  let bestScore = -Infinity;

  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (state.board[idx] !== 0 || state.neighbors[idx] === 0) continue;
      if ((targetFlags[idx] & flagMask) === 0) continue;

      const combined = preferDefense
        ? targetScores[idx] * 1.5 + otherScores[idx]
        : targetScores[idx] + otherScores[idx] * 0.6;
      if (combined > bestScore) {
        bestScore = combined;
        bestIdx = idx;
      }
    }
  }
  return bestIdx;
}

function findAnyFlagCell(
  state: SearchState,
  player: Player,
  flagMask: number
): number {
  const flags = player === 1 ? state.flags1 : state.flags2;
  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (
        state.board[idx] === 0 &&
        state.neighbors[idx] > 0 &&
        (flags[idx] & flagMask) !== 0
      ) {
        return idx;
      }
    }
  }
  return -1;
}

function countFlagCells(state: SearchState, player: Player, flagMask: number): number {
  const flags = player === 1 ? state.flags1 : state.flags2;
  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  let count = 0;
  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (
        state.board[idx] === 0 &&
        state.neighbors[idx] > 0 &&
        (flags[idx] & flagMask) !== 0
      ) {
        count++;
      }
    }
  }
  return count;
}

/**
 * Verifies whether a candidate killer move (`OPEN_FOUR`, `DOUBLE_FOUR`, `FOUR_THREE`)
 * genuinely forces a win without handing the opponent an immediate counter-5.
 */
function isCleanKillerMove(
  state: SearchState,
  moveIdx: number,
  attacker: Player,
  defender: Player
): boolean {
  const atkFlags = (attacker === 1 ? state.flags1 : state.flags2)[moveIdx];
  if ((atkFlags & (FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR)) !== 0) {
    // OPEN_FOUR / DOUBLE_FOUR creates >= 2 immediate 5-spots -> unbeatable
    return true;
  }

  // Verify FOUR_THREE: after attacker moves, defender must block the single 5-spot.
  // Clean win iff defender's block does NOT create a defender 5-spot and attacker
  // still retains a killer threat (OPEN_FOUR / DOUBLE_FOUR / FOUR_THREE / FIVE).
  makeMove(state, moveIdx, attacker);
  const winSpots = countFlagCells(state, attacker, FLAG_FIVE);
  if (winSpots >= 2) {
    unmakeMove(state, moveIdx, attacker);
    return true;
  }
  const forcedBlock = findAnyFlagCell(state, attacker, FLAG_FIVE);
  if (forcedBlock === -1) {
    unmakeMove(state, moveIdx, attacker);
    return false;
  }

  makeMove(state, forcedBlock, defender);
  const defCounterWin = findAnyFlagCell(state, defender, FLAG_FIVE);
  const atkFollowUp =
    findAnyFlagCell(state, attacker, FLAG_FIVE | KILLER_FOUR_MASK) !== -1;
  unmakeMove(state, forcedBlock, defender);
  unmakeMove(state, moveIdx, attacker);

  return defCounterWin === -1 && atkFollowUp;
}

/**
 * Static board evaluation from `playerToMove`'s perspective.
 * - Balanced base offense/defense scoring across all 4 directions (+ broken patterns).
 * - Applies a strict `1.5x` fork-defense multiplier whenever opponent holds an
 *   OPEN_THREE, BROKEN_THREE (`_X_XX_`, `_XX_X_`), or fork threat.
 * - Strongly penalizes any position that leaves the opponent with an active OPEN_THREE / fork.
 */
function evaluateStatic(
  state: SearchState,
  playerToMove: Player,
  baseDefWeight: number
): number {
  const myScores = playerToMove === 1 ? state.scores1 : state.scores2;
  const oppScores = playerToMove === 1 ? state.scores2 : state.scores1;
  const myFlags = playerToMove === 1 ? state.flags1 : state.flags2;
  const oppFlags = playerToMove === 1 ? state.flags2 : state.flags1;

  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  let myBest = 0;
  let mySecond = 0;
  let mySum = 0;
  let myKiller = false;
  let myDoubleThree = false;
  let myOpenThrees = 0;
  let myClosedFours = 0;
  let myOpenTwos = 0;

  let oppBest = 0;
  let oppSecond = 0;
  let oppSum = 0;
  let oppKiller = false;
  let oppDoubleThree = false;
  let oppOpenThrees = 0;
  let oppClosedFours = 0;
  let oppOpenTwos = 0;

  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (state.board[idx] !== 0 || state.neighbors[idx] === 0) continue;

      const mf = myFlags[idx];
      const of = oppFlags[idx];

      // Immediate 5-in-a-row threat on the side to move wins instantly
      if ((mf & FLAG_FIVE) !== 0) return SCORE_FIVE - 10;
      if ((of & FLAG_FIVE) !== 0) return -(SCORE_FIVE - 50);

      const ms = myScores[idx];
      const os = oppScores[idx];

      if (ms > myBest) {
        mySecond = myBest;
        myBest = ms;
      } else if (ms > mySecond) {
        mySecond = ms;
      }
      if (ms >= SCORE_CLOSED_THREE) mySum += ms;

      if (os > oppBest) {
        oppSecond = oppBest;
        oppBest = os;
      } else if (os > oppSecond) {
        oppSecond = os;
      }
      if (os >= SCORE_CLOSED_THREE) oppSum += os;

      if ((mf & KILLER_FOUR_MASK) !== 0) myKiller = true;
      if ((mf & FLAG_DOUBLE_OPEN_THREE) !== 0) myDoubleThree = true;
      if ((mf & FLAG_OPEN_THREE) !== 0) myOpenThrees++;
      if ((mf & FLAG_CLOSED_FOUR) !== 0) myClosedFours++;
      if ((mf & FLAG_OPEN_TWO) !== 0) myOpenTwos++;

      if ((of & KILLER_FOUR_MASK) !== 0) oppKiller = true;
      if ((of & FLAG_DOUBLE_OPEN_THREE) !== 0) oppDoubleThree = true;
      if ((of & FLAG_OPEN_THREE) !== 0) oppOpenThrees++;
      if ((of & FLAG_CLOSED_FOUR) !== 0) oppClosedFours++;
      if ((of & FLAG_OPEN_TWO) !== 0) oppOpenTwos++;
    }
  }

  // Because it is `playerToMove`'s turn, an unblocked killer threat for `my`
  // wins unconditionally on this move (and negates to a massive penalty for the
  // opponent who just failed to block it!).
  if (myKiller) {
    return SCORE_OPEN_FOUR * 8 + myBest;
  }

  // Leaving the opponent with a killer threat (`OPEN_FOUR`/`DOUBLE_FOUR`/`FOUR_THREE`)
  // is catastrophically bad even if we hold a passive closed four.
  if (oppKiller) {
    return -(SCORE_OPEN_FOUR * 6.5 * Math.max(baseDefWeight, 1.5) + oppBest);
  }

  if (myDoubleThree && oppClosedFours === 0) {
    return SCORE_DOUBLE_OPEN_THREE * 6.5 + myBest;
  }

  if (oppDoubleThree) {
    return -(SCORE_DOUBLE_OPEN_THREE * 6.0 * Math.max(baseDefWeight, 1.5) + oppBest);
  }

  // Apply 1.5x fork-defense bonus whenever opponent has an OPEN_THREE or BROKEN_THREE.
  // In quiet positions (no active open-three or fork), keep offense & defense balanced
  // so the bot seizes the initiative and constructs winning forks instead of playing passively.
  const hasOppOpenThree = oppOpenThrees > 0;
  const effDefWeight = hasOppOpenThree
    ? Math.max(baseDefWeight, 1.5)
    : Math.min(baseDefWeight, 1.12);

  // Extra penalty for leaving an OPEN_THREE / BROKEN_THREE alive for the opponent
  const oppOpenThreePenalty = hasOppOpenThree
    ? oppOpenThrees * 4_600 * 1.5
    : 0;

  const atkVal =
    myBest * 1.05 +
    mySecond * 0.42 +
    mySum * 0.12 +
    myOpenThrees * 3_800 +
    myClosedFours * 1_900 +
    myOpenTwos * 38;

  const defVal =
    oppBest * effDefWeight +
    oppSecond * 0.4 * effDefWeight +
    oppSum * 0.11 * effDefWeight +
    oppOpenThreePenalty +
    oppClosedFours * 2_000 * effDefWeight +
    oppOpenTwos * 34 * effDefWeight;

  return atkVal - defVal;
}

/**
 * Victory by Continuous Four (VCF) solver.
 * Detects whether `attacker` can force an unstoppable win via consecutive
 * 4-in-a-row threats (`CLOSED_FOUR` -> forced block -> `CLOSED_FOUR` -> ... -> `FIVE`).
 */
function searchVCF(
  state: SearchState,
  attacker: Player,
  maxDepth: number,
  deadline: number,
  nodesRef: { count: number }
): number {
  if (maxDepth <= 0 || state.ply >= MAX_STACK - 4) return -1;
  if ((++nodesRef.count & 127) === 0 && Date.now() > deadline) return -1;

  const defender: Player = attacker === 1 ? 2 : 1;

  const winNow = findAnyFlagCell(state, attacker, FLAG_FIVE);
  if (winNow !== -1) return winNow;

  const oppWin = findAnyFlagCell(state, defender, FLAG_FIVE);
  if (oppWin !== -1) return -1;

  // Check clean immediate killer fork (OPEN_FOUR, DOUBLE_FOUR, verified FOUR_THREE)
  const killers = collectFlagCells(state, attacker, defender, KILLER_FOUR_MASK, 1.0);
  for (let i = 0; i < killers.length; i++) {
    if (isCleanKillerMove(state, killers[i].idx, attacker, defender)) {
      return killers[i].idx;
    }
  }

  const myFlags = attacker === 1 ? state.flags1 : state.flags2;
  const myScores = attacker === 1 ? state.scores1 : state.scores2;
  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

  const forcing: Array<{ idx: number; score: number }> = [];
  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (
        state.board[idx] === 0 &&
        state.neighbors[idx] > 0 &&
        (myFlags[idx] & FLAG_CLOSED_FOUR) !== 0
      ) {
        forcing.push({ idx, score: myScores[idx] });
      }
    }
  }

  if (forcing.length === 0) return -1;
  forcing.sort((a, b) => b.score - a.score);
  const limit = forcing.length > 10 ? 10 : forcing.length;

  for (let i = 0; i < limit; i++) {
    if (Date.now() > deadline) return -1;
    const moveIdx = forcing[i].idx;
    makeMove(state, moveIdx, attacker);

    const myWinAfter = findAnyFlagCell(state, attacker, FLAG_FIVE);
    if (myWinAfter === -1) {
      unmakeMove(state, moveIdx, attacker);
      continue;
    }

    // Defender MUST block at myWinAfter
    makeMove(state, myWinAfter, defender);

    // If attacker STILL has another winning cell, it's a double-four forced win
    const secondWin = findAnyFlagCell(state, attacker, FLAG_FIVE);
    if (secondWin !== -1) {
      unmakeMove(state, myWinAfter, defender);
      unmakeMove(state, moveIdx, attacker);
      return moveIdx;
    }

    // If defender's forced block creates an immediate counter-5, this VCF line fails
    const defCounterWin = findAnyFlagCell(state, defender, FLAG_FIVE);
    if (defCounterWin !== -1) {
      unmakeMove(state, myWinAfter, defender);
      unmakeMove(state, moveIdx, attacker);
      continue;
    }

    const followUp = searchVCF(state, attacker, maxDepth - 1, deadline, nodesRef);

    unmakeMove(state, myWinAfter, defender);
    unmakeMove(state, moveIdx, attacker);

    if (followUp !== -1) {
      return moveIdx;
    }
  }

  return -1;
}

/**
 * Negamax with Alpha-Beta Pruning, PVS, Transposition Table (side-to-move keyed),
 * Killer Moves, candidate ordering (`atk + def * 1.4` / `1.5x` on fork threats),
 * and +1 forced-block extension to avoid horizon blunders.
 */
function negamax(
  state: SearchState,
  depth: number,
  alpha: number,
  beta: number,
  player: Player,
  defenseWeight: number,
  branchWidth: number,
  extLeft: number,
  deadline: number,
  ctx: { timedOut: boolean; nodes: number }
): number {
  if ((++ctx.nodes & 255) === 0 && Date.now() > deadline) {
    ctx.timedOut = true;
    return 0;
  }

  if (depth <= 0 || state.ply >= MAX_STACK - 2) {
    return evaluateStatic(state, player, defenseWeight);
  }

  const keyHi = player === 1 ? state.hashHi : state.hashHi ^ ZOBRIST_TURN_HI;
  const keyLo = player === 1 ? state.hashLo : state.hashLo ^ ZOBRIST_TURN_LO;
  const ttIndex = (keyHi ^ (keyLo * 17)) & TT_MASK;
  let ttBestMove = -1;

  if (
    ttFlag[ttIndex] !== TT_EMPTY &&
    ttKeyHi[ttIndex] === keyHi &&
    ttKeyLo[ttIndex] === keyLo
  ) {
    ttBestMove = ttBest[ttIndex];
    if (ttDepth[ttIndex] >= depth) {
      const cached = ttScore[ttIndex];
      const flag = ttFlag[ttIndex];
      if (flag === TT_EXACT) return cached;
      if (flag === TT_LOWER && cached > alpha) alpha = cached;
      else if (flag === TT_UPPER && cached < beta) beta = cached;
      if (alpha >= beta) return cached;
    }
  }

  const { moves, immediateWin, oppWin } = generateOrderedMoves(
    state,
    player,
    defenseWeight,
    branchWidth,
    ttBestMove,
    state.ply
  );

  if (immediateWin !== -1) {
    return SCORE_FIVE + depth * 1_000;
  }

  if (moves.length === 0) return 0;

  // Forced block if opponent threatens an immediate 5-in-a-row
  const isForcedBlock = oppWin !== -1;
  const searchList: ScoredCandidate[] = isForcedBlock
    ? [
        {
          idx: oppWin,
          orderScore: SCORE_FIVE,
          atkScore: 0,
          defScore: SCORE_FIVE,
          atkFlags: 0,
          defFlags: FLAG_FIVE,
        },
      ]
    : moves;

  const opponent: Player = player === 1 ? 2 : 1;
  const origAlpha = alpha;
  let bestVal = -Infinity;
  let bestMove = searchList[0].idx;
  const nextWidth = depth >= 4 ? Math.max(10, branchWidth - 2) : Math.max(12, branchWidth - 1);
  const nextExt = isForcedBlock && extLeft > 0 ? extLeft - 1 : extLeft;
  const depthStep = isForcedBlock && extLeft > 0 ? 0 : 1;

  for (let i = 0; i < searchList.length; i++) {
    const move = searchList[i];
    makeMove(state, move.idx, player);
    let val: number;

    if (i === 0) {
      val = -negamax(
        state,
        depth - depthStep,
        -beta,
        -alpha,
        opponent,
        defenseWeight,
        nextWidth,
        nextExt,
        deadline,
        ctx
      );
    } else {
      // Null-window PVS probe for fast alpha-beta pruning
      val = -negamax(
        state,
        depth - depthStep,
        -alpha - 1,
        -alpha,
        opponent,
        defenseWeight,
        nextWidth,
        nextExt,
        deadline,
        ctx
      );
      if (!ctx.timedOut && val > alpha && val < beta) {
        val = -negamax(
          state,
          depth - depthStep,
          -beta,
          -alpha,
          opponent,
          defenseWeight,
          nextWidth,
          nextExt,
          deadline,
          ctx
        );
      }
    }

    unmakeMove(state, move.idx, player);

    if (ctx.timedOut) return 0;

    if (val > bestVal) {
      bestVal = val;
      bestMove = move.idx;
    }
    if (val > alpha) {
      alpha = val;
    }
    if (alpha >= beta) {
      // Store killer move on non-forced cutoff
      if (!isForcedBlock && state.ply < MAX_STACK) {
        if (killerMoveA[state.ply] !== move.idx) {
          killerMoveB[state.ply] = killerMoveA[state.ply];
          killerMoveA[state.ply] = move.idx;
        }
      }
      break;
    }
  }

  if (!ctx.timedOut) {
    ttKeyHi[ttIndex] = keyHi;
    ttKeyLo[ttIndex] = keyLo;
    ttScore[ttIndex] = bestVal;
    ttDepth[ttIndex] = depth;
    ttBest[ttIndex] = bestMove;
    ttFlag[ttIndex] =
      bestVal <= origAlpha ? TT_UPPER : bestVal >= beta ? TT_LOWER : TT_EXACT;
  }

  return bestVal;
}

function idxToMove(idx: number): { row: number; col: number } {
  const row = (idx / BOARD_SIZE) | 0;
  return { row, col: idx - row * BOARD_SIZE };
}

/**
 * Opening variety strictly when stoneCount < 2 so no player can memorize lines.
 */
function pickOpeningMove(
  board: Int8Array,
  stoneCount: number
): { row: number; col: number } | null {
  if (stoneCount === 0) {
    const centerChoices: ReadonlyArray<readonly [number, number]> = [
      [25, 25],
      [24, 24],
      [24, 25],
      [24, 26],
      [25, 24],
      [25, 26],
      [26, 24],
      [26, 25],
      [26, 26],
    ];
    const [row, col] =
      centerChoices[Math.floor(Math.random() * centerChoices.length)];
    return { row, col };
  }

  if (stoneCount === 1) {
    let sr = 25;
    let sc = 25;
    outer: for (let r = 0; r < BOARD_SIZE; r++) {
      const off = r * BOARD_SIZE;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[off + c] !== 0) {
          sr = r;
          sc = c;
          break outer;
        }
      }
    }

    const diagonalOffsets: ReadonlyArray<readonly [number, number]> = [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    const adjacentOffsets: ReadonlyArray<readonly [number, number]> = [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ];
    const knightOffsets: ReadonlyArray<readonly [number, number]> = [
      [2, 1],
      [2, -1],
      [-2, 1],
      [-2, -1],
      [1, 2],
      [1, -2],
      [-1, 2],
      [-1, -2],
    ];

    const collectValid = (offsets: ReadonlyArray<readonly [number, number]>) => {
      const out: Array<{ row: number; col: number }> = [];
      for (const [dr, dc] of offsets) {
        const nr = sr + dr;
        const nc = sc + dc;
        if (inBounds(nr, nc) && board[nr * BOARD_SIZE + nc] === 0) {
          out.push({ row: nr, col: nc });
        }
      }
      return out;
    };

    const diag = collectValid(diagonalOffsets);
    const adj = collectValid(adjacentOffsets);
    const knight = collectValid(knightOffsets);

    const r = Math.random();
    let pool = diag;
    if (r < 0.5 && diag.length > 0) {
      pool = diag;
    } else if (r < 0.85 && adj.length > 0) {
      pool = adj;
    } else if (knight.length > 0) {
      pool = knight;
    } else if (adj.length > 0) {
      pool = adj;
    }

    if (pool.length > 1) {
      pool.sort(
        (a, b) =>
          Math.abs(a.row - 24.5) +
          Math.abs(a.col - 24.5) -
          (Math.abs(b.row - 24.5) + Math.abs(b.col - 24.5))
      );
      const topPool = pool.slice(0, Math.max(2, Math.min(4, pool.length)));
      return topPool[Math.floor(Math.random() * topPool.length)];
    }
    if (pool.length === 1) return pool[0];
  }

  return null;
}

/**
 * Computes the next move for the Bot according to difficulty level.
 * Strictly obeys immediate tactic order:
 *   1. Win in 1 (including broken 4 completion)
 *   2. Block Win in 1 (including broken 4 `X_XXX`, `XX_XX`, `XXX_X`)
 *   3. VCF / Forced Four (OPEN_FOUR, DOUBLE_FOUR, verified FOUR_THREE, deep VCF)
 *   4. Block Opponent Fork (OPEN_FOUR, DOUBLE_FOUR, FOUR_THREE, DOUBLE_OPEN_THREE)
 *   5. Iterative Deepening Alpha-Beta (up to depth 6 for Bot Enbatab, TT + top 14–18)
 */
export function computeBotMove(
  sourceBoard: Int8Array,
  botPlayer: Player,
  difficulty: BotDifficulty
): { row: number; col: number } {
  ensureTablesInitialized();

  // Clear TT if difficulty changed so weights never cross-contaminate
  if (lastDifficulty !== difficulty) {
    clearTT();
    lastDifficulty = difficulty;
  }
  killerMoveA.fill(-1);
  killerMoveB.fill(-1);

  const state = createSearchState(sourceBoard);
  const opponent: Player = botPlayer === 1 ? 2 : 1;

  // 0. Opening variation (when fewer than 2 stones are on the board)
  if (state.stoneCount < 2) {
    const opening = pickOpeningMove(state.board, state.stoneCount);
    if (opening) return opening;
  }

  // 1. MANDATORY TACTIC #1: Win in 1 (horizontal, vertical, 2 diagonals, incl. broken gaps)
  const botWin = findAnyFlagCell(state, botPlayer, FLAG_FIVE);
  if (botWin !== -1 && (difficulty !== 'easy' || Math.random() > 0.25)) {
    return idxToMove(botWin);
  }

  // 2. MANDATORY TACTIC #2: Block Opponent Win in 1 (incl. broken 4 `X_XXX`, `XX_XX`, `XXX_X`)
  const oppWin = findAnyFlagCell(state, opponent, FLAG_FIVE);
  if (oppWin !== -1 && (difficulty !== 'easy' || Math.random() > 0.35)) {
    return idxToMove(oppWin);
  }

  // Base defensive multiplier (`1.4x` for ordering, `1.5x` when opponent has OPEN_THREE/BROKEN_THREE/fork)
  const defenseWeight =
    difficulty === 'easy'
      ? 0.75
      : difficulty === 'hard'
      ? 1.25
      : 1.4;

  const isUnbeatable = difficulty === 'unbeatable';
  const rootWidth = isUnbeatable ? 18 : difficulty === 'extreme' ? 14 : 12;

  const { moves: rootMoves } = generateOrderedMoves(
    state,
    botPlayer,
    defenseWeight,
    rootWidth,
    -1,
    0
  );

  if (rootMoves.length === 0) {
    return { row: 25, col: 25 };
  }

  // EASY: friendly casual play
  if (difficulty === 'easy') {
    const pool = rootMoves.slice(0, Math.min(6, rootMoves.length));
    const pick =
      Math.random() < 0.45
        ? pool[0]
        : pool[Math.floor(Math.random() * pool.length)];
    return idxToMove(pick.idx);
  }

  // HARD: solid 1-ply tactical play
  if (difficulty === 'hard') {
    const oppFork = findBestFlagCell(state, opponent, botPlayer, OPP_FORK_MASK, true);
    const botKiller = findBestFlagCell(state, botPlayer, opponent, KILLER_FOUR_MASK, false);
    if (botKiller !== -1) return idxToMove(botKiller);
    if (oppFork !== -1) return idxToMove(oppFork);
    return idxToMove(rootMoves[0].idx);
  }

  // 3. MANDATORY TACTIC #3: VCF / Forced Four for Bot
  //    (a) Immediate clean OPEN_FOUR (`_XXXX_`), DOUBLE_FOUR, or verified FOUR_THREE
  const botKillers = collectFlagCells(state, botPlayer, opponent, KILLER_FOUR_MASK, 1.0);
  for (let i = 0; i < botKillers.length; i++) {
    if (isCleanKillerMove(state, botKillers[i].idx, botPlayer, opponent)) {
      return idxToMove(botKillers[i].idx);
    }
  }

  //    (b) Deep VCF forced-four sequence leading to 5-in-a-row
  const vcfBudget = isUnbeatable ? 180 : 80;
  const botVcf = searchVCF(
    state,
    botPlayer,
    isUnbeatable ? 14 : 9,
    Date.now() + vcfBudget,
    { count: 0 }
  );
  if (botVcf !== -1) {
    return idxToMove(botVcf);
  }

  // 4. MANDATORY TACTIC #4: Block Opponent Fork BEFORE any non-winning attack
  //    Priority: OPEN_FOUR / DOUBLE_FOUR -> FOUR_THREE -> DOUBLE_OPEN_THREE
  const oppCriticalFours = collectFlagCells(
    state,
    opponent,
    botPlayer,
    FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR,
    1.5
  );
  const oppFourThrees =
    oppCriticalFours.length === 0
      ? collectFlagCells(state, opponent, botPlayer, FLAG_FOUR_THREE, 1.5)
      : [];
  const oppDoubleThrees =
    oppCriticalFours.length === 0 && oppFourThrees.length === 0
      ? collectFlagCells(state, opponent, botPlayer, FLAG_DOUBLE_OPEN_THREE, 1.5)
      : [];

  const urgentForkBlocks =
    oppCriticalFours.length > 0
      ? oppCriticalFours
      : oppFourThrees.length > 0
      ? oppFourThrees
      : oppDoubleThrees;

  // If there is exactly 1 fork-blocking square, play it IMMEDIATELY (before any attack!)
  if (urgentForkBlocks.length === 1) {
    return idxToMove(urgentForkBlocks[0].idx);
  }

  // Check if opponent threatens a forced VCF win
  const oppVcfBudget = isUnbeatable ? 130 : 60;
  const oppVcf = searchVCF(
    state,
    opponent,
    isUnbeatable ? 10 : 7,
    Date.now() + oppVcfBudget,
    { count: 0 }
  );

  // If multiple fork-blocking squares exist (e.g. both ends of an opponent `_XXX_`),
  // restrict the root search strictly to those defensive squares so Bot picks the
  // strongest block that never allows a secondary fork.
  let orderedRoot: ScoredCandidate[] =
    urgentForkBlocks.length > 1
      ? urgentForkBlocks.slice(0, Math.min(8, urgentForkBlocks.length))
      : rootMoves;

  // Ensure opponent VCF block is always at the top of root candidates
  if (urgentForkBlocks.length === 0 && oppVcf !== -1) {
    const myFlags = botPlayer === 1 ? state.flags1 : state.flags2;
    const oppFlags = botPlayer === 1 ? state.flags2 : state.flags1;
    const myScores = botPlayer === 1 ? state.scores1 : state.scores2;
    const oppScores = botPlayer === 1 ? state.scores2 : state.scores1;
    const existingIdx = orderedRoot.findIndex((m) => m.idx === oppVcf);
    if (existingIdx > 0) {
      const target = orderedRoot[existingIdx];
      orderedRoot = [
        target,
        ...orderedRoot.slice(0, existingIdx),
        ...orderedRoot.slice(existingIdx + 1),
      ];
    } else if (existingIdx === -1) {
      orderedRoot = [
        {
          idx: oppVcf,
          orderScore: SCORE_OPEN_FOUR * 2,
          atkScore: myScores[oppVcf],
          defScore: oppScores[oppVcf],
          atkFlags: myFlags[oppVcf],
          defFlags: oppFlags[oppVcf],
        },
        ...orderedRoot.slice(0, rootWidth - 1),
      ];
    }
  }

  // 5. Iterative Deepening + Alpha-Beta Pruning (PVS + Transposition Table)
  //    Unbeatable: depth 1 → 6 (900ms budget in Web Worker, top 14–18 candidates)
  //    Extreme:    depth 1 → 4 (360ms budget, top 12–14 candidates)
  const searchBudgetMs = isUnbeatable ? 900 : 360;
  const hardDeadline = Date.now() + searchBudgetMs;
  const maxDepth = isUnbeatable ? 6 : 4;

  let completedRootScores: Array<{ idx: number; val: number }> = orderedRoot.map(
    (m) => ({
      idx: m.idx,
      val: m.orderScore,
    })
  );
  let searchOrder = orderedRoot.map((m) => m.idx);
  const rootOrderMap = new Map<number, number>();
  for (const m of orderedRoot) {
    rootOrderMap.set(m.idx, m.orderScore);
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (Date.now() > hardDeadline) break;

    const ctx = { timedOut: false, nodes: 0 };
    const iterScores: Array<{ idx: number; val: number }> = [];
    let alpha = -Infinity;
    const beta = Infinity;
    const innerWidth = isUnbeatable
      ? depth >= 5
        ? 14
        : 16
      : depth >= 4
      ? 12
      : 14;
    const maxExt = isUnbeatable ? 2 : 1;

    for (let i = 0; i < searchOrder.length; i++) {
      const moveIdx = searchOrder[i];
      makeMove(state, moveIdx, botPlayer);

      let score: number;
      if (i === 0) {
        score = -negamax(
          state,
          depth - 1,
          -beta,
          -alpha,
          opponent,
          defenseWeight,
          innerWidth,
          maxExt,
          hardDeadline,
          ctx
        );
      } else {
        score = -negamax(
          state,
          depth - 1,
          -alpha - 1,
          -alpha,
          opponent,
          defenseWeight,
          innerWidth,
          maxExt,
          hardDeadline,
          ctx
        );
        if (!ctx.timedOut && score > alpha) {
          score = -negamax(
            state,
            depth - 1,
            -beta,
            -alpha,
            opponent,
            defenseWeight,
            innerWidth,
            maxExt,
            hardDeadline,
            ctx
          );
        }
      }

      unmakeMove(state, moveIdx, botPlayer);

      if (ctx.timedOut) break;

      if (score > alpha) alpha = score;
      const nudge = (rootOrderMap.get(moveIdx) ?? 0) * 0.0005;
      iterScores.push({ idx: moveIdx, val: score + nudge });
    }

    if (!ctx.timedOut && iterScores.length === searchOrder.length) {
      iterScores.sort((a, b) => b.val - a.val);
      completedRootScores = iterScores;
      searchOrder = iterScores.map((s) => s.idx);

      // Early exit when a forced win has been mathematically proven
      if (iterScores[0].val >= SCORE_FIVE * 0.85) {
        break;
      }
    } else {
      break;
    }
  }

  // Fallback safeguard: if opponent had a proven VCF and search saw a massive loss, block the VCF
  if (
    urgentForkBlocks.length === 0 &&
    oppVcf !== -1 &&
    completedRootScores[0].val <= -SCORE_OPEN_FOUR
  ) {
    return idxToMove(oppVcf);
  }

  // Slight variety ONLY when 2 stones are on the board and top replies are near-equal
  if (state.stoneCount === 2 && completedRootScores.length >= 2) {
    const topVal = completedRootScores[0].val;
    const nearTies = completedRootScores
      .slice(0, 3)
      .filter((m) => m.val >= topVal - 150);
    if (nearTies.length > 1) {
      return idxToMove(nearTies[Math.floor(Math.random() * nearTies.length)].idx);
    }
  }

  return idxToMove(completedRootScores[0].idx);
}
