'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  List,
  Loader2,
  Play,
  Plus,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  DominoMode,
  DominoRoom,
  formatDominoModeLabel,
  generateDominoRoomCode,
} from '@/lib/domino';
import { computeBetBreakdown } from '@/lib/gomoku-core';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import { formatHTG, MIN_BET, PlayerBadgeInfo, UserProfile } from '@/lib/types';
import PlayerAvatar from '../PlayerAvatar';

function DominoModeSelector({
  value,
  onChange,
}: {
  value: DominoMode;
  onChange: (mode: DominoMode) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
      {(['block', 'draw'] as DominoMode[]).map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            className={`h-10 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              active
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {formatDominoModeLabel(m)}
          </button>
        );
      })}
    </div>
  );
}

interface DominoRoomModalProps {
  profile: UserProfile | null;
  balance: number;
  initialIsFree: boolean;
  waitingRoom: DominoRoom | null;
  busy: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onCreateRoom: (params: {
    stake: number;
    code: string;
    mode: DominoMode;
    isFree: boolean;
  }) => Promise<{ error?: string }>;
  onJoinByCode: (code: string) => Promise<{ error?: string }>;
  onCancelRoom: (roomId: string) => Promise<void>;
}

export function DominoRoomModal({
  profile,
  balance,
  initialIsFree,
  waitingRoom,
  busy,
  onClose,
  onOpenAuth,
  onCreateRoom,
  onJoinByCode,
  onCancelRoom,
}: DominoRoomModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [isFree, setIsFree] = useState<boolean>(initialIsFree);
  const [mode, setMode] = useState<DominoMode>('block');
  const [stakeText, setStakeText] = useState(
    String(Math.max(MIN_BET, Math.min(MIN_BET, balance || MIN_BET)))
  );
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const parsedStake = isFree ? 0 : Math.floor(Number(stakeText));
  const breakdown = computeBetBreakdown(
    !isFree && Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0,
    !isFree
  );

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
      setCopied(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    if (!isFree) {
      if (!Number.isFinite(parsedStake) || parsedStake < MIN_BET) {
        setError(`Miz minimòm nan se ${formatHTG(MIN_BET)}.`);
        return;
      }
      if (parsedStake > balance) {
        setError(`Ou pa gen ase kòb. Balans ou se ${formatHTG(balance)}.`);
        return;
      }
    }
    setError('');
    const code = generateDominoRoomCode();
    const res = await onCreateRoom({
      stake: isFree ? 0 : parsedStake,
      code,
      mode,
      isFree,
    });
    if (res.error) setError(res.error);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 3) {
      setError('Antre yon kòd chanm Domino ki valab.');
      return;
    }
    setError('');
    const res = await onJoinByCode(clean);
    if (res.error) setError(res.error);
  };

  const quickStakes = [250, 500, 1000, 2000];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-400 mb-1">
              Domino · Pati Prive
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              {waitingRoom ? 'Ap Tann Advèsè' : isFree ? 'Pati Prive Gratis' : 'Pati Prive ak Pari'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 p-4 text-sm text-amber-100">
            {SUPABASE_MISSING_CONFIG_MSG}
          </div>
        ) : !profile ? (
          <div className="space-y-4">
            <p className="text-sm text-[#a1a1aa]">
              Konekte ak kont Tizè ou a pou kreye oswa antre nan yon chanm Domino prive.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition"
            >
              Konekte oswa Kreye Kont
            </button>
          </div>
        ) : waitingRoom ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#0b0b0d] border border-emerald-500/30 p-5 text-center space-y-3">
              <p className="text-xs text-[#a1a1aa]">Kòd Chanm Domino</p>
              <div className="flex items-center justify-center gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-widest text-white">
                  {waitingRoom.code}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(waitingRoom.code)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#141418] hover:bg-white/10 border border-white/10 text-white transition"
                  aria-label="Kopye kòd la"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-xs text-emerald-400 font-semibold">
                {formatDominoModeLabel(waitingRoom.mode)} ·{' '}
                {waitingRoom.is_free ? 'Gratis (0 HTG)' : `Miz ${formatHTG(waitingRoom.stake)}`}
              </p>
              <div className="flex items-center justify-center gap-2 text-xs text-[#a1a1aa] pt-1">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                <span>Pataje kòd sa a ak zanmi w la pou l antre...</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] text-sm font-bold transition"
              >
                Fèmen
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCancelRoom(waitingRoom.id)}
                className="h-11 flex items-center justify-center gap-1.5 rounded-xl bg-[#e50914]/15 hover:bg-[#e50914]/25 border border-[#e50914]/45 text-sm font-semibold text-red-200 hover:text-white disabled:opacity-50 transition"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Anile chanm</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Tabs: Kreye | Antre ak Kòd */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setTab('create');
                  setError('');
                }}
                className={`h-10 rounded-lg text-xs font-bold transition ${
                  tab === 'create'
                    ? 'bg-emerald-600 text-white'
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
                className={`h-10 rounded-lg text-xs font-bold transition ${
                  tab === 'join'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Antre ak Kòd
              </button>
            </div>

            {tab === 'create' ? (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#a1a1aa]">Tip Pati</p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsFree(true);
                        setError('');
                      }}
                      className={`h-9 rounded-lg text-xs font-bold transition ${
                        isFree ? 'bg-emerald-600 text-white' : 'text-[#a1a1aa] hover:text-white'
                      }`}
                    >
                      Gratis (0 HTG)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFree(false);
                        setError('');
                      }}
                      className={`h-9 rounded-lg text-xs font-bold transition ${
                        !isFree ? 'bg-emerald-600 text-white' : 'text-[#a1a1aa] hover:text-white'
                      }`}
                    >
                      Pari (HTG)
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#a1a1aa]">Mòd Domino</p>
                  <DominoModeSelector value={mode} onChange={setMode} />
                </div>

                {!isFree && (
                  <div className="space-y-2.5">
                    <div className="flex justify-between text-xs text-[#a1a1aa]">
                      <span>Balans ou</span>
                      <span className="font-mono font-bold text-white">{formatHTG(balance)}</span>
                    </div>
                    <input
                      type="number"
                      min={MIN_BET}
                      step={50}
                      required
                      value={stakeText}
                      onChange={(e) => {
                        setStakeText(e.target.value);
                        setError('');
                      }}
                      className="w-full h-11 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-base font-mono text-white focus:border-emerald-500 outline-none"
                    />
                    <div className="grid grid-cols-4 gap-2">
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
                              ? 'bg-emerald-500/20 border-emerald-500 text-white'
                              : 'bg-[#0b0b0d] border-white/10 text-[#a1a1aa] hover:text-white'
                          }`}
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-3 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#a1a1aa]">Pòt total (2× miz)</span>
                        <span className="font-mono text-white">{formatHTG(breakdown.pot)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-sm pt-1 border-t border-white/[0.08]">
                        <span className="text-white">Ganyan an ap pran (90%)</span>
                        <span className="font-mono text-emerald-400">
                          {formatHTG(breakdown.winnerPayout)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold transition"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{isFree ? 'Kreye Chanm Gratis (0 HTG)' : 'Kreye Chanm Pari'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="domino-join-code"
                    className="block text-xs font-medium text-[#a1a1aa] mb-1.5"
                  >
                    Kòd chanm zanmi w la voye ba ou
                  </label>
                  <input
                    id="domino-join-code"
                    type="text"
                    required
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value.toUpperCase());
                      setError('');
                    }}
                    placeholder="EG: DM4K9P"
                    className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 font-mono text-base tracking-widest uppercase text-white focus:border-emerald-500 outline-none"
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold transition"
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

interface DominoPublicChallengeModalProps {
  profile: UserProfile | null;
  balance: number;
  waitingRoom: DominoRoom | null;
  availableChallenges: DominoRoom[];
  profilesById?: Record<string, PlayerBadgeInfo>;
  initialTab?: 'create' | 'list';
  busy: boolean;
  refreshing: boolean;
  acceptingId: string | null;
  errorMsg: string;
  onClose: () => void;
  onOpenAuth: () => void;
  onCreatePublicChallenge: (params: {
    stake: number;
    code: string;
    mode: DominoMode;
  }) => Promise<{ error?: string }>;
  onCancelRoom: (roomId: string) => Promise<void>;
  onAcceptChallenge: (room: DominoRoom) => Promise<void>;
  onIgnoreChallenge: (roomId: string) => void;
  onRefresh: () => Promise<void>;
}

export function DominoPublicChallengeModal({
  profile,
  balance,
  waitingRoom,
  availableChallenges,
  profilesById,
  initialTab = 'create',
  busy,
  refreshing,
  acceptingId,
  errorMsg,
  onClose,
  onOpenAuth,
  onCreatePublicChallenge,
  onCancelRoom,
  onAcceptChallenge,
  onIgnoreChallenge,
  onRefresh,
}: DominoPublicChallengeModalProps) {
  const [tab, setTab] = useState<'create' | 'list'>(
    initialTab === 'list' || availableChallenges.length > 0 ? 'list' : 'create'
  );
  const [mode, setMode] = useState<DominoMode>('block');
  const [stakeText, setStakeText] = useState(
    String(Math.max(MIN_BET, Math.min(MIN_BET, balance || MIN_BET)))
  );
  const [localError, setLocalError] = useState('');

  const parsedStake = Math.floor(Number(stakeText));
  const breakdown = computeBetBreakdown(
    Number.isFinite(parsedStake) && parsedStake > 0 ? parsedStake : 0,
    true
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onClose();
      onOpenAuth();
      return;
    }
    if (!Number.isFinite(parsedStake) || parsedStake < MIN_BET) {
      setLocalError(`Miz minimòm nan se ${formatHTG(MIN_BET)}.`);
      return;
    }
    if (parsedStake > balance) {
      setLocalError(`Ou pa gen ase kòb. Balans ou se ${formatHTG(balance)}.`);
      return;
    }
    setLocalError('');
    const res = await onCreatePublicChallenge({
      stake: parsedStake,
      code: generateDominoRoomCode(),
      mode,
    });
    if (res.error) setLocalError(res.error);
  };

  const quickStakes = [250, 500, 1000, 2000];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-emerald-500/35 p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-400 mb-1 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span>Domino · Defi Piblik</span>
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              {waitingRoom ? 'Defi Piblik An Atant' : 'Jwenn yon Advèsè Domino'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 p-4 text-sm text-amber-100">
            {SUPABASE_MISSING_CONFIG_MSG}
          </div>
        ) : !profile ? (
          <div className="space-y-4">
            <p className="text-sm text-[#a1a1aa]">
              Konekte ak kont Tizè ou a pou lanse oswa aksepte yon defi piblik Domino.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition"
            >
              Konekte oswa Kreye Kont
            </button>
          </div>
        ) : waitingRoom && waitingRoom.is_public ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#0b0b0d] border border-emerald-500/35 p-5 text-center space-y-2">
              <p className="text-sm font-bold text-white">
                Defi piblik Domino w la aktif!
              </p>
              <p className="text-xs font-semibold text-emerald-400">
                {formatDominoModeLabel(waitingRoom.mode)} · Best of 3
              </p>
              <p className="text-xs text-[#a1a1aa]">
                Miz: <span className="font-mono text-white font-semibold">{formatHTG(waitingRoom.stake)}</span>{' '}
                · Ganyan an ap pran (90%):{' '}
                <span className="font-mono text-emerald-400 font-semibold">
                  {formatHTG(waitingRoom.winner_payout)}
                </span>
              </p>
              <div className="flex items-center justify-center gap-2 text-xs text-[#a1a1aa] pt-2">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                <span>Ap tann yon jwè aksepte defi a...</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] text-sm font-bold transition"
              >
                Fèmen (kite defi a aktif)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCancelRoom(waitingRoom.id)}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-[#e50914]/15 hover:bg-[#e50914]/25 border border-[#e50914]/45 text-sm font-semibold text-red-200 hover:text-white disabled:opacity-50 transition"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Anile defi a</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setTab('create')}
                className={`h-10 flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  tab === 'create'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Kreye Defi</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('list')}
                className={`h-10 flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  tab === 'list'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>Disponib ({availableChallenges.length})</span>
              </button>
            </div>

            {tab === 'list' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#a1a1aa]">
                    {availableChallenges.length} defi Domino aktif
                  </p>
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => void onRefresh()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white disabled:opacity-60 transition"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    />
                    <span>Rafrechi</span>
                  </button>
                </div>

                {errorMsg && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {availableChallenges.length === 0 ? (
                  <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-6 text-center space-y-1.5">
                    <Radio className="h-7 w-7 text-[#a1a1aa]/60 mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      Pa gen defi piblik Domino pou kounye a.
                    </p>
                    <p className="text-xs text-[#a1a1aa]">
                      Lanse pwòp defi pa w nan tab &ldquo;Kreye Defi&rdquo;.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[46dvh] overflow-y-auto pr-0.5">
                    {availableChallenges.map((room) => {
                      const isAccepting = acceptingId === room.id;
                      const hostBadge = profilesById?.[room.host_id];
                      const hostName = hostBadge?.username || room.host_username || 'Jwè Tizè';
                      const hostAvatar = hostBadge?.avatar_url ?? room.host_avatar_url ?? null;
                      return (
                        <div
                          key={room.id}
                          className="rounded-xl bg-[#0b0b0d] border border-white/[0.09] hover:border-emerald-500/45 p-3.5 space-y-3 transition"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <PlayerAvatar
                                username={hostName}
                                avatarUrl={hostAvatar}
                                size="md"
                                ringClassName="border-emerald-500/60"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {hostName}
                                </p>
                                <p className="text-xs font-medium text-emerald-400 truncate">
                                  {formatDominoModeLabel(room.mode)} · Best of 3
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-xs text-[#a1a1aa]">Miz</p>
                              <p className="font-mono text-sm font-bold text-white">
                                {formatHTG(room.stake)}
                              </p>
                            </div>
                          </div>

                          <p className="text-xs text-[#a1a1aa]">
                            Ganyan an ap pran (90%):{' '}
                            <span className="font-mono font-bold text-emerald-400">
                              {formatHTG(room.winner_payout)}
                            </span>
                          </p>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={Boolean(acceptingId)}
                              onClick={() => onIgnoreChallenge(room.id)}
                              className="h-9 rounded-lg bg-[#141418] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
                            >
                              Inyore
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(acceptingId)}
                              onClick={() => void onAcceptChallenge(room)}
                              className="h-9 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white transition"
                            >
                              {isAccepting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>Aksepte</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#a1a1aa]">Chwazi mòd Domino</p>
                  <DominoModeSelector value={mode} onChange={setMode} />
                </div>

                <div className="flex justify-between text-xs text-[#a1a1aa]">
                  <span>Balans ou</span>
                  <span className="font-mono font-bold text-white">{formatHTG(balance)}</span>
                </div>

                <div>
                  <label
                    htmlFor="domino-public-stake"
                    className="block text-sm font-medium text-white mb-1.5"
                  >
                    Kantite miz (HTG)
                  </label>
                  <input
                    id="domino-public-stake"
                    type="number"
                    min={MIN_BET}
                    step={50}
                    required
                    value={stakeText}
                    onChange={(e) => {
                      setStakeText(e.target.value);
                      setLocalError('');
                    }}
                    className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-base font-mono text-white focus:border-emerald-500 outline-none"
                  />
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {quickStakes.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setStakeText(String(val));
                          setLocalError('');
                        }}
                        className={`h-9 rounded-lg text-xs font-mono font-semibold border transition ${
                          parsedStake === val
                            ? 'bg-emerald-500/20 border-emerald-500 text-white'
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
                    <span className="text-white">Ganyan an ap pran (90%)</span>
                    <span className="font-mono text-emerald-400">
                      {formatHTG(breakdown.winnerPayout)}
                    </span>
                  </div>
                </div>

                {(localError || errorMsg) && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white">
                    <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                    <span>{localError || errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold transition"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Radio className="h-4 w-4" />
                  )}
                  <span>Lanse Defi Piblik Domino</span>
                </button>
              </form>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

interface DominoPublicChallengePopupProps {
  challenge: DominoRoom;
  hostProfile?: PlayerBadgeInfo | null;
  accepting: boolean;
  error?: string;
  onAccept: (challenge: DominoRoom) => void;
  onIgnore: (roomId: string) => void;
}

export function DominoPublicChallengePopup({
  challenge,
  hostProfile,
  accepting,
  error,
  onAccept,
  onIgnore,
}: DominoPublicChallengePopupProps) {
  const creatorName = hostProfile?.username || challenge.host_username || 'Jwè Tizè';
  const creatorAvatar = hostProfile?.avatar_url ?? challenge.host_avatar_url ?? null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.96 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      role="alertdialog"
      aria-labelledby="domino-public-popup-title"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[55] sm:w-[360px] rounded-2xl bg-[#141418] border border-emerald-500/60 p-4 shadow-2xl shadow-black/80"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-400">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          <span>Defi Piblik An Dirèk</span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-[#0b0b0d] border border-white/10 px-2 py-0.5 text-[11px] font-semibold text-white">
          Best of 3
        </span>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <PlayerAvatar
          username={creatorName}
          avatarUrl={creatorAvatar}
          size="lg"
          ringClassName="border-emerald-500/70"
        />
        <div className="min-w-0 flex-1">
          <p
            id="domino-public-popup-title"
            className="text-sm font-bold text-white truncate"
          >
            {creatorName}
          </p>
          <p className="text-xs font-semibold text-emerald-400 truncate">
            {formatDominoModeLabel(challenge.mode)} · Best of 3
          </p>
          <p className="text-xs text-[#a1a1aa] mt-0.5">
            Miz:{' '}
            <span className="font-mono font-bold text-white">
              {formatHTG(challenge.stake)}
            </span>
          </p>
          <p className="text-xs text-[#a1a1aa]">
            Ganyan an ap pran (90%):{' '}
            <span className="font-mono font-bold text-emerald-400">
              {formatHTG(challenge.winner_payout)}
            </span>
          </p>
          <p className="mt-1 text-xs font-semibold text-white">
            Èske ou vle antre?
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
          className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold transition"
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
          onClick={() => onIgnore(challenge.id)}
          className="h-10 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-white text-sm font-semibold disabled:opacity-50 transition"
        >
          <X className="h-4 w-4" />
          <span>Non</span>
        </button>
      </div>
    </motion.div>
  );
}

interface DominoPendingHostModalProps {
  room: DominoRoom;
  hostProfile?: PlayerBadgeInfo | null;
  busy?: boolean;
  error?: string;
  onCancel: () => void;
}

export function DominoPendingHostModal({
  room,
  hostProfile,
  busy = false,
  error,
  onCancel,
}: DominoPendingHostModalProps) {
  const hostName = hostProfile?.username || room.host_username || 'Kreyatè a';
  const hostAvatar = hostProfile?.avatar_url ?? room.host_avatar_url ?? null;

  return (
    <div
      className="fixed inset-0 z-[58] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="domino-pending-host-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm rounded-2xl bg-[#141418] border border-amber-400/40 p-6 text-center shadow-2xl space-y-5"
      >
        <div className="flex justify-center">
          <PlayerAvatar
            username={hostName}
            avatarUrl={hostAvatar}
            size="xl"
            ringClassName="border-amber-400 ring-4 ring-amber-400/20"
          />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Defi Piblik · An Atant</span>
          </div>
          <h2
            id="domino-pending-host-title"
            className="font-display text-lg font-extrabold text-white leading-snug"
          >
            N ap tann konfimasyon {hostName}...
          </h2>
          <p className="text-xs font-semibold text-emerald-400">
            {formatDominoModeLabel(room.mode)} · Best of 3
          </p>
          <p className="text-xs text-[#a1a1aa]">
            Miz: <span className="font-mono font-bold text-white">{formatHTG(room.stake)}</span>
            {' · '}
            Ganyan an ap pran (90%):{' '}
            <span className="font-mono font-bold text-emerald-400">
              {formatHTG(room.winner_payout)}
            </span>
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white text-left">
            <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-sm font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <X className="h-4 w-4" />
          )}
          <span>Anile</span>
        </button>
      </motion.div>
    </div>
  );
}

interface DominoHostConfirmModalProps {
  room: DominoRoom;
  guestName: string;
  guestAvatarUrl?: string | null;
  busy?: boolean;
  error?: string;
  onAccept: () => void;
  onCancel: () => void;
}

export function DominoHostConfirmModal({
  room,
  guestName,
  guestAvatarUrl,
  busy = false,
  error,
  onAccept,
  onCancel,
}: DominoHostConfirmModalProps) {
  const safeGuestName = guestName || 'Advèsè';

  return (
    <div
      className="fixed inset-0 z-[58] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="domino-host-confirm-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm rounded-2xl bg-[#141418] border border-emerald-500/45 p-6 text-center shadow-2xl space-y-5"
      >
        <div className="flex justify-center">
          <PlayerAvatar
            username={safeGuestName}
            avatarUrl={guestAvatarUrl}
            size="xl"
            ringClassName="border-emerald-400 ring-4 ring-emerald-400/20"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-400">
            Defi Piblik · Konfimasyon
          </p>
          <h2
            id="domino-host-confirm-title"
            className="font-display text-lg font-extrabold text-white leading-snug"
          >
            {safeGuestName} antre nan defi ou a. Èske ou vle jwe?
          </h2>
          <p className="text-xs font-semibold text-emerald-400">
            {formatDominoModeLabel(room.mode)} · Best of 3
          </p>
          <p className="text-xs text-[#a1a1aa]">
            Miz: <span className="font-mono font-bold text-white">{formatHTG(room.stake)}</span>
            {' · '}
            Ganyan an ap pran (90%):{' '}
            <span className="font-mono font-bold text-emerald-400">
              {formatHTG(room.winner_payout)}
            </span>
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white text-left">
            <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-12 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-white text-sm font-semibold disabled:opacity-50 transition"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <X className="h-4 w-4" />
            )}
            <span>Anile</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onAccept}
            className="h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition active:scale-[0.98]"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>Jwe</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
