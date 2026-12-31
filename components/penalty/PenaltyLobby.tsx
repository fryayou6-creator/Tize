'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  Crown,
  Database,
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
  PENALTY_MIN_BET,
  PENALTY_PRESET_BETS,
  PenaltyMatchHistoryItem,
  PenaltyRoom,
} from '@/lib/penalty';
import { formatHTG } from '@/lib/types';

interface PenaltyLobbyProps {
  balance: number;
  isSignedIn: boolean;
  isStartingBet: boolean;
  betError: string;
  penaltyHistory: PenaltyMatchHistoryItem[];
  publicChallengesCount: number;
  activeOnlineRoom: PenaltyRoom | null;
  needsSqlSetup: boolean;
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

export default function PenaltyLobby({
  balance,
  isSignedIn,
  isStartingBet,
  betError,
  penaltyHistory,
  publicChallengesCount,
  activeOnlineRoom,
  needsSqlSetup,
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
      {/* Compact Electric Cyan / Night Stadium Hero */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-center pb-6 sm:pb-8 border-b border-cyan-400/20"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-cyan-400 tracking-wide mb-1.5">
            Pènalte 1v1 · 5 tir chak · Sudden Death
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
            Pènalte 1v1
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-300/80 max-w-xl leading-relaxed">
            Chwazi <strong className="text-white">1 nan 6 zòn</strong> anba yo pou tire
            touswit. Apre 5 tir, ou vin <strong className="text-cyan-300">gadyen</strong>.
            Si egalite = <strong className="text-white">Sudden Death</strong>.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartFreeMatch}
              className="flex h-11 items-center gap-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 px-5 text-sm font-black text-[#04111d] shadow-lg shadow-cyan-500/20 transition active:scale-[0.98] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Jwe kont Bot</span>
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="flex h-11 items-center rounded-xl bg-[#07111d] hover:bg-[#0d1e33] border border-cyan-400/25 px-4 text-sm font-semibold text-sky-100 hover:text-white transition whitespace-nowrap"
            >
              Règ Jwèt la
            </button>
          </div>
        </div>

        {/* Desktop-only Night Stadium Goal Preview (Electric Blue Sky + Natural Green Turf) */}
        <div
          aria-hidden="true"
          className="hidden lg:block w-[278px] rounded-2xl border border-cyan-400/40 overflow-hidden bg-[#040b16] shadow-2xl shadow-cyan-950/60"
        >
          <div className="relative h-[172px] bg-gradient-to-b from-[#020611] via-[#07203e] to-[#0c3156] overflow-hidden">
            <div className="absolute left-5 top-3 h-2 w-7 rounded-sm bg-cyan-50/95 shadow-[0_0_26px_9px_rgba(56,189,248,0.42)]" />
            <div className="absolute right-5 top-3 h-2 w-7 rounded-sm bg-cyan-50/95 shadow-[0_0_26px_9px_rgba(56,189,248,0.42)]" />
            <div className="absolute left-1/2 -translate-x-1/2 top-9 w-[184px] h-[74px] border-t-[4px] border-x-[4px] border-slate-100 bg-slate-950/45 shadow-[inset_0_10px_18px_rgba(0,0,0,0.52)]">
              <div
                className="w-full h-full opacity-35"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(226,232,240,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,232,240,0.45) 1px, transparent 1px)',
                  backgroundSize: '14px 14px',
                }}
              />
              <div className="absolute left-1/2 -translate-x-1/2 bottom-1 flex flex-col items-center">
                <div className="h-3.5 w-3.5 rounded-full bg-[#946242] border border-black" />
                <div className="h-6 w-5 rounded bg-cyan-500 border border-slate-950" />
              </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 h-[62px] bg-gradient-to-b from-[#15773c] to-[#0f5a2d] border-t-2 border-white/80">
              <div className="mx-auto mt-7 h-6 w-6 rounded-full bg-gradient-to-br from-white via-slate-200 to-slate-400 border border-slate-900 shadow-lg" />
            </div>
          </div>
        </div>
      </motion.section>

      {/* SQL Setup Banner if penalty_rooms is not yet installed in Supabase */}
      {needsSqlSetup && (
        <div className="mt-5 rounded-2xl bg-[#07111d] border border-cyan-400/50 p-3.5 sm:p-4 flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
            <Database className="h-4 w-4" />
          </div>
          <div className="min-w-0 text-xs sm:text-sm text-sky-100 leading-relaxed">
            <p className="font-bold text-cyan-300">
              Multijwè Pènalte la poko enstale sou Supabase
            </p>
            <p className="text-slate-300/85 mt-0.5">
              Egzekite fichye{' '}
              <code className="font-mono text-cyan-200 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                supabase/penalty_multiplayer.sql
              </code>{' '}
              nan SQL Editor Supabase ou a pou aktive Pati Prive ak Defi Piblik yo.
            </p>
          </div>
        </div>
      )}

      {/* Active Online Penalty Room Resume Banner */}
      {activeOnlineRoom && (
        <div className="mt-5 rounded-2xl bg-[#07111d] border border-cyan-400/55 p-3.5 sm:p-4 flex items-center justify-between gap-3 shadow-lg shadow-cyan-950/50">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-cyan-400">
              {activeOnlineRoom.status === 'playing'
                ? 'Match Pènalte an kous'
                : activeOnlineRoom.status === 'ready'
                ? 'Advèsè antre · Ap tann konfimasyon'
                : activeOnlineRoom.is_public
                ? 'Defi piblik Pènalte ou an atant'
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
            className="h-9 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-xs font-black transition whitespace-nowrap shrink-0"
          >
            {activeOnlineRoom.status === 'playing' ? 'Reprann Pati a' : 'Wè / Anile'}
          </button>
        </div>
      )}

      {/* Two Compact Mode Columns matching Gomoku / Domino / Basket */}
      <section className="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* A. Mòd Gratis */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#07111d] border border-cyan-400/20 p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-cyan-400 mb-0.5">
              San risk · Pou distrè
            </p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Gratis
            </h2>
          </div>

          <div className="flex flex-col gap-3">
            {/* 1. Direct Bot Match (Medium) */}
            <button
              type="button"
              onClick={onStartFreeMatch}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#040b14] hover:bg-[#0c1c30] border border-cyan-400/20 hover:border-cyan-400/55 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Jwe kont Bot (Mwayen)
                  </h3>
                  <p className="text-xs text-slate-300/70 truncate">
                    5 tir chak + Sudden Death · Tir dirèk
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-cyan-300 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                0 HTG
              </span>
            </button>

            {/* 2. Pati Prive Gratis (0 HTG) */}
            <button
              type="button"
              onClick={onOpenPrivateFree}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#040b14] hover:bg-[#0c1c30] border border-cyan-400/20 hover:border-cyan-400/55 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Pati Prive Gratis
                  </h3>
                  <p className="text-xs text-slate-300/70 truncate">
                    Kreye chanm ak kòd oswa antre ak kòd
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-cyan-300 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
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
          className="flex flex-col rounded-2xl bg-[#07111d] border border-cyan-400/40 p-4 sm:p-5"
        >
          <div className="mb-3.5">
            <p className="text-xs font-medium text-cyan-300 mb-0.5">
              Miz min. {formatHTG(PENALTY_MIN_BET)} · PvP 90% · Lejand 2×
            </p>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Mòd Pari (HTG)
            </h2>
          </div>

          <div className="flex flex-col gap-3">
            {/* 3. Pati Prive ak Pari (HTG) */}
            <button
              type="button"
              onClick={onOpenPrivateBet}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#040b14] hover:bg-[#0c1c30] border border-cyan-400/20 hover:border-cyan-400/55 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Pati Prive ak Pari
                  </h3>
                  <p className="text-xs text-slate-300/70 truncate">
                    Kreye oswa antre ak kòd · Miz HTG
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-cyan-300 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Kòd
              </span>
            </button>

            {/* 4. Defi Piblik (HTG) */}
            <button
              type="button"
              onClick={onOpenPublicChallenges}
              className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#040b14] hover:bg-[#0c1c30] border border-cyan-400/20 hover:border-cyan-400/55 p-3.5 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5">
                    <span>Defi Piblik</span>
                    {publicChallengesCount > 0 && (
                      <span className="font-mono text-xs font-black text-cyan-300">
                        ({publicChallengesCount})
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-300/70 truncate">
                    {publicChallengesCount > 0
                      ? `${publicChallengesCount} defi aktif an atant`
                      : 'Kreye oswa aksepte defi anliy'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-cyan-300 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Defye
              </span>
            </button>

            {/* 5. Compact Accordion: Pari kont Bot Lejand (2× brut · 0% frè) */}
            <div className="rounded-xl bg-[#040b14] border border-cyan-400/35 overflow-hidden">
              <button
                type="button"
                aria-expanded={isAccordionExpanded}
                onClick={() => setBetOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-3 p-3.5 text-left hover:bg-[#0b1b2e] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-cyan-300">
                    <Crown className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                      <span>Bot Lejand (2×)</span>
                      <span className="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300 text-[10px] font-black uppercase">
                        Lejand
                      </span>
                    </h3>
                    <p className="text-xs text-slate-300/70 truncate">
                      2× brut · 0% frè · Abandòn = pèdi
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-cyan-300 shrink-0 transition-transform duration-200 ${
                    isAccordionExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAccordionExpanded && (
                <div className="px-3.5 pb-3.5 pt-2.5 border-t border-cyan-400/15 space-y-2.5">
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
                              ? 'bg-cyan-400 text-[#04111d] border-cyan-200'
                              : 'bg-[#07111d] text-sky-50 border-cyan-400/20 hover:border-cyan-400/55'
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
                      className="w-full h-10 rounded-lg bg-[#07111d] border border-cyan-400/25 focus:border-cyan-300 focus:outline-none px-3 font-mono tabular-nums text-sm font-bold text-white"
                      placeholder="250"
                    />
                    <div className="h-10 px-3 rounded-lg bg-[#07111d] border border-cyan-400/35 flex items-center gap-1.5 whitespace-nowrap">
                      <span className="text-[11px] text-sky-200/75">Gany:</span>
                      <span className="font-mono tabular-nums text-xs font-black text-cyan-300">
                        {parsedBet > 0 ? formatHTG(parsedBet * 2) : '0 HTG'}
                      </span>
                    </div>
                  </div>

                  {isSignedIn && betBelowMin && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-sky-200">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>Miz minimòm lan se {formatHTG(PENALTY_MIN_BET)}.</span>
                    </p>
                  )}

                  {insufficientBalance && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-sky-100">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>Balans ensifizan ({formatHTG(balance)}).</span>
                    </p>
                  )}

                  {betError && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 rounded-lg bg-sky-950/70 border border-cyan-400/40 px-2.5 py-1.5 text-[11px] leading-snug text-sky-100"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-cyan-400" />
                      <span>{betError}</span>
                    </p>
                  )}

                  <div className="space-y-2 pt-0.5">
                    {!isSignedIn ? (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="w-full h-10 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-sm font-black transition inline-flex items-center justify-center gap-1.5"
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
                            ? 'bg-cyan-400 hover:bg-cyan-300 text-[#04111d]'
                            : 'bg-white/10 text-slate-500 cursor-not-allowed'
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
                          className="h-9 rounded-lg border border-cyan-400/35 bg-[#07111d] hover:bg-cyan-500/15 text-cyan-300 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          <span>Rechaje</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenWallet('withdraw')}
                          className="h-9 rounded-lg border border-cyan-400/20 bg-[#07111d] hover:bg-cyan-500/10 text-sky-100/80 text-xs font-semibold transition"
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

      {/* Unboxed Penalty Stats Strip */}
      <section className="mt-7 pt-5 border-t border-cyan-400/15">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="grid grid-cols-3 gap-6 sm:gap-10">
            <div>
              <p className="text-xs text-slate-300/70">Pati jwe</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-white">
                {gamesPlayed}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300/70">Viktwa</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-cyan-400">
                {wins}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300/70 flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-cyan-400" />
                <span>Total gòl</span>
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-sky-200">
                {goalsScored}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-400 hover:text-cyan-300 underline underline-offset-4 transition self-start sm:self-auto"
          >
            <History className="h-4 w-4" />
            <span>Wè tout istwa pati yo</span>
          </button>
        </div>
      </section>
    </main>
  );
}
