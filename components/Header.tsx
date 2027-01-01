'use client';

import React from 'react';
import Image from 'next/image';
import { BookOpen, History, Shield, User, Wallet } from 'lucide-react';
import { formatHTG, UserProfile } from '@/lib/types';
import tizeLogo from '@/public/images/tize-logo.jpg';
import PlayerAvatar from './PlayerAvatar';

interface HeaderProps {
  balance: number;
  pendingCount: number;
  profile: UserProfile | null;
  onLogoClick: () => void;
  onOpenWallet: () => void;
  onOpenRules: () => void;
  onOpenHistory: () => void;
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
}

export default function Header({
  balance,
  pendingCount,
  profile,
  onLogoClick,
  onOpenWallet,
  onOpenRules,
  onOpenHistory,
  onOpenAuth,
  onOpenAdmin,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 w-full h-14 border-b border-white/[0.08] bg-[#0b0b0d]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6">
        {/* Zone 1: Official Brand Logo */}
        <button
          type="button"
          onClick={onLogoClick}
          aria-label="Tizè — Paj prensipal"
          className="flex h-10 items-center shrink-0 focus-visible:outline-[#e50914]"
        >
          <Image
            src={tizeLogo}
            alt="Tizè"
            priority
            referrerPolicy="no-referrer"
            className="h-7 sm:h-8 w-auto max-w-[96px] sm:max-w-[116px] object-contain mix-blend-lighten select-none"
          />
        </button>

        {/* Zone 2: Clean single-line utility links */}
        <nav className="flex items-center gap-1 sm:gap-5 text-sm font-medium text-[#a1a1aa]">
          <button
            type="button"
            onClick={onOpenRules}
            title="Règ Jwèt la"
            className="flex h-10 items-center gap-1.5 px-2 sm:px-1 rounded-lg hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Règ Jwèt la</span>
          </button>
          <button
            type="button"
            onClick={onOpenHistory}
            title="Istwa"
            className="flex h-10 items-center gap-1.5 px-2 sm:px-1 rounded-lg hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <History className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Istwa</span>
          </button>
          {profile?.is_admin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              title="Panèl Admin"
              className="flex h-10 items-center gap-1.5 px-2 sm:px-1 rounded-lg text-[#e50914] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Shield className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Account + Wallet HTG */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAuth}
            title={profile ? `${profile.username} · Pwofil` : 'Konekte'}
            className="flex h-10 items-center gap-1.5 sm:gap-2 rounded-lg bg-[#141418] hover:bg-[#1d1d24] border border-white/10 px-2 sm:px-2.5 text-xs sm:text-sm font-medium text-white transition whitespace-nowrap shrink-0"
          >
            {profile ? (
              <PlayerAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="xs"
                ringClassName="border-white/20"
              />
            ) : (
              <User className="h-4 w-4 text-[#a1a1aa] shrink-0" />
            )}
            <span className="hidden md:inline max-w-[110px] truncate">
              {profile ? profile.username : 'Konekte'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenWallet}
            className="flex h-10 items-center gap-1.5 sm:gap-2 rounded-lg bg-[#141418] hover:bg-[#1d1d24] border border-white/10 px-2.5 sm:px-3.5 text-sm font-semibold text-white transition active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <Wallet className="h-4 w-4 text-[#e50914] shrink-0" />
            <span className="font-mono tabular-nums text-xs sm:text-sm">
              {formatHTG(balance)}
            </span>
            {pendingCount > 0 && (
              <span className="sr-only">{pendingCount} demann an atant</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
