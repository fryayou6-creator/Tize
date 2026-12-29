'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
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
  status: 'playing' | 'round_over' | 'finished' | 'draw';
  matchResult?: 'win' | 'loss' | 'draw' | null;
  resultMessage?: string;
  actionBusy: boolean;
  actionError?: string;
  onPlayTile: (tileIndex: number, side: DominoSide) => Promise<void> | void;
  onDrawTile: () => Promise<void> | void;
  onPassTurn: () => Promise<void> | void;
  onNextRound?: () => void;
  onReplay?: () => void;
  onBackToLobby: () => void;
}

const TURN_DURATION_SECONDS = 30;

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
  status,
  matchResult,
  resultMessage,
  actionBusy,
  actionError,
  onPlayTile,
  onDrawTile,
  onPassTurn,
  onNextRound,
  onReplay,
  onBackToLobby,
}: DominoBoardProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const elapsedSec = Math.max(0, Math.floor((nowMs - turnStartedAtMs) / 1000));
  const secondsLeft = Math.max(0, TURN_DURATION_SECONDS - elapsedSec);
  const isDanger = status === 'playing' && secondsLeft <= 8;

  const canPlayAny = isMyTurn && status === 'playing' && hasAnyLegalMove(hand, leftEnd, rightEnd);
  const canDraw =
    isMyTurn &&
    status === 'playing' &&
    mode === 'draw' &&
    !canPlayAny &&
    boneyardCount > 0;
  const canPass =
    isMyTurn &&
    status === 'playing' &&
    !canPlayAny &&
    (mode === 'block' || boneyardCount === 0);

  const selectedTile =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < hand.length
      ? hand[selectedIndex]
      : null;
  const selectedSides =
    selectedTile && status === 'playing' && isMyTurn
      ? getLegalSides(selectedTile, leftEnd, rightEnd)
      : [];

  const handleTileClick = (index: number) => {
    if (status !== 'playing' || !isMyTurn || actionBusy) return;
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
    if (selectedIndex === null || actionBusy) return;
    const idx = selectedIndex;
    setSelectedIndex(null);
    void onPlayTile(idx, side);
  };

  const isMatchEnded = status === 'finished' || status === 'draw';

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
                <span>{secondsLeft}s</span>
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
                  : 'Match fini'
                : isMyTurn
                ? `Se tou pa w, ${myName}!`
                : `Ap tann ${opponentName}...`}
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

        {/* Played Domino Chain */}
        <div className="w-full max-w-5xl flex-1 min-h-[160px] rounded-2xl border border-emerald-400/20 bg-black/25 shadow-inner flex items-center justify-center px-3 sm:px-5 py-4 overflow-x-auto">
          {board.length === 0 ? (
            <p className="text-sm text-emerald-100/70 text-center">
              Tablo a vid. {isMyTurn ? 'Klike sou yon zo pou kòmanse manch la!' : `Ap tann ${opponentName} mete premye zo a...`}
            </p>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-max mx-auto py-2">
              <div className="shrink-0 flex flex-col items-center justify-center px-2 py-1 rounded-lg bg-[#0b0b0d]/80 border border-emerald-400/35 text-[10px] font-mono text-emerald-300">
                <span>Gòch</span>
                <strong className="text-sm text-white">{leftEnd}</strong>
              </div>
              {board.map((tile, idx) => (
                <DominoTileView
                  key={`${tile[0]}-${tile[1]}-${idx}`}
                  tile={tile}
                  orientation={tile[0] === tile[1] ? 'vertical' : 'horizontal'}
                  size="sm"
                />
              ))}
              <div className="shrink-0 flex flex-col items-center justify-center px-2 py-1 rounded-lg bg-[#0b0b0d]/80 border border-emerald-400/35 text-[10px] font-mono text-emerald-300">
                <span>Dwat</span>
                <strong className="text-sm text-white">{rightEnd}</strong>
              </div>
            </div>
          )}
        </div>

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

        {/* Match Finished / Draw Overlay */}
        {isMatchEnded && (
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
                    onClick={onReplay}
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
                  <span>Retounen nan Lobby</span>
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
                  isMyTurn && status === 'playing'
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
                    dimmed={isMyTurn && status === 'playing' && !isPlayable}
                    disabled={!isMyTurn || !isPlayable || actionBusy || status !== 'playing'}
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
          onClick={() => setConfirmExit(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">
              Kite pati Domino a?
            </h3>
            <p className="text-sm text-[#a1a1aa]">
              {isOnline
                ? 'Si ou retounen nan lobby a, ou ka toujou wè oswa reprann chanm nan si l poko fini.'
                : 'Pati lokal kont Bot la ap fèmen.'}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="h-10 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white transition"
              >
                Rete
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  onBackToLobby();
                }}
                className="h-10 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-sm font-bold text-white transition"
              >
                Kite
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
