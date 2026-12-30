'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  Crown,
  Globe,
  History,
  KeyRound,
  Loader2,
  Play,
  Radio,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  BASKET_MIN_BET,
  BASKET_PRESET_BETS,
  BasketMatchHistoryItem,
  BasketRoom,
} from '@/lib/basket';
import { formatHTG } from '@/lib/types';

interface BasketLobbyProps {
  balance: number;
  isSignedIn: boolean;
  isStartingBet: boolean;
  betError: string;
  basketHistory: BasketMatchHistoryItem[];
  publicChallengesCount: number;
  activeOnlineRoom: BasketRoom | null;
  onStartFreeMatch: () => void;
  onStartBetMatch: (betAmount: number) => void;
  onOpenPrivateFree: () => void;
  onOpenPrivateBet: () => void;
  onOpenPublicChallenges: () => void;
  onResumeActiveRoom: () => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
}

export default function BasketLobby({
  balance,
  isSignedIn,
  isStartingBet,
  betError,
  basketHistory,
  publicChallengesCount,
  activeOnlineRoom,
  onStartFreeMatch,
  onStartBetMatch,
  onOpenPrivateFree,
  onOpenPrivateBet,
  onOpenPublicChallenges,
  onResumeActiveRoom,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
}: BasketLobbyProps) {
  const [betOpen, setBetOpen] = useState(false);
  const [betInput, setBetInput] = useState<string>(String(BASKET_MIN_BET));

  const parsedBet = Math.round(Number(betInput) || 0);
  const betBelowMin = parsedBet < BASKET_MIN_BET;
  const insufficientBalance = isSignedIn && parsedBet > balance;
  const canLaunchBet =
    isSignedIn && !betBelowMin && !insufficientBalance && !isStartingBet;

  const isAccordionExpanded = betOpen || Boolean(betError);

  const gamesPlayed = basketHistory.length;
  const wins = basketHistory.filter((item) => item.result === 'win').length;
  const bestScore = basketHistory.reduce(
    (max, item) => (item.myScore > max ? item.myScore : max),
    0
  );

  return (
    <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-5 sm:pt-8 pb-12">
      {/* Compact Hero matching Gomoku / Domino */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-center pb-6 sm:pb-8 border-b border-white/[0.08]"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-400 tracking-wide mb-1.5">
            Basket 1v1 · 90 segonn · 1:30 → 0:00
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
            Basket 1v1
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#a1a1aa] max-w-xl leading-relaxed">
            Panyen <strong className="text-white">2 pts</strong>, tir lwen{' '}
            <strong className="text-amber-400">3 pts</strong>, egalite ={' '}
            <strong className="text-white">Sudden Death 30s</strong>.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartFreeMatch}
              className="flex h-11 items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-400 px-5 text-sm font-bold text-[#0b0b0d] transition active:scale-[0.98] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Jwe kont Bot</span>
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="flex h-11 items-center rounded-xl bg-[#141418] hover:bg-[#1c1c23] border border-white/10 px-4 text-sm font-semibold text-[#d4d4d8] hover:text-white transition whitespace-nowrap"
            >
              Règ Jwèt la
            </button>
          </div>
        </div>

        {/* Compact desktop-only court preview */}
        <div
          aria-hidden="true"
          className="hidden lg:block w-[270px] rounded-2xl border border-orange-500/30 overflow-hidden bg-[#141418] shadow-2xl shadow-black/50"
        >
          <div className="relative h-[168px] bg-gradient-to-b from-[#0ea5e9] via-[#7dd3fc] to-[#fdba74] overflow-hidden">
            <div className="absolute right-8 top-4 h-12 w-12 rounded-full bg-amber-100/80 blur-[1px]" />
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-lg bg-[#0f172a]/85 border border-white/15 px-3 py-1.5">
              <div className="text-center">
                <p className="text-[9px] font-bold text-orange-400 leading-none">OU</p>
                <p className="font-mono tabular-nums text-sm font-black text-white">12</p>
              </div>
              <span className="font-mono tabular-nums text-[11px] font-bold text-amber-300">
                1:12
              </span>
              <div className="text-center">
                <p className="text-[9px] font-bold text-amber-400 leading-none">LEJAND</p>
                <p className="font-mono tabular-nums text-sm font-black text-white">10</p>
              </div>
            </div>
            <div className="absolute left-2.5 bottom-10 h-14 w-1.5 bg-white border border-slate-900 rounded-sm" />
            <div className="absolute left-[14px] bottom-[68px] h-1 w-7 bg-blue-500 rounded-full" />
            <div className="absolute right-2.5 bottom-10 h-14 w-1.5 bg-white border border-slate-900 rounded-sm" />
            <div className="absolute right-[14px] bottom-[68px] h-1 w-7 bg-red-500 rounded-full" />
            <div className="absolute right-20 top-[58px] h-5 w-5 rounded-full bg-gradient-to-br from-orange-200 via-orange-500 to-orange-800 border border-stone-950" />
            <div className="absolute inset-x-0 bottom-0 h-9 border-t-2 border-white bg-gradient-to-b from-[#c27a3a] to-[#6f3812]">
              <div className="mx-auto h-full w-0.5 bg-white/75" />
            </div>
          </div>
        </div>
      </motion.section>

      {/* Active Online Basket Room Resume Banner */}
      {activeOnlineRoom && (
        <div className="mt-5 rounded-2xl bg-[#141418] border border-amber-500/45 p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-amber-400">
              {activeOnlineRoom.status === 'playing'
                ? 'Match Basket an kous'
                : activeOnlineRoom.status === 'ready'
                ? 'Advèsè antre · Ap tann konfimasyon'
                : activeOnlineRoom.is_public
                ? 'Defi piblik Basket ou an atant'
                : `Chanm prive · Kòd ${activeOnlineRoom.code}`}
            </p>
            <p className="text-xs sm:text-sm font-semibold text-white truncate">
              {activeOnlineRoom.is_free
                ? 'Pati Prive Gratis (0 HTG)'
                : `Miz ${formatHTG(activeOnlineRoom.stake)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onResumeActiveRoom}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-xs font-black transition whitespace-nowrap shrink-0"
          >
            {activeOnlineRoom.status === 'playing' ? 'Reprann Pati a' : 'Wè / Anile'}
          </button>
        </div>
      )}

      {/* Two Compact Mode Columns matching Gomoku / Domino */}
      <section className="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* A. Mòd Gratis */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-white/[0.08] p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-orange-400 mb-0.5">San risk · Pou distrè</p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Gratis
            </h2>
          </div>

          <div className="flex flex-col gap-3">
            {/* Direct Bot Match (no difficulty picker) */}
            <button
              type="button"
              onClick={onStartFreeMatch}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-orange-500/45 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-orange-500/30 text-orange-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Jwe kont Bot
                  </h3>
                  <p className="text-xs text-[#a1a1aa] truncate">
                    Nivo Mwayen · 90s dirèk
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-orange-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                0 HTG
              </span>
            </button>

            {/* Active: Pati Prive Gratis (0 HTG) */}
            <button
              type="button"
              onClick={onOpenPrivateFree}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-orange-500/45 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-orange-500/30 text-orange-400">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Pati Prive Gratis
                  </h3>
                  <p className="text-xs text-[#a1a1aa] truncate">
                    Kreye chanm ak kòd oswa antre ak kòd
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-orange-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                0 HTG
              </span>
            </button>
          </div>
        </motion.div>

        {/* B. Mòd Pari (HTG) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-amber-500/35 p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-amber-400 mb-0.5">
              Miz min. {formatHTG(BASKET_MIN_BET)} · PvP 90% · Lejand 2×
            </p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Pari (HTG)
            </h2>
          </div>

          <div className="flex flex-col gap-3">
            {/* Active: Pati Prive ak Pari (HTG) */}
            <button
              type="button"
              onClick={onOpenPrivateBet}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-amber-500/45 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-amber-500/35 text-amber-400">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Pati Prive ak Pari
                  </h3>
                  <p className="text-xs text-[#a1a1aa] truncate">
                    Kreye oswa antre ak kòd · Miz HTG
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-amber-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Kòd
              </span>
            </button>

            {/* Active: Defi Piblik (HTG) */}
            <button
              type="button"
              onClick={onOpenPublicChallenges}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-amber-500/45 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-amber-500/35 text-amber-400">
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5">
                    <span>Defi Piblik</span>
                    {publicChallengesCount > 0 && (
                      <span className="font-mono text-xs font-black text-emerald-400">
                        ({publicChallengesCount})
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-[#a1a1aa] truncate">
                    {publicChallengesCount > 0
                      ? `${publicChallengesCount} defi aktif an atant`
                      : 'Kreye oswa aksepte defi anliy'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-amber-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Defye
              </span>
            </button>

            {/* Compact Accordion: Pari kont Bot Lejand (2×) */}
            <div className="rounded-xl bg-[#0b0b0d] border border-amber-500/30 overflow-hidden">
              <button
                type="button"
                aria-expanded={isAccordionExpanded}
                onClick={() => setBetOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-3 p-3.5 text-left hover:bg-[#161519] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400">
                    <Crown className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      Bot Lejand (2×)
                    </h3>
                    <p className="text-xs text-[#a1a1aa] truncate">
                      2× brut · 0% frè · Abandòn = pèdi
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-amber-400 shrink-0 transition-transform duration-200 ${
                    isAccordionExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAccordionExpanded && (
                <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/[0.08] space-y-2.5">
                  {/* Tight 4-preset row */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {BASKET_PRESET_BETS.map((amount) => {
                      const selected = parsedBet === amount;
                      return (
                        <button
                          key={amount}
                          type="button"
                          disabled={isStartingBet}
                          onClick={() => setBetInput(String(amount))}
                          className={`h-9 rounded-lg font-mono tabular-nums text-xs font-bold border transition whitespace-nowrap ${
                            selected
                              ? 'bg-amber-500 text-[#0b0b0d] border-amber-400'
                              : 'bg-[#141418] text-white border-white/10 hover:border-amber-500/45'
                          }`}
                        >
                          {amount}
                        </button>
                      );
                    })}
                  </div>

                  {/* Single compact stake input + 2x readout */}
                  <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                    <input
                      id="basket-bet-amount"
                      aria-label="Miz HTG"
                      type="number"
                      min={BASKET_MIN_BET}
                      step={50}
                      disabled={isStartingBet}
                      value={betInput}
                      onChange={(e) => setBetInput(e.target.value)}
                      className="w-full h-10 rounded-lg bg-[#141418] border border-white/15 focus:border-amber-400 focus:outline-none px-3 font-mono tabular-nums text-sm font-bold text-white"
                      placeholder="250"
                    />
                    <div className="h-10 px-3 rounded-lg bg-[#141418] border border-emerald-500/30 flex items-center gap-1.5 whitespace-nowrap">
                      <span className="text-[11px] text-[#a1a1aa]">Gany:</span>
                      <span className="font-mono tabular-nums text-xs font-black text-emerald-400">
                        {parsedBet > 0 ? formatHTG(parsedBet * 2) : '0 HTG'}
                      </span>
                    </div>
                  </div>

                  {/* Compact validation / SQL-missing warning (1-2 lines only) */}
                  {isSignedIn && betBelowMin && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Miz minimòm lan se {formatHTG(BASKET_MIN_BET)}.</span>
                    </p>
                  )}

                  {insufficientBalance && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#ff868c]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Balans ensifizan ({formatHTG(balance)}).</span>
                    </p>
                  )}

                  {betError && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 rounded-lg bg-[#e50914]/10 border border-[#e50914]/35 px-2.5 py-1.5 text-[11px] leading-snug text-[#ff868c]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{betError}</span>
                    </p>
                  )}

                  {/* Primary Launch Button + Side-by-Side Rechaje / Retrè */}
                  <div className="space-y-2 pt-0.5">
                    {!isSignedIn ? (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="w-full h-10 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-sm font-black transition inline-flex items-center justify-center gap-1.5"
                      >
                        <Crown className="h-4 w-4" />
                        <span>Konekte pou Pari</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canLaunchBet}
                        onClick={() => {
                          if (!canLaunchBet) return;
                          onStartBetMatch(parsedBet);
                        }}
                        className={`w-full h-10 rounded-xl text-sm font-black transition inline-flex items-center justify-center gap-1.5 ${
                          canLaunchBet
                            ? 'bg-amber-500 hover:bg-amber-400 text-[#0b0b0d]'
                            : 'bg-white/10 text-[#71717a] cursor-not-allowed'
                        }`}
                      >
                        {isStartingBet ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>N ap lanse...</span>
                          </>
                        ) : (
                          <>
                            <Crown className="h-4 w-4" />
                            <span>Jwe / Peye {formatHTG(parsedBet)}</span>
                          </>
                        )}
                      </button>
                    )}

                    {isSignedIn && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenWallet('deposit')}
                          className="h-9 rounded-lg border border-amber-500/30 bg-[#141418] hover:bg-amber-500/10 text-amber-300 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          <span>Rechaje</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenWallet('withdraw')}
                          className="h-9 rounded-lg border border-white/12 bg-[#141418] hover:bg-white/[0.06] text-[#d4d4d8] text-xs font-semibold transition"
                        >
                          Retrè
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </section>

      {/* Unboxed Basket Stats Strip */}
      <section className="mt-7 pt-5 border-t border-white/[0.08]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="grid grid-cols-3 gap-6 sm:gap-10">
            <div>
              <p className="text-xs text-[#a1a1aa]">Pati jwe</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-white">
                {gamesPlayed}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#a1a1aa]">Viktwa</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-orange-400">
                {wins}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#a1a1aa] flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                <span>Pi bon skò</span>
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-amber-400">
                {bestScore}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-400 hover:text-amber-300 underline underline-offset-4 transition self-start sm:self-auto"
          >
            <History className="h-4 w-4" />
            <span>Wè tout istwa pati yo</span>
          </button>
        </div>
      </section>
    </main>
  );
}
