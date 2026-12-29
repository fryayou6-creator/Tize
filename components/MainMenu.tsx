'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bot,
  Globe,
  Play,
  Radio,
  Users,
} from 'lucide-react';
import {
  BotDifficulty,
  formatHTG,
  getDifficultyLabel,
  MatchHistoryItem,
  MIN_BET,
} from '@/lib/types';

interface MainMenuProps {
  balance: number;
  history: MatchHistoryItem[];
  onStartLocalFree: () => void;
  onStartBotFree: (difficulty: BotDifficulty) => void;
  onOpenFreePrivateOnline: () => void;
  onOpenBetOnline: () => void;
  onOpenPublicChallenge: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenRules: () => void;
  onOpenHistory: () => void;
}

const FREE_DIFFICULTIES: BotDifficulty[] = ['easy', 'hard', 'extreme'];

function NotebookPreviewVisual() {
  // Pure CSS/HTML miniature 7×7 grid demonstrating 5 red stones aligned diagonally
  const size = 7;
  const stones = new Map<string, 1 | 2>([
    ['1-1', 2],
    ['2-2', 2],
    ['3-3', 2],
    ['4-4', 2],
    ['5-5', 2],
    ['2-4', 1],
    ['3-2', 1],
    ['4-3', 1],
    ['4-2', 1],
    ['2-3', 1],
    ['5-3', 1],
    ['1-3', 1],
  ]);

  return (
    <div
      aria-hidden="true"
      className="relative w-full max-w-[260px] aspect-square rounded-xl bg-[#f6f2e9] p-4 shadow-2xl shadow-black/60 border border-white/10 overflow-hidden select-none"
    >
      {/* Classic red margin line */}
      <div className="absolute top-0 bottom-0 left-6 w-[1.5px] bg-[#e50914]/35" />

      {/* 7x7 mini grid */}
      <div className="relative z-10 grid grid-cols-7 grid-rows-7 w-full h-full border-t border-l border-[#36588c]/35">
        {Array.from({ length: size * size }).map((_, idx) => {
          const r = Math.floor(idx / size);
          const c = idx % size;
          const stone = stones.get(`${r}-${c}`);
          return (
            <div
              key={idx}
              className="relative flex items-center justify-center border-r border-b border-[#36588c]/30"
            >
              {stone === 1 && (
                <span className="h-[68%] w-[68%] rounded-full bg-gradient-to-br from-[#3c3c46] via-[#17171c] to-[#050507] shadow-sm" />
              )}
              {stone === 2 && (
                <span className="h-[68%] w-[68%] rounded-full bg-gradient-to-br from-[#ff5c63] via-[#e50914] to-[#99050c] shadow-sm ring-2 ring-[#fbbf24]/80" />
              )}
            </div>
          );
        })}
      </div>

      {/* Diagonal winning strike line across (1,1) to (5,5) */}
      <div
        className="pointer-events-none absolute z-20 left-1/2 top-1/2 h-[4px] w-[72%] -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-full bg-[#fbbf24] shadow-[0_0_12px_rgba(229,9,20,0.85)]"
      />
    </div>
  );
}

export default function MainMenu({
  balance,
  history,
  onStartLocalFree,
  onStartBotFree,
  onOpenFreePrivateOnline,
  onOpenBetOnline,
  onOpenPublicChallenge,
  onOpenWallet,
  onOpenRules,
  onOpenHistory,
}: MainMenuProps) {
  const [selectedDifficulty, setSelectedDifficulty] = useState<BotDifficulty>('hard');

  const totalMatches = history.length;
  const totalWins = history.filter(
    (m) => m.winner !== 'draw' && (m.playerColor ? m.winner === m.playerColor : false)
  ).length;
  const netProfit = history.reduce((sum, m) => sum + m.netChange, 0);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-10 pb-14">
      {/* Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-[1fr_auto] items-center gap-8 pb-8 sm:pb-10 border-b border-white/[0.08]"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#e50914] tracking-wide mb-2.5">
            Gomoku 50×50 · Kreyòl Ayisyen
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white [text-wrap:balance] leading-[1.08]">
            Alinye 5 pwen an liy anvan advèsè ou a.
          </h1>
          <p className="mt-4 text-base text-[#a1a1aa] leading-relaxed max-w-[58ch]">
            Jwe Tizè sou yon gwo griy kaye 50×50 ki rapid sou telefòn ak òdinatè.
            Pratike gratis kont zanmi oswa bot, osinon mize HTG nan mòd pari a.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartLocalFree}
              className="flex h-12 items-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] px-6 text-sm font-bold text-white transition active:scale-[0.98] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Jwe Gratis</span>
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="flex h-12 items-center gap-2 rounded-xl bg-[#141418] hover:bg-[#1c1c23] border border-white/10 px-5 text-sm font-semibold text-white transition active:scale-[0.98] whitespace-nowrap"
            >
              <span>Règ Jwèt la</span>
            </button>
          </div>
        </div>

        <div className="hidden lg:flex justify-end pr-2">
          <NotebookPreviewVisual />
        </div>
      </motion.section>

      {/* Two Main Game Mode Columns */}
      <section className="mt-8 sm:mt-10 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* A. Free Mode */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-white/[0.08] p-5 sm:p-6"
        >
          <div className="mb-5">
            <p className="text-xs font-medium text-[#a1a1aa] mb-1">San risk · Pou distrè</p>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Mòd Gratis
            </h2>
          </div>

          <div className="flex flex-col gap-4 flex-1">
            {/* Local 2-Player */}
            <button
              type="button"
              onClick={onStartLocalFree}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-white/20 p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-white/10 text-white">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">2 Jwè Lokal</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Nwa kont Wouj sou menm telefòn oswa òdinatè a.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#e50914] group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Kòmanse
              </span>
            </button>

            {/* Free Private Online Room (Friends by code — 0 HTG) */}
            <button
              type="button"
              onClick={onOpenFreePrivateOnline}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-white/20 p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-white/10 text-white">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Pati Prive Gratis</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Jwe enliy ak zanmi pa kòd (0 HTG, san miz ni balans ki chanje).
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#e50914] group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                0 HTG
              </span>
            </button>

            {/* Vs Bot with 3 Difficulties */}
            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 flex flex-col gap-4 flex-1 justify-between">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#141418] border border-white/10 text-white">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Jwe Kont Bot</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Chwazi nivo difikilte ou epi teste estrateji ou.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div
                  role="tablist"
                  aria-label="Chwazi nivo bot la"
                  className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#141418] p-1 border border-white/[0.06]"
                >
                  {FREE_DIFFICULTIES.map((diff) => {
                    const active = selectedDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedDifficulty(diff)}
                        className={`h-10 rounded-md text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                          active
                            ? 'bg-[#e50914] text-white shadow-sm'
                            : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        {getDifficultyLabel(diff)}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onStartBotFree(selectedDifficulty)}
                  className="w-full h-11 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] font-bold text-sm transition active:scale-[0.99] whitespace-nowrap"
                >
                  Jwe kont Bot ({getDifficultyLabel(selectedDifficulty)})
                </button>
              </div>
            </div>
          </div>
        </motion.div>

        {/* B. Betting Mode */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col rounded-2xl bg-[#141418] border border-[#e50914]/30 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-medium text-[#e50914] mb-1">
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
            {/* Private Online 2-Player Room (Friends by code — is_public: false) */}
            <button
              type="button"
              onClick={onOpenBetOnline}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#0b0b0d] hover:bg-[#191920] border border-white/[0.08] hover:border-[#e50914]/50 p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#e50914]/15 text-[#e50914]">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Pari Enliy · Prive</h3>
                  <p className="mt-0.5 text-sm text-[#a1a1aa] leading-snug">
                    Chanm prive ant zanmi ak kòd. Pa voye notifikasyon bay lòt jwè.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#e50914] group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Kòd
              </span>
            </button>

            {/* NEW: Public Challenge (is_public: true, 5-min expiry, notifies all online users) */}
            <button
              type="button"
              onClick={onOpenPublicChallenge}
              className="group w-full flex items-center justify-between gap-4 rounded-xl bg-[#1a0b0d] hover:bg-[#230e11] border border-[#e50914]/45 hover:border-[#e50914] p-4 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#e50914] text-white shadow-md shadow-[#e50914]/30">
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">Defi Piblik</h3>
                  <p className="mt-0.5 text-sm text-[#d4d4d8] leading-snug">
                    Jwenn yon jwè pou defye an dirèk (5 minit pou yon moun aksepte).
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#e50914] group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                Defye
              </span>
            </button>

            {/* Quick Wallet Actions (MonCash / NatCash) */}
            <div className="mt-auto pt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onOpenWallet('deposit')}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-semibold transition active:scale-[0.99] whitespace-nowrap"
              >
                <ArrowDownToLine className="h-4 w-4" />
                <span>Rechaje</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenWallet('withdraw')}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-[#1d1d24] border border-white/10 text-white text-sm font-semibold transition active:scale-[0.99] whitespace-nowrap"
              >
                <ArrowUpFromLine className="h-4 w-4" />
                <span>Retrè</span>
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Clean unboxed Stats Strip */}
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

        <button
          type="button"
          onClick={onOpenHistory}
          className="text-sm font-medium text-[#a1a1aa] hover:text-white underline underline-offset-4 transition whitespace-nowrap"
        >
          Wè tout istwa pati yo
        </button>
      </section>
    </main>
  );
}
