'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Check, Loader2, Radio, Timer, X } from 'lucide-react';
import { formatHTG, PlayerBadgeInfo, SupabaseRoom } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface PublicChallengePopupProps {
  challenge: SupabaseRoom;
  hostProfile?: PlayerBadgeInfo | null;
  accepting: boolean;
  error?: string;
  serverTimeOffsetMs?: number;
  hasServerTime?: boolean;
  onAccept: (challenge: SupabaseRoom) => void;
  onDecline: (roomId: string) => void;
  onExpired: (roomId: string) => void;
}

function formatShortTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

const CHALLENGE_DURATION_MS = 5 * 60 * 1000;

function getDeadlineMs(
  expiresAt: string | null | undefined,
  createdAt: string | null | undefined,
  fallbackStartMs: number
): number {
  if (expiresAt) {
    const parsed = new Date(expiresAt).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  if (createdAt) {
    const parsed = new Date(createdAt).getTime();
    if (Number.isFinite(parsed)) return parsed + CHALLENGE_DURATION_MS;
  }
  return fallbackStartMs + CHALLENGE_DURATION_MS;
}

export default function PublicChallengePopup({
  challenge,
  hostProfile,
  accepting,
  error,
  serverTimeOffsetMs = 0,
  hasServerTime = false,
  onAccept,
  onDecline,
  onExpired,
}: PublicChallengePopupProps) {
  const [mountedAtMs] = useState<number>(() => Date.now());
  const safeOffsetMs = Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0;
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    const serverNow = Date.now() + safeOffsetMs;
    const deadlineMs = getDeadlineMs(challenge.expires_at, challenge.created_at, serverNow);
    return Math.max(0, Math.ceil((deadlineMs - serverNow) / 1000));
  });

  useEffect(() => {
    const deadlineMs = getDeadlineMs(
      challenge.expires_at,
      challenge.created_at,
      mountedAtMs + safeOffsetMs
    );

    const tick = () => {
      const serverNow = Date.now() + safeOffsetMs;
      const rem = Math.max(0, Math.ceil((deadlineMs - serverNow) / 1000));
      setSecondsLeft(rem);
      // Only hide/expire when authoritative server time says the 5-minute window ended
      if (hasServerTime && rem === 0) {
        onExpired(challenge.id);
      }
    };

    const rafId = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(id);
    };
  }, [
    challenge.expires_at,
    challenge.created_at,
    challenge.id,
    mountedAtMs,
    safeOffsetMs,
    hasServerTime,
    onExpired,
  ]);

  const creatorName = hostProfile?.username || challenge.host_username || 'Jwè Tizè';

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.96 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      role="alertdialog"
      aria-labelledby="public-popup-title"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[55] sm:w-[360px] rounded-2xl bg-[#141418] border border-[#e50914]/60 p-4 shadow-2xl shadow-black/80"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#e50914]">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          <span>Defi Piblik An Dirèk</span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-[#0b0b0d] border border-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
          <Timer className="h-3 w-3 text-amber-400" />
          <span>{formatShortTimer(secondsLeft)}</span>
        </span>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <PlayerAvatar
          username={creatorName}
          avatarUrl={hostProfile?.avatar_url}
          size="lg"
          ringClassName="border-[#e50914]/70"
        />
        <div className="min-w-0 flex-1">
          <p id="public-popup-title" className="text-sm font-bold text-white truncate">
            {creatorName}
          </p>
          <p className="text-xs text-[#a1a1aa]">
            Miz:{' '}
            <span className="font-mono font-bold text-emerald-400">
              {formatHTG(challenge.stake)}
            </span>
          </p>
          <p className="mt-1 text-xs font-semibold text-white">
            Eske ou vle antre?
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-lg bg-[#e50914]/15 border border-[#e50914]/40 p-2.5 text-xs text-white">
          <AlertCircle className="h-3.5 w-3.5 text-[#e50914] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={accepting}
          onClick={() => onAccept(challenge)}
          className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition"
        >
          {accepting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          <span>Wi</span>
        </button>
        <button
          type="button"
          disabled={accepting}
          onClick={() => onDecline(challenge.id)}
          className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-white text-sm font-semibold disabled:opacity-50 transition"
        >
          <X className="h-4 w-4" />
          <span>Non</span>
        </button>
      </div>
    </motion.div>
  );
}
