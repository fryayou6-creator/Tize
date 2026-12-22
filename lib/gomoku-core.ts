import { BOARD_SIZE, CellValue, Player, WIN_LENGTH, WinResult } from './types';

export const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

export const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal \
  [1, -1], // diagonal /
];

export function createEmptyBoard(): Int8Array {
  return new Int8Array(TOTAL_CELLS);
}

export function toIndex(row: number, col: number): number {
  return row * BOARD_SIZE + col;
}

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function getCell(board: Int8Array, row: number, col: number): CellValue {
  return board[row * BOARD_SIZE + col] as CellValue;
}

/**
 * Checks whether the last move at (row, col) by `player` completed 5 or more in a row.
 * Returns the exact winning 5-piece line segment if a win is found.
 */
export function checkWinAtMove(
  board: Int8Array,
  row: number,
  col: number,
  player: Player
): WinResult | null {
  for (const [dr, dc] of DIRECTIONS) {
    const line: Array<{ row: number; col: number }> = [{ row, col }];

    // Forward direction
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
      line.push({ row: r, col: c });
      r += dr;
      c += dc;
    }

    // Backward direction
    r = row - dr;
    c = col - dc;
    while (inBounds(r, c) && board[r * BOARD_SIZE + c] === player) {
      line.unshift({ row: r, col: c });
      r -= dr;
      c -= dc;
    }

    if (line.length >= WIN_LENGTH) {
      // Slice the 5 pieces centered around (row, col) or starting at the edge
      return {
        winner: player,
        line: line.slice(0, Math.max(WIN_LENGTH, line.length)),
      };
    }
  }

  return null;
}

export function computeBetBreakdown(stake: number, isOnline: boolean) {
  const safeStake = Math.max(0, Math.round(stake));
  const pot = safeStake * 2;
  const fee = isOnline ? Math.round(pot * 0.1) : 0;
  const winnerPayout = pot - fee;
  return {
    stake: safeStake,
    pot,
    fee,
    winnerPayout,
  };
}
