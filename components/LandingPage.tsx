'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import { CircleDot, Grid3x3, Layers, Target } from 'lucide-react';
import tizeLogo from '@/public/images/tize-logo.jpg';
import tizeArenaHero from '@/public/images/tize-arena-hero.jpg';

interface LandingPageProps {
  onSignUp: () => void;
  onLogin: () => void;
}

const GAMES = [
  {
    name: 'Gomoku',
    meta: '5 pwen an liy · 50×50',
    icon: Grid3x3,
  },
  {
    name: 'Domino',
    meta: '1v1 · Bot ak anliy',
    icon: Layers,
  },
  {
    name: 'Basket',
    meta: '90s · Shootout anliy',
    icon: CircleDot,
  },
  {
    name: 'Pènalte',
    meta: '5 tir · Sudden death',
    icon: Target,
  },
] as const;

export default function LandingPage({ onSignUp, onLogin }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="min-h-dvh flex flex-col bg-[#0b0b0d] text-white">
      {/* Slim Top Header */}
      <header className="sticky top-0 z-30 w-full h-14 border-b border-white/[0.08] bg-[#0b0b0d]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center shrink-0">
            <Image
              src={tizeLogo}
              alt="Tizè"
              priority
              referrerPolicy="no-referrer"
              className="h-7 sm:h-8 w-auto max-w-[96px] sm:max-w-[116px] object-contain mix-blend-lighten select-none"
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onLogin}
              className="h-10 px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold text-white/90 hover:text-white hover:bg-white/[0.06] transition whitespace-nowrap shrink-0"
            >
              Konekte
            </button>
            <button
              type="button"
              onClick={onSignUp}
              className="h-10 px-3.5 sm:px-5 rounded-lg bg-[#e50914] hover:bg-[#cc0812] text-xs sm:text-sm font-bold text-white transition active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              Kreye kont
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="flex-1 flex flex-col justify-center">
        <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-10 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy & CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <div className="mb-6 sm:mb-7">
                <Image
                  src={tizeLogo}
                  alt="Tizè"
                  priority
                  referrerPolicy="no-referrer"
                  className="h-10 sm:h-12 w-auto object-contain object-left mix-blend-lighten select-none"
                />
              </div>

              <h1 className="font-display text-[clamp(2rem,4.5vw,3.4rem)] font-extrabold leading-[1.08] tracking-tight text-white [text-wrap:balance] max-w-xl">
                Arèn 1v1 anliy
              </h1>

              <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#b4b4bc] max-w-md">
                Antre nan arèn nan. Defye zanmi oswa jwè anliy sou{' '}
                <span className="text-white font-semibold">Gomoku</span>,{' '}
                <span className="text-white font-semibold">Domino</span>,{' '}
                <span className="text-white font-semibold">Basket</span> ak{' '}
                <span className="text-white font-semibold">Pènalte</span>, Que le
                meilleur gagne
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-md">
                <button
                  type="button"
                  onClick={onSignUp}
                  className="h-12 px-7 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-sm font-bold text-white transition active:scale-[0.98] whitespace-nowrap"
                >
                  Kreye kont
                </button>
                <button
                  type="button"
                  onClick={onLogin}
                  className="h-12 px-7 rounded-xl bg-[#141418] hover:bg-[#1d1d24] border border-white/15 text-sm font-semibold text-white transition active:scale-[0.98] whitespace-nowrap"
                >
                  Konekte
                </button>
              </div>
            </motion.div>

            {/* Right Editorial Hero Visual */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111115] aspect-[4/3] lg:aspect-auto lg:min-h-[380px]"
            >
              {!heroImgFailed ? (
                <>
                  <Image
                    src={tizeArenaHero}
                    alt="Piyès Domino, pyè Gomoku, ak panyen Basket nan tèm nwa ak wouj"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0b0d]/70 via-transparent to-[#0b0b0d]/20"
                  />
                </>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#141418] via-[#0b0b0d] to-[#220609]">
                  <Image
                    src={tizeLogo}
                    alt="Tizè"
                    referrerPolicy="no-referrer"
                    className="h-12 w-auto object-contain mix-blend-lighten opacity-90"
                  />
                </div>
              )}
            </motion.div>
          </div>

          {/* 4-Game Strip */}
          <div className="mt-12 sm:mt-16 pt-8 border-t border-white/[0.08] grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            {GAMES.map(({ name, meta, icon: Icon }) => (
              <div key={name} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-[#e50914] shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-white">
                    {name}
                  </h2>
                </div>
                <p className="text-xs sm:text-[13px] text-[#a1a1aa] tabular-nums">
                  {meta}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.08] bg-[#0b0b0d]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 flex items-center justify-between gap-4 text-xs text-[#8a8a94]">
          <span className="font-display font-bold text-white/90">
            Tizè<span className="text-[#e50914]">.</span>
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onLogin}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              Konekte
            </button>
            <button
              type="button"
              onClick={onSignUp}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              Kreye kont
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
