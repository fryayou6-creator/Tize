'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronRight,
  Clock,
  Flame,
  History,
  Play,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import {
  BASKET_DIFFICULTIES,
  BasketDifficulty,
  BasketMatchHistoryItem,
} from '@/lib/basket';

interface BasketLobbyProps {
  basketHistory: BasketMatchHistoryItem[];
  onStartBotMatch: (difficulty: BasketDifficulty) => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
}

const DIFFICULTY_ORDER: BasketDifficulty[] = ['easy', 'medium', 'hard'];

export default function BasketLobby({
  basketHistory,
  onStartBotMatch,
  onOpenHistory,
  onOpenRules,
}: BasketLobbyProps) {
  const [selectedDifficulty, setSelectedDifficulty] =
    useState<BasketDifficulty>('medium');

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
                1v1 kont Bot · San Pari HTG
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
                onClick={() => onStartBotMatch(selectedDifficulty)}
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
          </motion.div>

          {/* Compact Portrait Court Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.05 }}
            className="rounded-2xl border border-orange-500/25 bg-[#141418] overflow-hidden shadow-2xl"
          >
            <div className="relative h-52 sm:h-60 bg-gradient-to-b from-[#0ea5e9] via-[#7dd3fc] to-[#fdba74] overflow-hidden">
              {/* Soft daylight sun */}
              <div className="absolute right-10 top-6 h-16 w-16 rounded-full bg-amber-100/80 blur-[1px]" />

              {/* Scoreboard teaser */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-4 rounded-xl bg-[#0f172a]/82 border border-white/15 px-4 py-2 backdrop-blur-sm">
                <div className="text-center">
                  <p className="text-[10px] font-semibold text-orange-400">OU</p>
                  <p className="font-mono tabular-nums text-lg font-black text-white">12</p>
                </div>
                <div className="px-2.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono tabular-nums text-xs font-bold">
                  0:42
                </div>
                <div className="text-center">
                  <p className="text-[10px] font-semibold text-sky-400">BOT</p>
                  <p className="font-mono tabular-nums text-lg font-black text-white">10</p>
                </div>
              </div>

              {/* Left Hoop */}
              <div className="absolute left-3 bottom-14 h-20 w-2 bg-white border border-slate-900 rounded-sm" />
              <div className="absolute left-[20px] bottom-[96px] h-1.5 w-9 bg-blue-500 border border-slate-900 rounded-full" />

              {/* Right Hoop */}
              <div className="absolute right-3 bottom-14 h-20 w-2 bg-white border border-slate-900 rounded-sm" />
              <div className="absolute right-[20px] bottom-[96px] h-1.5 w-9 bg-red-500 border border-slate-900 rounded-full" />

              {/* Dotted shot arc hint */}
              <div className="absolute left-28 top-[98px] h-2 w-2 rounded-full bg-white/85" />
              <div className="absolute left-36 top-[80px] h-2 w-2 rounded-full bg-white/85" />
              <div className="absolute left-44 top-[72px] h-2 w-2 rounded-full bg-white/85" />

              {/* Floating basketball */}
              <div className="absolute right-24 top-[70px] h-7 w-7 rounded-full bg-gradient-to-br from-orange-200 via-orange-500 to-orange-800 border-2 border-stone-950 shadow-lg" />

              {/* Hardwood streetball deck */}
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
              <div className="flex items-center gap-2.5 text-xs text-[#d4d4d8]">
                <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Mòd 100% lokal (pa gen pari HTG ni multijwè anliy poko)</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Difficulty Picker & Match Launch */}
        <section className="mt-10">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold text-white">Chwazi nivo Bot la</h2>
              <p className="text-xs text-[#a1a1aa]">
                3 nivo pou teste vitès, blokaj ak tir 3 pwen ou.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {DIFFICULTY_ORDER.map((diff) => {
              const cfg = BASKET_DIFFICULTIES[diff];
              const active = selectedDifficulty === diff;
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setSelectedDifficulty(diff)}
                  className={`text-left rounded-2xl p-4 sm:p-5 border transition ${
                    active
                      ? 'bg-orange-500/12 border-orange-500/70'
                      : 'bg-[#141418] border-white/[0.08] hover:border-orange-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-base font-bold ${
                        active ? 'text-orange-400' : 'text-white'
                      }`}
                    >
                      {cfg.label}
                    </span>
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        active ? 'bg-orange-500' : 'bg-white/15'
                      }`}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    {cfg.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onStartBotMatch(selectedDifficulty)}
              className="w-full sm:w-auto h-12 px-8 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-black transition inline-flex items-center justify-center gap-2"
            >
              <span>Kòmanse kont Bot ({BASKET_DIFFICULTIES[selectedDifficulty].label})</span>
              <ChevronRight className="h-4 w-4" />
            </button>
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
