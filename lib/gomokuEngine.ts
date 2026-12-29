import { DIRECTIONS, inBounds } from './gomoku-core';
import { BOARD_SIZE, Player, WIN_LENGTH, WinResult } from './types';

const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

// Deterministic Exact-Five pattern scoring hierarchy (4 directions)
const SCORE_EXACT_FIVE = 10_000_000;
const SCORE_OPEN_FOUR = 100_000;
const SCORE_DOUBLE_FOUR = 85_000;
const SCORE_FOUR_THREE = 80_000;
const SCORE_DOUBLE_OPEN_THREE = 55_000;
const SCORE_CLOSED_FOUR = 15_000;
const SCORE_OPEN_THREE = 5_000;
const SCORE_CLOSED_THREE = 500;
const SCORE_OPEN_TWO = 120;
const SCORE_CLOSED_TWO = 20;
const SCORE_ONE = 5;

// Axis pattern categories
const CAT_DEAD = 0;
const CAT_ONE = 1;
const CAT_CLOSED_TWO = 2;
const CAT_OPEN_TWO = 3;
const CAT_CLOSED_THREE = 4;
const CAT_OPEN_THREE = 5;
const CAT_CLOSED_FOUR = 6;
const CAT_OPEN_FOUR = 7;
const CAT_EXACT_FIVE = 8;

// Threat bit flags per empty cell
const FLAG_EXACT_FIVE = 1;
const FLAG_OPEN_FOUR = 2;
const FLAG_DOUBLE_FOUR = 4;
const FLAG_FOUR_THREE = 8;
const FLAG_DOUBLE_OPEN_THREE = 16;
const FLAG_CLOSED_FOUR = 32;
const FLAG_OPEN_THREE = 64;
const FLAG_OPEN_TWO = 128;

const KILLER_FOUR_MASK = FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR | FLAG_FOUR_THREE;
const DANGER_DEF_MASK =
  FLAG_EXACT_FIVE |
  FLAG_OPEN_FOUR |
  FLAG_DOUBLE_FOUR |
  FLAG_FOUR_THREE |
  FLAG_DOUBLE_OPEN_THREE |
  FLAG_OPEN_THREE;

// Reusable 15-cell axis buffer [offset -7..+7] centered at index 7 (zero GC allocations)
const AXIS_HALF = 7;
const AXIS_LEN = 15;
const axisBuf = new Int8Array(AXIS_LEN);

// Deterministic Zobrist Hash tables (no Math.random())
const ZOBRIST_HI_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P1 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_HI_P2 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_LO_P2 = new Int32Array(TOTAL_CELLS);
const ZOBRIST_TURN_HI = 0x5bd1e995 | 0;
const ZOBRIST_TURN_LO = 0x27d4eb2d | 0;

// Transposition Table (524,288 entries — deterministic typed-array cache)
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

// Center positional bonus cache (+1 to +15 points)
const CENTER_BONUS = new Int8Array(TOTAL_CELLS);

// Preallocated undo stack (eliminates per-node GC allocations)
const MAX_STACK = 48;
const undoS1 = new Float64Array(MAX_STACK);
const undoS2 = new Float64Array(MAX_STACK);
const undoF1 = new Uint8Array(MAX_STACK);
const undoF2 = new Uint8Array(MAX_STACK);

// Deterministic killer moves (2 slots per ply)
const killerMoveA = new Int16Array(MAX_STACK);
const killerMoveB = new Int16Array(MAX_STACK);

let engineInitialized = false;

function initDeterministicTables() {
  if (engineInitialized) return;
  engineInitialized = true;

  let seed = 0x6d2b79f5 | 0;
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
    const dist = Math.abs(r - 25) + Math.abs(c - 25);
    CENTER_BONUS[i] = Math.max(1, Math.round(15 - dist * 0.35));
  }
}

/**
 * Checks whether placing `player` at (row, col) creates an EXACT 5-in-a-row
 * (strictly 5 consecutive stones, NEVER 6+ overline) in any of the 4 directions.
 */
export function checkExactFiveWinAtMove(
  board: Int8Array,
  row: number,
  col: number,
  player: Player
): WinResult | null {
  for (let d = 0; d < 4; d++) {
    const [dr, dc] = DIRECTIONS[d];
    const line: Array<{ row: number; col: number }> = [{ row, col }];

    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
      line.push({ row: r, col: c });
      r += dr;
      c += dc;
    }

    r = row - dr;
    c = col - dc;
    while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
      line.unshift({ row: r, col: c });
      r -= dr;
      c -= dc;
    }

    if (line.length === WIN_LENGTH) {
      return { winner: player, line };
    }
  }

  return null;
}

/**
 * Computes contiguous run length passing through `pos` inside `axisBuf` (values: 0 empty, 1 self, 2 block).
 */
function runLengthAt(pos: number): number {
  let len = 1;
  for (let i = pos - 1; i >= 0 && axisBuf[i] === 1; i--) len++;
  for (let i = pos + 1; i < AXIS_LEN && axisBuf[i] === 1; i++) len++;
  return len;
}

/**
 * Counts how many distinct empty cells inside [pos-4..pos+4] complete an EXACT FIVE
 * (strictly 5 in a row, never 6+ overline) on the current `axisBuf`.
 */
function countExactFiveSpots(leftBound: number, rightBound: number): number {
  let spots = 0;
  for (let i = leftBound; i <= rightBound; i++) {
    if (axisBuf[i] !== 0) continue;
    axisBuf[i] = 1;
    const len = runLengthAt(i);
    axisBuf[i] = 0;
    if (len === 5) {
      spots++;
      if (spots >= 2) return 2;
    }
  }
  return spots;
}

/**
 * Evaluates a single axis through empty cell `(row, col)` assuming `player` plays there,
 * strictly enforcing the Exact Five rule (6+ overlines never count as wins or threats).
 */
function evaluateAxisExactFive(
  board: Int8Array,
  row: number,
  col: number,
  dr: number,
  dc: number,
  player: Player
): { cat: number; score: number } {
  for (let step = -AXIS_HALF; step <= AXIS_HALF; step++) {
    const r = row + dr * step;
    const c = col + dc * step;
    if (step === 0) {
      axisBuf[AXIS_HALF] = 1;
    } else if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
      axisBuf[step + AXIS_HALF] = 2;
    } else {
      const cell = board[r * BOARD_SIZE + c];
      axisBuf[step + AXIS_HALF] = cell === 0 ? 0 : cell === player ? 1 : 2;
    }
  }

  // Exact Five check on the newly placed stone at center (index 7)
  const centerRun = runLengthAt(AXIS_HALF);
  if (centerRun === 5) {
    return { cat: CAT_EXACT_FIVE, score: SCORE_EXACT_FIVE };
  }
  if (centerRun > 5) {
    // Overline (6+) is NOT a win under Exact Five rules
    return { cat: CAT_DEAD, score: 0 };
  }

  // Compute unobstructed span around center for exact-5 potential
  let left = AXIS_HALF;
  while (left > 0 && axisBuf[left - 1] !== 2) left--;
  let right = AXIS_HALF;
  while (right < AXIS_LEN - 1 && axisBuf[right + 1] !== 2) right++;
  if (right - left + 1 < 5) {
    return { cat: CAT_DEAD, score: 0 };
  }

  // Clamp candidate probe range to cells within +/-4 of center inside unobstructed span
  const probeL = left > 3 ? left : 3;
  const probeR = right < 11 ? right : 11;

  // 1-move exact five check (OPEN_FOUR / CLOSED_FOUR / broken four)
  const winSpots = countExactFiveSpots(probeL, probeR);
  if (winSpots >= 2) {
    return { cat: CAT_OPEN_FOUR, score: SCORE_OPEN_FOUR };
  }
  if (winSpots === 1) {
    return {
      cat: CAT_CLOSED_FOUR,
      score: centerRun >= 4 ? SCORE_CLOSED_FOUR : SCORE_CLOSED_FOUR - 200,
    };
  }

  // 2-move check (OPEN_THREE / BROKEN_THREE / CLOSED_THREE)
  let createsOpenFour = 0;
  let createsClosedFour = 0;
  for (let i = probeL; i <= probeR; i++) {
    if (axisBuf[i] !== 0) continue;
    axisBuf[i] = 1;
    if (runLengthAt(i) <= 5) {
      const w = countExactFiveSpots(probeL, probeR);
      if (w >= 2) createsOpenFour++;
      else if (w === 1) createsClosedFour++;
    }
    axisBuf[i] = 0;
  }

  if (createsOpenFour >= 1) {
    const bonus = (centerRun >= 3 ? 120 : 0) + (createsOpenFour >= 2 ? 120 : 60);
    return { cat: CAT_OPEN_THREE, score: SCORE_OPEN_THREE + bonus };
  }

  if (createsClosedFour >= 1) {
    return {
      cat: CAT_CLOSED_THREE,
      score: SCORE_CLOSED_THREE + Math.min(createsClosedFour, 3) * 25,
    };
  }

  // 3-move check (OPEN_TWO / CLOSED_TWO) — lightweight local probe
  let hasOpenTwo = false;
  let hasClosedTwo = false;
  for (let i = probeL; i <= probeR; i++) {
    if (axisBuf[i] !== 0) continue;
    axisBuf[i] = 1;
    if (runLengthAt(i) <= 5) {
      for (let j = probeL; j <= probeR; j++) {
        if (axisBuf[j] !== 0) continue;
        axisBuf[j] = 1;
        if (runLengthAt(j) <= 5) {
          const w = countExactFiveSpots(probeL, probeR);
          if (w >= 2) {
            hasOpenTwo = true;
          } else if (w === 1) {
            hasClosedTwo = true;
          }
        }
        axisBuf[j] = 0;
        if (hasOpenTwo) break;
      }
    }
    axisBuf[i] = 0;
    if (hasOpenTwo) break;
  }

  if (hasOpenTwo) return { cat: CAT_OPEN_TWO, score: SCORE_OPEN_TWO };
  if (hasClosedTwo) return { cat: CAT_CLOSED_TWO, score: SCORE_CLOSED_TWO };
  return { cat: CAT_ONE, score: SCORE_ONE };
}

function evaluateCell(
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
    const { cat, score: axisScore } = evaluateAxisExactFive(
      board,
      row,
      col,
      dr,
      dc,
      player
    );
    score += axisScore;

    if (cat === CAT_EXACT_FIVE) {
      flags |= FLAG_EXACT_FIVE;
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

  // Exact Fork / Combo bonuses (Double-4, 4-3, Double-3)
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
    score += 2_400;
  } else if (openThrees >= 1 && openTwos >= 1) {
    score += 1_100;
  } else if (openTwos >= 2) {
    score += 600;
  }

  score += CENTER_BONUS[idx];
  return { score, flags };
}

interface EngineState {
  board: Int8Array;
  neighbors: Uint8Array;
  scores1: Float64Array;
  scores2: Float64Array;
  flags1: Uint8Array;
  flags2: Uint8Array;
  // Sparse O(1) active empty cells within radius 2 of played stones
  activeCells: Int16Array;
  activePos: Int16Array;
  activeCount: number;
  hashHi: number;
  hashLo: number;
  stoneCount: number;
  ply: number;
}

function addActiveCell(state: EngineState, idx: number) {
  if (state.activePos[idx] !== -1) return;
  const pos = state.activeCount;
  state.activeCells[pos] = idx;
  state.activePos[idx] = pos;
  state.activeCount = pos + 1;
}

function removeActiveCell(state: EngineState, idx: number) {
  const pos = state.activePos[idx];
  if (pos === -1) return;
  const lastPos = state.activeCount - 1;
  const lastIdx = state.activeCells[lastPos];
  state.activeCells[pos] = lastIdx;
  state.activePos[lastIdx] = pos;
  state.activePos[idx] = -1;
  state.activeCount = lastPos;
}

function createEngineState(sourceBoard: Int8Array): EngineState {
  const board = new Int8Array(sourceBoard);
  const neighbors = new Uint8Array(TOTAL_CELLS);
  const scores1 = new Float64Array(TOTAL_CELLS);
  const scores2 = new Float64Array(TOTAL_CELLS);
  const flags1 = new Uint8Array(TOTAL_CELLS);
  const flags2 = new Uint8Array(TOTAL_CELLS);
  const activeCells = new Int16Array(TOTAL_CELLS);
  const activePos = new Int16Array(TOTAL_CELLS);
  activePos.fill(-1);

  const state: EngineState = {
    board,
    neighbors,
    scores1,
    scores2,
    flags1,
    flags2,
    activeCells,
    activePos,
    activeCount: 0,
    hashHi: 0,
    hashLo: 0,
    stoneCount: 0,
    ply: 0,
  };

  for (let r = 0; r < BOARD_SIZE; r++) {
    const off = r * BOARD_SIZE;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = off + c;
      const cell = board[idx];
      if (cell === 0) continue;

      state.stoneCount++;
      if (cell === 1) {
        state.hashHi ^= ZOBRIST_HI_P1[idx];
        state.hashLo ^= ZOBRIST_LO_P1[idx];
      } else {
        state.hashHi ^= ZOBRIST_HI_P2[idx];
        state.hashLo ^= ZOBRIST_LO_P2[idx];
      }

      // Maintain sparse radius-2 neighborhood around played stones
      const r0 = r > 1 ? r - 2 : 0;
      const r1 = r < BOARD_SIZE - 2 ? r + 2 : BOARD_SIZE - 1;
      const c0 = c > 1 ? c - 2 : 0;
      const c1 = c < BOARD_SIZE - 2 ? c + 2 : BOARD_SIZE - 1;
      for (let nr = r0; nr <= r1; nr++) {
        const nOff = nr * BOARD_SIZE;
        for (let nc = c0; nc <= c1; nc++) {
          const nIdx = nOff + nc;
          const prevN = neighbors[nIdx];
          neighbors[nIdx] = prevN + 1;
          if (prevN === 0 && board[nIdx] === 0) {
            addActiveCell(state, nIdx);
          }
        }
      }
    }
  }

  for (let i = 0; i < state.activeCount; i++) {
    const idx = state.activeCells[i];
    const r = (idx / BOARD_SIZE) | 0;
    const c = idx - r * BOARD_SIZE;
    const e1 = evaluateCell(board, r, c, idx, 1);
    const e2 = evaluateCell(board, r, c, idx, 2);
    scores1[idx] = e1.score;
    flags1[idx] = e1.flags;
    scores2[idx] = e2.score;
    flags2[idx] = e2.flags;
  }

  return state;
}

function updateScoresAround(state: EngineState, row: number, col: number) {
  const { board, neighbors, scores1, scores2, flags1, flags2 } = state;
  // Refresh up to distance 5 along each axis so Exact-Five overline boundaries stay 100% accurate
  for (let d = 0; d < 4; d++) {
    const [dr, dc] = DIRECTIONS[d];
    for (let step = -5; step <= 5; step++) {
      if (step === 0) continue;
      const r = row + dr * step;
      const c = col + dc * step;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) continue;
      const idx = r * BOARD_SIZE + c;
      if (board[idx] === 0 && neighbors[idx] > 0) {
        const e1 = evaluateCell(board, r, c, idx, 1);
        const e2 = evaluateCell(board, r, c, idx, 2);
        scores1[idx] = e1.score;
        flags1[idx] = e1.flags;
        scores2[idx] = e2.score;
        flags2[idx] = e2.flags;
      }
    }
  }
}

function makeMove(state: EngineState, idx: number, player: Player) {
  const p = state.ply;
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  undoS1[p] = state.scores1[idx];
  undoS2[p] = state.scores2[idx];
  undoF1[p] = state.flags1[idx];
  undoF2[p] = state.flags2[idx];
  state.ply = p + 1;

  state.board[idx] = player;
  removeActiveCell(state, idx);
  state.scores1[idx] = 0;
  state.scores2[idx] = 0;
  state.flags1[idx] = 0;
  state.flags2[idx] = 0;
  state.stoneCount++;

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
        addActiveCell(state, nIdx);
        const e1 = evaluateCell(state.board, nr, nc, nIdx, 1);
        const e2 = evaluateCell(state.board, nr, nc, nIdx, 2);
        state.scores1[nIdx] = e1.score;
        state.flags1[nIdx] = e1.flags;
        state.scores2[nIdx] = e2.score;
        state.flags2[nIdx] = e2.flags;
      }
    }
  }

  updateScoresAround(state, r, c);
}

function unmakeMove(state: EngineState, idx: number, player: Player) {
  const p = state.ply - 1;
  state.ply = p;
  const r = (idx / BOARD_SIZE) | 0;
  const c = idx - r * BOARD_SIZE;

  state.board[idx] = 0;
  if (state.neighbors[idx] > 0) {
    addActiveCell(state, idx);
  }
  state.scores1[idx] = undoS1[p];
  state.scores2[idx] = undoS2[p];
  state.flags1[idx] = undoF1[p];
  state.flags2[idx] = undoF2[p];
  state.stoneCount--;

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
        removeActiveCell(state, nIdx);
        state.scores1[nIdx] = 0;
        state.scores2[nIdx] = 0;
        state.flags1[nIdx] = 0;
        state.flags2[nIdx] = 0;
      }
    }
  }

  updateScoresAround(state, r, c);
}

interface Candidate {
  idx: number;
  orderScore: number;
}

function getDefenseWeight(playerToMove: Player, dangerous: boolean): number {
  // Higher defensive weight against Black (1.25x–1.35x) since Black always moves first
  if (playerToMove === 2) {
    return dangerous ? 1.35 : 1.28;
  }
  return dangerous ? 1.25 : 1.1;
}

function generateOrderedMoves(
  state: EngineState,
  player: Player,
  maxCount: number,
  ttMoveIdx: number,
  ply: number
): { moves: Candidate[]; immediateWin: number; oppWin: number } {
  const myScores = player === 1 ? state.scores1 : state.scores2;
  const oppScores = player === 1 ? state.scores2 : state.scores1;
  const myFlags = player === 1 ? state.flags1 : state.flags2;
  const oppFlags = player === 1 ? state.flags2 : state.flags1;
  const active = state.activeCells;
  const count = state.activeCount;
  const kA = ply < MAX_STACK ? killerMoveA[ply] : -1;
  const kB = ply < MAX_STACK ? killerMoveB[ply] : -1;

  let immediateWin = -1;
  let oppWin = -1;
  const list: Candidate[] = [];

  for (let i = 0; i < count; i++) {
    const idx = active[i];
    const mf = myFlags[idx];
    const of = oppFlags[idx];
    const ms = myScores[idx];
    const os = oppScores[idx];

    if ((mf & FLAG_EXACT_FIVE) !== 0 && immediateWin === -1) immediateWin = idx;
    if ((of & FLAG_EXACT_FIVE) !== 0 && oppWin === -1) oppWin = idx;

    const defMult = getDefenseWeight(player, (of & DANGER_DEF_MASK) !== 0);
    let order = ms + os * defMult;

    if (idx === ttMoveIdx) order += 50_000_000;
    if ((mf & FLAG_EXACT_FIVE) !== 0) order += 30_000_000;
    else if ((of & FLAG_EXACT_FIVE) !== 0) order += 25_000_000;
    else if ((mf & KILLER_FOUR_MASK) !== 0) order += 3_000_000;
    else if ((of & (FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR)) !== 0) order += 2_600_000;
    else if ((of & FLAG_FOUR_THREE) !== 0) order += 2_200_000;
    else if ((of & FLAG_DOUBLE_OPEN_THREE) !== 0) order += 1_800_000;
    else if ((mf & FLAG_DOUBLE_OPEN_THREE) !== 0) order += 1_200_000;
    else if (idx === kA) order += 40_000;
    else if (idx === kB) order += 25_000;

    list.push({ idx, orderScore: order });
  }

  // Deterministic tie-break by cell index so output never varies for the same board
  list.sort((a, b) => b.orderScore - a.orderScore || a.idx - b.idx);
  return {
    moves: list.length > maxCount ? list.slice(0, maxCount) : list,
    immediateWin,
    oppWin,
  };
}

function collectFlagCandidates(
  state: EngineState,
  targetPlayer: Player,
  otherPlayer: Player,
  flagMask: number,
  targetWeight: number
): Candidate[] {
  const targetFlags = targetPlayer === 1 ? state.flags1 : state.flags2;
  const targetScores = targetPlayer === 1 ? state.scores1 : state.scores2;
  const otherScores = otherPlayer === 1 ? state.scores1 : state.scores2;
  const active = state.activeCells;
  const count = state.activeCount;
  const out: Candidate[] = [];

  for (let i = 0; i < count; i++) {
    const idx = active[i];
    if ((targetFlags[idx] & flagMask) === 0) continue;
    out.push({
      idx,
      orderScore: targetScores[idx] * targetWeight + otherScores[idx],
    });
  }

  out.sort((a, b) => b.orderScore - a.orderScore || a.idx - b.idx);
  return out;
}

function findFirstFlagCell(
  state: EngineState,
  player: Player,
  flagMask: number
): number {
  const flags = player === 1 ? state.flags1 : state.flags2;
  const active = state.activeCells;
  const count = state.activeCount;
  let best = -1;
  for (let i = 0; i < count; i++) {
    const idx = active[i];
    if ((flags[idx] & flagMask) !== 0 && (best === -1 || idx < best)) {
      best = idx;
    }
  }
  return best;
}

function countFlagCells(state: EngineState, player: Player, flagMask: number): number {
  const flags = player === 1 ? state.flags1 : state.flags2;
  const active = state.activeCells;
  const count = state.activeCount;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if ((flags[active[i]] & flagMask) !== 0) total++;
  }
  return total;
}

function isCleanKillerMove(
  state: EngineState,
  moveIdx: number,
  attacker: Player,
  defender: Player
): boolean {
  const atkFlags = (attacker === 1 ? state.flags1 : state.flags2)[moveIdx];
  if ((atkFlags & (FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR)) !== 0) {
    return true;
  }

  // Verify FOUR_THREE: after defender blocks the single 5-spot, attacker retains a winning threat
  // and defender has no counter Exact Five.
  makeMove(state, moveIdx, attacker);
  const winSpots = countFlagCells(state, attacker, FLAG_EXACT_FIVE);
  if (winSpots >= 2) {
    unmakeMove(state, moveIdx, attacker);
    return true;
  }
  const forcedBlock = findFirstFlagCell(state, attacker, FLAG_EXACT_FIVE);
  if (forcedBlock === -1) {
    unmakeMove(state, moveIdx, attacker);
    return false;
  }

  makeMove(state, forcedBlock, defender);
  const defCounter = findFirstFlagCell(state, defender, FLAG_EXACT_FIVE);
  const atkFollowUp =
    findFirstFlagCell(state, attacker, FLAG_EXACT_FIVE | KILLER_FOUR_MASK) !== -1;
  unmakeMove(state, forcedBlock, defender);
  unmakeMove(state, moveIdx, attacker);

  return defCounter === -1 && atkFollowUp;
}

function evaluateStatic(state: EngineState, playerToMove: Player): number {
  const myScores = playerToMove === 1 ? state.scores1 : state.scores2;
  const oppScores = playerToMove === 1 ? state.scores2 : state.scores1;
  const myFlags = playerToMove === 1 ? state.flags1 : state.flags2;
  const oppFlags = playerToMove === 1 ? state.flags2 : state.flags1;
  const active = state.activeCells;
  const count = state.activeCount;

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

  for (let i = 0; i < count; i++) {
    const idx = active[i];
    const mf = myFlags[idx];
    const of = oppFlags[idx];

    if ((mf & FLAG_EXACT_FIVE) !== 0) return SCORE_EXACT_FIVE - 10;
    if ((of & FLAG_EXACT_FIVE) !== 0) return -(SCORE_EXACT_FIVE - 50);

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

  const defWeight = getDefenseWeight(
    playerToMove,
    oppKiller || oppDoubleThree || oppOpenThrees > 0
  );

  if (myKiller) return SCORE_OPEN_FOUR * 8 + myBest;
  if (oppKiller) return -(SCORE_OPEN_FOUR * 6.5 * defWeight + oppBest);
  if (myDoubleThree && oppClosedFours === 0) {
    return SCORE_DOUBLE_OPEN_THREE * 6.5 + myBest;
  }
  if (oppDoubleThree) {
    return -(SCORE_DOUBLE_OPEN_THREE * 6.0 * defWeight + oppBest);
  }

  const atkVal =
    myBest * 1.0 +
    mySecond * 0.4 +
    mySum * 0.1 +
    myOpenThrees * 3_600 +
    myClosedFours * 1_800 +
    myOpenTwos * 36;

  const defVal =
    oppBest * defWeight +
    oppSecond * 0.4 * defWeight +
    oppSum * 0.11 * defWeight +
    oppOpenThrees * 4_200 * defWeight +
    oppClosedFours * 2_000 * defWeight +
    oppOpenTwos * 34 * defWeight;

  return atkVal - defVal;
}

function searchVCF(
  state: EngineState,
  attacker: Player,
  maxDepth: number,
  deadline: number,
  nodesRef: { count: number }
): number {
  if (maxDepth <= 0 || state.ply >= MAX_STACK - 4) return -1;
  if ((++nodesRef.count & 127) === 0 && Date.now() > deadline) return -1;

  const defender: Player = attacker === 1 ? 2 : 1;

  const winNow = findFirstFlagCell(state, attacker, FLAG_EXACT_FIVE);
  if (winNow !== -1) return winNow;

  const oppWin = findFirstFlagCell(state, defender, FLAG_EXACT_FIVE);
  if (oppWin !== -1) return -1;

  const killers = collectFlagCandidates(state, attacker, defender, KILLER_FOUR_MASK, 1.0);
  for (let i = 0; i < killers.length; i++) {
    if (isCleanKillerMove(state, killers[i].idx, attacker, defender)) {
      return killers[i].idx;
    }
  }

  const myFlags = attacker === 1 ? state.flags1 : state.flags2;
  const myScores = attacker === 1 ? state.scores1 : state.scores2;
  const active = state.activeCells;
  const count = state.activeCount;
  const forcing: Candidate[] = [];

  for (let i = 0; i < count; i++) {
    const idx = active[i];
    if ((myFlags[idx] & FLAG_CLOSED_FOUR) !== 0) {
      forcing.push({ idx, orderScore: myScores[idx] });
    }
  }
  if (forcing.length === 0) return -1;

  forcing.sort((a, b) => b.orderScore - a.orderScore || a.idx - b.idx);
  const limit = forcing.length > 8 ? 8 : forcing.length;

  for (let i = 0; i < limit; i++) {
    if (Date.now() > deadline) return -1;
    const moveIdx = forcing[i].idx;
    makeMove(state, moveIdx, attacker);

    const myWinAfter = findFirstFlagCell(state, attacker, FLAG_EXACT_FIVE);
    if (myWinAfter === -1) {
      unmakeMove(state, moveIdx, attacker);
      continue;
    }

    makeMove(state, myWinAfter, defender);

    const secondWin = findFirstFlagCell(state, attacker, FLAG_EXACT_FIVE);
    if (secondWin !== -1) {
      unmakeMove(state, myWinAfter, defender);
      unmakeMove(state, moveIdx, attacker);
      return moveIdx;
    }

    const defCounter = findFirstFlagCell(state, defender, FLAG_EXACT_FIVE);
    if (defCounter !== -1) {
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

function negamax(
  state: EngineState,
  depth: number,
  alpha: number,
  beta: number,
  player: Player,
  branchWidth: number,
  deadline: number,
  ctx: { timedOut: boolean; nodes: number }
): number {
  if ((++ctx.nodes & 255) === 0 && Date.now() > deadline) {
    ctx.timedOut = true;
    return 0;
  }

  if (depth <= 0 || state.ply >= MAX_STACK - 2) {
    return evaluateStatic(state, player);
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
    branchWidth,
    ttBestMove,
    state.ply
  );

  if (immediateWin !== -1) {
    return SCORE_EXACT_FIVE + depth * 1_000;
  }
  if (moves.length === 0) return 0;

  // Forced defense if opponent threatens an Exact Five win in 1
  const searchList: Candidate[] =
    oppWin !== -1 ? [{ idx: oppWin, orderScore: SCORE_EXACT_FIVE }] : moves;

  const opponent: Player = player === 1 ? 2 : 1;
  const origAlpha = alpha;
  let bestVal = -Infinity;
  let bestMove = searchList[0].idx;
  const nextWidth = branchWidth > 12 ? branchWidth - 2 : 12;

  for (let i = 0; i < searchList.length; i++) {
    const moveIdx = searchList[i].idx;
    makeMove(state, moveIdx, player);

    let val: number;
    if (i === 0) {
      val = -negamax(
        state,
        depth - 1,
        -beta,
        -alpha,
        opponent,
        nextWidth,
        deadline,
        ctx
      );
    } else {
      val = -negamax(
        state,
        depth - 1,
        -alpha - 1,
        -alpha,
        opponent,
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
          nextWidth,
          deadline,
          ctx
        );
      }
    }

    unmakeMove(state, moveIdx, player);
    if (ctx.timedOut) return 0;

    if (val > bestVal) {
      bestVal = val;
      bestMove = moveIdx;
    }
    if (val > alpha) {
      alpha = val;
    }
    if (alpha >= beta) {
      if (oppWin === -1 && state.ply < MAX_STACK) {
        if (killerMoveA[state.ply] !== moveIdx) {
          killerMoveB[state.ply] = killerMoveA[state.ply];
          killerMoveA[state.ply] = moveIdx;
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
 * Deterministic opening move (zero Math.random()).
 * - Empty 50x50 board -> exact center (25, 25).
 * - 1 stone on board -> closest diagonal step toward center (25, 25).
 */
function deterministicOpening(board: Int8Array, stoneCount: number): { row: number; col: number } | null {
  if (stoneCount === 0) {
    return { row: 25, col: 25 };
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

    const drCandidates = sr >= 25 ? [-1, 1] : [1, -1];
    const dcCandidates = sc >= 25 ? [-1, 1] : [1, -1];

    // Prefer diagonal adjacent stepping toward center to immediately control space
    for (const dr of drCandidates) {
      for (const dc of dcCandidates) {
        const nr = sr + dr;
        const nc = sc + dc;
        if (inBounds(nr, nc) && board[nr * BOARD_SIZE + nc] === 0) {
          return { row: nr, col: nc };
        }
      }
    }

    // Fallback to direct orthogonal contact
    for (const [dr, dc] of DIRECTIONS) {
      const nr = sr + dr;
      const nc = sc + dc;
      if (inBounds(nr, nc) && board[nr * BOARD_SIZE + nc] === 0) {
        return { row: nr, col: nc };
      }
    }
  }

  return null;
}

/**
 * Deterministic 50x50 Gomoku engine for "Bot Enbatab" with Exact Five rules (5 only, not 6+):
 *  - Zero randomness & zero external AI calls.
 *  - Sparse O(1) radius-2 candidate set (never scans all 2,500 cells during search).
 *  - Immediate detection: Win in 1 (Exact Five), Block Win in 1 (Exact Five),
 *    VCF / Clean Killer Four, Block Forks (Double-4, 4-3, 3-3) before attacking.
 *  - Zobrist Hashing + Transposition Table (524,288 entries).
 *  - Iterative Deepening + Alpha-Beta Pruning (depth 4) with Move Ordering.
 *  - Defensive weight 1.25x–1.35x against Black (first-move advantage).
 */
export function computeUnbeatableMove(
  sourceBoard: Int8Array,
  botPlayer: Player
): { row: number; col: number } {
  initDeterministicTables();
  killerMoveA.fill(-1);
  killerMoveB.fill(-1);

  const state = createEngineState(sourceBoard);
  const opponent: Player = botPlayer === 1 ? 2 : 1;

  // 0. Deterministic opening for empty / 1-stone 50x50 board
  const opening = deterministicOpening(state.board, state.stoneCount);
  if (opening) return opening;

  // 1. Immediate Win in 1 (Exact Five — strictly 5 in a row, never 6+)
  const winNow = findFirstFlagCell(state, botPlayer, FLAG_EXACT_FIVE);
  if (winNow !== -1) return idxToMove(winNow);

  // 2. Immediate Block Win in 1 (Exact Five — includes broken fours X_XXX, XX_XX, XXX_X)
  const blockNow = findFirstFlagCell(state, opponent, FLAG_EXACT_FIVE);
  if (blockNow !== -1) return idxToMove(blockNow);

  // 3. Clean Killer Move / VCF (OPEN_FOUR, DOUBLE_FOUR, verified FOUR_THREE, forced four chain)
  const botKillers = collectFlagCandidates(state, botPlayer, opponent, KILLER_FOUR_MASK, 1.0);
  for (let i = 0; i < botKillers.length; i++) {
    if (isCleanKillerMove(state, botKillers[i].idx, botPlayer, opponent)) {
      return idxToMove(botKillers[i].idx);
    }
  }

  const botVcf = searchVCF(state, botPlayer, 10, Date.now() + 140, { count: 0 });
  if (botVcf !== -1) return idxToMove(botVcf);

  // 4. Block Opponent Forks (OPEN_FOUR / DOUBLE_FOUR -> FOUR_THREE -> DOUBLE_OPEN_THREE)
  //    before any non-winning attack.
  const oppDefWeight = getDefenseWeight(botPlayer, true);
  const oppFours = collectFlagCandidates(
    state,
    opponent,
    botPlayer,
    FLAG_OPEN_FOUR | FLAG_DOUBLE_FOUR,
    oppDefWeight
  );
  const oppFourThrees =
    oppFours.length === 0
      ? collectFlagCandidates(state, opponent, botPlayer, FLAG_FOUR_THREE, oppDefWeight)
      : [];
  const oppDoubleThrees =
    oppFours.length === 0 && oppFourThrees.length === 0
      ? collectFlagCandidates(
          state,
          opponent,
          botPlayer,
          FLAG_DOUBLE_OPEN_THREE,
          oppDefWeight
        )
      : [];

  const urgentBlocks =
    oppFours.length > 0
      ? oppFours
      : oppFourThrees.length > 0
      ? oppFourThrees
      : oppDoubleThrees;

  if (urgentBlocks.length === 1) {
    return idxToMove(urgentBlocks[0].idx);
  }

  const { moves: rootMoves } = generateOrderedMoves(state, botPlayer, 16, -1, 0);
  if (rootMoves.length === 0) {
    return { row: 25, col: 25 };
  }

  // Detect opponent forced VCF trap if no direct fork block triggered
  const oppVcf =
    urgentBlocks.length === 0
      ? searchVCF(state, opponent, 8, Date.now() + 100, { count: 0 })
      : -1;

  let orderedRoot: Candidate[] =
    urgentBlocks.length > 1
      ? urgentBlocks.slice(0, Math.min(8, urgentBlocks.length))
      : rootMoves;

  if (urgentBlocks.length === 0 && oppVcf !== -1) {
    const existing = orderedRoot.findIndex((m) => m.idx === oppVcf);
    if (existing > 0) {
      const target = orderedRoot[existing];
      orderedRoot = [
        target,
        ...orderedRoot.slice(0, existing),
        ...orderedRoot.slice(existing + 1),
      ];
    } else if (existing === -1) {
      orderedRoot = [
        { idx: oppVcf, orderScore: SCORE_OPEN_FOUR * 2 },
        ...orderedRoot.slice(0, 15),
      ];
    }
  }

  // 5. Iterative Deepening + Alpha-Beta Pruning (depth 1 -> 4) with Zobrist TT & Move Ordering
  const MAX_DEPTH = 4;
  const hardDeadline = Date.now() + 650;

  let completedScores: Array<{ idx: number; val: number }> = orderedRoot.map((m) => ({
    idx: m.idx,
    val: m.orderScore,
  }));
  let searchOrder = orderedRoot.map((m) => m.idx);
  const rootOrderMap = new Map<number, number>();
  for (const m of orderedRoot) rootOrderMap.set(m.idx, m.orderScore);

  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    if (Date.now() > hardDeadline) break;

    const ctx = { timedOut: false, nodes: 0 };
    const iterScores: Array<{ idx: number; val: number }> = [];
    let alpha = -Infinity;
    const beta = Infinity;
    const innerWidth = depth >= 4 ? 12 : 14;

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
            innerWidth,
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
      iterScores.sort((a, b) => b.val - a.val || a.idx - b.idx);
      completedScores = iterScores;
      searchOrder = iterScores.map((s) => s.idx);
      if (iterScores[0].val >= SCORE_EXACT_FIVE * 0.85) {
        break;
      }
    } else {
      break;
    }
  }

  if (
    urgentBlocks.length === 0 &&
    oppVcf !== -1 &&
    completedScores[0].val <= -SCORE_OPEN_FOUR
  ) {
    return idxToMove(oppVcf);
  }

  return idxToMove(completedScores[0].idx);
}
