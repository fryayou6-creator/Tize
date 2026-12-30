'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  Home,
  Layers,
  Loader2,
  RotateCcw,
  SkipForward,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  DominoMode,
  DominoSide,
  DominoTile,
  formatDominoModeLabel,
  getLegalSides,
  hasAnyLegalMove,
} from '@/lib/domino';
import { formatHTG } from '@/lib/types';
import DominoTileView from './DominoTileView';

export interface DominoRoundTransition {
  completedRound: number;
  nextRound: number;
  hostScore: number;
  guestScore: number;
  winnerText: string;
  countdown: number;
}

interface DominoBoardProps {
  mode: DominoMode;
  isOnline: boolean;
  isFree: boolean;
  stake: number;
  winnerPayout: number;
  roomCode?: string;
  myName: string;
  opponentName: string;
  opponentTileCount?: number;
  myScore: number;
  opponentScore: number;
  roundNumber: number;
  roundsToWin: number;
  board: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  hand: DominoTile[];
  boneyardCount: number;
  isMyTurn: boolean;
  turnStartedAtMs: number;
  turnDurationSeconds?: number;
  serverTimeOffsetMs?: number;
  isHydrated?: boolean;
  roundTransition?: DominoRoundTransition | null;
  currentTurnName?: string;
  status: 'playing' | 'round_over' | 'finished' | 'forfeited' | 'draw';
  matchResult?: 'win' | 'loss' | 'draw' | null;
  resultMessage?: string;
  actionBusy: boolean;
  actionError?: string;
  onPlayTile: (tileIndex: number, side: DominoSide) => Promise<void> | void;
  onDrawTile: () => Promise<void> | void;
  onPassTurn: () => Promise<void> | void;
  onTurnTimeout?: () => void;
  onForfeit?: () => Promise<void> | void;
  onNextRound?: () => void;
  onReplay?: () => void;
  onBackToLobby: () => void;
}

const TURN_DURATION_SECONDS = 30;

const TILE_LONG = 60;
const TILE_SHORT = 30;
const TILE_GAP = 2;
const MAX_HALF_WIDTH = 160;

export interface SerpentinePlacedTile {
  tile: DominoTile;
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
  flip: boolean;
}

export interface SerpentineLayoutResult {
  items: SerpentinePlacedTile[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  contentWidth: number;
  contentHeight: number;
}

// 100% deterministic snake/serpentine layout without mutating `board`.
// Doubles always sit perpendicular to current chain direction without changing `dir`.
export function computeSerpentineLayout(
  board: ReadonlyArray<DominoTile>
): SerpentineLayoutResult {
  if (!board || board.length === 0) {
    return {
      items: [],
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      contentWidth: 0,
      contentHeight: 0,
    };
  }

  const items: SerpentinePlacedTile[] = [];
  let dir: 1 | -1 = 1; // +1 = right, -1 = left
  let rowY = 0;
  let rowMaxBottom = 0;
  let justTurned = false;

  let prevX = 0;
  let prevY = 0;
  let prevHW = 0;
  let prevHH = 0;
  let prevOri: 'horizontal' | 'vertical' = 'horizontal';
  let prevExitValue = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const pushPlaced = (
    tile: DominoTile,
    x: number,
    y: number,
    orientation: 'horizontal' | 'vertical',
    flip: boolean,
    nextExitValue: number
  ) => {
    const hw = orientation === 'horizontal' ? TILE_LONG / 2 : TILE_SHORT / 2;
    const hh = orientation === 'horizontal' ? TILE_SHORT / 2 : TILE_LONG / 2;

    items.push({ tile, x, y, orientation, flip });

    minX = Math.min(minX, x - hw);
    maxX = Math.max(maxX, x + hw);
    minY = Math.min(minY, y - hh);
    maxY = Math.max(maxY, y + hh);

    prevX = x;
    prevY = y;
    prevHW = hw;
    prevHH = hh;
    prevOri = orientation;
    prevExitValue = nextExitValue;
  };

  for (let i = 0; i < board.length; i++) {
    const tile = board[i];
    const [rawA, rawB] = tile;
    const isDouble = rawA === rawB;

    if (i === 0) {
      const ori: 'horizontal' | 'vertical' = isDouble ? 'vertical' : 'horizontal';
      const hh = ori === 'horizontal' ? TILE_SHORT / 2 : TILE_LONG / 2;
      pushPlaced(tile, 0, 0, ori, false, rawB);
      rowY = 0;
      rowMaxBottom = hh;
      continue;
    }

    // Ensure logical entry pip matches previous open pip (`a` always touches previous value)
    const needsSwap = rawA !== prevExitValue && rawB === prevExitValue;
    const connB = needsSwap ? rawA : rawB;

    if (justTurned) {
      // First tile of the new horizontal row moving in the reversed `dir`
      const ori: 'horizontal' | 'vertical' = isDouble ? 'vertical' : 'horizontal';
      const hw = ori === 'horizontal' ? TILE_LONG / 2 : TILE_SHORT / 2;
      const hh = ori === 'horizontal' ? TILE_SHORT / 2 : TILE_LONG / 2;

      const connBottom = prevY + prevHH;
      const x = isDouble
        ? prevX
        : prevX + dir * (TILE_LONG / 2 - TILE_SHORT / 2);
      // Guarantee vertical clearance from the connector AND prior row's worst-case double
      const y = connBottom + TILE_GAP + hh;
      const flip = ori === 'horizontal' ? (dir === -1 ? !needsSwap : needsSwap) : needsSwap;

      pushPlaced(tile, x, y, ori, flip, connB);
      rowY = y;
      rowMaxBottom = Math.max(connBottom, y + hh);
      justTurned = false;
      continue;
    }

    // Normal horizontal continuation on current row
    const candOri: 'horizontal' | 'vertical' = isDouble ? 'vertical' : 'horizontal';
    const candHW = candOri === 'horizontal' ? TILE_LONG / 2 : TILE_SHORT / 2;
    const candHH = candOri === 'horizontal' ? TILE_SHORT / 2 : TILE_LONG / 2;
    const candX = prevX + dir * (prevHW + TILE_GAP + candHW);

    const exceeds =
      dir === 1
        ? candX + candHW > MAX_HALF_WIDTH
        : candX - candHW < -MAX_HALF_WIDTH;

    if (!exceeds) {
      const flip =
        candOri === 'horizontal' ? (dir === -1 ? !needsSwap : needsSwap) : needsSwap;
      pushPlaced(tile, candX, rowY, candOri, flip, connB);
      rowMaxBottom = Math.max(rowMaxBottom, rowY + candHH);
    } else {
      // Snake wrap: drop 1 connector tile downward, then reverse direction
      const attachX =
        prevOri === 'horizontal'
          ? prevX + dir * (TILE_LONG / 2 - TILE_SHORT / 2)
          : prevX;
      const prevBottom = prevY + prevHH;

      if (isDouble) {
        // Double placed perpendicular to the vertical turn (horizontal 60x30)
        const connOri: 'horizontal' = 'horizontal';
        const connHH = TILE_SHORT / 2;
        const connX =
          prevOri === 'horizontal'
            ? prevX
            : attachX - dir * (TILE_LONG / 2 - TILE_SHORT / 2);
        // Ensure clearance below the row's lowest double so the horizontal double never collides
        const safeTop = Math.max(prevBottom, rowMaxBottom) + TILE_GAP;
        const connY = safeTop + connHH;
        pushPlaced(tile, connX, connY, connOri, needsSwap, connB);
        rowMaxBottom = connY + connHH;
      } else {
        // Standard vertical connector tile descending flush beneath the end tile
        const connOri: 'vertical' = 'vertical';
        const connHH = TILE_LONG / 2;
        const connY = prevBottom + TILE_GAP + connHH;
        pushPlaced(tile, attachX, connY, connOri, needsSwap, connB);
        rowMaxBottom = Math.max(rowMaxBottom, connY + connHH);
      }

      dir = dir === 1 ? -1 : 1;
      justTurned = true;
    }
  }

  return {
    items,
    minX,
    maxX,
    minY,
    maxY,
    contentWidth: Math.max(TILE_SHORT, maxX - minX),
    contentHeight: Math.max(TILE_SHORT, maxY - minY),
  };
}

const BOARD_PIP_MAP: Record<number, number[]> = {
  0: [],
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function BoardPipFace({ value }: { value: number }) {
  const active = BOARD_PIP_MAP[value] ?? [];
  const pipColor =
    value === 6
      ? 'bg-[#e50914]'
      : value === 5
      ? 'bg-[#065f46]'
      : 'bg-[#121216]';

  return (
    <div className="grid grid-cols-3 grid-rows-3 w-full h-full place-items-center p-[3px]">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={
            active.includes(idx)
              ? `w-[5px] h-[5px] rounded-full ${pipColor}`
              : 'w-[5px] h-[5px] opacity-0'
          }
        />
      ))}
    </div>
  );
}

function SerpentineTileView({
  placed,
  edgeRole,
}: {
  placed: SerpentinePlacedTile;
  edgeRole: 'start' | 'end' | 'both' | null;
}) {
  const [rawA, rawB] = placed.tile;
  const firstVal = placed.flip ? rawB : rawA;
  const secondVal = placed.flip ? rawA : rawB;
  const isVertical = placed.orientation === 'vertical';
  const width = isVertical ? TILE_SHORT : TILE_LONG;
  const height = isVertical ? TILE_LONG : TILE_SHORT;

  const ringClass =
    edgeRole === 'start'
      ? 'ring-2 ring-emerald-400/80 border-emerald-400'
      : edgeRole === 'end'
      ? 'ring-2 ring-amber-400/80 border-amber-400'
      : edgeRole === 'both'
      ? 'ring-2 ring-emerald-400/80 border-emerald-400'
      : 'border-black/30';

  return (
    <div
      aria-label={`Domino ${rawA} - ${rawB}`}
      style={{
        position: 'absolute',
        left: `${placed.x}px`,
        top: `${placed.y}px`,
        width: `${width}px`,
        height: `${height}px`,
        transform: 'translate(-50%, -50%)',
      }}
      className={`flex ${
        isVertical ? 'flex-col' : 'flex-row'
      } items-center justify-between rounded-[6px] bg-gradient-to-br from-[#faf8f2] via-[#f0ece2] to-[#e4ded0] border ${ringClass} shadow-md shadow-black/45 select-none`}
    >
      <div className="flex-1 w-full h-full flex items-center justify-center">
        <BoardPipFace value={firstVal} />
      </div>
      <div
        aria-hidden="true"
        className={
          isVertical
            ? 'h-[1px] w-[78%] bg-[#2a2a32]/35 shrink-0'
            : 'w-[1px] h-[78%] bg-[#2a2a32]/35 shrink-0'
        }
      />
      <div className="flex-1 w-full h-full flex items-center justify-center">
        <BoardPipFace value={secondVal} />
      </div>
    </div>
  );
}

export default function DominoBoard({
  mode,
  isOnline,
  isFree,
  stake,
  winnerPayout,
  roomCode,
  myName,
  opponentName,
  opponentTileCount,
  myScore,
  opponentScore,
  roundNumber,
  roundsToWin,
  board,
  leftEnd,
  rightEnd,
  hand,
  boneyardCount,
  isMyTurn,
  turnStartedAtMs,
  turnDurationSeconds = TURN_DURATION_SECONDS,
  serverTimeOffsetMs = 0,
  isHydrated = true,
  roundTransition = null,
  currentTurnName,
  status,
  matchResult,
  resultMessage,
  actionBusy,
  actionError,
  onPlayTile,
  onDrawTile,
  onPassTurn,
  onTurnTimeout,
  onForfeit,
  onNextRound,
  onReplay,
  onBackToLobby,
}: DominoBoardProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [inspectingBoard, setInspectingBoard] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = boardContainerRef.current;
    if (!el) return;

    const updateSize = (width: number, height: number) => {
      setContainerSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };

    const rect = el.getBoundingClientRect();
    updateSize(Math.floor(rect.width), Math.floor(rect.height));

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateSize(
        Math.floor(entry.contentRect.width),
        Math.floor(entry.contentRect.height)
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => computeSerpentineLayout(board), [board]);
  const rawScale =
    board.length > 0 && containerSize.width > 0 && containerSize.height > 0
      ? Math.min(
          1,
          (containerSize.width - 24) / Math.max(layout.contentWidth, 1),
          (containerSize.height - 24) / Math.max(layout.contentHeight, 1)
        )
      : 1;
  const boardScale = Math.max(0.42, Number.isFinite(rawScale) ? rawScale : 1);
  const boardCenterX = (layout.minX + layout.maxX) / 2;
  const boardCenterY = (layout.minY + layout.maxY) / 2;

  const safeDuration =
    Number.isFinite(turnDurationSeconds) && turnDurationSeconds > 0
      ? turnDurationSeconds
      : TURN_DURATION_SECONDS;
  const safeOffsetMs = Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0;
  const effectiveNow = nowMs + safeOffsetMs;
  const hasValidTurnStart = Number.isFinite(turnStartedAtMs) && turnStartedAtMs > 0;
  const timerReady = isHydrated && hasValidTurnStart;
  const rawRemainingSeconds = timerReady
    ? Math.ceil((turnStartedAtMs + safeDuration * 1000 - effectiveNow) / 1000)
    : safeDuration;
  const remainingSeconds = Math.min(safeDuration, Math.max(0, rawRemainingSeconds));
  const isTransitionBlocked = Boolean(roundTransition) && status === 'playing';
  const isDanger = status === 'playing' && timerReady && !isTransitionBlocked && remainingSeconds <= 8;

  // Enforce a 1.5s grace period after 0s and never claim before room/board hydration
  useEffect(() => {
    if (
      status !== 'playing' ||
      !onTurnTimeout ||
      !timerReady ||
      isTransitionBlocked ||
      remainingSeconds > 0
    ) {
      return;
    }

    const graceId = window.setTimeout(() => {
      onTurnTimeout();
    }, 1500);

    return () => window.clearTimeout(graceId);
  }, [status, onTurnTimeout, timerReady, isTransitionBlocked, remainingSeconds, turnStartedAtMs]);

  const canPlayAny =
    isMyTurn &&
    status === 'playing' &&
    !isTransitionBlocked &&
    hasAnyLegalMove(hand, leftEnd, rightEnd);
  const canDraw =
    isMyTurn &&
    status === 'playing' &&
    !isTransitionBlocked &&
    mode === 'draw' &&
    !canPlayAny &&
    boneyardCount > 0;
  const canPass =
    isMyTurn &&
    status === 'playing' &&
    !isTransitionBlocked &&
    !canPlayAny &&
    (mode === 'block' || boneyardCount === 0);

  const selectedTile =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < hand.length
      ? hand[selectedIndex]
      : null;
  const selectedSides =
    selectedTile && status === 'playing' && isMyTurn && !isTransitionBlocked
      ? getLegalSides(selectedTile, leftEnd, rightEnd)
      : [];

  const handleTileClick = (index: number) => {
    if (status !== 'playing' || !isMyTurn || actionBusy || isTransitionBlocked) return;
    const tile = hand[index];
    if (!tile) return;
    const sides = getLegalSides(tile, leftEnd, rightEnd);
    if (sides.length === 0) return;

    if (board.length === 0 || sides.length === 1) {
      setSelectedIndex(null);
      void onPlayTile(index, sides[0]);
      return;
    }

    // Both left and right sides are legal: let the player choose!
    setSelectedIndex((prev) => (prev === index ? null : index));
  };

  const handleChooseSide = (side: DominoSide) => {
    if (selectedIndex === null || actionBusy || isTransitionBlocked) return;
    const idx = selectedIndex;
    setSelectedIndex(null);
    void onPlayTile(idx, side);
  };

  const isMatchEnded =
    status === 'finished' || status === 'forfeited' || status === 'draw';

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full bg-[#0b0b0d] text-white">
      {/* Top Bar: Opponent, Score (host - guest), Round X / 3, 30s Timer */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#141418] px-3 sm:px-6 py-2.5">
        <div className="mx-auto max-w-6xl flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (isMatchEnded) {
                  onBackToLobby();
                } else {
                  setConfirmExit(true);
                }
              }}
              aria-label="Retounen nan lobby"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-white transition"
            >
              <Home className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-white truncate">
                {opponentName}
                {typeof opponentTileCount === 'number' && (
                  <span className="ml-1.5 text-[11px] font-medium text-[#a1a1aa]">
                    ({opponentTileCount} zo)
                  </span>
                )}
              </p>
              <p className="text-[11px] text-emerald-400 truncate">
                {formatDominoModeLabel(mode)}
                {roomCode ? ` · ${roomCode}` : ''}
                {!isFree && stake > 0 ? ` · Pòt ${formatHTG(winnerPayout)}` : ' · 0 HTG'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="text-center leading-tight">
              <p className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-white">
                {myScore} <span className="text-[#a1a1aa]">-</span> {opponentScore}
              </p>
              <p className="text-[10px] font-semibold text-[#a1a1aa]">
                Manch {Math.min(roundNumber, 3)} / 3
              </p>
            </div>

            {status === 'playing' && (
              <div
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-xs sm:text-sm font-bold border ${
                  isDanger
                    ? 'bg-[#e50914]/20 border-[#e50914]/60 text-[#ff6b72]'
                    : 'bg-[#0b0b0d] border-white/10 text-white'
                }`}
              >
                <Timer className="h-3.5 w-3.5 shrink-0" />
                <span>{remainingSeconds}s</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Middle: Felt-Green Domino Table */}
      <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center bg-gradient-to-b from-[#0b1f16] via-[#0c261b] to-[#081710] px-3 sm:px-6 py-4 overflow-hidden">
        {/* Table Status Strip */}
        <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
            {status === 'playing' && !isMyTurn && (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            )}
            <span className={isMyTurn ? 'text-emerald-400 font-bold' : 'text-[#d4d4d8]'}>
              {status !== 'playing'
                ? status === 'round_over'
                  ? 'Manch fini'
                  : status === 'forfeited'
                  ? 'Match fini pa fòfe'
                  : 'Match fini'
                : isMyTurn
                ? `Se tou pa w (${myName})`
                : `Se tou ${currentTurnName || opponentName}...`}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono text-white/90">
            <span>
              Bò Gòch:{' '}
              <strong className="text-emerald-400">
                {leftEnd === null ? '—' : leftEnd}
              </strong>
            </span>
            <span className="text-white/25">|</span>
            <span>
              Bò Dwat:{' '}
              <strong className="text-emerald-400">
                {rightEnd === null ? '—' : rightEnd}
              </strong>
            </span>
            {mode === 'draw' && (
              <>
                <span className="text-white/25">|</span>
                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Pil: {boneyardCount}</span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Played Domino Chain — Deterministic Serpentine Auto-Fit */}
        <div
          ref={boardContainerRef}
          className="relative w-full max-w-5xl flex-1 min-h-[160px] rounded-2xl border border-emerald-400/20 bg-black/25 shadow-inner flex items-center justify-center overflow-hidden"
        >
          {board.length === 0 ? (
            <p className="px-4 text-sm text-emerald-100/70 text-center">
              Tablo a vid. {isMyTurn ? 'Klike sou yon zo pou kòmanse manch la!' : `Ap tann ${opponentName} mete premye zo a...`}
            </p>
          ) : (
            <div
              className="pointer-events-none relative w-0 h-0"
              style={{
                transform: `scale(${boardScale}) translate(${-boardCenterX}px, ${-boardCenterY}px)`,
                transformOrigin: '0 0',
              }}
            >
              {layout.items.map((placed, idx) => {
                const edgeRole =
                  layout.items.length === 1
                    ? 'both'
                    : idx === 0
                    ? 'start'
                    : idx === layout.items.length - 1
                    ? 'end'
                    : null;
                return (
                  <SerpentineTileView
                    key={`${placed.tile[0]}-${placed.tile[1]}-${idx}`}
                    placed={placed}
                    edgeRole={edgeRole}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Online Round Transition Overlay (3-2-1 Countdown) */}
        {isTransitionBlocked && roundTransition && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute inset-0 z-25 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#141418] border border-emerald-500/45 p-6 text-center space-y-4 shadow-2xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-400/40 font-mono text-3xl font-extrabold text-emerald-400">
                {roundTransition.countdown}
              </div>
              <p className="text-sm font-bold text-emerald-400">
                Manch {roundTransition.completedRound} fini · Skò{' '}
                {roundTransition.hostScore} – {roundTransition.guestScore}
              </p>
              <p className="text-base font-bold text-white leading-snug">
                {roundTransition.winnerText}
              </p>
              <p className="text-xs font-medium text-[#a1a1aa]">
                Manch {roundTransition.nextRound} ap kòmanse nan{' '}
                <strong className="text-white font-mono">
                  {roundTransition.countdown}s
                </strong>
                ...
              </p>
            </div>
          </motion.div>
        )}

        {/* Round Over Overlay */}
        {status === 'round_over' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#141418] border border-emerald-500/40 p-6 text-center space-y-4 shadow-2xl">
              <p className="text-xs font-semibold text-emerald-400">
                Manch {roundNumber} fini · Skò {myScore} - {opponentScore}
              </p>
              <p className="text-base font-bold text-white leading-snug">
                {resultMessage}
              </p>
              <p className="text-xs text-[#a1a1aa]">
                Premye jwè ki rive {roundsToWin} manch genyen match la.
              </p>
              {onNextRound && (
                <button
                  type="button"
                  onClick={onNextRound}
                  className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition"
                >
                  Kòmanse Manch {roundNumber + 1}
                </button>
              )}
            </div>
          </motion.div>
        )}

        {/* Floating button to reopen match result while inspecting ended board */}
        {isMatchEnded && inspectingBoard && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20">
            <button
              type="button"
              onClick={() => setInspectingBoard(false)}
              className="h-10 px-4 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-xs sm:text-sm font-bold shadow-xl shadow-black/50 transition whitespace-nowrap"
            >
              Wè Rezilta a
            </button>
          </div>
        )}

        {/* Match Finished / Draw Overlay */}
        {isMatchEnded && !inspectingBoard && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/15 p-6 text-center space-y-4 shadow-2xl">
              <div
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
                  matchResult === 'win'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : matchResult === 'loss'
                    ? 'bg-[#e50914]/20 text-[#e50914]'
                    : 'bg-white/10 text-white'
                }`}
              >
                <Trophy className="h-6 w-6" />
              </div>

              <div>
                <h3 className="font-display text-2xl font-extrabold text-white">
                  {matchResult === 'win'
                    ? 'Ou Genyen!'
                    : matchResult === 'loss'
                    ? 'Ou Pèdi'
                    : 'Egalite!'}
                </h3>
                <p className="mt-1 font-mono text-sm font-bold text-[#a1a1aa]">
                  Skò final: {myScore} - {opponentScore}
                </p>
              </div>

              {resultMessage && (
                <p className="text-sm text-[#d4d4d8] leading-snug">{resultMessage}</p>
              )}

              {!isFree && stake > 0 && (
                <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-3 text-sm">
                  {matchResult === 'win' ? (
                    <p className="text-emerald-400 font-bold">
                      +{formatHTG(winnerPayout)} (90% pòt la)
                    </p>
                  ) : matchResult === 'draw' ? (
                    <p className="text-white font-semibold">
                      Egalite — miz {formatHTG(stake)} ranbouse.
                    </p>
                  ) : (
                    <p className="text-[#e50914] font-bold">
                      −{formatHTG(stake)}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {!isOnline && onReplay && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectingBoard(false);
                      onReplay();
                    }}
                    className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Rejwe</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition"
                >
                  <Home className="h-4 w-4" />
                  <span>{isOnline ? 'Meni Prensipal' : 'Retounen nan Lobby'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectingBoard(true)}
                  className="w-full h-11 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition"
                >
                  <Eye className="h-4 w-4" />
                  <span>Gade Tablo a</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Bottom Dock: Side picker (if both sides legal), Action buttons, Private Hand */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#141418] px-3 sm:px-6 pt-3 pb-4">
        <div className="mx-auto max-w-5xl space-y-2.5">
          {actionError && (
            <div className="flex items-center gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 px-3 py-2 text-xs text-white">
              <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Choice when selected tile fits BOTH left and right ends */}
          {selectedTile && selectedSides.length === 2 && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] border border-emerald-500/40 p-2.5">
              <span className="text-xs font-semibold text-white mr-1">
                Ki bò ou vle mete [{selectedTile[0]}|{selectedTile[1]}]?
              </span>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleChooseSide('left')}
                className="h-9 px-3.5 flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Gòch ({leftEnd})</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleChooseSide('right')}
                className="h-9 px-3.5 flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                <span>Dwat ({rightEnd})</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#d4d4d8] transition"
              >
                Anile
              </button>
            </div>
          )}

          {/* Action Buttons: Draw / Pass */}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#a1a1aa]">
              Men ou: <strong className="text-white">{hand.length} zo</strong>
            </p>
            <div className="flex items-center gap-2">
              {mode === 'draw' && (
                <button
                  type="button"
                  disabled={!canDraw || actionBusy}
                  onClick={() => void onDrawTile()}
                  className="h-9 px-3.5 flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-white/10 disabled:text-[#a1a1aa]/60 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {actionBusy && canDraw ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Layers className="h-3.5 w-3.5" />
                  )}
                  <span>Tire nan Pil ({boneyardCount})</span>
                </button>
              )}
              <button
                type="button"
                disabled={!canPass || actionBusy}
                onClick={() => void onPassTurn()}
                className="h-9 px-3.5 flex items-center gap-1.5 rounded-lg bg-[#e50914] hover:bg-[#cc0812] disabled:bg-white/10 disabled:text-[#a1a1aa]/60 disabled:cursor-not-allowed text-white text-xs font-bold transition"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>Pase</span>
              </button>
            </div>
          </div>

          {/* Player Private Hand */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 px-0.5 min-h-[112px]">
            {hand.length === 0 ? (
              <p className="text-xs text-[#a1a1aa] mx-auto">Pa gen zo nan men ou.</p>
            ) : (
              hand.map((tile, idx) => {
                const sides =
                  isMyTurn && status === 'playing' && !isTransitionBlocked
                    ? getLegalSides(tile, leftEnd, rightEnd)
                    : [];
                const isPlayable = sides.length > 0;
                return (
                  <DominoTileView
                    key={`${tile[0]}-${tile[1]}-${idx}`}
                    tile={tile}
                    orientation="vertical"
                    size="md"
                    playable={isPlayable}
                    selected={selectedIndex === idx}
                    dimmed={isMyTurn && status === 'playing' && !isTransitionBlocked && !isPlayable}
                    disabled={
                      !isMyTurn ||
                      !isPlayable ||
                      actionBusy ||
                      status !== 'playing' ||
                      isTransitionBlocked
                    }
                    onClick={() => handleTileClick(idx)}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Exit confirmation modal */}
      {confirmExit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!forfeiting) setConfirmExit(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">
              Kite pati Domino a?
            </h3>
            <p className="text-sm text-[#a1a1aa]">
              {isOnline && status === 'playing'
                ? 'Si ou kite pati a kounye a, ou ap pèdi pa fòfe otomatikman.'
                : 'Pati lokal kont Bot la ap fèmen.'}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={forfeiting}
                onClick={() => setConfirmExit(false)}
                className="h-10 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-sm font-semibold text-white transition"
              >
                Rete
              </button>
              <button
                type="button"
                disabled={forfeiting}
                onClick={() => {
                  if (isOnline && status === 'playing' && onForfeit) {
                    setForfeiting(true);
                    void Promise.resolve(onForfeit()).finally(() => {
                      setForfeiting(false);
                      setConfirmExit(false);
                    });
                    return;
                  }
                  setConfirmExit(false);
                  onBackToLobby();
                }}
                className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-60 text-sm font-bold text-white transition"
              >
                {forfeiting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Kite</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
