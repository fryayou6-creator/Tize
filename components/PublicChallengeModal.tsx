'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Loader2, Radio, Timer, X } from 'lucide-react';
import { computeBetBreakdown } from '@/lib/gomoku-core';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import { formatHTG, MIN_BET, SupabaseRoom, UserProfile } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface PublicChallengeModalProps {
  profile: UserProfile | null;
  balance: number;
  activeRoom: SupabaseRoom | null;
  busy: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onCreatePublicChallenge: (stake: number) => Promise<{ error?: string }>;
  onCancelPublicChallenge: () => Promise<void>;
  onExpirePublicChallenge: () => Promise<void>;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function PublicChallengeModal({
  profile,
  balance,
  activeRoom,
  busy,
  onClose,
  onOpenAuth,
  onCreatePublicChallenge,
  onCancelPublicChallenge,
  onExpirePublicChallenge,
}: PublicChallengeModalProps) {
  const [stakeText, setStakeText] = useState(
    String(Math.min(MIN_BET, Math.max(MIN_BET, balance)))
  );
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(300);
  const expiredTriggeredForRef = useRef<string | null>(null);

  const parsedStake = Math.floor(Number(stakeText));
  const breakdown = computeBetBreakdown(
    Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0,
    true
  );

  // Live 5:00 countdown strictly driven by activeRoom.expires_at
  const activeRoomId = activeRoom?.id ?? null;
  const activeExpiresAt = activeRoom?.expires_at ?? null;
  const activeStatus = activeRoom?.status ?? null;

  useEffect(() => {
    if (!activeRoomId || activeStatus !== 'waiting') return;

    const targetMs = activeExpiresAt
      ? new Date(activeExpiresAt).getTime()
      : Date.now() + 5 * 60 * 1000;

    const updateTimer = () => {
      const rem = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && expiredTriggeredForRef.current !== activeRoomId) {
        expiredTriggeredForRef.current = activeRoomId;
        void onExpirePublicChallenge();
      }
    };

    const rafId = window.requestAnimationFrame(updateTimer);
    const intervalId = window.setInterval(updateTimer, 1000);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, [activeRoomId, activeExpiresAt, activeStatus, onExpirePublicChallenge]);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    if (!Number.isFinite(parsedStake) || parsedStake < MIN_BET) {
      setError(`Miz minimòm nan se ${formatHTG(MIN_BET)}.`);
      return;
    }
    if (parsedStake > balance) {
      setError(`Ou pa gen ase kòb. Balans ou se ${formatHTG(balance)}.`);
      return;
    }
    setError('');
    const res = await onCreatePublicChallenge(parsedStake);
    if (res.error) setError(res.error);
  };

  const quickStakes = [250, 500, 1000, 2000];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="public-challenge-title"
      onClick={activeRoom ? undefined : onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-[#e50914]/35 p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold text-[#e50914] mb-1 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5" />
              <span>Defi Piblik · Tout Jwè Anliy</span>
            </p>
            <h2
              id="public-challenge-title"
              className="font-display text-xl font-bold text-white"
            >
              {activeRoom ? 'Defi Piblik An Atant' : 'Jwenn yon Jwè pou Defye'}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={activeRoom ? () => void onCancelPublicChallenge() : onClose}
            aria-label={activeRoom ? 'Anile epi fèmen' : 'Fèmen'}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 disabled:opacity-50 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 p-4 text-sm text-amber-100 leading-relaxed">
              <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <span>{SUPABASE_MISSING_CONFIG_MSG}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 rounded-xl bg-white text-[#0b0b0d] text-sm font-bold"
            >
              Fèmen
            </button>
          </div>
        ) : !profile ? (
          <div className="space-y-4">
            <p className="text-sm text-[#a1a1aa] leading-relaxed">
              Konekte ak kont Tizè ou a pou voye yon defi piblik bay tout lòt jwè ki anliy yo.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full h-12 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition"
            >
              Konekte oswa Kreye Kont
            </button>
          </div>
        ) : activeRoom ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#0b0b0d] border border-[#e50914]/30 p-5 text-center space-y-3">
              <div className="flex justify-center">
                <PlayerAvatar
                  username={profile.username}
                  avatarUrl={profile.avatar_url}
                  size="lg"
                  ringClassName="border-[#e50914]/70 ring-2 ring-[#e50914]/25"
                />
              </div>
              <div className="inline-flex items-center gap-2 rounded-lg bg-[#141418] border border-white/10 px-3.5 py-1.5">
                <Timer
                  className={`h-4 w-4 ${
                    secondsLeft <= 30 ? 'text-[#e50914]' : 'text-amber-400'
                  }`}
                />
                <span
                  className={`font-mono text-2xl font-extrabold tabular-nums ${
                    secondsLeft <= 30 ? 'text-[#e50914]' : 'text-white'
                  }`}
                >
                  {formatCountdown(secondsLeft)}
                </span>
              </div>
              <p className="text-sm font-semibold text-white">
                Defi w la voye bay tout lòt jwè Tizè ki anliy yo!
              </p>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Kou yon advèsè aksepte, w ap wè non ak foto profil li pou konfime. Si pèsonn pa antre nan 5 minit, miz ou ap ranbouse otomatikman.
              </p>
            </div>

            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Miz ou</span>
                <span className="font-mono tabular-nums text-white font-semibold">
                  {formatHTG(activeRoom.stake)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Pòt total</span>
                <span className="font-mono tabular-nums text-white">
                  {formatHTG(activeRoom.pot)}
                </span>
              </div>
              <div className="pt-2 border-t border-white/[0.08] flex justify-between font-bold">
                <span className="text-white">Ganyan an pran (90%)</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {formatHTG(activeRoom.winner_payout)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-[#a1a1aa]">
              <Loader2 className="h-4 w-4 animate-spin text-[#e50914]" />
              <span>Ap tann yon jwè aksepte defi a...</span>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void onCancelPublicChallenge()}
              className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-sm font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Anile defi piblik la (ranbouse miz)</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleLaunch} className="space-y-4">
            <p className="text-sm text-[#a1a1aa] leading-relaxed">
              Chwazi miz la pou lanse yon defi ouvè pou 5 minit. Tout lòt itilizatè Tizè ki anliy ap resevwa yon notifikasyon.
            </p>

            <div className="flex justify-between text-xs text-[#a1a1aa]">
              <span>Balans ou</span>
              <span className="font-mono font-bold text-white">{formatHTG(balance)}</span>
            </div>

            <div>
              <label
                htmlFor="public-challenge-stake"
                className="block text-sm font-medium text-white mb-1.5"
              >
                Kantite miz (HTG)
              </label>
              <input
                id="public-challenge-stake"
                type="number"
                min={MIN_BET}
                step={50}
                required
                value={stakeText}
                onChange={(e) => {
                  setStakeText(e.target.value);
                  setError('');
                }}
                className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-base font-mono text-white focus:border-[#e50914] outline-none"
              />
              <div className="mt-2 grid grid-cols-4 gap-2">
                {quickStakes.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setStakeText(String(val));
                      setError('');
                    }}
                    className={`h-9 rounded-lg text-xs font-mono font-semibold border transition ${
                      parsedStake === val
                        ? 'bg-[#e50914]/20 border-[#e50914] text-white'
                        : 'bg-[#0b0b0d] border-white/10 text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-3.5 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Pòt total (2× miz)</span>
                <span className="font-mono text-white">{formatHTG(breakdown.pot)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Frè Tizè (10%)</span>
                <span className="font-mono text-[#a1a1aa]">−{formatHTG(breakdown.fee)}</span>
              </div>
              <div className="pt-1.5 border-t border-white/[0.08] flex justify-between font-bold">
                <span className="text-white">Ganyan an pran (90%)</span>
                <span className="font-mono text-emerald-400">
                  {formatHTG(breakdown.winnerPayout)}
                </span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-xs text-white">
                <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition active:scale-[0.98]"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Radio className="h-4 w-4" />
              )}
              <span>Lanse Defi Piblik (5:00)</span>
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
