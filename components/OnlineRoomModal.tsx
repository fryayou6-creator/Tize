'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Check, Copy, Loader2, LogIn, X } from 'lucide-react';
import { computeBetBreakdown } from '@/lib/gomoku-core';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import { formatHTG, MIN_BET, PlayerBadgeInfo, SupabaseRoom, UserProfile } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface OnlineRoomModalProps {
  profile: UserProfile | null;
  balance: number;
  activeRoom: SupabaseRoom | null;
  myActiveRoom?: SupabaseRoom | null;
  hostProfile?: PlayerBadgeInfo | null;
  guestProfile?: PlayerBadgeInfo | null;
  busy: boolean;
  initialRoomType?: 'paid' | 'free';
  onClose: () => void;
  onOpenAuth: () => void;
  onCreateRoom: (stake: number) => Promise<{ error?: string }>;
  onJoinRoom: (code: string) => Promise<{ error?: string }>;
  onCancelWaitingRoom: () => void;
  onViewActiveRoom?: (room: SupabaseRoom) => void;
  onCancelActiveRoom?: (roomId: string) => Promise<void>;
}

export default function OnlineRoomModal({
  profile,
  balance,
  activeRoom,
  myActiveRoom = null,
  hostProfile,
  guestProfile,
  busy,
  initialRoomType = 'paid',
  onClose,
  onOpenAuth,
  onCreateRoom,
  onJoinRoom,
  onCancelWaitingRoom,
  onViewActiveRoom,
  onCancelActiveRoom,
}: OnlineRoomModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [roomType, setRoomType] = useState<'paid' | 'free'>(initialRoomType);
  const [stakeText, setStakeText] = useState(
    String(Math.min(MIN_BET, Math.max(MIN_BET, balance)))
  );
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const parsedStake = Math.floor(Number(stakeText));
  const breakdown = computeBetBreakdown(
    Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0,
    true
  );
  const { pot, fee, winnerPayout } = breakdown;

  const isBlockedByActiveRoom = Boolean(
    profile &&
      myActiveRoom &&
      myActiveRoom.host_id === profile.id &&
      (myActiveRoom.status === 'waiting' ||
        myActiveRoom.status === 'pending_host' ||
        myActiveRoom.status === 'playing')
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    if (isBlockedByActiveRoom && myActiveRoom) {
      setError('Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.');
      return;
    }
    if (roomType === 'free') {
      setError('');
      const res = await onCreateRoom(0);
      if (res.error) setError(res.error);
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
    const res = await onCreateRoom(parsedStake);
    if (res.error) setError(res.error);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    const normalizedCode = roomCodeInput.trim().replace(/\s+/g, '').toUpperCase();
    if (normalizedCode.length < 4) {
      setError('Kòd chanm nan dwe gen omwen 4 karaktè.');
      return;
    }
    setError('');
    const result = await onJoinRoom(normalizedCode);
    if (result.error) {
      setError(result.error);
    }
  };

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="online-modal-title"
      onClick={activeRoom ? undefined : onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-medium text-[#e50914] mb-1">
              {(activeRoom ? activeRoom.stake === 0 : roomType === 'free')
                ? 'Pati Prive Gratis · 0 HTG'
                : 'Pari Enliy · An Dirèk'}
            </p>
            <h2 id="online-modal-title" className="font-display text-xl font-bold text-white">
              {activeRoom ? 'Ap Tann Advèsè' : 'Kreye oswa Antre nan Chanm'}
            </h2>
          </div>
          {!activeRoom && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fèmen"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Not configured warning */}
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
          /* Requires Supabase Login */
          <div className="space-y-5">
            <p className="text-sm text-[#a1a1aa] leading-relaxed">
              Ou dwe konekte ak kont Tizè ou a pou kreye oswa antre nan yon chanm Pari Enliy
              ak yon lòt jwè sou entènèt la.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition active:scale-[0.98]"
            >
              <LogIn className="h-4 w-4" />
              <span>Konekte oswa Kreye Kont</span>
            </button>
          </div>
        ) : activeRoom ? (
          /* Waiting Room Lobby */
          <div className="space-y-5">
            <div className="rounded-xl bg-[#0b0b0d] border border-white/10 p-5 text-center">
              <p className="text-xs text-[#a1a1aa] mb-2">Kòd chanm ou a</p>
              <div className="flex items-center justify-center gap-3">
                <span className="font-mono text-3xl font-extrabold tracking-[0.2em] text-white">
                  {activeRoom.code}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(activeRoom.code)}
                  aria-label="Kopye kòd la"
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#141418] hover:bg-white/10 border border-white/10 text-white transition"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-3 text-xs text-[#a1a1aa]">
                Bay zanmi ou kòd sa a. Kou li antre, pati a ap kòmanse an dirèk sou tou de telefòn yo.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0b0b0d] border border-white/[0.08] px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  username={hostProfile?.username || activeRoom.host_username}
                  avatarUrl={hostProfile?.avatar_url}
                  size="md"
                  ringClassName="border-white/40"
                />
                <div className="min-w-0 text-left">
                  <p className="text-xs font-bold text-white truncate">
                    {hostProfile?.username || activeRoom.host_username}
                  </p>
                  <p className="text-[11px] text-[#a1a1aa]">X · Nwa</p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#e50914]">VS</span>
              <div className="flex items-center gap-2.5 min-w-0 flex-row-reverse">
                <PlayerAvatar
                  username={guestProfile?.username || activeRoom.guest_username || '?'}
                  avatarUrl={guestProfile?.avatar_url}
                  size="md"
                  ringClassName={activeRoom.guest_id ? 'border-[#e50914]/70' : 'border-white/10'}
                />
                <div className="min-w-0 text-right">
                  <p className="text-xs font-bold text-white truncate">
                    {guestProfile?.username || activeRoom.guest_username || 'Ap tann...'}
                  </p>
                  <p className="text-[11px] text-[#a1a1aa]">O · Wouj</p>
                </div>
              </div>
            </div>

            {activeRoom.stake === 0 ? (
              <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Tip pati</span>
                  <span className="font-semibold text-white">Pati Prive Gratis</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Miz pa jwè</span>
                  <span className="font-mono tabular-nums text-emerald-400 font-bold">
                    0 HTG
                  </span>
                </div>
                <p className="pt-2 border-t border-white/[0.08] text-xs text-[#a1a1aa]">
                  Menm tablo 50×50, revèy 45s, ak règ sòti/forfè — san okenn kòb HTG.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Miz pa jwè</span>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {formatHTG(activeRoom.stake)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Pòt total</span>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {formatHTG(activeRoom.pot)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a1a1aa]">Frè Tizè (10%)</span>
                  <span className="font-mono tabular-nums text-[#a1a1aa]">
                    −{formatHTG(activeRoom.fee)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/[0.08] flex justify-between font-bold">
                  <span className="text-white">Ganyan an pran (90%)</span>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {formatHTG(activeRoom.winner_payout)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-2 text-sm text-[#a1a1aa]">
              <Loader2 className="h-4 w-4 animate-spin text-[#e50914]" />
              <span>Ap tann yon advèsè konekte an dirèk...</span>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onCancelWaitingRoom}
              className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-sm font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {activeRoom.stake === 0
                  ? 'Fèmen chanm datant lan'
                  : 'Fèmen chanm datant lan (ranbouse miz)'}
              </span>
            </button>
          </div>
        ) : (
          /* Create / Join Tabs */
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setTab('create');
                  setError('');
                }}
                className={`h-10 rounded-lg text-sm font-semibold transition ${
                  tab === 'create'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Kreye Chanm
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  setError('');
                }}
                className={`h-10 rounded-lg text-sm font-semibold transition ${
                  tab === 'join'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Antre ak Kòd
              </button>
            </div>

            {tab === 'create' ? (
              <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => {
                      setRoomType('paid');
                      setError('');
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold transition ${
                      roomType === 'paid'
                        ? 'bg-white text-[#0b0b0d]'
                        : 'text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    Pari (HTG)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoomType('free');
                      setError('');
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold transition ${
                      roomType === 'free'
                        ? 'bg-white text-[#0b0b0d]'
                        : 'text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    Gratis (0 HTG)
                  </button>
                </div>

                {roomType === 'free' ? (
                  <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[#a1a1aa]">Miz pa jwè</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-400">
                        0 HTG (Gratis)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a1a1aa]">Pòt / Frè Tizè</span>
                      <span className="font-mono tabular-nums text-white">0 HTG</span>
                    </div>
                    <p className="pt-2 border-t border-white/[0.08] text-xs text-[#a1a1aa] leading-relaxed">
                      Jwe ak yon zanmi pa kòd sou tablo 50×50 la ak revèy 45s epi menm règ sòti/forfè a. Okenn balans HTG p ap chanje.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <label htmlFor="room-stake" className="text-sm font-medium text-white">
                          Miz pa jwè (Min. 250 HTG)
                        </label>
                        <span className="text-xs font-mono tabular-nums text-[#a1a1aa]">
                          Balans: {formatHTG(balance)}
                        </span>
                      </div>
                      <input
                        id="room-stake"
                        type="number"
                        inputMode="numeric"
                        min={MIN_BET}
                        max={balance}
                        step={50}
                        value={stakeText}
                        onChange={(e) => {
                          setStakeText(e.target.value);
                          setError('');
                        }}
                        className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 font-mono tabular-nums text-lg font-bold text-white focus:border-[#e50914]"
                      />
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {[250, 500, 1000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            disabled={amt > balance}
                            onClick={() => {
                              setStakeText(String(amt));
                              setError('');
                            }}
                            className="h-9 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 font-mono tabular-nums text-xs font-semibold text-white disabled:opacity-35"
                          >
                            {amt} HTG
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#a1a1aa]">Pòt total (2 × miz)</span>
                        <span className="font-mono tabular-nums text-white">{formatHTG(pot)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#a1a1aa]">Frè platfòm Tizè (10%)</span>
                        <span className="font-mono tabular-nums text-[#a1a1aa]">−{formatHTG(fee)}</span>
                      </div>
                      <div className="pt-2 border-t border-white/[0.08] flex justify-between font-bold">
                        <span className="text-white">Ganyan an pran (90%)</span>
                        <span className="font-mono tabular-nums text-emerald-400">
                          {formatHTG(winnerPayout)}
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {isBlockedByActiveRoom && myActiveRoom && (
                  <div className="rounded-xl bg-[#e50914]/15 border border-[#e50914]/45 p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-white leading-relaxed">
                      <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                      <span className="font-semibold">
                        Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.
                      </span>
                    </div>
                    <div
                      className={`grid gap-2 ${
                        myActiveRoom.status !== 'playing' && onCancelActiveRoom
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onViewActiveRoom?.(myActiveRoom)}
                        className="h-10 rounded-xl bg-white hover:bg-white/90 disabled:opacity-50 text-[#0b0b0d] text-xs font-bold transition"
                      >
                        Wè / Anile defi aktif la
                      </button>
                      {myActiveRoom.status !== 'playing' && onCancelActiveRoom && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onCancelActiveRoom(myActiveRoom.id)}
                          className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-[#e50914]/20 border border-[#e50914]/45 text-xs font-semibold text-red-200 hover:text-white disabled:opacity-50 transition"
                        >
                          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Anile</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {error && !isBlockedByActiveRoom && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || isBlockedByActiveRoom}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:bg-white/10 disabled:text-[#a1a1aa] disabled:cursor-not-allowed text-white text-sm font-bold transition active:scale-[0.98]"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {roomType === 'free'
                      ? 'Kreye Chanm Gratis (0 HTG)'
                      : 'Kreye Chanm an Dirèk'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label htmlFor="join-code" className="text-sm font-medium text-white">
                      Antre kòd chanm 6 karaktè a
                    </label>
                    <span className="text-xs font-mono tabular-nums text-[#a1a1aa]">
                      Balans: {formatHTG(balance)}
                    </span>
                  </div>
                  <input
                    id="join-code"
                    type="text"
                    maxLength={12}
                    value={roomCodeInput}
                    onChange={(e) => {
                      setRoomCodeInput(
                        e.target.value.replace(/\s+/g, '').toUpperCase()
                      );
                      setError('');
                    }}
                    placeholder="EGZANP: TZ4821"
                    className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 font-mono tracking-[0.18em] text-center text-lg font-bold text-white uppercase focus:border-[#e50914]"
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition active:scale-[0.98]"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Antre nan Chanm nan</span>
                </button>
              </form>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
