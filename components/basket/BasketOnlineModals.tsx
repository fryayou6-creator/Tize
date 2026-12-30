'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BASKET_MIN_BET,
  BASKET_PRESET_BETS,
  BasketRoom,
  generateBasketRoomCode,
  normalizeBasketRoomCode,
} from '@/lib/basket';
import {
  cancelBasketRoom,
  createBasketRoom,
  joinBasketRoom,
} from '@/lib/basket-service';
import { formatHTG } from '@/lib/types';

interface BasketPrivateRoomModalProps {
  isFree: boolean;
  isSignedIn: boolean;
  balance: number;
  waitingRoom: BasketRoom | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onRoomCreated: (room: BasketRoom, newBalance?: number) => void;
  onRoomJoined: (room: BasketRoom, newBalance?: number) => void;
  onRoomCancelled: (roomId: string, newBalance?: number) => void;
}

export function BasketPrivateRoomModal({
  isFree,
  isSignedIn,
  balance,
  waitingRoom,
  onClose,
  onOpenAuth,
  onOpenWallet,
  onRoomCreated,
  onRoomJoined,
  onRoomCancelled,
}: BasketPrivateRoomModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [betInput, setBetInput] = useState<string>(String(BASKET_MIN_BET));
  const [codeInput, setCodeInput] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  const parsedBet = isFree ? 0 : Math.round(Number(betInput) || 0);
  const betBelowMin = !isFree && parsedBet < BASKET_MIN_BET;
  const insufficientBalance = !isFree && isSignedIn && parsedBet > balance;
  const expectedPayout = isFree ? 0 : Math.round(parsedBet * 2 - Math.floor(parsedBet * 2 * 0.1));
  const cleanJoinCode = normalizeBasketRoomCode(codeInput);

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

  const handleCreate = async () => {
    if (busyRef.current) return;
    setError('');
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    if (!isFree) {
      if (parsedBet < BASKET_MIN_BET) {
        setError(`Miz minimòm lan se ${formatHTG(BASKET_MIN_BET)}.`);
        return;
      }
      if (parsedBet > balance) {
        setError('Balans ou ensifizan pou miz sa a.');
        return;
      }
    }

    busyRef.current = true;
    setIsBusy(true);
    try {
      const code = generateBasketRoomCode();
      const res = await createBasketRoom({
        stake: parsedBet,
        code,
        isPublic: false,
        isFree,
      });
      if (!res.ok || !res.room) {
        setError(res.error || 'Pa kapab kreye chanm prive a.');
        return;
      }
      onRoomCreated(res.room, res.newBalance);
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setError('');
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    if (cleanJoinCode.length < 4) {
      setError('Antre yon kòd chanm valid (omwen 4 karaktè).');
      return;
    }

    busyRef.current = true;
    setIsBusy(true);
    try {
      const res = await joinBasketRoom({ code: cleanJoinCode });
      if (!res.ok || !res.room) {
        setError(res.error || 'Pa kapab antre nan chanm sa a.');
        return;
      }
      onRoomJoined(res.room, res.newBalance);
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!waitingRoom || busyRef.current) return;
    setError('');
    busyRef.current = true;
    setIsBusy(true);
    try {
      const res = await cancelBasketRoom(waitingRoom.id);
      if (!res.ok) {
        setError(res.error || 'Pa kapab anile chanm lan.');
        return;
      }
      onRoomCancelled(waitingRoom.id, res.newBalance);
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const isWaitingForFriend =
    waitingRoom !== null &&
    waitingRoom.status === 'waiting' &&
    !waitingRoom.is_public;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="basket-private-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border ${
          isFree ? 'border-orange-500/35' : 'border-amber-500/40'
        } shadow-2xl overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-5 pb-4 border-b border-white/[0.08]">
          <div>
            <p className={`text-xs font-semibold mb-0.5 ${isFree ? 'text-orange-400' : 'text-amber-400'}`}>
              {isFree ? 'Basket 1v1 · 0 HTG · 90s' : 'Basket 1v1 · Pari 90% pòt · 90s'}
            </p>
            <h2 id="basket-private-modal-title" className="font-display text-xl font-bold text-white">
              {isFree ? 'Pati Prive Gratis' : 'Pati Prive ak Pari'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {isWaitingForFriend && waitingRoom ? (
            <div className="space-y-4 text-center">
              <div className="rounded-2xl bg-[#0b0b0d] border border-orange-500/35 p-5 space-y-3">
                <p className="text-xs font-medium text-[#a1a1aa]">
                  Pataje kòd sa a ak zanmi w lan
                </p>
                <p className="font-mono text-4xl font-black tracking-[0.22em] text-white select-all">
                  {waitingRoom.code}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(waitingRoom.code)}
                  className="mx-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3.5 text-xs font-bold text-white transition"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Kòd kopye!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Kopye kòd la</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 text-sm text-amber-300 font-medium">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Ap tann advèsè a antre...</span>
              </div>

              {!waitingRoom.is_free && waitingRoom.stake > 0 && (
                <p className="text-xs text-[#a1a1aa]">
                  Miz an sekirite:{' '}
                  <strong className="text-white font-mono">{formatHTG(waitingRoom.stake)}</strong>{' '}
                  · Ganyan an ap pran{' '}
                  <strong className="text-emerald-400 font-mono">
                    {formatHTG(waitingRoom.winner_payout)}
                  </strong>
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-lg bg-[#e50914]/10 border border-[#e50914]/35 px-3 py-2 text-xs text-[#ff868c] text-left"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleCancel()}
                className="w-full h-11 rounded-xl border border-[#e50914]/40 bg-[#e50914]/10 hover:bg-[#e50914]/20 text-[#ff868c] text-sm font-bold transition inline-flex items-center justify-center gap-2"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>
                  {waitingRoom.is_free
                    ? 'Anile chanm lan'
                    : `Anile & ranbouse ${formatHTG(waitingRoom.stake)}`}
                </span>
              </button>
            </div>
          ) : (
            <>
              {/* Create / Join Tabs */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setTab('create');
                    setError('');
                  }}
                  className={`h-10 rounded-lg text-xs font-bold transition inline-flex items-center justify-center gap-1.5 ${
                    tab === 'create'
                      ? isFree
                        ? 'bg-orange-500 text-[#0b0b0d]'
                        : 'bg-amber-500 text-[#0b0b0d]'
                      : 'text-[#a1a1aa] hover:text-white'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Kreye Chanm</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('join');
                    setError('');
                  }}
                  className={`h-10 rounded-lg text-xs font-bold transition inline-flex items-center justify-center gap-1.5 ${
                    tab === 'join'
                      ? isFree
                        ? 'bg-orange-500 text-[#0b0b0d]'
                        : 'bg-amber-500 text-[#0b0b0d]'
                      : 'text-[#a1a1aa] hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Antre ak Kòd</span>
                </button>
              </div>

              {tab === 'create' ? (
                <div className="space-y-3.5">
                  {isFree ? (
                    <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-3.5 text-xs text-[#d4d4d8] leading-relaxed">
                      Kreye yon chanm <strong className="text-orange-400">0 HTG</strong> epi pataje
                      kòd 6 karaktè a ak yon zanmi pou jwe Basket 1v1 an dirèk pandan 90 segonn.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-4 gap-1.5">
                        {BASKET_PRESET_BETS.map((amount) => {
                          const selected = parsedBet === amount;
                          return (
                            <button
                              key={amount}
                              type="button"
                              disabled={isBusy}
                              onClick={() => setBetInput(String(amount))}
                              className={`h-9 rounded-lg font-mono tabular-nums text-xs font-bold border transition ${
                                selected
                                  ? 'bg-amber-500 text-[#0b0b0d] border-amber-400'
                                  : 'bg-[#0b0b0d] text-white border-white/10 hover:border-amber-500/45'
                              }`}
                            >
                              {amount}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                        <input
                          type="number"
                          min={BASKET_MIN_BET}
                          step={50}
                          disabled={isBusy}
                          value={betInput}
                          onChange={(e) => setBetInput(e.target.value)}
                          aria-label="Miz chanm prive HTG"
                          className="w-full h-11 rounded-xl bg-[#0b0b0d] border border-white/15 focus:border-amber-400 focus:outline-none px-3 font-mono tabular-nums text-sm font-bold text-white"
                          placeholder="250"
                        />
                        <div className="h-11 px-3 rounded-xl bg-[#0b0b0d] border border-emerald-500/30 flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-[11px] text-[#a1a1aa]">Gany (90%):</span>
                          <span className="font-mono tabular-nums text-xs font-black text-emerald-400">
                            {expectedPayout > 0 ? formatHTG(expectedPayout) : '0 HTG'}
                          </span>
                        </div>
                      </div>

                      {isSignedIn && betBelowMin && (
                        <p className="flex items-center gap-1.5 text-xs text-amber-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>Miz minimòm lan se {formatHTG(BASKET_MIN_BET)}.</span>
                        </p>
                      )}
                      {insufficientBalance && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-[#e50914]/10 border border-[#e50914]/30 px-3 py-2">
                          <p className="text-xs text-[#ff868c]">
                            Balans ensifizan ({formatHTG(balance)}).
                          </p>
                          <button
                            type="button"
                            onClick={() => onOpenWallet('deposit')}
                            className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200 whitespace-nowrap"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            <span>Rechaje</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {error && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 rounded-lg bg-[#e50914]/10 border border-[#e50914]/35 px-3 py-2 text-xs text-[#ff868c]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </p>
                  )}

                  {!isSignedIn ? (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-black transition"
                    >
                      Konekte pou Kreye Chanm
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || betBelowMin || insufficientBalance}
                      onClick={() => void handleCreate()}
                      className={`w-full h-11 rounded-xl text-sm font-black transition inline-flex items-center justify-center gap-2 ${
                        !isBusy && !betBelowMin && !insufficientBalance
                          ? isFree
                            ? 'bg-orange-500 hover:bg-orange-400 text-[#0b0b0d]'
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0b0b0d]'
                          : 'bg-white/10 text-[#71717a] cursor-not-allowed'
                      }`}
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>N ap kreye...</span>
                        </>
                      ) : (
                        <>
                          <Users className="h-4 w-4" />
                          <span>
                            {isFree
                              ? 'Kreye Chanm Gratis (0 HTG)'
                              : `Kreye & Peye ${formatHTG(parsedBet)}`}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={(e) => void handleJoin(e)} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="basket-join-code"
                      className="block text-xs font-medium text-[#a1a1aa] mb-1.5"
                    >
                      Kòd chanm zanmi w lan
                    </label>
                    <input
                      id="basket-join-code"
                      type="text"
                      maxLength={10}
                      disabled={isBusy}
                      value={codeInput}
                      onChange={(e) => setCodeInput(normalizeBasketRoomCode(e.target.value))}
                      placeholder="EGZ. BSK7K2"
                      className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 focus:border-orange-400 focus:outline-none px-4 text-center font-mono text-xl font-black tracking-[0.2em] text-white uppercase"
                    />
                  </div>

                  {!isFree && (
                    <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                      Si chanm nan gen pari HTG, miz la ap dedwi otomatikman sou balans ou lè w antre.
                    </p>
                  )}

                  {error && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 rounded-lg bg-[#e50914]/10 border border-[#e50914]/35 px-3 py-2 text-xs text-[#ff868c]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </p>
                  )}

                  {!isSignedIn ? (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-black transition"
                    >
                      Konekte pou Antre
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={isBusy || cleanJoinCode.length < 4}
                      className={`w-full h-11 rounded-xl text-sm font-black transition inline-flex items-center justify-center gap-2 ${
                        !isBusy && cleanJoinCode.length >= 4
                          ? isFree
                            ? 'bg-orange-500 hover:bg-orange-400 text-[#0b0b0d]'
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0b0b0d]'
                          : 'bg-white/10 text-[#71717a] cursor-not-allowed'
                      }`}
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>N ap antre...</span>
                        </>
                      ) : (
                        <>
                          <KeyRound className="h-4 w-4" />
                          <span>Antre nan Chanm lan</span>
                        </>
                      )}
                    </button>
                  )}
                </form>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

interface BasketPublicChallengeModalProps {
  isSignedIn: boolean;
  myUserId: string | null;
  balance: number;
  challenges: BasketRoom[];
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onChallengeCreated: (room: BasketRoom, newBalance?: number) => void;
  onChallengeJoined: (room: BasketRoom, newBalance?: number) => void;
  onChallengeCancelled: (roomId: string, newBalance?: number) => void;
}

export function BasketPublicChallengeModal({
  isSignedIn,
  myUserId,
  balance,
  challenges,
  onClose,
  onOpenAuth,
  onOpenWallet,
  onChallengeCreated,
  onChallengeJoined,
  onChallengeCancelled,
}: BasketPublicChallengeModalProps) {
  const [tab, setTab] = useState<'list' | 'create'>('list');
  const [betInput, setBetInput] = useState<string>(String(BASKET_MIN_BET));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  const parsedBet = Math.round(Number(betInput) || 0);
  const betBelowMin = parsedBet < BASKET_MIN_BET;
  const insufficientBalance = isSignedIn && parsedBet > balance;
  const expectedPayout = Math.round(parsedBet * 2 - Math.floor(parsedBet * 2 * 0.1));

  const myWaitingChallenge = myUserId
    ? challenges.find((c) => c.host_id === myUserId && c.status === 'waiting')
    : undefined;

  const handleCreateChallenge = async () => {
    if (busyRef.current) return;
    setError('');
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    if (parsedBet < BASKET_MIN_BET) {
      setError(`Miz minimòm lan se ${formatHTG(BASKET_MIN_BET)}.`);
      return;
    }
    if (parsedBet > balance) {
      setError('Balans ou ensifizan pou miz sa a.');
      return;
    }

    busyRef.current = true;
    setBusyId('create');
    try {
      const res = await createBasketRoom({
        stake: parsedBet,
        code: generateBasketRoomCode(),
        isPublic: true,
        isFree: false,
      });
      if (!res.ok || !res.room) {
        setError(res.error || 'Pa kapab kreye defi piblik la.');
        return;
      }
      onChallengeCreated(res.room, res.newBalance);
      setTab('list');
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const handleAccept = async (room: BasketRoom) => {
    if (busyRef.current) return;
    setError('');
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    if (room.stake > balance) {
      setError(`Balans ou ensifizan (${formatHTG(balance)}) pou aksepte defi ${formatHTG(room.stake)} sa a.`);
      return;
    }

    busyRef.current = true;
    setBusyId(room.id);
    try {
      const res = await joinBasketRoom({ roomId: room.id });
      if (!res.ok || !res.room) {
        setError(res.error || 'Pa kapab aksepte defi sa a.');
        return;
      }
      onChallengeJoined(res.room, res.newBalance);
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const handleCancel = async (roomId: string) => {
    if (busyRef.current) return;
    setError('');
    busyRef.current = true;
    setBusyId(roomId);
    try {
      const res = await cancelBasketRoom(roomId);
      if (!res.ok) {
        setError(res.error || 'Pa kapab anile defi a.');
        return;
      }
      onChallengeCancelled(roomId, res.newBalance);
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="basket-public-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-amber-500/40 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs font-semibold text-amber-400 mb-0.5 flex items-center gap-1">
              <Radio className="h-3.5 w-3.5" />
              <span>Basket 1v1 · 90% pòt · 90s</span>
            </p>
            <h2 id="basket-public-modal-title" className="font-display text-xl font-bold text-white">
              Defi Piblik (HTG)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setTab('list');
                setError('');
              }}
              className={`h-10 rounded-lg text-xs font-bold transition ${
                tab === 'list'
                  ? 'bg-amber-500 text-[#0b0b0d]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Defi Disponib ({challenges.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError('');
              }}
              className={`h-10 rounded-lg text-xs font-bold transition inline-flex items-center justify-center gap-1.5 ${
                tab === 'create'
                  ? 'bg-amber-500 text-[#0b0b0d]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Kreye Defi</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg bg-[#e50914]/10 border border-[#e50914]/35 px-3 py-2 text-xs text-[#ff868c]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </p>
          )}

          {tab === 'list' ? (
            challenges.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm font-semibold text-white">
                  Poko gen defi piblik Basket aktif kounye a
                </p>
                <p className="text-xs text-[#a1a1aa]">
                  Kreye premye defi a pou lòt jwè yo vin defi w!
                </p>
                <button
                  type="button"
                  onClick={() => setTab('create')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 text-xs font-black text-[#0b0b0d] transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Kreye yon Defi</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {challenges.map((room) => {
                  const isMine = myUserId !== null && room.host_id === myUserId;
                  const rowBusy = busyId === room.id;
                  return (
                    <div
                      key={room.id}
                      className={`rounded-xl bg-[#0b0b0d] border p-3.5 flex items-center justify-between gap-3 ${
                        isMine ? 'border-amber-500/45' : 'border-white/[0.08]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          {room.host_username}
                          {isMine && (
                            <span className="ml-1.5 text-[11px] font-semibold text-amber-400">
                              (Ou)
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa]">
                          Miz{' '}
                          <strong className="font-mono text-white">
                            {formatHTG(room.stake)}
                          </strong>{' '}
                          · Gany{' '}
                          <strong className="font-mono text-emerald-400">
                            {formatHTG(room.winner_payout)}
                          </strong>
                        </p>
                      </div>

                      {isMine ? (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleCancel(room.id)}
                          className="h-9 px-3 rounded-lg border border-[#e50914]/40 bg-[#e50914]/10 hover:bg-[#e50914]/20 text-[#ff868c] text-xs font-bold transition inline-flex items-center gap-1.5 shrink-0"
                        >
                          {rowBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Anile</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleAccept(room)}
                          className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-xs font-black transition inline-flex items-center gap-1.5 shrink-0"
                        >
                          {rowBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Aksepte</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-3.5">
              {myWaitingChallenge ? (
                <div className="rounded-xl bg-[#0b0b0d] border border-amber-500/35 p-4 text-center space-y-2">
                  <p className="text-xs text-amber-300 font-semibold">
                    Ou deja gen yon defi piblik aktif ({formatHTG(myWaitingChallenge.stake)}).
                  </p>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleCancel(myWaitingChallenge.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e50914]/40 bg-[#e50914]/10 px-3 text-xs font-bold text-[#ff868c]"
                  >
                    {busyId === myWaitingChallenge.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Anile defi aktif mwen an</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {BASKET_PRESET_BETS.map((amount) => {
                      const selected = parsedBet === amount;
                      return (
                        <button
                          key={amount}
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => setBetInput(String(amount))}
                          className={`h-9 rounded-lg font-mono tabular-nums text-xs font-bold border transition ${
                            selected
                              ? 'bg-amber-500 text-[#0b0b0d] border-amber-400'
                              : 'bg-[#0b0b0d] text-white border-white/10 hover:border-amber-500/45'
                          }`}
                        >
                          {amount}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                    <input
                      type="number"
                      min={BASKET_MIN_BET}
                      step={50}
                      disabled={busyId !== null}
                      value={betInput}
                      onChange={(e) => setBetInput(e.target.value)}
                      aria-label="Miz defi piblik HTG"
                      className="w-full h-11 rounded-xl bg-[#0b0b0d] border border-white/15 focus:border-amber-400 focus:outline-none px-3 font-mono tabular-nums text-sm font-bold text-white"
                      placeholder="250"
                    />
                    <div className="h-11 px-3 rounded-xl bg-[#0b0b0d] border border-emerald-500/30 flex items-center gap-1.5 whitespace-nowrap">
                      <span className="text-[11px] text-[#a1a1aa]">Gany (90%):</span>
                      <span className="font-mono tabular-nums text-xs font-black text-emerald-400">
                        {expectedPayout > 0 ? formatHTG(expectedPayout) : '0 HTG'}
                      </span>
                    </div>
                  </div>

                  {isSignedIn && betBelowMin && (
                    <p className="flex items-center gap-1.5 text-xs text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Miz minimòm lan se {formatHTG(BASKET_MIN_BET)}.</span>
                    </p>
                  )}

                  {insufficientBalance && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#e50914]/10 border border-[#e50914]/30 px-3 py-2">
                      <p className="text-xs text-[#ff868c]">
                        Balans ensifizan ({formatHTG(balance)}).
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenWallet('deposit')}
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200 whitespace-nowrap"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>Rechaje</span>
                      </button>
                    </div>
                  )}

                  {!isSignedIn ? (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-sm font-black transition"
                    >
                      Konekte pou Kreye Defi
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId !== null || betBelowMin || insufficientBalance}
                      onClick={() => void handleCreateChallenge()}
                      className={`w-full h-11 rounded-xl text-sm font-black transition inline-flex items-center justify-center gap-2 ${
                        busyId === null && !betBelowMin && !insufficientBalance
                          ? 'bg-amber-500 hover:bg-amber-400 text-[#0b0b0d]'
                          : 'bg-white/10 text-[#71717a] cursor-not-allowed'
                      }`}
                    >
                      {busyId === 'create' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>N ap pibliye defi a...</span>
                        </>
                      ) : (
                        <>
                          <Radio className="h-4 w-4" />
                          <span>Pibliye Defi · {formatHTG(parsedBet)}</span>
                        </>
                      )}
                    </button>
                  )}

                  <p className="text-[11px] text-[#a1a1aa] text-center">
                    Pòt 90% pou ganyan an · Egalite ranbouse · Ou ka anile nenpòt lè anvan yon jwè aksepte.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
