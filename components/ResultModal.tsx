'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Eye, Home, RotateCcw, Trophy } from 'lucide-react';
import {
  formatHTG,
  GameMode,
  getPlayerName,
  MatchOutcome,
  PlayerBadgeInfo,
} from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface ResultModalProps {
  outcome: MatchOutcome;
  mode: GameMode;
  movesCount: number;
  hostProfile?: PlayerBadgeInfo | null;
  guestProfile?: PlayerBadgeInfo | null;
  onPlayAgain: () => void;
  onInspectBoard: () => void;
  onMainMenu: () => void;
}

export default function ResultModal({
  outcome,
  mode,
  movesCount,
  hostProfile,
  guestProfile,
  onPlayAgain,
  onInspectBoard,
  onMainMenu,
}: ResultModalProps) {
  const isDraw = outcome.winner === 'draw';
  const isOnline = mode === 'bet_online';
  const isFreeOnline = isOnline && outcome.stake === 0;
  const isBetting = isOnline && outcome.stake > 0;

  let headline = '';
  let subtitle = '';
  let accentClass = 'text-white';

  if (outcome.winner === 'draw') {
    headline = 'Egalite!';
    subtitle = 'Tout kare sou griy la plen san okenn ganyan.';
    accentClass = 'text-amber-400';
  } else {
    const winnerName = getPlayerName(outcome.winner);
    const isTimeout = outcome.reason === 'timeout';
    const isForfeit = outcome.reason === 'forfeit';
    if (outcome.playerWon === true) {
      headline = 'Felisitasyon, ou genyen!';
      subtitle = isForfeit
        ? `Advèsè a abandone pati a (${movesCount} kou).`
        : isTimeout
        ? `Advèsè a depase 45 segonn sou tou li (${movesCount} kou).`
        : `${winnerName} aliyen 5 pwen an liy nan ${movesCount} kou.`;
      accentClass = 'text-emerald-400';
    } else if (outcome.playerWon === false) {
      headline = 'Ou pèdi pati sa a';
      subtitle = isForfeit
        ? `Ou kite pati a anvan li fini (${movesCount} kou).`
        : isTimeout
        ? `Ou depase 45 segonn sou tou ou a (${movesCount} kou).`
        : `${winnerName} aliyen 5 pwen an liy nan ${movesCount} kou.`;
      accentClass = 'text-[#e50914]';
    } else {
      headline = `${winnerName} genyen!`;
      subtitle = isForfeit
        ? `Viktwa pa abandòn apre ${movesCount} kou.`
        : isTimeout
        ? `Viktwa pa depasman tan (45s) apre ${movesCount} kou.`
        : `5 pwen aliyen an liy apre ${movesCount} kou.`;
      accentClass = outcome.winner === 2 ? 'text-[#e50914]' : 'text-white';
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 p-6 shadow-2xl text-center"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0b0b0d] border border-white/10">
          <Trophy className={`h-7 w-7 ${accentClass}`} />
        </div>

        <h2
          id="result-modal-title"
          className={`font-display text-2xl sm:text-3xl font-extrabold tracking-tight ${accentClass}`}
        >
          {headline}
        </h2>
        <p className="mt-2 text-sm text-[#a1a1aa]">{subtitle}</p>

        {mode === 'bet_online' && (hostProfile || guestProfile) && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-[#0b0b0d] border border-white/[0.08] px-3.5 py-2.5 text-left">
            <div className="flex items-center gap-2 min-w-0">
              <PlayerAvatar
                username={hostProfile?.username || 'Nwa'}
                avatarUrl={hostProfile?.avatar_url}
                size="md"
                ringClassName={
                  outcome.winner === 1
                    ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                    : 'border-white/25'
                }
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {hostProfile?.username || 'Nwa'}
                </p>
                <p className="text-[11px] text-[#a1a1aa]">
                  X{outcome.winner === 1 ? ' · Ganyan' : ''}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-[#a1a1aa] shrink-0">VS</span>
            <div className="flex items-center gap-2 min-w-0 flex-row-reverse text-right">
              <PlayerAvatar
                username={guestProfile?.username || 'Wouj'}
                avatarUrl={guestProfile?.avatar_url}
                size="md"
                ringClassName={
                  outcome.winner === 2
                    ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                    : 'border-[#e50914]/50'
                }
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {guestProfile?.username || 'Wouj'}
                </p>
                <p className="text-[11px] text-[#a1a1aa]">
                  O{outcome.winner === 2 ? ' · Ganyan' : ''}
                </p>
              </div>
            </div>
          </div>
        )}

        {isFreeOnline && (
          <div className="mt-4 rounded-xl bg-[#0b0b0d] border border-white/[0.08] px-4 py-3 text-sm flex items-center justify-between">
            <span className="text-[#a1a1aa]">Pati Prive Gratis</span>
            <span className="font-mono tabular-nums font-bold text-white">0 HTG</span>
          </div>
        )}

        {isBetting && (
          <div className="mt-5 rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm text-left">
            <div className="flex justify-between">
              <span className="text-[#a1a1aa]">Miz ou</span>
              <span className="font-mono tabular-nums text-white font-semibold">
                {formatHTG(outcome.stake)}
              </span>
            </div>
            {mode === 'bet_online' && (
              <>
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Pòt total</span>
                  <span className="font-mono tabular-nums text-white">
                    {formatHTG(outcome.pot)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Frè Tizè (10%)</span>
                  <span className="font-mono tabular-nums text-[#a1a1aa]">
                    −{formatHTG(outcome.fee)}
                  </span>
                </div>
              </>
            )}
            <div className="pt-2.5 border-t border-white/[0.08] flex justify-between items-center font-bold">
              <span className="text-white">
                {isDraw
                  ? 'Miz ranbouse'
                  : outcome.netChange >= 0
                  ? 'Ou resevwa'
                  : 'Ou pèdi'}
              </span>
              <span
                className={`font-mono tabular-nums text-base ${
                  isDraw
                    ? 'text-white'
                    : outcome.netChange >= 0
                    ? 'text-emerald-400'
                    : 'text-[#e50914]'
                }`}
              >
                {isDraw
                  ? formatHTG(outcome.payout)
                  : outcome.netChange >= 0
                  ? `+${formatHTG(outcome.payout)}`
                  : `−${formatHTG(outcome.stake)}`}
              </span>
            </div>
            {outcome.netChange > 0 && (
              <p className="text-xs text-[#a1a1aa] pt-1">
                Pwofi nèt: <span className="font-mono text-emerald-400">+{formatHTG(outcome.netChange)}</span>
              </p>
            )}
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          {isOnline ? (
            <>
              <button
                type="button"
                onClick={onMainMenu}
                className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition active:scale-[0.98]"
              >
                <Home className="h-4 w-4" />
                <span>Meni Prensipal</span>
              </button>
              <button
                type="button"
                onClick={onInspectBoard}
                className="w-full h-11 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition"
              >
                <Eye className="h-4 w-4" />
                <span>Gade Tablo a</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onPlayAgain}
                className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Rejwe</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onInspectBoard}
                  className="h-11 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition"
                >
                  <Eye className="h-4 w-4" />
                  <span>Gade Tablo a</span>
                </button>
                <button
                  type="button"
                  onClick={onMainMenu}
                  className="h-11 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition"
                >
                  <Home className="h-4 w-4" />
                  <span>Meni Prensipal</span>
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
