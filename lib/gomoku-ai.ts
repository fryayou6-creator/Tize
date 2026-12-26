import { DIRECTIONS, inBounds } from './gomoku-core';
import { BOARD_SIZE, BotDifficulty, Player } from './types';

const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

// Exact score hierarchy (mirrors tactical Gomoku priorities)
const SCORE_WIN = 1_000_000_000;
const SCORE_OPEN_FOUR = 100_000_000;
const SCORE_DOUBLE_FOUR = 60_000_000;
const SCORE_FOUR_THREE = 45_000_000;
const SCORE_DOUBLE_THREE = 18_000_000;
const SCORE_CLOSED_FOUR = 10_000_000;
const SCORE_OPEN_THREE = 1_000_000;
const SCORE_THREE_COMBO = 650_000;
const SCORE_CLOSED_THREE = 120_000;
const SCORE_DOUBLE_TWO = 90_000;
const SCORE_OPEN_TWO = 22_000;
const SCORE_CLOSED_TWO = 3_200;
const SCORE_ONE = 240;

// Pattern categories stored in the precomputed 3^8 = 6,561 lookup table
const CAT_DEAD = 0;
const CAT_ONE = 1;
const CAT_CLOSED_TWO = 2;
const CAT_OPEN_TWO = 3;
const CAT_CLOSED_THREE = 4;
const CAT_OPEN_THREE = 5;
const CAT_CLOSED_FOUR = 6;
const CAT_OPEN_FOUR = 7;
const CAT_WIN = 8;

// Threat bit flags per empty cell
const FLAG_WIN = 1;
const FLAG_OPEN_FOUR = 2;
const FLAG_DOUBLE_FOUR = 4;
const FLAG_FOUR_THREE = 8;
const FLAG_DOUBLE_THREE = 16;
const FLAG_CLOSED_FOUR = 32;
const FLAG_OPEN_THREE = 64;

const POWERS_OF_3 = [1, 3, 9, 27, 81, 243, 729, 2187] as const;

let tablesInitialized = false;
const PATTERN_CAT = new Uint8Array(6561);
const PATTERN_SCORE = new Int32Array(6561);

// Fast 32-bit Zobrist tables (zero BigInt allocations)
const ZOBRIST_HI_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_HI_P2 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P2 = new Int32Array(TOTAL_CELLS);

// Fixed-size Transposition Table (131,072 entries, power of 2)
const TT_SIZE = 1 << 17;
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

function initZobrist() {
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

/**
 * Classifies a 9-cell centered line [offset -4..+4] with line[4] === 1
 * using exact recursive threat analysis:
 *   - Win: contiguous 5+
 *   - Open Four: >= 2 distinct empty cells complete a 5
 *   - Closed Four: 1 empty cell completes a 5
 *   - Open Three: >= 1 empty cell creates an Open Four
 *   - Closed Three: >= 1 empty cell creates a Closed Four
 *   - Open Two: >= 1 empty cell creates an Open Three
 *   - Closed Two: >= 1 empty cell creates a Closed Three
 */
function classifyLine(line: number[]): { cat: number; score: number } {
  if (hasFiveInWindow(line)) {
    return { cat: CAT_WIN, score: SCORE_WIN };
  }

  if (maxPossibleSpan(line) < 5) {
    return { cat: CAT_DEAD, score: 0 };
  }

  const winSpots = countImmediateWinSpots(line);
  if (winSpots >= 2) {
    return { cat: CAT_OPEN_FOUR, score: SCORE_OPEN_FOUR };
  }
  if (winSpots === 1) {
    // Reward contiguous 4 slightly higher than gapped 4 for crisp ordering
    let maxRun = 0;
    let run = 0;
    for (let i = 0; i < 9; i++) {
      if (line[i] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    return {
      cat: CAT_CLOSED_FOUR,
      score: maxRun === 4 ? SCORE_CLOSED_FOUR : SCORE_CLOSED_FOUR - 250_000,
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
    let maxRun = 0;
    let run = 0;
    for (let i = 0; i < 9; i++) {
      if (line[i] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    // Contiguous _XXX_ slightly preferred over gapped _X_XX_, bonus if >= 2 open-4 spots
    const bonus = (maxRun === 3 ? 45_000 : 0) + Math.min(createsOpenFour, 2) * 20_000;
    return { cat: CAT_OPEN_THREE, score: SCORE_OPEN_THREE + bonus };
  }

  if (createsClosedFour >= 1) {
    return {
      cat: CAT_CLOSED_THREE,
      score: SCORE_CLOSED_THREE + Math.min(createsClosedFour, 3) * 8_000,
    };
  }

  // Look one step deeper to distinguish true Open Two from Closed Two
  let createsOpenThree = 0;
  let createsClosedThree = 0;
  for (let i = 0; i < 9; i++) {
    if (line[i] !== 0) continue;
    // Skip dead far cells to keep table init fast
    if (
      (i > 0 && line[i - 1] !== 1) &&
      (i < 8 && line[i + 1] !== 1) &&
      (i > 1 && line[i - 2] !== 1) &&
      (i < 7 && line[i + 2] !== 1)
    ) {
      continue;
    }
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
      score: SCORE_OPEN_TWO + Math.min(createsOpenThree, 3) * 3_500,
    };
  }

  if (createsClosedThree >= 1) {
    return {
      cat: CAT_CLOSED_TWO,
      score: SCORE_CLOSED_TWO + Math.min(createsClosedThree, 3) * 450,
    };
  }

  return { cat: CAT_ONE, score: SCORE_ONE };
}

function ensureTablesInitialized() {
  if (tablesInitialized) return;
  tablesInitialized = true;
  initZobrist();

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
    let val = 2;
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

function evaluateCellExact(
  board: Int8Array,
  row: number,
  col: number,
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

    if (cat === CAT_WIN) {
      flags |= FLAG_WIN;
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
      openTwos++;
    }
  }

  // Fork / multi-threat synergies (absolute top priority after Win / Open Four)
  if (fours >= 2) {
    flags |= FLAG_DOUBLE_FOUR;
    score += SCORE_DOUBLE_FOUR;
  } else if (fours >= 1 && openThrees >= 1) {
    flags |= FLAG_FOUR_THREE;
    score += SCORE_FOUR_THREE;
  } else if (openThrees >= 2) {
    flags |= FLAG_DOUBLE_THREE;
    score += SCORE_DOUBLE_THREE;
  } else if (openThrees >= 1 && closedThrees >= 1) {
    score += SCORE_THREE_COMBO;
  } else if (openThrees >= 1 && openTwos >= 1) {
    score += 180_000;
  } else if (openTwos >= 2) {
    score += SCORE_DOUBLE_TWO;
  } else if (openTwos >= 1 && closedThrees >= 1) {
    score += 55_000;
  }

  // Subtle positional bias toward center of the 50×50 board
  const dist = Math.abs(row - 24.5) + Math.abs(col - 24.5);
  score += Math.max(0, 120 - dist * 2);

  return { score, flags };
}

/**
 * Incremental board state that keeps neighbor counts, Zobrist hash, bounding box,
 * and per-cell attack scores/flags cached for ultra-fast Alpha-Beta & VCF on 50×50.
 */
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
          const e1 = evaluateCellExact(board, r, c, 1);
          const e2 = evaluateCellExact(board, r, c, 2);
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
  };
}

function updateScoresAround(state: SearchState, row: number, col: number) {
  const { board, neighbors, scores1, scores2, flags1, flags2 } = state;
  // Refresh empty cells within distance 4 along all 4 axes around (row, col)
  for (let d = 0; d < 4; d++) {
    const [dr, dc] = DIRECTIONS[d];
    for (let step = -4; step <= 4; step++) {
      if (step === 0) continue;
      const r = row + dr * step;
      const c = col + dc * step;
      if (!inBounds(r, c)) continue;
      const idx = r * BOARD_SIZE + c;
      if (board[idx] === 0 && neighbors[idx] > 0) {
        const e1 = evaluateCellExact(board, r, c, 1);
        const e2 = evaluateCellExact(board, r, c, 2);
        scores1[idx] = e1.score;
        flags1[idx] = e1.flags;
        scores2[idx] = e2.score;
        flags2[idx] = e2.flags;
      }
    }
  }
}

interface UndoInfo {
  prevMinR: number;
  prevMaxR: number;
  prevMinC: number;
  prevMaxC: number;
  prevS1: number;
  prevS2: number;
  prevF1: number;
  prevF2: number;
}

function makeMove(state: SearchState, idx: number, player: Player): UndoInfo {
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  const undo: UndoInfo = {
    prevMinR: state.minR,
    prevMaxR: state.maxR,
    prevMinC: state.minC,
    prevMaxC: state.maxC,
    prevS1: state.scores1[idx],
    prevS2: state.scores2[idx],
    prevF1: state.flags1[idx],
    prevF2: state.flags2[idx],
  };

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
      // Newly entered radius-2 cells need initial evaluation
      if (prevN === 0 && state.board[nIdx] === 0) {
        const e1 = evaluateCellExact(state.board, nr, nc, 1);
        const e2 = evaluateCellExact(state.board, nr, nc, 2);
        state.scores1[nIdx] = e1.score;
        state.flags1[nIdx] = e1.flags;
        state.scores2[nIdx] = e2.score;
        state.flags2[nIdx] = e2.flags;
      }
    }
  }

  updateScoresAround(state, r, c);
  return undo;
}

function unmakeMove(state: SearchState, idx: number, player: Player, undo: UndoInfo) {
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  state.board[idx] = 0;
  state.scores1[idx] = undo.prevS1;
  state.scores2[idx] = undo.prevS2;
  state.flags1[idx] = undo.prevF1;
  state.flags2[idx] = undo.prevF2;
  state.stoneCount--;

  state.minR = undo.prevMinR;
  state.maxR = undo.prevMaxR;
  state.minC = undo.prevMinC;
  state.maxC = undo.prevMaxC;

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
  atkFlags: number;
  defFlags: number;
}

const KILLER_MASK = FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR | FLAG_FOUR_THREE;

function generateOrderedMoves(
  state: SearchState,
  player: Player,
  defenseWeight: number,
  maxCount: number,
  ttMoveIdx = -1
): { moves: ScoredCandidate[]; immediateWin: number; oppWin: number } {
  const myScores = player === 1 ? state.scores1 : state.scores2;
  const oppScores = player === 1 ? state.scores2 : state.scores1;
  const myFlags = player === 1 ? state.flags1 : state.flags2;
  const oppFlags = player === 1 ? state.flags2 : state.flags1;

  const r0 = Math.max(0, state.minR - 2);
  const r1 = Math.min(BOARD_SIZE - 1, state.maxR + 2);
  const c0 = Math.max(0, state.minC - 2);
  const c1 = Math.min(BOARD_SIZE - 1, state.maxC + 2);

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

      if ((mf & FLAG_WIN) !== 0) {
        immediateWin = idx;
      }
      if ((of & FLAG_WIN) !== 0) {
        oppWin = idx;
      }

      let order = myScores[idx] * 1.1 + oppScores[idx] * defenseWeight;

      if (idx === ttMoveIdx) order += 2_000_000_000;
      if ((mf & FLAG_WIN) !== 0) order += 1_500_000_000;
      else if ((of & FLAG_WIN) !== 0) order += 1_200_000_000;
      else if ((mf & KILLER_MASK) !== 0) order += 320_000_000;
      else if ((of & KILLER_MASK) !== 0) order += 240_000_000;
      else if ((mf & FLAG_DOUBLE_THREE) !== 0) order += 85_000_000;
      else if ((of & FLAG_DOUBLE_THREE) !== 0) order += 68_000_000;

      list.push({
        idx,
        orderScore: order,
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

function findFlagCell(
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
      if (state.board[idx] === 0 && state.neighbors[idx] > 0 && (flags[idx] & flagMask) !== 0) {
        return idx;
      }
    }
  }
  return -1;
}

/**
 * Evaluates the current board from `playerToMove`'s perspective using cached
 * threat/score tables in the active radius-2 zone (zero re-scanning of lines).
 */
function evaluateStatic(state: SearchState, playerToMove: Player): number {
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

  let oppBest = 0;
  let oppSecond = 0;
  let oppSum = 0;
  let oppKiller = false;
  let oppDoubleThree = false;
  let oppOpenThrees = 0;
  let oppClosedFours = 0;

  for (let r = r0; r <= r1; r++) {
    const off = r * BOARD_SIZE;
    for (let c = c0; c <= c1; c++) {
      const idx = off + c;
      if (state.board[idx] !== 0 || state.neighbors[idx] === 0) continue;

      const mf = myFlags[idx];
      const of = oppFlags[idx];

      if ((mf & FLAG_WIN) !== 0) return SCORE_WIN - 10;
      if ((of & FLAG_WIN) !== 0) return -(SCORE_WIN - 50);

      const ms = myScores[idx];
      const os = oppScores[idx];

      if (ms > myBest) {
        mySecond = myBest;
        myBest = ms;
      } else if (ms > mySecond) {
        mySecond = ms;
      }
      if (ms > 15_000) mySum += ms;

      if (os > oppBest) {
        oppSecond = oppBest;
        oppBest = os;
      } else if (os > oppSecond) {
        oppSecond = os;
      }
      if (os > 15_000) oppSum += os;

      if ((mf & KILLER_MASK) !== 0) myKiller = true;
      if ((mf & FLAG_DOUBLE_THREE) !== 0) myDoubleThree = true;
      if ((mf & FLAG_OPEN_THREE) !== 0) myOpenThrees++;
      if ((mf & FLAG_CLOSED_FOUR) !== 0) myClosedFours++;

      if ((of & KILLER_MASK) !== 0) oppKiller = true;
      if ((of & FLAG_DOUBLE_THREE) !== 0) oppDoubleThree = true;
      if ((of & FLAG_OPEN_THREE) !== 0) oppOpenThrees++;
      if ((of & FLAG_CLOSED_FOUR) !== 0) oppClosedFours++;
    }
  }

  // Because `playerToMove` has the initiative right now:
  if (myKiller) return SCORE_OPEN_FOUR * 2 + myBest * 0.1;
  if (oppKiller && myClosedFours === 0) return -(SCORE_OPEN_FOUR * 1.85 + oppBest * 0.1);
  if (myDoubleThree && oppClosedFours === 0) return SCORE_DOUBLE_THREE * 1.6 + myBest * 0.1;
  if (oppDoubleThree && myClosedFours === 0 && myOpenThrees === 0) {
    return -(SCORE_DOUBLE_THREE * 1.4 + oppBest * 0.1);
  }

  return (
    myBest * 1.15 +
    mySecond * 0.35 +
    mySum * 0.08 +
    myOpenThrees * 240_000 +
    myClosedFours * 160_000 -
    (oppBest * 1.25 +
      oppSecond * 0.38 +
      oppSum * 0.09 +
      oppOpenThrees * 265_000 +
      oppClosedFours * 175_000)
  );
}

/**
 * Victory by Continuous Four (VCF) search using incremental cached threats.
 * Checks if `attacker` can force a win through consecutive 4-in-a-row threats.
 */
function searchVCF(
  state: SearchState,
  attacker: Player,
  maxDepth: number,
  deadline: number,
  nodesRef: { count: number }
): number {
  if (maxDepth <= 0 || (++nodesRef.count & 127) === 0 && Date.now() > deadline) {
    return -1;
  }
  if (Date.now() > deadline) return -1;

  const defender: Player = attacker === 1 ? 2 : 1;

  const winNow = findFlagCell(state, attacker, FLAG_WIN);
  if (winNow !== -1) return winNow;

  const oppWin = findFlagCell(state, defender, FLAG_WIN);
  if (oppWin !== -1) return -1;

  const killer = findFlagCell(state, attacker, KILLER_MASK);
  if (killer !== -1) return killer;

  // Gather all forcing closed-four moves for attacker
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
      if (state.board[idx] === 0 && state.neighbors[idx] > 0 && (myFlags[idx] & FLAG_CLOSED_FOUR) !== 0) {
        forcing.push({ idx, score: myScores[idx] });
      }
    }
  }

  if (forcing.length === 0) return -1;
  forcing.sort((a, b) => b.score - a.score);
  const limit = forcing.length > 7 ? 7 : forcing.length;

  for (let i = 0; i < limit; i++) {
    if (Date.now() > deadline) return -1;
    const moveIdx = forcing[i].idx;
    const u1 = makeMove(state, moveIdx, attacker);

    // Count attacker's immediate winning cells — if >= 2, it's an unstoppable win!
    const myWinAfter = findFlagCell(state, attacker, FLAG_WIN);
    if (myWinAfter === -1) {
      unmakeMove(state, moveIdx, attacker, u1);
      continue;
    }

    // Check if there's a second distinct winning square
    const uBlock = makeMove(state, myWinAfter, defender);
    const secondWin = findFlagCell(state, attacker, FLAG_WIN);
    if (secondWin !== -1) {
      unmakeMove(state, myWinAfter, defender, uBlock);
      unmakeMove(state, moveIdx, attacker, u1);
      return moveIdx;
    }

    // If defender's forced block counter-wins immediately, this line fails
    const defCounterWin = findFlagCell(state, defender, FLAG_WIN);
    if (defCounterWin !== -1) {
      unmakeMove(state, myWinAfter, defender, uBlock);
      unmakeMove(state, moveIdx, attacker, u1);
      continue;
    }

    const followUp = searchVCF(state, attacker, maxDepth - 1, deadline, nodesRef);

    unmakeMove(state, myWinAfter, defender, uBlock);
    unmakeMove(state, moveIdx, attacker, u1);

    if (followUp !== -1) {
      return moveIdx;
    }
  }

  return -1;
}

/**
 * Negamax Alpha-Beta with Transposition Table, PVS-style narrowing,
 * forced-response pruning, and strict time abort.
 */
function negamax(
  state: SearchState,
  depth: number,
  alpha: number,
  beta: number,
  player: Player,
  defenseWeight: number,
  branchWidth: number,
  deadline: number,
  ctx: { timedOut: boolean; nodes: number }
): number {
  if ((++ctx.nodes & 255) === 0 && Date.now() > deadline) {
    ctx.timedOut = true;
    return 0;
  }

  if (depth <= 0) {
    return evaluateStatic(state, player);
  }

  const ttIndex = (state.hashHi ^ (state.hashLo * 17)) & TT_MASK;
  let ttBestMove = -1;
  if (ttFlag[ttIndex] !== TT_EMPTY && ttKeyHi[ttIndex] === state.hashHi && ttKeyLo[ttIndex] === state.hashLo) {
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
    ttBestMove
  );

  if (immediateWin !== -1) {
    return SCORE_WIN + depth * 10_000;
  }

  if (moves.length === 0) return 0;

  // Forced block if opponent threatens an immediate 5-in-a-row
  const searchList: ScoredCandidate[] =
    oppWin !== -1
      ? [
          {
            idx: oppWin,
            orderScore: SCORE_WIN,
            atkFlags: 0,
            defFlags: FLAG_WIN,
          },
        ]
      : moves;

  const opponent: Player = player === 1 ? 2 : 1;
  const origAlpha = alpha;
  let bestVal = -Infinity;
  let bestMove = searchList[0].idx;
  const nextWidth = Math.max(5, branchWidth - 1);

  for (let i = 0; i < searchList.length; i++) {
    const move = searchList[i];
    const undo = makeMove(state, move.idx, player);
    let val: number;

    if (i === 0) {
      val = -negamax(
        state,
        depth - 1,
        -beta,
        -alpha,
        opponent,
        defenseWeight,
        nextWidth,
        deadline,
        ctx
      );
    } else {
      // Null-window PVS probe for faster pruning
      val = -negamax(
        state,
        depth - 1,
        -alpha - 1,
        -alpha,
        opponent,
        defenseWeight,
        nextWidth,
        deadline,
        ctx
      );
      if (!ctx.timedOut && val > alpha && val < beta) {
        val = -negamax(
          state,
          depth - 1,
          -beta,
          -alpha,
          opponent,
          defenseWeight,
          nextWidth,
          deadline,
          ctx
        );
      }
    }

    unmakeMove(state, move.idx, player, undo);

    if (ctx.timedOut) return 0;

    if (val > bestVal) {
      bestVal = val;
      bestMove = move.idx;
    }
    if (val > alpha) {
      alpha = val;
    }
    if (alpha >= beta) break;
  }

  // Save in Transposition Table
  if (!ctx.timedOut) {
    ttKeyHi[ttIndex] = state.hashHi;
    ttKeyLo[ttIndex] = state.hashLo;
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

function pickOpeningMove(board: Int8Array, stoneCount: number, difficulty: BotDifficulty): { row: number; col: number } | null {
  if (stoneCount === 0) {
    // Choose with slight variation across the central 3×3 squares (24..26)
    const centerChoices: Array<[number, number]> = [
      [25, 25],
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
    const [row, col] = centerChoices[Math.floor(Math.random() * centerChoices.length)];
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

    const strongOffsets: ReadonlyArray<readonly [number, number]> =
      difficulty === 'easy'
        ? [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
            [1, 1],
            [-1, 1],
          ]
        : [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
          ];

    const valid: Array<{ row: number; col: number }> = [];
    for (const [dr, dc] of strongOffsets) {
      const nr = sr + dr;
      const nc = sc + dc;
      if (inBounds(nr, nc) && board[nr * BOARD_SIZE + nc] === 0) {
        valid.push({ row: nr, col: nc });
      }
    }
    if (valid.length > 0) {
      // Favor diagonals slightly in strong modes while keeping fresh openings
      const pool = difficulty === 'easy' ? valid : valid.slice(0, Math.min(6, valid.length));
      return pool[Math.floor(Math.random() * pool.length)];
    }
  }

  return null;
}

/**
 * Selects among the Top 2–3 moves that are nearly equal to the best score
 * so the bot plays with authentic variety without sacrificing strength.
 */
function selectWithStrategicVariety(
  scoredMoves: Array<{ idx: number; val: number }>,
  stoneCount: number,
  isEarlyOpening: boolean
): number {
  if (scoredMoves.length <= 1) return scoredMoves[0].idx;

  const best = scoredMoves[0].val;
  // Never add variety on winning, forced-loss, or decisive tactical shots
  if (Math.abs(best) >= SCORE_OPEN_THREE * 0.8) {
    return scoredMoves[0].idx;
  }

  const maxPool = isEarlyOpening ? 3 : 2;
  const relTolerance = isEarlyOpening ? 0.06 : 0.025;
  const absFloor = isEarlyOpening ? 6_000 : 2_200;
  const threshold = best - Math.max(absFloor, Math.abs(best) * relTolerance);

  const pool: Array<{ idx: number; val: number }> = [scoredMoves[0]];
  for (let i = 1; i < Math.min(maxPool, scoredMoves.length); i++) {
    if (scoredMoves[i].val >= threshold) {
      pool.push(scoredMoves[i]);
    }
  }

  if (pool.length === 1) return pool[0].idx;

  // Weighted random pick favoring #1 slightly
  const r = Math.random();
  if (stoneCount <= 4) {
    return pool[Math.floor(r * pool.length)].idx;
  }
  if (pool.length === 2) {
    return r < 0.62 ? pool[0].idx : pool[1].idx;
  }
  return r < 0.5 ? pool[0].idx : r < 0.82 ? pool[1].idx : pool[2].idx;
}

/**
 * Computes the next move for the Bot according to difficulty level.
 * Uses a defensive copy of the board and never mutates caller state.
 */
export function computeBotMove(
  sourceBoard: Int8Array,
  botPlayer: Player,
  difficulty: BotDifficulty
): { row: number; col: number } {
  ensureTablesInitialized();

  const state = createSearchState(sourceBoard);
  const opponent: Player = botPlayer === 1 ? 2 : 1;

  // 1. Snappy varied opening (center 3×3 or strong adjacent response)
  const opening = pickOpeningMove(state.board, state.stoneCount, difficulty);
  if (opening) return opening;

  // 2. Immediate Win or Forced Block
  const botWin = findFlagCell(state, botPlayer, FLAG_WIN);
  if (botWin !== -1 && (difficulty !== 'easy' || Math.random() > 0.2)) {
    return idxToMove(botWin);
  }

  const oppWin = findFlagCell(state, opponent, FLAG_WIN);
  if (oppWin !== -1 && (difficulty !== 'easy' || Math.random() > 0.3)) {
    return idxToMove(oppWin);
  }

  const defenseWeight =
    difficulty === 'easy'
      ? 0.72
      : difficulty === 'hard'
      ? 1.08
      : difficulty === 'extreme'
      ? 1.2
      : 1.26;

  const isUnbeatable = difficulty === 'unbeatable';
  const rootWidth = isUnbeatable ? 14 : difficulty === 'extreme' ? 11 : 10;
  const { moves: rootMoves } = generateOrderedMoves(
    state,
    botPlayer,
    defenseWeight,
    rootWidth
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

  // 3. Immediate unstoppable fork for Bot (Open Four, Double Four, Four+Three)
  const myKiller = findFlagCell(state, botPlayer, KILLER_MASK);
  if (myKiller !== -1) {
    return idxToMove(myKiller);
  }

  // HARD: crisp 1-ply + light variation
  if (difficulty === 'hard') {
    const ranked = rootMoves.map((m) => ({ idx: m.idx, val: m.orderScore }));
    return idxToMove(selectWithStrategicVariety(ranked, state.stoneCount, state.stoneCount <= 4));
  }

  // 4. VCF Search (Victory by Continuous Four) for Bot BEFORE defending non-immediate threats
  const startTime = Date.now();
  const vcfBudget = isUnbeatable ? 160 : 80;
  const vcfNodes = { count: 0 };
  const botVcf = searchVCF(
    state,
    botPlayer,
    isUnbeatable ? 10 : 6,
    startTime + vcfBudget,
    vcfNodes
  );
  if (botVcf !== -1) {
    return idxToMove(botVcf);
  }

  // 5. Block opponent's immediate Open Four / Double Four / Four+Three
  const oppKiller = findFlagCell(state, opponent, KILLER_MASK);
  if (oppKiller !== -1) {
    return idxToMove(oppKiller);
  }

  // 6. Check if opponent has a winning VCF that we must preempt
  const oppVcfBudget = isUnbeatable ? 110 : 55;
  const oppVcfNodes = { count: 0 };
  const oppVcf = searchVCF(
    state,
    opponent,
    isUnbeatable ? 8 : 5,
    Date.now() + oppVcfBudget,
    oppVcfNodes
  );

  // If opponent threatens a forced VCF, boost that defense move to the front of root candidates
  // so Iterative Deepening verifies whether blocking it truly neutralizes the threat.
  let orderedRoot = rootMoves;
  const myFlags = botPlayer === 1 ? state.flags1 : state.flags2;
  const oppFlags = botPlayer === 1 ? state.flags2 : state.flags1;
  if (oppVcf !== -1 && !orderedRoot.some((m) => m.idx === oppVcf)) {
    orderedRoot = [
      {
        idx: oppVcf,
        orderScore: SCORE_OPEN_FOUR,
        atkFlags: myFlags[oppVcf],
        defFlags: oppFlags[oppVcf],
      },
      ...orderedRoot.slice(0, rootWidth - 1),
    ];
  } else if (oppVcf !== -1) {
    const idxInRoot = orderedRoot.findIndex((m) => m.idx === oppVcf);
    if (idxInRoot > 0) {
      const target = orderedRoot[idxInRoot];
      orderedRoot = [
        target,
        ...orderedRoot.slice(0, idxInRoot),
        ...orderedRoot.slice(idxInRoot + 1),
      ];
    }
  }

  // 7. Iterative Deepening Negamax Alpha-Beta (depths 1 → 4..6 within time budget)
  const searchTimeBudget = isUnbeatable ? 420 : 210;
  const hardDeadline = Date.now() + searchTimeBudget;
  const maxDepth = isUnbeatable ? 6 : 4;

  // Fallback scores from static ordering in case depth 1 times out on very slow devices
  let completedRootScores: Array<{ idx: number; val: number }> = orderedRoot.map((m) => ({
    idx: m.idx,
    val: m.orderScore,
  }));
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
        ? 7
        : depth >= 4
        ? 9
        : 11
      : 8;

    for (let i = 0; i < searchOrder.length; i++) {
      const moveIdx = searchOrder[i];
      const undo = makeMove(state, moveIdx, botPlayer);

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
            hardDeadline,
            ctx
          );
        }
      }

      unmakeMove(state, moveIdx, botPlayer, undo);

      if (ctx.timedOut) break;

      if (score > alpha) alpha = score;
      // Subtle tie-break nudge stored for sorting only (keeps exact PVS alpha clean)
      const tacticalNudge = (rootOrderMap.get(moveIdx) ?? 0) * 0.0005;
      iterScores.push({ idx: moveIdx, val: score + tacticalNudge });
    }

    if (!ctx.timedOut && iterScores.length === searchOrder.length) {
      iterScores.sort((a, b) => b.val - a.val);
      completedRootScores = iterScores;
      searchOrder = iterScores.map((s) => s.idx);

      // Stop early if a forced winning line has already been proven
      if (iterScores[0].val >= SCORE_WIN * 0.9) {
        break;
      }
    } else {
      break;
    }
  }

  // If opponent had a proven VCF and Alpha-Beta didn't find a counter-win, ensure we play the VCF block
  if (oppVcf !== -1 && completedRootScores[0].val < SCORE_OPEN_FOUR) {
    const chosen = completedRootScores[0];
    const blockEntry = completedRootScores.find((m) => m.idx === oppVcf);
    if (!blockEntry || chosen.val <= -(SCORE_OPEN_FOUR * 0.5)) {
      return idxToMove(oppVcf);
    }
  }

  const chosenIdx = selectWithStrategicVariety(
    completedRootScores,
    state.stoneCount,
    state.stoneCount <= 4
  );
  return idxToMove(chosenIdx);
}
