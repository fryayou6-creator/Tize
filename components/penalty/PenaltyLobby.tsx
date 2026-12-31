'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  Crown,
  History,
  Loader2,
  Play,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  PENALTY_MIN_BET,
  PENALTY_PRESET_BETS,
  PenaltyMatchHistoryItem,
} from '@/lib/penalty';
import { formatHTG } from '@/lib/types';

interface PenaltyLobbyProps {
  balance: number;
  isSignedIn: boolean;
  isStartingBet: boolean;
  betError: string;
  penaltyHistory: PenaltyMatchHistoryItem[];
  onStartFreeMatch: () => void;
  onStartBetMatch: (betAmount: number) => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
}

export default function PenaltyLobby({
  balance,
  isSignedIn,
  isStartingBet,
  betError,
  penaltyHistory,
  onStartFreeMatch,
  onStartBetMatch,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
}: PenaltyLobbyProps) {
  const [betOpen, setBetOpen] = useState(false);
  const [betInput, setBetInput] = useState<string>(String(PENALTY_MIN_BET));

  const parsedBet = Math.round(Number(betInput) || 0);
  const betBelowMin = parsedBet < PENALTY_MIN_BET;
  const insufficientBalance = isSignedIn && parsedBet > balance;
  const canLaunchBet =
    isSignedIn && !betBelowMin && !insufficientBalance && !isStartingBet;

  const isAccordionExpanded = betOpen || Boolean(betError);

  const gamesPlayed = penaltyHistory.length;
  const wins = penaltyHistory.filter((item) => item.result === 'win').length;
  const goalsScored = penaltyHistory.reduce((sum, item) => sum + item.myScore, 0);

  return (
    <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-5 sm:pt-8 pb-12">
      {/* Compact Hero matching Basket / Domino / Gomoku */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-center pb-6 sm:pb-8 border-b border-white/[0.08]"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-lime-400 tracking-wide mb-1.5">
            Pènalte 1v1 · 5 tir chak · Sudden Death
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
            Pènalte 1v1
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#a1a1aa] max-w-xl leading-relaxed">
            Tire <strong className="text-white">5 pènalte</strong>, apre sa vin{' '}
            <strong className="text-lime-400">gadyen</strong> pou blòke 5 tir Bot la.
            Si egalite = <strong className="text-white">Sudden Death</strong>.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartFreeMatch}
              className="flex h-11 items-center gap-2 rounded-xl bg-lime-500 hover:bg-lime-400 px-5 text-sm font-bold text-[#0b0b0d] transition active:scale-[0.98] whitespace-nowrap"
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

        {/* Desktop-only clean vertical pitch preview */}
        <div
          aria-hidden="true"
          className="hidden lg:block w-[270px] rounded-2xl border border-lime-500/30 overflow-hidden bg-[#141418] shadow-2xl shadow-black/50"
        >
          <div className="relative h-[168px] bg-gradient-to-b from-[#070e1c] via-[#102542] to-[#14532d] overflow-hidden">
            {/* Goal frame */}
            <div className="absolute left-1/2 -translate-x-1/2 top-8 w-[178px] h-[72px] border-t-4 border-x-4 border-white/95 bg-slate-950/35">
              <div
                className="w-full h-full opacity-35"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
                  backgroundSize: '14px 14px',
                }}
              />
              {/* Keeper silhouette */}
              <div className="absolute left-1/2 -translate-x-1/2 bottom-1 flex flex-col items-center">
                <div className="h-3.5 w-3.5 rounded-full bg-amber-700 border border-black" />
                <div className="h-6 w-5 rounded bg-lime-400 border border-black" />
              </div>
              {/* Top corner reticle */}
              <div className="absolute right-3 top-2.5 h-6 w-6 rounded-full border-2 border-lime-400 bg-lime-400/25 flex items-center justify-center">
                <div className="h-1.5 w-1.5 rounded-full bg-lime-200" />
              </div>
            </div>
            {/* Turf stripe + spot + ball */}
            <div className="absolute inset-x-0 bottom-0 h-[64px] bg-gradient-to-b from-[#166534] to-[#14532d] border-t-2 border-white/70">
              <div className="mx-auto mt-8 h-6 w-6 rounded-full bg-gradient-to-br from-white via-slate-200 to-slate-400 border border-slate-900 shadow-lg" />
            </div>
          </div>
        </div>
      </motion.section>

      {/* Strictly 2 compact modes for Etap 1 */}
      <section className="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* A. Mòd Gratis kont Bot (Mwayen) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-white/[0.08] p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-lime-400 mb-0.5">San risk · Pou distrè</p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Gratis
            </h2>
          </div>

          <button
            type="button"
            onClick={onStartFreeMatch}
            className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-lime-500/45 p-3.5 text-left transition active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-lime-500/35 text-lime-400">
                <Bot className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Jwe kont Bot (Mwayen)
                </h3>
                <p className="text-xs text-[#a1a1aa] truncate">
                  5 tir chak + Sudden Death · Dirèk
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-lime-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
              0 HTG
            </span>
          </button>
        </motion.div>

        {/* B. Mòd Pari kont Bot Lejand (2× brut · 0% frè) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-amber-500/35 p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-amber-400 mb-0.5">
              Miz min. {formatHTG(PENALTY_MIN_BET)} · Gany 2× brut
            </p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Pari (HTG)
            </h2>
          </div>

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
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <span>Bot Lejand (2×)</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase">
                      Lejand
                    </span>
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
                <div className="grid grid-cols-4 gap-1.5">
                  {PENALTY_PRESET_BETS.map((amount) => {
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

                <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                  <input
                    id="penalty-bet-amount"
                    aria-label="Miz HTG"
                    type="number"
                    min={PENALTY_MIN_BET}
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

                {isSignedIn && betBelowMin && (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Miz minimòm lan se {formatHTG(PENALTY_MIN_BET)}.</span>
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
        </motion.div>
      </section>

      {/* Unboxed Penalty Stats Strip */}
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
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-lime-400">
                {wins}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#a1a1aa] flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                <span>Total gòl</span>
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-amber-400">
                {goalsScored}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-lime-400 hover:text-lime-300 underline underline-offset-4 transition self-start sm:self-auto"
          >
            <History className="h-4 w-4" />
            <span>Wè tout istwa pati yo</span>
          </button>
        </div>
      </section>
    </main>
  );
}
