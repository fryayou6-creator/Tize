'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  List,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Timer,
  X,
} from 'lucide-react';
import { computeBetBreakdown } from '@/lib/gomoku-core';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import {
  formatHTG,
  MIN_BET,
  PlayerBadgeInfo,
  SupabaseRoom,
  UserProfile,
} from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface PublicChallengeModalProps {
  profile: UserProfile | null;
  balance: number;
  myActiveChallenge: SupabaseRoom | null;
  availableChallenges: SupabaseRoom[];
  roomProfiles: Record<string, PlayerBadgeInfo>;
  initialView: 'lobby' | 'waiting';
  busy: boolean;
  acceptingChallengeId: string | null;
  listError: string;
  refreshing?: boolean;
  onCloseKeepActive: () => void;
  onOpenAuth: () => void;
  onCreatePublicChallenge: (stake: number) => Promise<{ error?: string }>;
  onCancelChallengeById: (roomId: string) => Promise<void>;
  onExpirePublicChallenge: () => Promise<void>;
  onViewMyActiveChallenge: () => void;
  onAcceptChallenge: (challenge: SupabaseRoom) => Promise<void>;
  onHideFromList: (roomId: string) => void;
  onRefreshChallenges?: () => Promise<void>;
  serverTimeOffsetMs?: number;
  hasServerTime?: boolean;
}

const CHALLENGE_DURATION_MS = 5 * 60 * 1000;

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getChallengeDeadlineMs(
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

function getSecondsRemaining(
  expiresAt: string | null | undefined,
  createdAt: string | null | undefined,
  nowMs: number,
  fallbackStartMs: number
): number {
  const deadlineMs = getChallengeDeadlineMs(expiresAt, createdAt, fallbackStartMs);
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export default function PublicChallengeModal({
  profile,
  balance,
  myActiveChallenge,
  availableChallenges,
  roomProfiles,
  initialView,
  busy,
  acceptingChallengeId,
  listError,
  refreshing = false,
  onCloseKeepActive,
  onOpenAuth,
  onCreatePublicChallenge,
  onCancelChallengeById,
  onExpirePublicChallenge,
  onViewMyActiveChallenge,
  onAcceptChallenge,
  onHideFromList,
  onRefreshChallenges,
  serverTimeOffsetMs = 0,
  hasServerTime = false,
}: PublicChallengeModalProps) {
  const [view, setView] = useState<'lobby' | 'waiting'>(
    initialView === 'waiting' && myActiveChallenge?.status === 'waiting'
      ? 'waiting'
      : 'lobby'
  );
  const [lobbyTab, setLobbyTab] = useState<'create' | 'list'>(
    initialView === 'lobby' && availableChallenges.length > 0 ? 'list' : 'create'
  );
  const [stakeText, setStakeText] = useState(
    String(Math.min(MIN_BET, Math.max(MIN_BET, balance)))
  );
  const [error, setError] = useState('');
  const [modalMountedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const expiredTriggeredForRef = useRef<string | null>(null);

  const parsedStake = Math.floor(Number(stakeText));
  const breakdown = computeBetBreakdown(
    Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0,
    true
  );

  // Sync view when initialView prop flips to 'waiting' after creating a challenge
  useEffect(() => {
    if (
      initialView === 'waiting' &&
      myActiveChallenge?.is_public === true &&
      myActiveChallenge?.status === 'waiting'
    ) {
      const id = window.requestAnimationFrame(() => {
        setView('waiting');
      });
      return () => window.cancelAnimationFrame(id);
    }
    if (
      view === 'waiting' &&
      (!myActiveChallenge ||
        myActiveChallenge.is_public !== true ||
        myActiveChallenge.status !== 'waiting')
    ) {
      const id = window.requestAnimationFrame(() => {
        setView('lobby');
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [initialView, myActiveChallenge, view]);

  // 1-second clock tick for all live MM:SS countdowns (active card, waiting screen, and list)
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setNowMs(Date.now());
    });
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, []);

  // Authoritative server clock estimate (never hide or expire rooms early using skewed local time)
  const safeOffsetMs = Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0;
  const serverNowMs = nowMs + safeOffsetMs;

  // Auto-expire creator's active waiting challenge ONLY when server clock confirms time is up
  const activeChallengeId = myActiveChallenge?.id ?? null;
  const activeChallengeStatus = myActiveChallenge?.status ?? null;
  const activeChallengeExpiresAt = myActiveChallenge?.expires_at ?? null;
  const activeChallengeCreatedAt = myActiveChallenge?.created_at ?? null;

  useEffect(() => {
    if (!hasServerTime || !activeChallengeId || activeChallengeStatus !== 'waiting') return;
    const deadlineMs = getChallengeDeadlineMs(
      activeChallengeExpiresAt,
      activeChallengeCreatedAt,
      modalMountedAtMs
    );
    const rem = Math.max(0, Math.ceil((deadlineMs - serverNowMs) / 1000));
    if (rem === 0 && expiredTriggeredForRef.current !== activeChallengeId) {
      expiredTriggeredForRef.current = activeChallengeId;
      void onExpirePublicChallenge();
    }
  }, [
    hasServerTime,
    activeChallengeId,
    activeChallengeStatus,
    activeChallengeExpiresAt,
    activeChallengeCreatedAt,
    modalMountedAtMs,
    serverNowMs,
    onExpirePublicChallenge,
  ]);

  // Only hide a challenge by expires_at when authoritative server clock confirms it expired
  const liveAvailableChallenges = availableChallenges.filter(
    (c) =>
      c.is_public === true &&
      c.status === 'waiting' &&
      !c.guest_id &&
      (!profile || c.host_id !== profile.id) &&
      (!hasServerTime ||
        getChallengeDeadlineMs(c.expires_at, c.created_at, modalMountedAtMs) >
          serverNowMs)
  );

  const myActiveSecondsLeft = myActiveChallenge
    ? getSecondsRemaining(
        myActiveChallenge.expires_at,
        myActiveChallenge.created_at,
        serverNowMs,
        modalMountedAtMs
      )
    : 0;

  const isMyActiveLive = Boolean(
    myActiveChallenge &&
      (myActiveChallenge.status === 'waiting' ||
        myActiveChallenge.status === 'pending_host' ||
        myActiveChallenge.status === 'playing') &&
      (myActiveChallenge.is_public !== true ||
        !hasServerTime ||
        getChallengeDeadlineMs(
          myActiveChallenge.expires_at,
          myActiveChallenge.created_at,
          modalMountedAtMs
        ) > serverNowMs)
  );

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onCloseKeepActive();
      onOpenAuth();
      return;
    }
    if (isMyActiveLive && myActiveChallenge) {
      setError('Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.');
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
    if (res.error) {
      setError(res.error);
    } else {
      setView('waiting');
    }
  };

  const quickStakes = [250, 500, 1000, 2000];
  const showingWaiting =
    view === 'waiting' &&
    isMyActiveLive &&
    myActiveChallenge?.is_public === true &&
    myActiveChallenge?.status === 'waiting';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="public-challenge-title"
      onClick={onCloseKeepActive}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-[#e50914]/35 p-5 sm:p-6 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#e50914] mb-1 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span>Defi Piblik · Tout Jwè Anliy</span>
            </p>
            <h2
              id="public-challenge-title"
              className="font-display text-xl font-bold text-white"
            >
              {showingWaiting ? 'Defi Piblik An Atant' : 'Jwenn yon Jwè pou Defye'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCloseKeepActive}
            aria-label={
              showingWaiting ? 'Fèmen (kite defi a aktif)' : 'Fèmen'
            }
            title={showingWaiting ? 'Fèmen (kite defi a aktif)' : 'Fèmen'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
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
              onClick={onCloseKeepActive}
              className="w-full h-11 rounded-xl bg-white text-[#0b0b0d] text-sm font-bold"
            >
              Fèmen
            </button>
          </div>
        ) : !profile ? (
          <div className="space-y-4">
            <p className="text-sm text-[#a1a1aa] leading-relaxed">
              Konekte ak kont Tizè ou a pou voye yon defi piblik oswa aksepte defi lòt jwè ki anliy yo.
            </p>
            <button
              type="button"
              onClick={() => {
                onCloseKeepActive();
                onOpenAuth();
              }}
              className="w-full h-12 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition"
            >
              Konekte oswa Kreye Kont
            </button>
          </div>
        ) : showingWaiting && myActiveChallenge ? (
          <div className="space-y-4">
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
                    myActiveSecondsLeft <= 30 ? 'text-[#e50914]' : 'text-amber-400'
                  }`}
                />
                <span
                  className={`font-mono text-2xl font-extrabold tabular-nums ${
                    myActiveSecondsLeft <= 30 ? 'text-[#e50914]' : 'text-white'
                  }`}
                >
                  {formatCountdown(myActiveSecondsLeft)}
                </span>
              </div>
              <p className="text-sm font-semibold text-white">
                Defi w la voye bay tout lòt jwè Tizè ki anliy yo!
              </p>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Ou ka fèmen fenèt sa a san anile defi a. Kou yon advèsè antre, w ap wè yon popup pou konfime (Jwe / Anile) nenpòt kote w ye nan app la.
              </p>
            </div>

            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Miz ou</span>
                <span className="font-mono tabular-nums text-white font-semibold">
                  {formatHTG(myActiveChallenge.stake)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">Pòt total</span>
                <span className="font-mono tabular-nums text-white">
                  {formatHTG(myActiveChallenge.pot)}
                </span>
              </div>
              <div className="pt-2 border-t border-white/[0.08] flex justify-between font-bold">
                <span className="text-white">Ganyan an pran (90%)</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {formatHTG(myActiveChallenge.winner_payout)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-[#a1a1aa]">
              <Loader2 className="h-4 w-4 animate-spin text-[#e50914]" />
              <span>Ap tann yon jwè aksepte defi a...</span>
            </div>

            {/* Keep active in background (NO RPC cancel) */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onCloseKeepActive}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] text-sm font-bold transition active:scale-[0.98]"
              >
                <span>Fèmen (kite defi a aktif)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('lobby');
                  setLobbyTab('list');
                }}
                className="w-full h-10 flex items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>
                  Wè Lis Defi ki Disponib ({liveAvailableChallenges.length})
                </span>
              </button>

              {/* Separate explicit cancel button calling respond_to_challenge(id, false) */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCancelChallengeById(myActiveChallenge.id)}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-[#e50914]/10 hover:bg-[#e50914]/20 border border-[#e50914]/45 text-sm font-semibold text-red-200 hover:text-white disabled:opacity-50 transition"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Anile defi a (ranbouse miz)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active creator challenge/room banner ("Defi ou a aktif") */}
            {isMyActiveLive && myActiveChallenge && (
              <div className="rounded-xl bg-[#e50914]/10 border border-[#e50914]/45 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#e50914] flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#e50914] animate-pulse" />
                      <span>
                        {myActiveChallenge.status === 'playing'
                          ? 'Ou gen yon pati aktif'
                          : myActiveChallenge.is_public
                          ? 'Defi ou a aktif'
                          : 'Chanm prive ou a aktif'}
                      </span>
                    </p>
                    <p className="text-sm font-semibold text-white mt-0.5">
                      Miz:{' '}
                      <span className="font-mono tabular-nums">
                        {formatHTG(myActiveChallenge.stake)}
                      </span>
                      {!myActiveChallenge.is_public && (
                        <span className="ml-2 text-xs text-[#a1a1aa] font-mono">
                          Kòd: {myActiveChallenge.code}
                        </span>
                      )}
                    </p>
                    {myActiveChallenge.status === 'pending_host' && (
                      <p className="text-xs text-amber-300 mt-0.5">
                        Yon jwè deja antre — konfime pou kòmanse!
                      </p>
                    )}
                    {myActiveChallenge.status === 'playing' && (
                      <p className="text-xs text-emerald-300 mt-0.5">
                        Pati a ap jwe kounye a. Fini li anvan ou kreye yon lòt.
                      </p>
                    )}
                  </div>
                  {myActiveChallenge.is_public &&
                    myActiveChallenge.status !== 'playing' && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b0b0d] border border-white/10 px-2.5 py-1 shrink-0">
                        <Timer
                          className={`h-3.5 w-3.5 ${
                            myActiveSecondsLeft <= 30
                              ? 'text-[#e50914]'
                              : 'text-amber-400'
                          }`}
                        />
                        <span
                          className={`font-mono text-sm font-extrabold tabular-nums ${
                            myActiveSecondsLeft <= 30
                              ? 'text-[#e50914]'
                              : 'text-white'
                          }`}
                        >
                          {formatCountdown(myActiveSecondsLeft)}
                        </span>
                      </div>
                    )}
                </div>

                <div
                  className={`grid gap-2 ${
                    myActiveChallenge.status === 'playing'
                      ? 'grid-cols-1'
                      : 'grid-cols-2'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        myActiveChallenge.is_public &&
                        myActiveChallenge.status === 'waiting'
                      ) {
                        setView('waiting');
                      } else {
                        onViewMyActiveChallenge();
                      }
                    }}
                    className="h-10 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] text-xs font-bold disabled:opacity-50 transition"
                  >
                    {myActiveChallenge.status === 'playing'
                      ? 'Wè pati aktif la'
                      : 'Wè defi a'}
                  </button>
                  {myActiveChallenge.status !== 'playing' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onCancelChallengeById(myActiveChallenge.id)
                      }
                      className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-[#e50914]/20 border border-[#e50914]/45 text-xs font-semibold text-red-200 hover:text-white disabled:opacity-50 transition"
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Anile</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Tabs: Kreye Defi | Lis Defi ki Disponib */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setLobbyTab('create')}
                className={`h-10 flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  lobbyTab === 'create'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Kreye Defi</span>
              </button>
              <button
                type="button"
                onClick={() => setLobbyTab('list')}
                className={`h-10 flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  lobbyTab === 'list'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="truncate">
                  Lis Defi ki Disponib ({liveAvailableChallenges.length})
                </span>
              </button>
            </div>

            {lobbyTab === 'list' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#a1a1aa]">
                    {liveAvailableChallenges.length} defi aktif kounye a
                  </p>
                  {onRefreshChallenges && (
                    <button
                      type="button"
                      disabled={refreshing}
                      onClick={() => void onRefreshChallenges()}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white disabled:opacity-60 transition"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                      />
                      <span>Rafrechi</span>
                    </button>
                  )}
                </div>

                {listError && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{listError}</span>
                  </div>
                )}

                {liveAvailableChallenges.length === 0 ? (
                  <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-6 text-center space-y-2">
                    <Radio className="h-7 w-7 text-[#a1a1aa]/60 mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      Pa gen okenn defi piblik ki disponib kounye a.
                    </p>
                    <p className="text-xs text-[#a1a1aa]">
                      Lanse pwòp defi ou nan tab &ldquo;Kreye Defi&rdquo; pou envite lòt jwè yo.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[45dvh] overflow-y-auto pr-0.5">
                    {liveAvailableChallenges.map((challenge) => {
                      const hostInfo = roomProfiles[challenge.host_id];
                      const hostName =
                        hostInfo?.username || challenge.host_username || 'Jwè Tizè';
                      const hostAvatar = hostInfo?.avatar_url ?? null;
                      const remSec = getSecondsRemaining(
                        challenge.expires_at,
                        challenge.created_at,
                        serverNowMs,
                        modalMountedAtMs
                      );
                      const isAccepting = acceptingChallengeId === challenge.id;

                      return (
                        <div
                          key={challenge.id}
                          className="rounded-xl bg-[#0b0b0d] border border-white/[0.09] p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar
                                username={hostName}
                                avatarUrl={hostAvatar}
                                size="md"
                                ringClassName="border-[#e50914]/50"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {hostName}
                                </p>
                                <p className="text-xs text-[#a1a1aa] font-mono tabular-nums">
                                  Miz: <span className="text-white font-semibold">{formatHTG(challenge.stake)}</span>
                                </p>
                              </div>
                            </div>

                            <div className="inline-flex items-center gap-1 rounded-lg bg-[#141418] border border-white/10 px-2.5 py-1 shrink-0">
                              <Timer
                                className={`h-3.5 w-3.5 ${
                                  remSec <= 30 ? 'text-[#e50914]' : 'text-amber-400'
                                }`}
                              />
                              <span
                                className={`font-mono text-xs font-extrabold tabular-nums ${
                                  remSec <= 30 ? 'text-[#e50914]' : 'text-white'
                                }`}
                              >
                                {formatCountdown(remSec)}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={Boolean(acceptingChallengeId)}
                              onClick={() => onHideFromList(challenge.id)}
                              className="h-9 rounded-lg bg-[#141418] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
                            >
                              Non
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(acceptingChallengeId)}
                              onClick={() => void onAcceptChallenge(challenge)}
                              className="h-9 flex items-center justify-center gap-1.5 rounded-lg bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-xs font-bold text-white transition"
                            >
                              {isAccepting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>Wi (Antre)</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleLaunch} className="space-y-4">
                <p className="text-sm text-[#a1a1aa] leading-relaxed">
                  Chwazi miz la pou lanse yon defi ouvè pou 5 minit. Tout lòt itilizatè Tizè ki anliy ap resevwa yon notifikasyon.
                </p>

                <div className="flex justify-between text-xs text-[#a1a1aa]">
                  <span>Balans ou</span>
                  <span className="font-mono font-bold text-white">
                    {formatHTG(balance)}
                  </span>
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
                    <span className="font-mono text-white">
                      {formatHTG(breakdown.pot)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#a1a1aa]">Frè Tizè (10%)</span>
                    <span className="font-mono text-[#a1a1aa]">
                      −{formatHTG(breakdown.fee)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-white/[0.08] flex justify-between font-bold">
                    <span className="text-white">Ganyan an pran (90%)</span>
                    <span className="font-mono text-emerald-400">
                      {formatHTG(breakdown.winnerPayout)}
                    </span>
                  </div>
                </div>

                {isMyActiveLive && myActiveChallenge && (
                  <div className="rounded-xl bg-[#e50914]/15 border border-[#e50914]/45 p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-white leading-relaxed">
                      <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                      <span className="font-semibold">
                        Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          myActiveChallenge.is_public &&
                          myActiveChallenge.status === 'waiting'
                        ) {
                          setView('waiting');
                        } else {
                          onViewMyActiveChallenge();
                        }
                      }}
                      className="w-full h-10 flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-white/90 disabled:opacity-50 text-[#0b0b0d] text-xs font-bold transition"
                    >
                      <span>Wè / Anile defi aktif la</span>
                    </button>
                  </div>
                )}

                {error && !isMyActiveLive && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || isMyActiveLive}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:bg-white/10 disabled:text-[#a1a1aa] disabled:cursor-not-allowed text-white text-sm font-bold transition active:scale-[0.98]"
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
          </div>
        )}
      </motion.div>
    </div>
  );
}
