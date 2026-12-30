'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bot,
  Check,
  Globe,
  Loader2,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import {
  DominoMatchHistoryItem,
  DominoMode,
  DominoRoom,
  formatDominoModeLabel,
} from '@/lib/domino';
import { formatHTG, MIN_BET, PlayerBadgeInfo } from '@/lib/types';
import PlayerAvatar from '../PlayerAvatar';
import DominoTileView from './DominoTileView';

interface DominoLobbyProps {
  balance: number;
  activeWaitingRoom: DominoRoom | null;
  availableChallenges: DominoRoom[];
  profilesById?: Record<string, PlayerBadgeInfo>;
  refreshingChallenges: boolean;
  acceptingChallengeId: string | null;
  challengeError: string;
  onStartBotMatch: (mode: DominoMode) => void;
  onOpenPrivateRoom: (isFree: boolean) => void;
  onOpenPublicChallenge: (initialTab: 'create' | 'list') => void;
  onResumeActiveRoom: (room: DominoRoom) => void;
  onAcceptChallenge: (room: DominoRoom) => Promise<void>;
  onIgnoreChallenge: (roomId: string) => void;
  onRefreshChallenges: () => Promise<void>;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  dominoHistory?: DominoMatchHistoryItem[];
  onOpenHistory?: () => void;
}

const DOMINO_MODES: DominoMode[] = ['block', 'draw'];

export default function DominoLobby({
  balance,
  activeWaitingRoom,
  availableChallenges,
  profilesById,
  refreshingChallenges,
  acceptingChallengeId,
  challengeError,
  onStartBotMatch,
  onOpenPrivateRoom,
  onOpenPublicChallenge,
  onResumeActiveRoom,
  onAcceptChallenge,
  onIgnoreChallenge,
  onRefreshChallenges,
  onOpenWallet,
  dominoHistory = [],
  onOpenHistory,
}: DominoLobbyProps) {
  const [selectedBotMode, setSelectedBotMode] = useState<DominoMode>('block');
  const totalMatches = dominoHistory.length;
  const totalWins = dominoHistory.filter((item) => item.result === 'win').length;
  const netProfit = dominoHistory.reduce((sum, item) => sum + item.netChange, 0);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-10 pb-14">
      {/* Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-[1fr_auto] items-center gap-8 pb-8 sm:pb-10 border-b border-white/[0.08]"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-emerald-400 tracking-wide mb-2.5">
            Domino 1v1 · Best of 3 · 7 Zo
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white [text-wrap:balance] leading-[1.08]">
            Domine tab la nan 2 manch.
          </h1>
          <p className="mt-4 text-base text-[#a1a1aa] leading-relaxed max-w-[58ch]">
            Chwazi ant <strong className="text-white">Domino Bloke</strong> ak{' '}
            <strong className="text-white">Domino Tire nan Pil</strong>. Jwe gratis kont
            Bot la osinon zanmi ak kòd, epi mize HTG an dirèk sou Defi Piblik yo.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartBotMatch(selectedBotMode)}
              className="flex h-12 items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-6 text-sm font-bold text-white transition active:scale-[0.98] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Jwe kont Bot</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicChallenge('list')}
              className="flex h-12 items-center gap-2 rounded-xl bg-[#141418] hover:bg-[#1c1c23] border border-white/10 px-5 text-sm font-semibold text-white transition active:scale-[0.98] whitespace-nowrap"
            >
              <Radio className="h-4 w-4 text-emerald-400" />
              <span>Defi Disponib ({availableChallenges.length})</span>
            </button>
          </div>
        </div>

        {/* Miniature Felt Table Visual */}
        <div
          aria-hidden="true"
          className="hidden lg:flex flex-col items-center justify-center w-[280px] h-[220px] rounded-2xl bg-gradient-to-br from-[#0d2a1e] via-[#0a2117] to-[#06150f] border border-emerald-500/30 p-5 shadow-2xl shadow-black/60 gap-3"
        >
          <div className="flex items-center gap-2">
            <DominoTileView tile={[6, 6]} orientation="vertical" size="sm" />
            <DominoTileView tile={[6, 5]} orientation="horizontal" size="sm" />
            <DominoTileView tile={[5, 2]} orientation="horizontal" size="sm" />
          </div>
          <div className="flex items-center gap-2.5 opacity-95">
            <DominoTileView tile={[4, 4]} orientation="horizontal" size="sm" playable />
            <DominoTileView tile={[3, 6]} orientation="horizontal" size="sm" />
          </div>
          <p className="text-[11px] font-semibold text-emerald-300/80 tracking-wide">
            Premye a 2 manch genyen
          </p>
        </div>
      </motion.section>

      {/* Active Waiting / Playing Domino Room Banner */}
      {activeWaitingRoom && (
        <div className="mt-6 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-emerald-400">
              {activeWaitingRoom.status === 'playing'
                ? 'Ou gen yon pati Domino aktif kounye a'
                : activeWaitingRoom.is_public
                ? 'Defi piblik Domino ou a ap tann advèsè'
                : `Chanm prive Domino (${activeWaitingRoom.code}) ap tann zanmi`}
            </p>
            <p className="text-sm text-white font-semibold mt-0.5">
              {formatDominoModeLabel(activeWaitingRoom.mode)} ·{' '}
              {activeWaitingRoom.is_free
                ? 'Gratis (0 HTG)'
                : `Miz ${formatHTG(activeWaitingRoom.stake)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResumeActiveRoom(activeWaitingRoom)}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold transition whitespace-nowrap"
          >
            {activeWaitingRoom.status === 'playing' ? 'Reprann Pati a' : 'Wè / Anile'}
          </button>
        </div>
      )}

      {/* Two Main Mode Columns matching Tizè */}
      <section className="mt-8 sm:mt-10 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* A. Mòd Gratis */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-white/[0.08] p-5 sm:p-6"
        >
          <div className="mb-5">
            <p className="text-xs font-medium text-emerald-400 mb-1">San risk · Pou distrè</p>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Mòd Gratis
            </h2>
          </div>

          <div className="flex flex-col gap-4 flex-1">
            {/* Local Bot (100% client-side) */}
            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 flex flex-col gap-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-emerald-500/30 text-emerald-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Jwe kont Bot</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    100% lokal (san Supabase), fòma Best of 3.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div
                  role="tablist"
                  aria-label="Chwazi mòd domino bot la"
                  className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#141418] p-1 border border-white/[0.06]"
                >
                  {DOMINO_MODES.map((m) => {
                    const active = selectedBotMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedBotMode(m)}
                        className={`h-10 rounded-md text-xs font-semibold transition whitespace-nowrap px-2 ${
                          active
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        {formatDominoModeLabel(m)}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onStartBotMatch(selectedBotMode)}
                  className="w-full h-11 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] font-bold text-sm transition active:scale-[0.99]"
                >
                  Lanse ({formatDominoModeLabel(selectedBotMode)})
                </button>
              </div>
            </div>

            {/* Free Private Online Room (0 HTG) */}
            <button
              type="button"
              onClick={() => onOpenPrivateRoom(true)}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-emerald-500/40 p-4 text-left transition active:scale-[0.99] mt-auto"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-white/10 text-emerald-400">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Pati Prive Gratis</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Kreye yon chanm 0 HTG epi pataje kòd la bay zanmi ou.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                0 HTG
              </span>
            </button>
          </div>
        </motion.div>

        {/* B. Mòd Pari (HTG) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-emerald-500/30 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-medium text-emerald-400 mb-1">
                Miz minimòm: {formatHTG(MIN_BET)}
              </p>
              <h2 className="font-display text-2xl font-bold text-white tracking-tight">
                Mòd Pari (HTG)
              </h2>
            </div>

            <div className="text-right shrink-0">
              <p className="text-xs text-[#a1a1aa]">Balans ou</p>
              <p className="font-mono tabular-nums text-lg font-bold text-white">
                {formatHTG(balance)}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-4 flex-1">
            {/* Paid Private Room */}
            <button
              type="button"
              onClick={() => onOpenPrivateRoom(false)}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-emerald-500/50 p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Pati Prive ak Pari</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Chanm prive ak kòd, miz HTG ak chwa Bloke / Tire nan Pil.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Kòd
              </span>
            </button>

            {/* Public Challenge */}
            <button
              type="button"
              onClick={() => onOpenPublicChallenge('create')}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-emerald-950/40 hover:bg-emerald-950/60 border border-emerald-500/45 hover:border-emerald-400 p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-md shadow-emerald-600/30">
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Defi Piblik</h3>
                  <p className="mt-0.5 text-sm text-[#d4d4d8] leading-snug">
                    Chwazi mòd domino a ak miz HTG la. Ganyan an pran 90%.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-emerald-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Defye
              </span>
            </button>

            {/* Quick Wallet Actions */}
            <div className="mt-auto pt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onOpenWallet('deposit')}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition active:scale-[0.99]"
              >
                <ArrowDownToLine className="h-4 w-4" />
                <span>Rechaje</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenWallet('withdraw')}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-emerald-950/40 border border-emerald-500/25 hover:border-emerald-500/50 text-white text-sm font-semibold transition active:scale-[0.99]"
              >
                <ArrowUpFromLine className="h-4 w-4 text-emerald-400" />
                <span>Retrè</span>
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Live Public Domino Challenges List */}
      <section className="mt-8 sm:mt-10 pt-6 border-t border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Defi Piblik Domino ki Disponib ({availableChallenges.length})
            </h2>
            <p className="text-xs text-[#a1a1aa] mt-0.5">
              Aksepte yon defi an dirèk · Fòma Best of 3
            </p>
          </div>
          <button
            type="button"
            disabled={refreshingChallenges}
            onClick={() => void onRefreshChallenges()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#141418] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white disabled:opacity-60 transition shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshingChallenges ? 'animate-spin' : ''}`}
            />
            <span>Rafrechi</span>
          </button>
        </div>

        {challengeError && (
          <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white">
            <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
            <span>{challengeError}</span>
          </div>
        )}

        {availableChallenges.length === 0 ? (
          <div className="rounded-2xl bg-[#141418] border border-white/[0.08] p-6 text-center">
            <p className="text-sm font-semibold text-white">
              Pa gen okenn defi piblik Domino ki disponib kounye a.
            </p>
            <p className="text-xs text-[#a1a1aa] mt-1">
              Klike sou &ldquo;Defi Piblik&rdquo; anlè a pou lanse pwòp defi pa w.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {availableChallenges.map((room) => {
              const isAccepting = acceptingChallengeId === room.id;
              const hostBadge = profilesById?.[room.host_id];
              const hostName = hostBadge?.username || room.host_username || 'Jwè Tizè';
              const hostAvatar = hostBadge?.avatar_url ?? room.host_avatar_url ?? null;
              return (
                <div
                  key={room.id}
                  className="rounded-2xl bg-[#141418] border border-white/[0.08] hover:border-emerald-500/45 p-4 flex flex-col justify-between gap-3 transition"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        username={hostName}
                        avatarUrl={hostAvatar}
                        size="lg"
                        ringClassName="border-emerald-500/60"
                      />
                      <div className="min-w-0">
                        <p className="text-base font-bold text-white truncate">
                          {hostName}
                        </p>
                        <p className="text-xs font-semibold text-emerald-400 mt-0.5 truncate">
                          {formatDominoModeLabel(room.mode)} · Best of 3
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-[#a1a1aa]">Miz</p>
                      <p className="font-mono text-sm font-bold text-white">
                        {formatHTG(room.stake)}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[#a1a1aa]">
                    Ganyan an ap pran (90%):{' '}
                    <span className="font-mono font-bold text-emerald-400">
                      {formatHTG(room.winner_payout)}
                    </span>
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={Boolean(acceptingChallengeId)}
                      onClick={() => onIgnoreChallenge(room.id)}
                      className="h-9 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
                    >
                      Inyore
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(acceptingChallengeId)}
                      onClick={() => void onAcceptChallenge(room)}
                      className="h-9 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white transition"
                    >
                      {isAccepting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>Aksepte</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Clean unboxed Domino Stats Strip matching Gomoku */}
      <section className="mt-8 pt-6 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-6 text-sm">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <div>
            <p className="text-xs text-[#a1a1aa]">Pati jwe</p>
            <p className="font-mono tabular-nums text-xl font-bold text-white">
              {totalMatches}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#a1a1aa]">Viktwa kont bot / enliy</p>
            <p className="font-mono tabular-nums text-xl font-bold text-white">
              {totalWins}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#a1a1aa]">Bilan HTG</p>
            <p
              className={`font-mono tabular-nums text-xl font-bold ${
                netProfit > 0
                  ? 'text-emerald-400'
                  : netProfit < 0
                  ? 'text-[#e50914]'
                  : 'text-white'
              }`}
            >
              {netProfit > 0 ? '+' : ''}
              {formatHTG(netProfit)}
            </p>
          </div>
        </div>

        {onOpenHistory && (
          <button
            type="button"
            onClick={onOpenHistory}
            className="text-sm font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-4 transition whitespace-nowrap"
          >
            Wè tout istwa pati yo
          </button>
        )}
      </section>
    </main>
  );
}
