'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Clock,
  Crown,
  Flame,
  History,
  Loader2,
  Play,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  BASKET_MIN_BET,
  BASKET_PRESET_BETS,
  BasketMatchHistoryItem,
} from '@/lib/basket';
import { formatHTG } from '@/lib/types';

interface BasketLobbyProps {
  balance: number;
  isSignedIn: boolean;
  isStartingBet: boolean;
  betError: string;
  basketHistory: BasketMatchHistoryItem[];
  onStartFreeMatch: () => void;
  onStartBetMatch: (betAmount: number) => void;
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
  onStartFreeMatch,
  onStartBetMatch,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
}: BasketLobbyProps) {
  const [betInput, setBetInput] = useState<string>(String(BASKET_MIN_BET));

  const parsedBet = Math.round(Number(betInput) || 0);
  const betBelowMin = parsedBet < BASKET_MIN_BET;
  const insufficientBalance = isSignedIn && parsedBet > balance;
  const canLaunchBet =
    isSignedIn && !betBelowMin && !insufficientBalance && !isStartingBet;

  const gamesPlayed = basketHistory.length;
  const wins = basketHistory.filter((item) => item.result === 'win').length;
  const bestScore = basketHistory.reduce(
    (max, item) => (item.myScore > max ? item.myScore : max),
    0
  );

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12">
        {/* Hero */}
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-5"
          >
            <div>
              <p className="text-xs font-semibold tracking-wider uppercase text-amber-400">
                1v1 kont Bot · 90 segonn
              </p>
              <h1 className="mt-2 font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08]">
                Basket 1v1
              </h1>
              <p className="mt-3 text-base text-[#a1a1aa] max-w-lg leading-relaxed">
                Fè plis pwen ke Bot la nan <strong className="text-white">90 segonn</strong>.
                Panyen nòmal bay <strong className="text-white">2 pts</strong>, tire lwen bay{' '}
                <strong className="text-amber-400">3 pts</strong>. Si gen egalite, se{' '}
                <strong className="text-white">Sudden Death</strong>!
              </p>
            </div>

            {/* Key match facts inline */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm text-[#d4d4d8]">
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-orange-400" />
                <span>1:30 → 0:00</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <Target className="h-4 w-4 text-amber-400" />
                <span>2 pts / 3 pts</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-400" />
                <span>Sudden Death 30s</span>
              </span>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartFreeMatch}
                className="h-12 px-7 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-black transition inline-flex items-center gap-2 shadow-lg shadow-orange-950/40"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Jwe kont Bot</span>
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="h-12 px-5 rounded-xl border border-amber-500/30 bg-[#141418] hover:bg-amber-500/10 text-amber-300 text-sm font-semibold transition"
              >
                Règ Basket yo
              </button>
            </div>
            <p className="text-xs text-[#a1a1aa]">
              Mòd Gratis la lanse dirèkteman sou nivo <strong className="text-white">Mwayen</strong> (0 HTG).
            </p>
          </motion.div>

          {/* Compact Portrait Court Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.05 }}
            className="rounded-2xl border border-orange-500/25 bg-[#141418] overflow-hidden shadow-2xl"
          >
            <div className="relative h-52 sm:h-60 bg-gradient-to-b from-[#0ea5e9] via-[#7dd3fc] to-[#fdba74] overflow-hidden">
              <div className="absolute right-10 top-6 h-16 w-16 rounded-full bg-amber-100/80 blur-[1px]" />

              <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-4 rounded-xl bg-[#0f172a]/82 border border-white/15 px-4 py-2 backdrop-blur-sm">
                <div className="text-center">
                  <p className="text-[10px] font-semibold text-orange-400">OU</p>
                  <p className="font-mono tabular-nums text-lg font-black text-white">12</p>
                </div>
                <div className="px-2.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono tabular-nums text-xs font-bold">
                  1:12
                </div>
                <div className="text-center">
                  <p className="text-[10px] font-semibold text-amber-400">LEJAND</p>
                  <p className="font-mono tabular-nums text-lg font-black text-white">10</p>
                </div>
              </div>

              <div className="absolute left-3 bottom-14 h-20 w-2 bg-white border border-slate-900 rounded-sm" />
              <div className="absolute left-[20px] bottom-[96px] h-1.5 w-9 bg-blue-500 border border-slate-900 rounded-full" />

              <div className="absolute right-3 bottom-14 h-20 w-2 bg-white border border-slate-900 rounded-sm" />
              <div className="absolute right-[20px] bottom-[96px] h-1.5 w-9 bg-red-500 border border-slate-900 rounded-full" />

              <div className="absolute left-28 top-[98px] h-2 w-2 rounded-full bg-white/85" />
              <div className="absolute left-36 top-[80px] h-2 w-2 rounded-full bg-white/85" />
              <div className="absolute left-44 top-[72px] h-2 w-2 rounded-full bg-white/85" />

              <div className="absolute right-24 top-[70px] h-7 w-7 rounded-full bg-gradient-to-br from-orange-200 via-orange-500 to-orange-800 border-2 border-stone-950 shadow-lg" />

              <div className="absolute inset-x-0 bottom-0 h-12 border-t-2 border-white bg-gradient-to-b from-[#c27a3a] to-[#6f3812]">
                <div className="absolute left-0 inset-y-0 w-16 bg-blue-600/35" />
                <div className="absolute right-0 inset-y-0 w-16 bg-orange-600/40" />
                <div className="mx-auto h-full w-0.5 bg-white/75" />
                <span className="absolute left-20 top-3 font-sans text-[10px] font-black text-amber-200 drop-shadow">
                  3 PTS ←
                </span>
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-3 bg-[#141418] border-t border-white/[0.06]">
              <div className="flex items-center gap-2 text-xs text-[#d4d4d8]">
                <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Defye Bot <strong className="text-amber-300">Lejand</strong> pou ranpòte <strong className="text-emerald-400">2× miz ou</strong> (0% frè)</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Mòd Pari kont Bot "Lejand" (2x brut payout) */}
        <section className="mt-10">
          <div className="rounded-2xl border border-amber-500/35 bg-[#141418] p-5 sm:p-6 space-y-5 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-black tracking-wider uppercase text-amber-400">
                  <Crown className="h-4 w-4" />
                  <span>Advèsè: Bot Lejand</span>
                </div>
                <h2 className="mt-1 text-xl font-bold text-white">
                  Mòd Pari (HTG) · Peman 2×
                </h2>
                <p className="mt-1 text-xs text-[#a1a1aa] max-w-xl">
                  Miz minimòm: <strong className="text-amber-300">{formatHTG(BASKET_MIN_BET)}</strong>.
                  Si ou genyen nan 90 segonn, ou touche egzakteman{' '}
                  <strong className="text-emerald-400">2× miz ou</strong> (0% frè).
                  Si ou kite paj la oswa abandòne, match la pèdi otomatik.
                </p>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-[11px] text-[#a1a1aa]">Balans disponib</p>
                <p className="font-mono tabular-nums text-lg font-black text-white">
                  {isSignedIn ? formatHTG(balance) : 'Pa konekte'}
                </p>
              </div>
            </div>

            {/* Preset stake chips */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BASKET_PRESET_BETS.map((amount) => {
                const selected = parsedBet === amount;
                return (
                  <button
                    key={amount}
                    type="button"
                    disabled={isStartingBet}
                    onClick={() => setBetInput(String(amount))}
                    className={`h-11 rounded-xl font-mono tabular-nums text-sm font-bold border transition ${
                      selected
                        ? 'bg-amber-500 text-[#0b0b0d] border-amber-400'
                        : 'bg-[#0b0b0d] text-white border-white/10 hover:border-amber-500/45'
                    }`}
                  >
                    {formatHTG(amount)}
                  </button>
                );
              })}
            </div>

            {/* Custom stake input + live 2x payout summary */}
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label
                  htmlFor="basket-bet-amount"
                  className="block text-xs font-medium text-[#d4d4d8] mb-1.5"
                >
                  Chwazi miz ou (HTG)
                </label>
                <input
                  id="basket-bet-amount"
                  type="number"
                  min={BASKET_MIN_BET}
                  step={50}
                  disabled={isStartingBet}
                  value={betInput}
                  onChange={(e) => setBetInput(e.target.value)}
                  className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 focus:border-amber-400 focus:outline-none px-4 font-mono tabular-nums text-base font-bold text-white"
                  placeholder="250"
                />
              </div>

              <div className="rounded-xl bg-[#0b0b0d] border border-emerald-500/30 px-4 py-2.5 sm:min-w-[200px]">
                <p className="text-[11px] text-[#a1a1aa]">Si ou genyen (2× brut)</p>
                <p className="font-mono tabular-nums text-lg font-black text-emerald-400">
                  {parsedBet > 0 ? formatHTG(parsedBet * 2) : '0 HTG'}
                </p>
              </div>
            </div>

            {/* Inline anti-bug validation & server errors */}
            {isSignedIn && betBelowMin && (
              <p className="flex items-center gap-2 text-xs font-medium text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Miz minimòm lan se {formatHTG(BASKET_MIN_BET)}.</span>
              </p>
            )}

            {insufficientBalance && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#e50914]/10 border border-[#e50914]/35 px-3.5 py-2.5 text-xs text-[#ff868c]">
                <span className="flex items-center gap-2 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    Balans ou ensifizan ({formatHTG(balance)}). Rechaje kont ou pou jwe miz sa a.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenWallet('deposit')}
                  className="inline-flex items-center gap-1 font-bold text-white underline underline-offset-2"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Rechaje</span>
                </button>
              </div>
            )}

            {betError && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#e50914]/10 border border-[#e50914]/35 px-3.5 py-2.5 text-xs text-[#ff868c]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{betError}</span>
              </p>
            )}

            {/* Launch button */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!isSignedIn ? (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full sm:w-auto h-12 px-7 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-sm font-black transition inline-flex items-center justify-center gap-2"
                >
                  <Crown className="h-4 w-4" />
                  <span>Konekte pou Pari kont Lejand</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canLaunchBet}
                  onClick={() => {
                    if (!canLaunchBet) return;
                    onStartBetMatch(parsedBet);
                  }}
                  className={`w-full sm:w-auto h-12 px-7 rounded-xl text-sm font-black transition inline-flex items-center justify-center gap-2 ${
                    canLaunchBet
                      ? 'bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] shadow-lg shadow-amber-950/40'
                      : 'bg-white/10 text-[#71717a] cursor-not-allowed'
                  }`}
                >
                  {isStartingBet ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>N ap lanse pari a...</span>
                    </>
                  ) : (
                    <>
                      <Crown className="h-4 w-4" />
                      <span>Jwe / Peye {formatHTG(parsedBet)} kont Lejand</span>
                    </>
                  )}
                </button>
              )}

              {isSignedIn && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenWallet('deposit')}
                    className="h-11 px-4 rounded-xl border border-amber-500/30 bg-[#0b0b0d] hover:bg-amber-500/10 text-amber-300 text-xs font-semibold transition"
                  >
                    Rechaje
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenWallet('withdraw')}
                    className="h-11 px-4 rounded-xl border border-white/15 bg-[#0b0b0d] hover:bg-white/[0.06] text-[#d4d4d8] text-xs font-semibold transition"
                  >
                    Retrè
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Unboxed Basket Stats Strip matching Gomoku & Domino */}
        <section className="mt-10 pt-6 border-t border-white/[0.08]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="grid grid-cols-3 gap-6 sm:gap-10">
              <div>
                <p className="text-xs text-[#a1a1aa]">Pati jwe</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-white">
                  {gamesPlayed}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#a1a1aa]">Viktwa kont bot</p>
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
      </div>
    </main>
  );
}
