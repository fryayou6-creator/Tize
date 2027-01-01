'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Home,
  Loader2,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeBotMove } from '@/lib/gomoku-ai';
import {
  checkWinAtMove,
  checkWinnerFromMoves,
  computeBetBreakdown,
  createEmptyBoard,
  TOTAL_CELLS,
} from '@/lib/gomoku-core';
import {
  playClickSound,
  playLossSound,
  playStoneSound,
  playWinSound,
} from '@/lib/sound';
import {
  loadBalance,
  loadBasketHistory,
  loadDominoHistory,
  loadDominoHistoryClearedAt,
  loadHistory,
  loadPenaltyHistory,
  loadPreferences,
  loadWalletRequests,
  saveBalance,
  saveBasketHistory,
  saveDominoHistory,
  saveDominoHistoryClearedAt,
  saveHistory,
  savePenaltyHistory,
  savePreferences,
  saveWalletRequests,
} from '@/lib/storage';
import { BasketMatchHistoryItem } from '@/lib/basket';
import { PenaltyMatchHistoryItem } from '@/lib/penalty';
import {
  DominoMatchHistoryItem,
  dominoRoomToHistoryItem,
} from '@/lib/domino';
import {
  fetchMyDominoMatchHistory,
  persistDominoHistoryClearedAt,
} from '@/lib/domino-service';
import { supabase } from '@/lib/supabase';
import { useTurnTimer } from '@/hooks/useTurnTimer';
import {
  appendSupabaseMove,
  cancelFreeSupabaseRoom,
  cancelSupabaseRoom,
  checkPublicRoomAvailabilityById,
  createSupabaseRoom,
  fetchActivePublicChallenges,
  fetchMyActiveRoom,
  fetchMySupabaseTransactions,
  fetchProfileById,
  fetchProfilesByIds,
  fetchSupabaseRoomByCode,
  fetchSupabaseServerTimeOffsetMs,
  finishFreeSupabaseRoom,
  forfeitFreeSupabaseRoomKeepalive,
  forfeitSupabaseRoom,
  forfeitSupabaseRoomKeepalive,
  settleSupabaseRoom,
  joinSupabaseRoom,
  loadOrCreateProfile,
  normalizeRoomCode,
  respondToPublicChallenge,
  signOutAccount,
  submitSupabaseTransaction,
  subscribeToMyProfile,
  subscribeToPublicChallenges,
  subscribeToSupabaseRoom,
} from '@/lib/supabase-service';
import {
  AppPreferences,
  BotDifficulty,
  formatHTG,
  GameMode,
  getDifficultyLabel,
  getPlayerName,
  INITIAL_BALANCE,
  MatchHistoryItem,
  MatchOutcome,
  MoveRecord,
  OnlineRoomMove,
  Player,
  PlayerBadgeInfo,
  ScreenView,
  SupabaseRoom,
  SupabaseTransaction,
  UserProfile,
  WalletProvider,
  WalletRequest,
} from '@/lib/types';
import AdminModal from './AdminModal';
import AuthModal from './AuthModal';
import ChallengeJoinedModal from './ChallengeJoinedModal';
import GomokuCanvas from './GomokuCanvas';
import Header from './Header';
import HistoryModal from './HistoryModal';
import LandingPage from './LandingPage';
import MainMenu from './MainMenu';
import tizeLogo from '@/public/images/tize-logo.jpg';
import OnlineRoomModal from './OnlineRoomModal';
import PendingHostModal from './PendingHostModal';
import PlayerAvatar from './PlayerAvatar';
import PublicChallengeModal from './PublicChallengeModal';
import PublicChallengePopup from './PublicChallengePopup';
import ResultModal from './ResultModal';
import RulesModal from './RulesModal';
import WalletModal from './WalletModal';
import DominoWorkspace from './domino/DominoWorkspace';
import BasketWorkspace from './basket/BasketWorkspace';
import PenaltyWorkspace from './penalty/PenaltyWorkspace';

type ActiveConfirm = {
  action: 'restart' | 'menu';
} | null;

export default function TizeApp() {
  // Persisted local state (Free / Bot demo mode)
  const [hydrated, setHydrated] = useState(false);
  const [localBalance, setLocalBalance] = useState<number>(INITIAL_BALANCE);
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [localDominoHistory, setLocalDominoHistory] = useState<DominoMatchHistoryItem[]>([]);
  const [remoteDominoHistory, setRemoteDominoHistory] = useState<DominoMatchHistoryItem[]>([]);
  const [dominoHistoryClearedAt, setDominoHistoryClearedAt] = useState<string | null>(null);
  const dominoHistoryClearedAtRef = useRef<string | null>(null);
  const [basketHistory, setBasketHistory] = useState<BasketMatchHistoryItem[]>([]);
  const [penaltyHistory, setPenaltyHistory] = useState<PenaltyMatchHistoryItem[]>([]);
  const [localRequests, setLocalRequests] = useState<WalletRequest[]>([]);
  const [prefs, setPrefs] = useState<AppPreferences>({
    notebookTheme: 'paper',
    soundEnabled: true,
  });

  // Supabase Auth & Profile state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(() => !supabase);
  const [remoteTransactions, setRemoteTransactions] = useState<SupabaseTransaction[]>([]);

  // Navigation & modals
  const [screen, setScreen] = useState<ScreenView>('menu');
  const [activeGameTab, setActiveGameTab] = useState<'gomoku' | 'domino' | 'basket' | 'penalty'>('gomoku');
  const [dominoMatchOpen, setDominoMatchOpen] = useState(false);
  const [basketMatchOpen, setBasketMatchOpen] = useState(false);
  const [penaltyMatchOpen, setPenaltyMatchOpen] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [showAdmin, setShowAdmin] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<
    'deposit' | 'withdraw' | 'requests' | null
  >(null);
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [onlineModalInitialType, setOnlineModalInitialType] = useState<'paid' | 'free'>('paid');
  const [showPublicChallengeModal, setShowPublicChallengeModal] = useState(false);
  const [publicChallengeModalView, setPublicChallengeModalView] = useState<
    'lobby' | 'waiting'
  >('lobby');
  const [publicJoinedRoom, setPublicJoinedRoom] = useState<SupabaseRoom | null>(null);
  const [pendingHostRoom, setPendingHostRoom] = useState<SupabaseRoom | null>(null);
  const [respondBusy, setRespondBusy] = useState(false);
  const [respondError, setRespondError] = useState('');
  const [incomingPublicChallenges, setIncomingPublicChallenges] = useState<
    SupabaseRoom[]
  >([]);
  const [dismissedPopupIds, setDismissedPopupIds] = useState<string[]>([]);
  const [hiddenListChallengeIds, setHiddenListChallengeIds] = useState<string[]>([]);
  const [acceptingChallengeId, setAcceptingChallengeId] = useState<string | null>(
    null
  );
  const [isRefreshingChallenges, setIsRefreshingChallenges] = useState(false);
  const [publicPopupError, setPublicPopupError] = useState('');
  const [showResultModal, setShowResultModal] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState<ActiveConfirm>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);

  // Match state
  const [mode, setMode] = useState<GameMode>('free_local');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('hard');
  const [stake, setStake] = useState<number>(0);
  const [playerColor, setPlayerColor] = useState<Player>(1);
  const [board, setBoard] = useState<Int8Array>(() => createEmptyBoard());
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [currentPlayer, setCurrentPlayer] = useState<Player>(1);
  const [outcome, setOutcome] = useState<MatchOutcome | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  // Real-time Supabase Online room state
  const [activeRoom, setActiveRoom] = useState<SupabaseRoom | null>(null);
  const [roomProfiles, setRoomProfiles] = useState<Record<string, PlayerBadgeInfo>>({});
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const hasServerDateOffsetRef = useRef<boolean>(false);

  const botTimerRef = useRef<number | null>(null);
  const botWorkerRef = useRef<Worker | null>(null);
  const botRequestIdRef = useRef<number>(0);
  const boardRef = useRef<Int8Array>(board);
  const outcomeRef = useRef<MatchOutcome | null>(outcome);
  const movesRef = useRef<MoveRecord[]>(moves);
  const localBalanceRef = useRef<number>(localBalance);
  const profileRef = useRef<UserProfile | null>(profile);
  const prefsRef = useRef<AppPreferences>(prefs);
  const activeRoomRef = useRef<SupabaseRoom | null>(activeRoom);
  const showPublicChallengeModalRef = useRef<boolean>(showPublicChallengeModal);
  const publicJoinedRoomRef = useRef<SupabaseRoom | null>(publicJoinedRoom);
  const pendingHostRoomRef = useRef<SupabaseRoom | null>(pendingHostRoom);
  const finishCalledForRoomRef = useRef<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const screenRef = useRef<ScreenView>(screen);
  const modeRef = useRef<GameMode>(mode);
  const [forfeitBusy, setForfeitBusy] = useState(false);

  // Authoritative balance: Supabase profile balance when signed in; 0 when signed out (no guest demo balance)
  const displayBalance = profile ? profile.balance : 0;

  useEffect(() => {
    boardRef.current = board;
    outcomeRef.current = outcome;
    movesRef.current = moves;
    localBalanceRef.current = localBalance;
    profileRef.current = profile;
    prefsRef.current = prefs;
    activeRoomRef.current = activeRoom;
    showPublicChallengeModalRef.current = showPublicChallengeModal;
    publicJoinedRoomRef.current = publicJoinedRoom;
    pendingHostRoomRef.current = pendingHostRoom;
    screenRef.current = screen;
    modeRef.current = mode;
  }, [
    board,
    outcome,
    moves,
    localBalance,
    profile,
    prefs,
    activeRoom,
    showPublicChallengeModal,
    publicJoinedRoom,
    pendingHostRoom,
    screen,
    mode,
  ]);

  // Load usernames & avatar_url from public.profiles for active room, joined public challenge, pending host room, and incoming public challenges
  const roomHostId = activeRoom?.host_id ?? '';
  const roomGuestId = activeRoom?.guest_id ?? '';
  const joinedGuestId = publicJoinedRoom?.guest_id ?? '';
  const pendingHostId = pendingHostRoom?.host_id ?? '';
  const incomingHostIdsKey = incomingPublicChallenges
    .map((c) => c.host_id)
    .filter(Boolean)
    .join(',');

  useEffect(() => {
    const idSet = new Set<string>();
    if (roomHostId) idSet.add(roomHostId);
    if (roomGuestId) idSet.add(roomGuestId);
    if (joinedGuestId) idSet.add(joinedGuestId);
    if (pendingHostId) idSet.add(pendingHostId);
    if (incomingHostIdsKey) {
      for (const rawId of incomingHostIdsKey.split(',')) {
        if (rawId) idSet.add(rawId);
      }
    }
    const ids = Array.from(idSet);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchProfilesByIds(ids).then((loaded) => {
      if (cancelled || Object.keys(loaded).length === 0) return;
      setRoomProfiles((prev) => ({ ...prev, ...loaded }));
    });

    return () => {
      cancelled = true;
    };
  }, [roomHostId, roomGuestId, joinedGuestId, pendingHostId, incomingHostIdsKey]);

  const hostProfileBadge: PlayerBadgeInfo | null = activeRoom
    ? activeRoom.host_id === profile?.id
      ? {
          id: profile.id,
          username: profile.username,
          avatar_url: profile.avatar_url,
        }
      : roomProfiles[activeRoom.host_id] || {
          id: activeRoom.host_id,
          username: activeRoom.host_username || 'Nwa',
          avatar_url: null,
        }
    : null;

  const guestProfileBadge: PlayerBadgeInfo | null = activeRoom
    ? activeRoom.guest_id && activeRoom.guest_id === profile?.id
      ? {
          id: profile.id,
          username: profile.username,
          avatar_url: profile.avatar_url,
        }
      : activeRoom.guest_id
      ? roomProfiles[activeRoom.guest_id] || {
          id: activeRoom.guest_id,
          username: activeRoom.guest_username || 'Wouj',
          avatar_url: null,
        }
      : null
    : null;

  const toastTimerRef = useRef<number | null>(null);
  const balanceRefreshTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const refreshTimers = balanceRefreshTimersRef.current;
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      refreshTimers.forEach((id) => window.clearTimeout(id));
      refreshTimers.length = 0;
    };
  }, []);

  const showErrorToast = useCallback((msg: string) => {
    setToastError(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastError((curr) => (curr === msg ? null : curr));
    }, 6000);
  }, []);

  const requireAuth = useCallback(
    (reason?: string): UserProfile | null => {
      const currProfile = profileRef.current;
      if (!supabase || !currProfile) {
        if (reason) {
          showErrorToast(reason);
        }
        setShowAuth(true);
        return null;
      }
      return currProfile;
    },
    [showErrorToast]
  );

  const refreshProfileAndTransactions = useCallback(
    async (userId: string, email?: string) => {
      const fresh = await fetchProfileById(userId, email);
      if (fresh) {
        setProfile(fresh);
      } else {
        console.error('[Tizè] Pa ka rechaje pwofil la apre mizajou balans lan.', {
          userId,
        });
      }
      const txs = await fetchMySupabaseTransactions(userId);
      setRemoteTransactions(txs);
      return fresh;
    },
    []
  );

  // Hydrate persisted local state from localStorage after mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setLocalBalance(loadBalance());
      setHistory(loadHistory());
      setLocalDominoHistory(loadDominoHistory());
      setBasketHistory(loadBasketHistory());
      setPenaltyHistory(loadPenaltyHistory());
      setLocalRequests(loadWalletRequests());
      setPrefs(loadPreferences());
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Initialize Supabase Auth session listener
  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const syncSession = async () => {
      try {
        const { data } = await supabase!.auth.getSession();
        accessTokenRef.current = data.session?.access_token ?? null;
        const user = data.session?.user;
        if (!active || !user) return;
        const remoteClearedRaw = user.user_metadata?.domino_history_cleared_at;
        const remoteCleared =
          typeof remoteClearedRaw === 'string' && Number.isFinite(Date.parse(remoteClearedRaw))
            ? remoteClearedRaw
            : null;
        const localCleared = loadDominoHistoryClearedAt(user.id);
        const mergedCleared =
          remoteCleared && localCleared
            ? Date.parse(remoteCleared) >= Date.parse(localCleared)
              ? remoteCleared
              : localCleared
            : remoteCleared || localCleared;
        dominoHistoryClearedAtRef.current = mergedCleared;
        setDominoHistoryClearedAt(mergedCleared);
        const fallbackName =
          (user.user_metadata?.username as string | undefined) ||
          user.email?.split('@')[0] ||
          'Jwè Tizè';
        const loaded = await loadOrCreateProfile(user.id, user.email, fallbackName);
        if (active && loaded) {
          setProfile(loaded);
          const [txs, myActiveRoom] = await Promise.all([
            fetchMySupabaseTransactions(loaded.id),
            fetchMyActiveRoom(loaded.id),
          ]);
          if (active) {
            setRemoteTransactions(txs);
            if (myActiveRoom && !activeRoomRef.current) {
              setActiveRoom(myActiveRoom);
              if (myActiveRoom.status === 'pending_host') {
                setPublicJoinedRoom(myActiveRoom);
              }
            }
          }
        }
      } catch (err) {
        console.error('[Tizè] Erè pandan verifikasyon sesyon an:', err);
      } finally {
        if (active) setAuthChecked(true);
      }
    };

    void syncSession();

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      accessTokenRef.current = session?.access_token ?? null;
      const user = session?.user;
      if (!user) {
        setProfile(null);
        setRemoteTransactions([]);
        setRemoteDominoHistory([]);
        dominoHistoryClearedAtRef.current = null;
        setDominoHistoryClearedAt(null);
        return;
      }
      const remoteClearedRaw = user.user_metadata?.domino_history_cleared_at;
      const remoteCleared =
        typeof remoteClearedRaw === 'string' && Number.isFinite(Date.parse(remoteClearedRaw))
          ? remoteClearedRaw
          : null;
      const localCleared = loadDominoHistoryClearedAt(user.id);
      const mergedCleared =
        remoteCleared && localCleared
          ? Date.parse(remoteCleared) >= Date.parse(localCleared)
            ? remoteCleared
            : localCleared
          : remoteCleared || localCleared;
      dominoHistoryClearedAtRef.current = mergedCleared;
      setDominoHistoryClearedAt(mergedCleared);
      const fallbackName =
        (user.user_metadata?.username as string | undefined) ||
        user.email?.split('@')[0] ||
        'Jwè Tizè';
      void loadOrCreateProfile(user.id, user.email, fallbackName).then(async (loaded) => {
        if (!active || !loaded) return;
        setProfile(loaded);
        const [txs, myActiveRoom] = await Promise.all([
          fetchMySupabaseTransactions(loaded.id),
          fetchMyActiveRoom(loaded.id),
        ]);
        if (active) {
          setRemoteTransactions(txs);
          if (myActiveRoom && !activeRoomRef.current) {
            setActiveRoom(myActiveRoom);
            if (myActiveRoom.status === 'pending_host') {
              setPublicJoinedRoom(myActiveRoom);
            }
          }
        }
      });
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  // Real-time balance sync on public.profiles so both winner and loser update instantaneously
  const signedInProfileId = profile?.id ?? null;
  useEffect(() => {
    if (!signedInProfileId) return;
    return subscribeToMyProfile(signedInProfileId, (newBalance) => {
      setProfile((prev) =>
        prev && prev.id === signedInProfileId
          ? { ...prev, balance: newBalance }
          : prev
      );
    });
  }, [signedInProfileId]);

  useEffect(() => {
    if (!signedInProfileId) return;
    if (activeGameTab !== 'domino' && !showHistory) return;
    let cancelled = false;
    const clearedAt = dominoHistoryClearedAt;
    void fetchMyDominoMatchHistory(signedInProfileId, clearedAt).then((rooms) => {
      if (cancelled || rooms === null) return;
      const activeClearedMs = dominoHistoryClearedAtRef.current
        ? Date.parse(dominoHistoryClearedAtRef.current)
        : NaN;
      const mapped: DominoMatchHistoryItem[] = [];
      for (const room of rooms) {
        const item = dominoRoomToHistoryItem(room, signedInProfileId);
        if (!item) continue;
        if (Number.isFinite(activeClearedMs)) {
          const itemMs = Date.parse(item.date);
          if (!Number.isFinite(itemMs) || itemMs <= activeClearedMs) continue;
        }
        mapped.push(item);
      }
      setRemoteDominoHistory(mapped);
    });
    return () => {
      cancelled = true;
    };
  }, [signedInProfileId, activeGameTab, showHistory, dominoHistoryClearedAt]);

  // Persist local state to localStorage after hydration
  useEffect(() => {
    if (!hydrated) return;
    saveBalance(localBalance);
  }, [localBalance, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveHistory(history);
  }, [history, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveDominoHistory(localDominoHistory);
  }, [localDominoHistory, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveBasketHistory(basketHistory);
  }, [basketHistory, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    savePenaltyHistory(penaltyHistory);
  }, [penaltyHistory, hydrated]);

  const handleRecordBasketHistory = useCallback((item: BasketMatchHistoryItem) => {
    setBasketHistory((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev].slice(0, 100);
    });
  }, []);

  const handleRecordPenaltyHistory = useCallback((item: PenaltyMatchHistoryItem) => {
    setPenaltyHistory((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev].slice(0, 100);
    });
  }, []);

  const refreshDominoHistory = useCallback(async (userId: string) => {
    const rooms = await fetchMyDominoMatchHistory(userId, dominoHistoryClearedAtRef.current);
    if (rooms === null) return;
    const activeClearedMs = dominoHistoryClearedAtRef.current
      ? Date.parse(dominoHistoryClearedAtRef.current)
      : NaN;
    const mapped: DominoMatchHistoryItem[] = [];
    for (const room of rooms) {
      const item = dominoRoomToHistoryItem(room, userId);
      if (!item) continue;
      if (Number.isFinite(activeClearedMs)) {
        const itemMs = Date.parse(item.date);
        if (!Number.isFinite(itemMs) || itemMs <= activeClearedMs) continue;
      }
      mapped.push(item);
    }
    setRemoteDominoHistory(mapped.slice(0, 100));
  }, []);

  const handleRecordDominoHistory = useCallback((item: DominoMatchHistoryItem) => {
    if (item.source === 'online') {
      setRemoteDominoHistory((prev) => {
        if (prev.some((x) => x.id === item.id)) return prev;
        return [item, ...prev].slice(0, 100);
      });
      return;
    }
    setLocalDominoHistory((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev].slice(0, 100);
    });
  }, []);

  const dominoHistory: DominoMatchHistoryItem[] = (() => {
    const clearedMs = dominoHistoryClearedAt ? Date.parse(dominoHistoryClearedAt) : NaN;
    const seen = new Set<string>();
    const merged: DominoMatchHistoryItem[] = [];
    for (const item of [...remoteDominoHistory, ...localDominoHistory]) {
      if (seen.has(item.id)) continue;
      if (Number.isFinite(clearedMs)) {
        const itemMs = Date.parse(item.date);
        if (Number.isFinite(itemMs) && itemMs <= clearedMs) continue;
      }
      seen.add(item.id);
      merged.push(item);
    }
    merged.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    return merged;
  })();

  const handleClearDominoHistory = useCallback(() => {
    const maxItemMs = [...remoteDominoHistory, ...localDominoHistory].reduce(
      (max, item) => {
        const ts = Date.parse(item.date);
        return Number.isFinite(ts) && ts > max ? ts : max;
      },
      0
    );
    const clearIso = new Date(Math.max(Date.now(), maxItemMs)).toISOString();
    dominoHistoryClearedAtRef.current = clearIso;
    setDominoHistoryClearedAt(clearIso);
    setLocalDominoHistory([]);
    setRemoteDominoHistory([]);

    const curr = profileRef.current;
    if (curr) {
      saveDominoHistoryClearedAt(curr.id, clearIso);
      void persistDominoHistoryClearedAt(clearIso).then((res) => {
        if (res.error) {
          showErrorToast(
            'Nou efase istorik Domino a lokalman, men nou pa rive sove l sou kont ou.'
          );
        }
      });
    }
  }, [remoteDominoHistory, localDominoHistory, showErrorToast]);

  useEffect(() => {
    if (!hydrated) return;
    saveWalletRequests(localRequests);
  }, [localRequests, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    savePreferences(prefs);
  }, [prefs, hydrated]);

  const clearBotTimer = useCallback(() => {
    botRequestIdRef.current += 1;
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearBotTimer();
      if (botWorkerRef.current) {
        botWorkerRef.current.terminate();
        botWorkerRef.current = null;
      }
    };
  }, [clearBotTimer]);

  const recordMatchAndSettle = useCallback(
    async (
      winner: Player | 'draw',
      winLine: Array<{ row: number; col: number }>,
      matchMode: GameMode,
      matchDifficulty: BotDifficulty,
      matchStake: number,
      matchPlayerColor: Player,
      movesCount: number,
      roomSnapshot?: SupabaseRoom | null,
      triggerServerFinish?: boolean,
      reason?: 'five_in_a_row' | 'timeout' | 'draw' | 'forfeit',
      beforeFinishPromise?: Promise<{ ok: boolean; error?: string }>
    ) => {
      if (outcomeRef.current) return;

      const isOnline = matchMode === 'bet_online';
      const isFreeOnline = isOnline && matchStake === 0;
      const isBetting = isOnline && matchStake > 0;
      const breakdown = computeBetBreakdown(matchStake, isBetting);
      const resolvedReason: 'five_in_a_row' | 'timeout' | 'draw' | 'forfeit' =
        winner === 'draw' ? 'draw' : reason ?? 'five_in_a_row';

      // It is mathematically impossible to align 5 pieces in fewer than 9 total moves
      if (isOnline && resolvedReason === 'five_in_a_row' && movesCount < 9) {
        console.warn('[Tizè bet_online] Ignored premature win before 9 moves:', {
          winner,
          movesCount,
          roomId: roomSnapshot?.id,
        });
        return;
      }
      if (isOnline && resolvedReason === 'timeout' && movesCount < 1) {
        console.warn('[Tizè bet_online] Ignored premature timeout at 0 moves:', {
          roomId: roomSnapshot?.id,
        });
        return;
      }
      if (isOnline && resolvedReason === 'draw' && movesCount < TOTAL_CELLS) {
        console.warn('[Tizè bet_online] Ignored premature draw before full board:', {
          movesCount,
          roomId: roomSnapshot?.id,
        });
        return;
      }

      let playerWon: boolean | undefined;
      let netChange = 0;
      let payout = 0;

      if (winner === 'draw') {
        playerWon = undefined;
        if (isBetting) {
          payout = breakdown.stake;
          netChange = 0;
        }
      } else if (matchMode === 'free_local') {
        playerWon = undefined;
      } else {
        playerWon = winner === matchPlayerColor;
        if (isBetting) {
          if (playerWon) {
            payout = breakdown.winnerPayout;
            netChange = payout - breakdown.stake;
          } else {
            payout = 0;
            netChange = -breakdown.stake;
          }
        }
      }

      const nextOutcome: MatchOutcome = {
        winner,
        winLine,
        playerWon,
        reason: resolvedReason,
        stake: isBetting ? breakdown.stake : 0,
        pot: isBetting ? breakdown.pot : 0,
        fee: isBetting ? breakdown.fee : 0,
        netChange,
        payout,
      };

      // Online matches (paid & free private): STOP the 45s timer and show Victory/Defeat immediately
      // BEFORE awaiting network finish/settlement/balance refresh.
      if (isOnline) {
        outcomeRef.current = nextOutcome;
        setOutcome(nextOutcome);
        setShowResultModal(true);

        if (playerWon === false) {
          playLossSound(prefsRef.current.soundEnabled);
        } else if (winner !== 'draw') {
          playWinSound(prefsRef.current.soundEnabled);
        }

        const onlineEntry: MatchHistoryItem = {
          id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          date: new Date().toISOString(),
          mode: matchMode,
          roomCode: roomSnapshot?.code,
          winner,
          playerColor: matchPlayerColor,
          movesCount,
          stake: isBetting ? breakdown.stake : 0,
          pot: isBetting ? breakdown.pot : 0,
          fee: isBetting ? breakdown.fee : 0,
          netChange,
        };
        setHistory((prev) => [onlineEntry, ...prev].slice(0, 100));

        if (
          roomSnapshot &&
          roomSnapshot.status !== 'finished' &&
          (triggerServerFinish || resolvedReason === 'five_in_a_row' || resolvedReason === 'draw') &&
          finishCalledForRoomRef.current !== roomSnapshot.id
        ) {
          finishCalledForRoomRef.current = roomSnapshot.id;

          if (beforeFinishPromise) {
            const moveUpload = await beforeFinishPromise;
            if (!moveUpload.ok) {
              finishCalledForRoomRef.current = null;
              console.error('[Tizè bet_online] Moving write failed before finish_match:', moveUpload.error);
              showErrorToast(
                moveUpload.error || 'Nou pa rive anrejistre dènye kou a sou sèvè a anvan reglaj la.'
              );
            }
          }

          if (finishCalledForRoomRef.current === roomSnapshot.id) {
            const winnerId =
              winner === 'draw'
                ? null
                : winner === 1
                ? roomSnapshot.host_id
                : roomSnapshot.guest_id;
            const winnerUsername =
              winner === 'draw'
                ? null
                : winner === 1
                ? roomSnapshot.host_username || 'Nwa'
                : roomSnapshot.guest_username || 'Wouj';

            if (isFreeOnline && roomSnapshot.is_public !== true) {
              // Free private room: close directly as finished with 0 HTG (NEVER call settle_room)
              const freeRes = await finishFreeSupabaseRoom(
                roomSnapshot.id,
                winnerId,
                winnerUsername
              );
              if (!freeRes.ok) {
                finishCalledForRoomRef.current = null;
                console.error('[Tizè free_private] finish failed:', freeRes.error);
                showErrorToast(
                  freeRes.error || 'Nou pa rive finalize pati gratis la sou sèvè a.'
                );
              } else {
                const settledAt = freeRes.finishedAt || new Date().toISOString();
                setActiveRoom((prev) =>
                  prev && prev.id === roomSnapshot.id
                    ? {
                        ...prev,
                        status: 'finished',
                        winner_id: freeRes.winnerId ?? winnerId,
                        winner_username: freeRes.winnerUsername ?? winnerUsername,
                        pot: 0,
                        fee: 0,
                        winner_payout: 0,
                        payout: 0,
                        finished_at: settledAt,
                      }
                    : prev
                );
              }
            } else {
              const rpcRes = await settleSupabaseRoom(
                roomSnapshot.id,
                winnerId,
                winnerUsername,
                movesCount,
                resolvedReason === 'forfeit' ? 'timeout' : resolvedReason
              );
              if (!rpcRes.ok) {
                finishCalledForRoomRef.current = null;
                console.error('[Tizè bet_online] settle_room echwe:', rpcRes.error);
                showErrorToast(
                  rpcRes.error || 'Nou pa rive finalize rezilta pari a sou sèvè a.'
                );
              } else {
                const settledPayout =
                  typeof rpcRes.payout === 'number' && rpcRes.payout > 0
                    ? rpcRes.payout
                    : breakdown.winnerPayout;
                const settledAt = rpcRes.finishedAt || new Date().toISOString();
                setActiveRoom((prev) =>
                  prev && prev.id === roomSnapshot.id
                    ? {
                        ...prev,
                        status: 'finished',
                        winner_id: rpcRes.winnerId ?? winnerId,
                        winner_username: rpcRes.winnerUsername ?? winnerUsername,
                        winner_payout: settledPayout,
                        payout: settledPayout,
                        finished_at: settledAt,
                      }
                    : prev
                );
                if (typeof rpcRes.newBalance === 'number') {
                  setProfile((prev) =>
                    prev ? { ...prev, balance: rpcRes.newBalance! } : prev
                  );
                }
              }
            }
          }
        }

        // Refresh authoritative balance for paid matches only (free rooms never change HTG balance)
        const latestProfile = profileRef.current;
        if (isBetting && latestProfile) {
          await refreshProfileAndTransactions(latestProfile.id, latestProfile.email);

          // Confirm balance again shortly after in case the opponent's finish_match RPC
          // committed milliseconds after the winning move event.
          const uid = latestProfile.id;
          const uemail = latestProfile.email;
          const t1 = window.setTimeout(() => {
            balanceRefreshTimersRef.current = balanceRefreshTimersRef.current.filter((id) => id !== t1);
            if (profileRef.current?.id === uid) {
              void refreshProfileAndTransactions(uid, uemail);
            }
          }, 900);
          const t2 = window.setTimeout(() => {
            balanceRefreshTimersRef.current = balanceRefreshTimersRef.current.filter((id) => id !== t2);
            if (profileRef.current?.id === uid) {
              void refreshProfileAndTransactions(uid, uemail);
            }
          }, 2500);
          balanceRefreshTimersRef.current.push(t1, t2);
        }
        return;
      }

      outcomeRef.current = nextOutcome;
      setOutcome(nextOutcome);
      setShowResultModal(true);

      if (playerWon === false) {
        playLossSound(prefsRef.current.soundEnabled);
      } else if (winner !== 'draw') {
        playWinSound(prefsRef.current.soundEnabled);
      }

      const entry: MatchHistoryItem = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: new Date().toISOString(),
        mode: matchMode,
        difficulty:
          matchMode === 'free_bot'
            ? matchDifficulty
            : undefined,
        roomCode: roomSnapshot?.code,
        winner,
        playerColor: matchMode === 'free_local' ? undefined : matchPlayerColor,
        movesCount,
        stake: isBetting ? breakdown.stake : 0,
        pot: isBetting ? breakdown.pot : 0,
        fee: isBetting ? breakdown.fee : 0,
        netChange,
      };

      setHistory((prev) => [entry, ...prev].slice(0, 100));
    },
    [refreshProfileAndTransactions, showErrorToast]
  );

  const resetBoardState = useCallback(() => {
    clearBotTimer();
    const fresh = createEmptyBoard();
    setBoard(fresh);
    setMoves([]);
    setCurrentPlayer(1);
    setOutcome(null);
    setShowResultModal(false);
    setResetSignal((s) => s + 1);
  }, [clearBotTimer]);

  const startLocalFree = useCallback(() => {
    if (!requireAuth('Konekte oswa kreye yon kont anvan ou jwe.')) return;
    playClickSound(prefsRef.current.soundEnabled);
    setMode('free_local');
    setStake(0);
    setPlayerColor(1);
    setActiveRoom(null);
    resetBoardState();
    setScreen('playing');
  }, [requireAuth, resetBoardState]);

  const startBotFree = useCallback(
    (diff: BotDifficulty) => {
      if (!requireAuth('Konekte oswa kreye yon kont anvan ou jwe kont bot la.')) return;
      playClickSound(prefsRef.current.soundEnabled);
      setMode('free_bot');
      setDifficulty(diff);
      setStake(0);
      setPlayerColor(1);
      setActiveRoom(null);
      resetBoardState();
      setScreen('playing');
    },
    [requireAuth, resetBoardState]
  );

  const enterOnlineMatch = useCallback(
    (room: SupabaseRoom, myColor: Player) => {
      finishCalledForRoomRef.current = null;
      clearBotTimer();

      const fresh = createEmptyBoard();
      const reconstructed: MoveRecord[] = [];
      for (const m of room.moves) {
        if (m.row >= 0 && m.row < 50 && m.col >= 0 && m.col < 50) {
          fresh[m.row * 50 + m.col] = m.player;
          reconstructed.push({
            row: m.row,
            col: m.col,
            player: m.player,
            moveNumber: m.moveNumber || reconstructed.length + 1,
          });
        }
      }

      // Synchronously reset refs so no Realtime event can read stale outcome/moves
      outcomeRef.current = null;
      boardRef.current = fresh;
      movesRef.current = reconstructed;
      activeRoomRef.current = room;

      setMode('bet_online');
      setDifficulty('hard');
      setStake(room.stake);
      setPlayerColor(myColor);
      setActiveRoom(room);
      setShowOnlineModal(false);
      setConfirmLeave(null);
      setBoard(fresh);
      setMoves(reconstructed);
      setCurrentPlayer(room.current_turn || (reconstructed.length % 2 === 0 ? 1 : 2));
      setOutcome(null);
      setShowResultModal(false);
      setResetSignal((s) => s + 1);
      setScreen('playing');
    },
    [clearBotTimer]
  );
  const handleTimeoutForfeit = useCallback(
    async (_loserId: string, winnerId: string) => {
      const roomSnap = activeRoomRef.current;
      const movesCount = movesRef.current.length;
      // Never forfeit on 0 moves, already-finished rooms, or if a winner is already declared
      if (
        !roomSnap?.id ||
        roomSnap.status !== 'playing' ||
        outcomeRef.current ||
        movesCount < 1 ||
        finishCalledForRoomRef.current === roomSnap.id
      ) {
        return;
      }

      // First check if a 5-in-a-row winner already exists in moves before declaring timeout
      const { winResult } = checkWinnerFromMoves(movesRef.current);
      const currProfile = profileRef.current;
      const myColor: Player =
        currProfile && roomSnap.host_id === currProfile.id ? 1 : 2;
      if (winResult && movesCount >= 9) {
        void recordMatchAndSettle(
          winResult.winner,
          winResult.line,
          'bet_online',
          'hard',
          roomSnap.stake,
          myColor,
          movesCount,
          roomSnap,
          true,
          'five_in_a_row'
        );
        return;
      }

      if (
        !roomSnap.guest_id ||
        roomSnap.guest_id === roomSnap.host_id ||
        (winnerId !== roomSnap.host_id && winnerId !== roomSnap.guest_id)
      ) {
        return;
      }

      const winnerUsername =
        winnerId === roomSnap.host_id
          ? roomSnap.host_username || 'Nwa'
          : roomSnap.guest_username || 'Wouj';

      finishCalledForRoomRef.current = roomSnap.id;

      const isFreePrivate = roomSnap.stake === 0 && roomSnap.is_public !== true;
      const rpcRes = isFreePrivate
        ? await finishFreeSupabaseRoom(roomSnap.id, winnerId, winnerUsername)
        : await settleSupabaseRoom(
            roomSnap.id,
            winnerId,
            winnerUsername,
            movesCount,
            'timeout'
          );
      if (!rpcRes.ok) {
        finishCalledForRoomRef.current = null;
        console.error('[Tizè timeout] finish echwe:', rpcRes.error);
        showErrorToast(
          rpcRes.error || 'Nou pa rive finalize abandòn tan fini an.'
        );
        return;
      }

      const resolvedWinnerId =
        rpcRes.winnerId &&
        (rpcRes.winnerId === roomSnap.host_id ||
          rpcRes.winnerId === roomSnap.guest_id)
          ? rpcRes.winnerId
          : winnerId;
      const resolvedWinnerUsername =
        rpcRes.winnerUsername ||
        (resolvedWinnerId === roomSnap.host_id
          ? roomSnap.host_username || 'Nwa'
          : roomSnap.guest_username || 'Wouj');
      const winnerColor: Player =
        resolvedWinnerId === roomSnap.host_id ? 1 : 2;
      const timeoutBreakdown = computeBetBreakdown(roomSnap.stake, !isFreePrivate);
      const settledPayout = isFreePrivate
        ? 0
        : 'payout' in rpcRes && typeof rpcRes.payout === 'number' && rpcRes.payout > 0
        ? rpcRes.payout
        : timeoutBreakdown.winnerPayout;
      const settledAt = rpcRes.finishedAt || new Date().toISOString();

      const nextBal =
        !isFreePrivate && 'newBalance' in rpcRes && typeof rpcRes.newBalance === 'number'
          ? rpcRes.newBalance
          : null;
      if (nextBal !== null) {
        setProfile((prev) => (prev ? { ...prev, balance: nextBal } : prev));
      }
      if (!isFreePrivate && currProfile) {
        await refreshProfileAndTransactions(currProfile.id, currProfile.email);
      }

      const settledRoom: SupabaseRoom = {
        ...roomSnap,
        status: 'finished',
        winner_id: resolvedWinnerId,
        winner_username: resolvedWinnerUsername,
        pot: isFreePrivate ? 0 : roomSnap.pot,
        fee: isFreePrivate ? 0 : roomSnap.fee,
        winner_payout: settledPayout,
        payout: settledPayout,
        finished_at: settledAt,
      };
      setActiveRoom(settledRoom);

      void recordMatchAndSettle(
        winnerColor,
        [],
        'bet_online',
        'hard',
        roomSnap.stake,
        myColor,
        movesCount,
        settledRoom,
        false,
        'timeout'
      );
    },
    [recordMatchAndSettle, refreshProfileAndTransactions, showErrorToast]
  );

  const onlineCurrentTurnUserId =
    activeRoom && activeRoom.status === 'playing' && moves.length > 0
      ? activeRoom.current_turn === 1
        ? activeRoom.host_id
        : activeRoom.guest_id
      : null;

  const onlineOpponentUserId =
    activeRoom && profile
      ? activeRoom.host_id === profile.id
        ? activeRoom.guest_id
        : activeRoom.host_id
      : null;

  // Sync local device clock offset against Supabase server time for Gomoku rooms & turns
  const activeOnlineRoomIdForClock =
    mode === 'bet_online' && activeRoom?.status === 'playing'
      ? activeRoom.id
      : null;

  useEffect(() => {
    if (activeGameTab !== 'gomoku' && !activeOnlineRoomIdForClock) return;
    let cancelled = false;
    const forceRefresh = Boolean(activeOnlineRoomIdForClock);
    void fetchSupabaseServerTimeOffsetMs(forceRefresh).then((offset) => {
      if (cancelled || offset === null || !Number.isFinite(offset)) return;
      hasServerDateOffsetRef.current = true;
      setServerTimeOffsetMs(offset);
    });
    return () => {
      cancelled = true;
    };
  }, [activeGameTab, activeOnlineRoomIdForClock]);

  const latestTurnTimestamp = (() => {
    const tStart = activeRoom?.turn_started_at ?? null;
    const tUpd = activeRoom?.updated_at ?? null;
    if (tStart && tUpd) {
      const ps = Date.parse(tStart);
      const pu = Date.parse(tUpd);
      if (Number.isFinite(pu) && (!Number.isFinite(ps) || pu > ps)) {
        return tUpd;
      }
      return tStart;
    }
    return tStart ?? tUpd;
  })();

  const { secondsLeft, isDanger } = useTurnTimer({
    turnStartedAt: latestTurnTimestamp,
    durationSeconds: 45,
    serverTimeOffsetMs,
    currentTurnUserId: onlineCurrentTurnUserId,
    myUserId: profile?.id ?? null,
    opponentUserId: onlineOpponentUserId,
    isGameOver:
      mode !== 'bet_online' ||
      Boolean(outcome) ||
      activeRoom?.status !== 'playing' ||
      moves.length === 0,
    onTimeoutForfeit: handleTimeoutForfeit,
  });


  const handleCreateOnlineRoom = useCallback(
    async (betAmount: number): Promise<{ error?: string }> => {
      const currProfile = requireAuth(
        'Konekte oswa kreye yon kont anvan ou kreye yon chanm.'
      );
      if (!currProfile) {
        setShowOnlineModal(false);
        return { error: 'Ou dwe konekte anvan ou kreye yon chanm.' };
      }

      const isFreePrivate = betAmount === 0;
      if (!isFreePrivate && (betAmount < 250 || betAmount > currProfile.balance)) {
        return {
          error: `Miz la dwe ant 250 HTG ak ${formatHTG(currProfile.balance)}.`,
        };
      }

      setOnlineBusy(true);
      const existingActive = await fetchMyActiveRoom(currProfile.id);
      if (existingActive) {
        setOnlineBusy(false);
        setActiveRoom(existingActive);
        return {
          error: 'Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.',
        };
      }

      // Private friends room MUST strictly remain is_public: false (no broadcast notifications)
      const res = await createSupabaseRoom(currProfile, betAmount, false);
      setOnlineBusy(false);

      if (res.error || !res.room) {
        const errMsg = res.error || 'Nou pa rive kreye chanm nan.';
        if (/aktif|active|deja/i.test(errMsg)) {
          void fetchMyActiveRoom(currProfile.id).then((found) => {
            if (found) setActiveRoom(found);
          });
        }
        return { error: errMsg };
      }

      if (!isFreePrivate) {
        if (typeof res.newBalance === 'number') {
          setProfile((prev) =>
            prev ? { ...prev, balance: res.newBalance! } : prev
          );
        }
        void refreshProfileAndTransactions(currProfile.id, currProfile.email);
      }

      playClickSound(prefsRef.current.soundEnabled);

      // Reset all local match state so previous match outcomes never bleed into a new room
      const emptyBoard = createEmptyBoard();
      finishCalledForRoomRef.current = null;
      outcomeRef.current = null;
      boardRef.current = emptyBoard;
      movesRef.current = [];
      activeRoomRef.current = res.room;

      setBoard(emptyBoard);
      setMoves([]);
      setCurrentPlayer(1);
      setOutcome(null);
      setShowResultModal(false);
      setConfirmLeave(null);
      setResetSignal((s) => s + 1);
      setActiveRoom(res.room);
      return {};
    },
    [requireAuth, refreshProfileAndTransactions]
  );

  const handleCreatePublicChallenge = useCallback(
    async (betAmount: number): Promise<{ error?: string }> => {
      const currProfile = requireAuth(
        'Konekte oswa kreye yon kont anvan ou lanse yon Defi Piblik.'
      );
      if (!currProfile) {
        setShowPublicChallengeModal(false);
        return { error: 'Ou dwe konekte anvan ou lanse yon Defi Piblik.' };
      }

      if (betAmount < 250 || betAmount > currProfile.balance) {
        return {
          error: `Miz la dwe ant 250 HTG ak ${formatHTG(currProfile.balance)}.`,
        };
      }

      setOnlineBusy(true);
      const existingActive = await fetchMyActiveRoom(currProfile.id);
      if (existingActive) {
        setOnlineBusy(false);
        setActiveRoom(existingActive);
        return {
          error: 'Ou deja gen yon defi aktif. Anile li anvan ou kreye yon lòt.',
        };
      }

      const res = await createSupabaseRoom(currProfile, betAmount, true);
      setOnlineBusy(false);

      if (res.error || !res.room) {
        const errMsg = res.error || 'Nou pa rive kreye defi piblik la.';
        if (/aktif|active|deja/i.test(errMsg)) {
          void fetchMyActiveRoom(currProfile.id).then((found) => {
            if (found) setActiveRoom(found);
          });
        }
        return { error: errMsg };
      }

      if (typeof res.newBalance === 'number') {
        setProfile((prev) =>
          prev ? { ...prev, balance: res.newBalance! } : prev
        );
      }
      void refreshProfileAndTransactions(currProfile.id, currProfile.email);

      playClickSound(prefsRef.current.soundEnabled);

      const emptyBoard = createEmptyBoard();
      finishCalledForRoomRef.current = null;
      outcomeRef.current = null;
      boardRef.current = emptyBoard;
      movesRef.current = [];
      activeRoomRef.current = res.room;

      setBoard(emptyBoard);
      setMoves([]);
      setCurrentPlayer(1);
      setOutcome(null);
      setShowResultModal(false);
      setConfirmLeave(null);
      setPublicJoinedRoom(null);
      setPublicChallengeModalView('waiting');
      setResetSignal((s) => s + 1);
      setActiveRoom(res.room);
      return {};
    },
    [requireAuth, refreshProfileAndTransactions]
  );

  const handleJoinOnlineRoom = useCallback(
    async (code: string): Promise<{ error?: string }> => {
      const currProfile = requireAuth(
        'Konekte oswa kreye yon kont anvan ou antre nan yon chanm.'
      );
      if (!currProfile) {
        setShowOnlineModal(false);
        return { error: 'Ou dwe konekte anvan ou antre nan yon chanm.' };
      }

      const normalizedCode = normalizeRoomCode(code);
      if (normalizedCode.length < 4) {
        return { error: 'Kòd chanm nan dwe gen omwen 4 karaktè.' };
      }

      setOnlineBusy(true);
      const res = await joinSupabaseRoom(normalizedCode, currProfile);
      setOnlineBusy(false);

      if (!res.ok || !res.room) {
        return { error: res.error || 'Erè pandan apèl join_room_by_code.' };
      }

      if (res.room.stake > 0) {
        if (typeof res.newBalance === 'number') {
          setProfile((prev) =>
            prev ? { ...prev, balance: res.newBalance! } : prev
          );
        }

        // Immediately refresh authoritative profile balance so the second player sees the stake deducted right away
        await refreshProfileAndTransactions(currProfile.id, currProfile.email);
      }

      playClickSound(prefsRef.current.soundEnabled);
      const myColor: Player = res.room.host_id === currProfile.id ? 1 : 2;
      setActiveRoom(res.room);

      if (res.room.status === 'playing' || res.room.guest_id) {
        enterOnlineMatch(res.room, myColor);
      }

      return {};
    },
    [requireAuth, enterOnlineMatch, refreshProfileAndTransactions]
  );

  const handleCancelWaitingRoom = useCallback(async () => {
    const roomSnap = activeRoomRef.current;
    const currProfile = profileRef.current;

    if (roomSnap && roomSnap.status === 'waiting' && currProfile) {
      const isFreePrivate = roomSnap.stake === 0 && roomSnap.is_public !== true;
      setOnlineBusy(true);
      const res = isFreePrivate
        ? await cancelFreeSupabaseRoom(roomSnap.id)
        : await cancelSupabaseRoom(roomSnap.id, 'cancelled');
      setOnlineBusy(false);

      if (!res.ok) {
        showErrorToast(
          res.error || 'Nou pa rive anile chanm datant lan. Eseye ankò.'
        );
        return;
      }

      if (!isFreePrivate) {
        const nextBal =
          'newBalance' in res && typeof res.newBalance === 'number'
            ? res.newBalance
            : null;
        if (nextBal !== null) {
          setProfile((prev) => (prev ? { ...prev, balance: nextBal } : prev));
        }
        await refreshProfileAndTransactions(currProfile.id, currProfile.email);
      }
    }

    setActiveRoom(null);
    setShowOnlineModal(false);
  }, [refreshProfileAndTransactions, showErrorToast]);

  // Close waiting modal locally WITHOUT calling respond_to_challenge(id, false)
  // so the creator's public challenge stays status === 'waiting' in the background.
  const handleClosePublicChallengeKeepActive = useCallback(() => {
    setShowPublicChallengeModal(false);
    setPublicPopupError('');
  }, []);

  const handleViewActiveRoom = useCallback(
    (room: SupabaseRoom) => {
      const currProfile = profileRef.current;
      if (!currProfile) return;
      if (room.status === 'playing') {
        setShowOnlineModal(false);
        setShowPublicChallengeModal(false);
        setPublicJoinedRoom(null);
        setPendingHostRoom(null);
        enterOnlineMatch(room, room.host_id === currProfile.id ? 1 : 2);
        return;
      }
      if (room.status === 'pending_host') {
        setShowOnlineModal(false);
        setShowPublicChallengeModal(false);
        setRespondError('');
        setPublicJoinedRoom(room);
        return;
      }
      if (room.is_public === true) {
        setShowOnlineModal(false);
        setPublicChallengeModalView('waiting');
        setShowPublicChallengeModal(true);
        return;
      }
      setShowPublicChallengeModal(false);
      setShowOnlineModal(true);
    },
    [enterOnlineMatch]
  );

  const handleCancelPublicChallenge = useCallback(
    async (roomIdOverride?: string) => {
      const roomSnap = activeRoomRef.current;
      const currProfile = profileRef.current;
      const targetId =
        roomIdOverride ||
        (roomSnap &&
        (roomSnap.status === 'waiting' || roomSnap.status === 'pending_host')
          ? roomSnap.id
          : null);

      if (targetId && currProfile) {
        setOnlineBusy(true);
        const isPrivateWaiting =
          roomSnap?.id === targetId &&
          roomSnap.is_public !== true &&
          roomSnap.status === 'waiting';
        const isFreePrivateWaiting = isPrivateWaiting && roomSnap.stake === 0;
        const res = isFreePrivateWaiting
          ? await cancelFreeSupabaseRoom(targetId)
          : isPrivateWaiting
          ? await cancelSupabaseRoom(targetId, 'cancelled')
          : await respondToPublicChallenge(targetId, false);
        setOnlineBusy(false);

        if (!res.ok) {
          showErrorToast(
            res.error || 'Nou pa rive anile defi aktif la. Eseye ankò.'
          );
          return;
        }

        if (!isFreePrivateWaiting) {
          const nextBal =
            'newBalance' in res && typeof res.newBalance === 'number'
              ? res.newBalance
              : null;
          if (nextBal !== null) {
            setProfile((prev) => (prev ? { ...prev, balance: nextBal } : prev));
          }
          await refreshProfileAndTransactions(currProfile.id, currProfile.email);
        }
      }

      if (!targetId || roomSnap?.id === targetId) {
        setActiveRoom(null);
      }
      setPublicJoinedRoom((prev) => (prev && prev.id === targetId ? null : prev));
      setPendingHostRoom((prev) => (prev && prev.id === targetId ? null : prev));
      setRespondError('');
      setPublicChallengeModalView('lobby');
      setShowPublicChallengeModal(false);
      setShowOnlineModal(false);
    },
    [refreshProfileAndTransactions, showErrorToast]
  );

  const handleAcceptPublicChallenge = useCallback(
    async (challenge: SupabaseRoom) => {
      const currProfile = requireAuth(
        'Konekte oswa kreye yon kont anvan ou aksepte yon Defi Piblik.'
      );
      if (!currProfile) return;

      const unavailableMsg = 'Chanm sa pa disponib.';
      const removeAndNotifyUnavailable = () => {
        setIncomingPublicChallenges((prev) =>
          prev.filter((r) => r.id !== challenge.id)
        );
        setPublicPopupError('');
        showErrorToast(unavailableMsg);
      };

      setPublicPopupError('');
      setAcceptingChallengeId(challenge.id);

      // Direct query BEFORE join_room_by_code to ensure room is still waiting
      const availability = await checkPublicRoomAvailabilityById(challenge.id);
      if (!availability.available) {
        setAcceptingChallengeId(null);
        removeAndNotifyUnavailable();
        return;
      }

      const res = await joinSupabaseRoom(challenge.code, currProfile);
      setAcceptingChallengeId(null);

      if (!res.ok || !res.room) {
        const realErr = res.error || unavailableMsg;
        const lower = realErr.toLowerCase();
        if (
          lower.includes('anile') ||
          lower.includes('envalid') ||
          lower.includes('ekspire') ||
          lower.includes('expired') ||
          lower.includes('cancelled') ||
          lower.includes('pa jwenn') ||
          lower.includes('pa disponib') ||
          lower.includes('konfimasyon') ||
          lower.includes('plen')
        ) {
          removeAndNotifyUnavailable();
          return;
        }
        setPublicPopupError(realErr);
        const refreshed = await fetchActivePublicChallenges(currProfile.id);
        if (refreshed !== null) {
          setIncomingPublicChallenges(refreshed);
        }
        return;
      }

      if (typeof res.newBalance === 'number') {
        setProfile((prev) =>
          prev ? { ...prev, balance: res.newBalance! } : prev
        );
      }
      await refreshProfileAndTransactions(currProfile.id, currProfile.email);

      playClickSound(prefsRef.current.soundEnabled);
      setPublicPopupError('');
      setRespondError('');
      setShowPublicChallengeModal(false);
      setIncomingPublicChallenges((prev) =>
        prev.filter((r) => r.id !== challenge.id)
      );
      setActiveRoom(res.room);

      const myColor: Player = res.room.host_id === currProfile.id ? 1 : 2;
      // Public challenge MUST wait for host confirmation before entering 'playing'
      if (res.room.status === 'pending_host') {
        setPendingHostRoom(res.room);
        return;
      }

      if (res.room.status === 'playing') {
        enterOnlineMatch(res.room, myColor);
        return;
      }

      removeAndNotifyUnavailable();
    },
    [requireAuth, refreshProfileAndTransactions, enterOnlineMatch, showErrorToast]
  );

  const handleHostRespondToChallenge = useCallback(
    async (accept: boolean) => {
      const target = publicJoinedRoomRef.current;
      const currProfile = profileRef.current;
      if (!target || !currProfile) return;

      setRespondError('');
      setRespondBusy(true);
      const res = await respondToPublicChallenge(target.id, accept);
      setRespondBusy(false);

      if (!res.ok) {
        const msg = res.error || 'Nou pa rive reponn defi piblik la.';
        setRespondError(msg);
        return;
      }

      if (typeof res.newBalance === 'number') {
        setProfile((prev) =>
          prev ? { ...prev, balance: res.newBalance! } : prev
        );
      }
      await refreshProfileAndTransactions(currProfile.id, currProfile.email);

      if (accept) {
        const playingRoom = res.room ?? { ...target, status: 'playing' as const };
        setPublicJoinedRoom(null);
        setRespondError('');
        setActiveRoom(playingRoom);
        enterOnlineMatch(playingRoom, 1);
      } else {
        setPublicJoinedRoom(null);
        setPendingHostRoom(null);
        setRespondError('');
        setActiveRoom(null);
        showErrorToast('Ou anile defi piblik la. Miz tou de jwè yo ranbouse.');
      }
    },
    [refreshProfileAndTransactions, enterOnlineMatch, showErrorToast]
  );

  const handleGuestCancelPendingHost = useCallback(async () => {
    const target = pendingHostRoomRef.current;
    const currProfile = profileRef.current;
    if (!target || !currProfile) return;

    setRespondError('');
    setRespondBusy(true);
    const res = await respondToPublicChallenge(target.id, false);
    setRespondBusy(false);

    if (!res.ok) {
      setRespondError(res.error || 'Nou pa rive anile defi a.');
      return;
    }

    if (typeof res.newBalance === 'number') {
      setProfile((prev) =>
        prev ? { ...prev, balance: res.newBalance! } : prev
      );
    }
    await refreshProfileAndTransactions(currProfile.id, currProfile.email);
    setPendingHostRoom(null);
    setPublicJoinedRoom(null);
    setRespondError('');
    setActiveRoom(null);
    showErrorToast('Ou anile defi a. Miz ou ranbouse.');
  }, [refreshProfileAndTransactions, showErrorToast]);

  // Pressing "Non" on the floating popup ONLY dismisses the popup;
  // it MUST stay visible in "Lis Defi ki Disponib".
  const handleDeclinePublicChallenge = useCallback((roomId: string) => {
    setDismissedPopupIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
    setPublicPopupError('');
  }, []);

  // Pressing "Non" in "Lis Defi ki Disponib" hides that challenge locally from the list only.
  const handleHideChallengeFromList = useCallback((roomId: string) => {
    setHiddenListChallengeIds((prev) =>
      prev.includes(roomId) ? prev : [...prev, roomId]
    );
  }, []);

  const handleManualRefreshPublicChallenges = useCallback(async () => {
    const currProfile = profileRef.current;
    if (!currProfile) return;
    setIsRefreshingChallenges(true);
    setPublicPopupError('');
    try {
      const list = await fetchActivePublicChallenges(currProfile.id);
      if (list === null) {
        return;
      }
      setHiddenListChallengeIds([]);
      setIncomingPublicChallenges(
        list.filter(
          (r) =>
            r.status === 'waiting' &&
            !r.guest_id &&
            r.host_id !== currProfile.id
        )
      );
    } finally {
      setIsRefreshingChallenges(false);
    }
  }, []);

  // Apply a move (local, bot, or synced online move)
  const applyMove = useCallback(
    (row: number, col: number, movingPlayer: Player, pushToSupabase: boolean) => {
      if (outcomeRef.current) return false;
      const b = boardRef.current;
      const idx = row * 50 + col;
      if (b[idx] !== 0) return false;

      const nextBoard = new Int8Array(b);
      nextBoard[idx] = movingPlayer;
      const moveNumber = movesRef.current.length + 1;
      const moveRecord: MoveRecord = { row, col, player: movingPlayer, moveNumber };
      const nextMoves = [...movesRef.current, moveRecord];
      const nextTurn: Player = movingPlayer === 1 ? 2 : 1;

      setBoard(nextBoard);
      setMoves(nextMoves);
      playStoneSound(movingPlayer, prefsRef.current.soundEnabled);

      const roomSnap = activeRoomRef.current;
      let moveUploadPromise: Promise<{ ok: boolean; error?: string }> | undefined;

      if (pushToSupabase && mode === 'bet_online' && roomSnap) {
        const remoteMoves: OnlineRoomMove[] = nextMoves.map((m) => ({
          row: m.row,
          col: m.col,
          player: m.player,
          moveNumber: m.moveNumber,
          timestamp: Date.now(),
        }));
        moveUploadPromise = appendSupabaseMove(roomSnap.id, remoteMoves, nextTurn).then(
          (res) => {
            if (!res.ok) {
              showErrorToast(
                res.error || 'Nou pa rive voye kou sa a sou sèvè Supabase la.'
              );
              return res;
            }
            if (res.serverTurnStartedAt || res.serverUpdatedAt) {
              const tStart = res.serverTurnStartedAt ?? null;
              const tUpd = res.serverUpdatedAt ?? null;
              let serverTs = tStart ?? tUpd;
              if (tStart && tUpd) {
                const ps = Date.parse(tStart);
                const pu = Date.parse(tUpd);
                if (Number.isFinite(pu) && (!Number.isFinite(ps) || pu > ps)) {
                  serverTs = tUpd;
                }
              }
              if (serverTs && !hasServerDateOffsetRef.current) {
                const parsed = Date.parse(serverTs);
                if (Number.isFinite(parsed) && parsed > 0) {
                  const diff = parsed - Date.now();
                  if (Math.abs(diff) > 2000) {
                    setServerTimeOffsetMs(diff);
                  }
                }
              }
              setActiveRoom((prev) =>
                prev && prev.id === roomSnap.id
                  ? {
                      ...prev,
                      current_turn: nextTurn,
                      turn_started_at:
                        res.serverTurnStartedAt ?? prev.turn_started_at,
                      updated_at: res.serverUpdatedAt ?? prev.updated_at,
                    }
                  : prev
              );
            }
            return res;
          }
        );
      }

      const winResult = checkWinAtMove(nextBoard, row, col, movingPlayer);
      if (winResult && (mode !== 'bet_online' || moveNumber >= 9)) {
        void recordMatchAndSettle(
          winResult.winner,
          winResult.line,
          mode,
          difficulty,
          stake,
          playerColor,
          moveNumber,
          roomSnap,
          mode === 'bet_online',
          'five_in_a_row',
          moveUploadPromise
        );
        return true;
      }

      if (moveNumber >= TOTAL_CELLS) {
        void recordMatchAndSettle(
          'draw',
          [],
          mode,
          difficulty,
          stake,
          playerColor,
          moveNumber,
          roomSnap,
          mode === 'bet_online',
          'draw',
          moveUploadPromise
        );
        return true;
      }

      setCurrentPlayer(nextTurn);
      return true;
    },
    [mode, difficulty, stake, playerColor, recordMatchAndSettle, showErrorToast]
  );

  // Shared handler for Realtime updates and waiting-room fallback polling
  const handleRemoteRoomUpdate = useCallback(
    (updated: SupabaseRoom) => {
      const currentRoom = activeRoomRef.current;
      // Ignore updates that do not belong to the currently tracked room
      if (currentRoom && updated.code !== currentRoom.code) {
        return;
      }

      // Never allow guest_id / player_o to overwrite host_id / player_x
      if (
        currentRoom &&
        currentRoom.host_id &&
        updated.host_id !== currentRoom.host_id
      ) {
        console.warn('[Tizè bet_online] Ignored room update attempting to overwrite host_id:', {
          currentHost: currentRoom.host_id,
          incomingHost: updated.host_id,
          code: updated.code,
        });
        return;
      }

      const safeRoom: SupabaseRoom =
        updated.guest_id && updated.guest_id === updated.host_id
          ? { ...updated, guest_id: null, guest_username: null }
          : updated;

      setActiveRoom(safeRoom);
      const currProfile = profileRef.current;
      if (!currProfile) return;

      const myColor: Player = safeRoom.host_id === currProfile.id ? 1 : 2;

      // Handle cancelled or expired rooms cleanly (including host cancelling a pending_host public challenge)
      if (safeRoom.status === 'cancelled' || safeRoom.status === 'expired') {
        const wasPendingGuest = Boolean(
          pendingHostRoomRef.current &&
            pendingHostRoomRef.current.id === safeRoom.id
        );
        const wasPendingHost = Boolean(
          publicJoinedRoomRef.current &&
            publicJoinedRoomRef.current.id === safeRoom.id
        );
        void refreshProfileAndTransactions(currProfile.id, currProfile.email);
        if (screen !== 'playing') {
          setActiveRoom(null);
          setPublicJoinedRoom(null);
          setPendingHostRoom(null);
          setRespondError('');
          setShowPublicChallengeModal(false);
          setShowOnlineModal(false);
          if (safeRoom.status === 'cancelled' && wasPendingGuest) {
            showErrorToast('Kreyatè a anile defi a.');
          } else if (safeRoom.status === 'cancelled' && wasPendingHost) {
            showErrorToast('Advèsè a anile defi a. Miz ou ranbouse.');
          } else if (safeRoom.status === 'expired' && safeRoom.is_public) {
            showErrorToast('Defi piblik la pa aktif ankò. Miz ou ranbouse.');
          }
        }
        return;
      }

      // Public challenge pending host confirmation: show host popup & keep guest waiting
      if (
        safeRoom.status === 'pending_host' &&
        safeRoom.guest_id &&
        safeRoom.guest_id !== safeRoom.host_id
      ) {
        if (safeRoom.host_id === currProfile.id) {
          setShowPublicChallengeModal(false);
          setRespondError('');
          setPublicJoinedRoom(safeRoom);
        } else if (safeRoom.guest_id === currProfile.id) {
          setPendingHostRoom(safeRoom);
        }
        return;
      }

      // Transition to active match when status becomes 'playing'
      if (
        safeRoom.status === 'playing' &&
        safeRoom.guest_id &&
        safeRoom.guest_id !== safeRoom.host_id
      ) {
        if (
          pendingHostRoomRef.current &&
          pendingHostRoomRef.current.id === safeRoom.id
        ) {
          setPendingHostRoom(null);
          setRespondError('');
          enterOnlineMatch(safeRoom, 2);
          return;
        }
        if (
          (publicJoinedRoomRef.current &&
            publicJoinedRoomRef.current.id === safeRoom.id) ||
          (safeRoom.is_public === true &&
            safeRoom.host_id === currProfile.id &&
            showPublicChallengeModalRef.current)
        ) {
          setShowPublicChallengeModal(false);
          setPublicJoinedRoom(null);
          setRespondError('');
          enterOnlineMatch(safeRoom, 1);
          return;
        }
        if (showOnlineModal) {
          enterOnlineMatch(safeRoom, myColor);
          return;
        }
      }

      // Always refresh authoritative balance when the room finishes (even if user already left playing screen)
      if (safeRoom.status === 'finished') {
        void refreshProfileAndTransactions(currProfile.id, currProfile.email);
        if (
          (showOnlineModal ||
            showPublicChallengeModalRef.current ||
            publicJoinedRoomRef.current ||
            pendingHostRoomRef.current) &&
          screen !== 'playing'
        ) {
          setActiveRoom(null);
          setShowPublicChallengeModal(false);
          setPublicJoinedRoom(null);
          setPendingHostRoom(null);
          return;
        }
      }

      // Sync incoming opponent moves live AND check full-board winner on EVERY update
      if (screen === 'playing' && mode === 'bet_online') {
        const { board: checkedBoard, winResult: movesWin } = checkWinnerFromMoves(
          safeRoom.moves
        );

        if (safeRoom.moves.length > movesRef.current.length) {
          const syncedMoves: MoveRecord[] = [];
          for (const m of safeRoom.moves) {
            if (m.row >= 0 && m.row < 50 && m.col >= 0 && m.col < 50) {
              syncedMoves.push({
                row: m.row,
                col: m.col,
                player: m.player,
                moveNumber: m.moveNumber || syncedMoves.length + 1,
              });
            }
          }
          const latest = syncedMoves[syncedMoves.length - 1];
          boardRef.current = checkedBoard;
          movesRef.current = syncedMoves;
          setBoard(checkedBoard);
          setMoves(syncedMoves);

          if (latest && latest.player !== myColor) {
            playStoneSound(latest.player, prefsRef.current.soundEnabled);
          }

          if (!movesWin) {
            setCurrentPlayer(
              safeRoom.current_turn || (syncedMoves.length % 2 === 0 ? 1 : 2)
            );
          }

          if (!hasServerDateOffsetRef.current) {
            const tStart = safeRoom.turn_started_at ?? null;
            const tUpd = safeRoom.updated_at ?? null;
            let serverTs = tStart ?? tUpd;
            if (tStart && tUpd) {
              const ps = Date.parse(tStart);
              const pu = Date.parse(tUpd);
              if (Number.isFinite(pu) && (!Number.isFinite(ps) || pu > ps)) {
                serverTs = tUpd;
              }
            }
            if (serverTs) {
              const parsed = Date.parse(serverTs);
              if (Number.isFinite(parsed) && parsed > 0) {
                const diff = parsed - Date.now();
                if (Math.abs(diff) > 2000) {
                  setServerTimeOffsetMs(diff);
                }
              }
            }
          }
        }

        // Immediate 5-in-a-row detection: stop 45s timer and show Victory/Defeat on BOTH phones
        if (movesWin && safeRoom.moves.length >= 9 && !outcomeRef.current) {
          void recordMatchAndSettle(
            movesWin.winner,
            movesWin.line,
            'bet_online',
            'hard',
            safeRoom.stake,
            myColor,
            safeRoom.moves.length,
            safeRoom,
            safeRoom.status !== 'finished',
            'five_in_a_row'
          );
          return;
        }

        // Server finished state (supports 5-in-a-row, 45s timeout, AND instant forfeit even at 0 moves)
        const hasValidWinnerId = Boolean(
          safeRoom.winner_id &&
            (safeRoom.winner_id === safeRoom.host_id ||
              (safeRoom.guest_id && safeRoom.winner_id === safeRoom.guest_id))
        );
        const isFullBoardDraw =
          safeRoom.winner_id === null && safeRoom.moves.length >= TOTAL_CELLS;

        if (
          safeRoom.status === 'finished' &&
          !outcomeRef.current &&
          (hasValidWinnerId || isFullBoardDraw)
        ) {
          const remoteWinner: Player | 'draw' = isFullBoardDraw
            ? 'draw'
            : safeRoom.winner_id === safeRoom.host_id
            ? 1
            : 2;
          const finishReason: 'five_in_a_row' | 'timeout' | 'draw' | 'forfeit' =
            isFullBoardDraw
              ? 'draw'
              : movesWin
              ? 'five_in_a_row'
              : 'forfeit';
          void recordMatchAndSettle(
            remoteWinner,
            movesWin?.line ?? [],
            'bet_online',
            'hard',
            safeRoom.stake,
            myColor,
            safeRoom.moves.length,
            safeRoom,
            false,
            finishReason
          );
        }
      }
    },
    [
      showOnlineModal,
      screen,
      mode,
      enterOnlineMatch,
      refreshProfileAndTransactions,
      recordMatchAndSettle,
      showErrorToast,
    ]
  );

  // Real-time Supabase channel subscription on rooms table filtered by code
  const activeRoomCode = activeRoom?.code ?? null;
  const activeRoomStatus = activeRoom?.status ?? null;
  const hasMatchOutcome = Boolean(outcome);
  const handleRemoteRoomUpdateRef = useRef(handleRemoteRoomUpdate);

  useEffect(() => {
    handleRemoteRoomUpdateRef.current = handleRemoteRoomUpdate;
  }, [handleRemoteRoomUpdate]);

  useEffect(() => {
    if (!activeRoomCode) return;
    return subscribeToSupabaseRoom(activeRoomCode, (room) => {
      handleRemoteRoomUpdateRef.current(room);
    });
  }, [activeRoomCode]);

  // Fallback polling during 'waiting' (every 3s), 'pending_host' (every 2s), AND 'playing' (every 2.5s)
  // so spotty mobile networks never miss a join, host confirmation/cancel, move, win, or finished state.
  useEffect(() => {
    if (!activeRoomCode) return;
    const shouldPollWaiting = activeRoomStatus === 'waiting';
    const shouldPollPendingHost = activeRoomStatus === 'pending_host';
    const shouldPollPlaying = activeRoomStatus === 'playing' && !hasMatchOutcome;
    if (!shouldPollWaiting && !shouldPollPendingHost && !shouldPollPlaying) return;

    let cancelled = false;
    const pollMs = shouldPollPendingHost ? 2000 : shouldPollPlaying ? 2500 : 3000;

    const poll = async () => {
      const { room, error } = await fetchSupabaseRoomByCode(activeRoomCode);
      if (cancelled) return;
      if (error) {
        console.warn('[Tizè polling] Erè pandan lekti chanm nan:', error);
        return;
      }
      if (!room) return;

      const curr = activeRoomRef.current;
      if (shouldPollWaiting) {
        if (room.status !== 'waiting' || room.guest_id) {
          handleRemoteRoomUpdateRef.current(room);
        }
      } else if (shouldPollPendingHost) {
        if (room.status !== 'pending_host') {
          handleRemoteRoomUpdateRef.current(room);
        }
      } else if (
        !curr ||
        room.status !== curr.status ||
        room.moves.length !== curr.moves.length ||
        room.current_turn !== curr.current_turn ||
        room.winner_id !== curr.winner_id ||
        (room.moves.length >= 9 && checkWinnerFromMoves(room.moves).winResult !== null)
      ) {
        handleRemoteRoomUpdateRef.current(room);
      }
    };

    const intervalId = window.setInterval(() => {
      void poll();
    }, pollMs);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeRoomCode, activeRoomStatus, hasMatchOutcome]);

  // Real-time subscription + 5s polling fallback for PUBLIC challenges ONLY (is_public = true)
  const signedInUserId = profile?.id ?? null;

  // Strictly isolated: only subscribe & poll Gomoku public challenges when activeGameTab === 'gomoku'
  useEffect(() => {
    if (!signedInUserId || activeGameTab !== 'gomoku') {
      return;
    }

    let cancelled = false;
    let refetchTimer: number | null = null;

    const filterValid = (list: SupabaseRoom[]) =>
      list.filter(
        (r) =>
          r.status === 'waiting' &&
          !r.guest_id &&
          r.host_id !== signedInUserId
      );

    const syncActivePublic = async () => {
      const list = await fetchActivePublicChallenges(signedInUserId);
      if (cancelled || list === null) return;
      setIncomingPublicChallenges(filterValid(list));
    };

    const scheduleRefetch = () => {
      if (cancelled) return;
      if (refetchTimer !== null) {
        window.clearTimeout(refetchTimer);
      }
      refetchTimer = window.setTimeout(() => {
        refetchTimer = null;
        void syncActivePublic();
      }, 150);
    };

    void syncActivePublic();

    // Only remove immediately on a confirmed DELETE; otherwise preserve last valid list
    // and re-fetch authoritative waiting rooms after INSERT/UPDATE/DELETE.
    const unsubscribe = subscribeToPublicChallenges((deletedId) => {
      if (cancelled) return;
      if (deletedId) {
        setIncomingPublicChallenges((prev) =>
          prev.filter((r) => r.id !== deletedId)
        );
      }
      scheduleRefetch();
    });

    const pollId = window.setInterval(() => {
      void syncActivePublic();
    }, 5000);

    return () => {
      cancelled = true;
      if (refetchTimer !== null) {
        window.clearTimeout(refetchTimer);
      }
      unsubscribe();
      window.clearInterval(pollId);
    };
  }, [signedInUserId, activeGameTab]);

  const isBotMatchActive =
    screen === 'playing' &&
    !outcome &&
    mode === 'free_bot';

  const botColorActive: Player = playerColor === 1 ? 2 : 1;
  const isBotTurnNow = isBotMatchActive && currentPlayer === botColorActive;

  // Bot turn scheduler (Free Bot — runs in Web Worker for smooth mobile UX)
  useEffect(() => {
    if (!isBotTurnNow) return;

    const requestId = ++botRequestIdRef.current;
    const delayMs = 120;
    const aiDiff: BotDifficulty = difficulty;

    const runFallback = (boardCopy: Int8Array) => {
      if (botRequestIdRef.current !== requestId || outcomeRef.current) return;
      const move = computeBotMove(boardCopy, botColorActive, aiDiff);
      if (botRequestIdRef.current !== requestId || outcomeRef.current) return;
      applyMove(move.row, move.col, botColorActive, false);
    };

    botTimerRef.current = window.setTimeout(() => {
      botTimerRef.current = null;
      if (botRequestIdRef.current !== requestId || outcomeRef.current) return;

      const boardCopy = new Int8Array(boardRef.current);

      if (typeof Worker !== 'undefined') {
        try {
          if (!botWorkerRef.current) {
            botWorkerRef.current = new Worker(
              new URL('../lib/gomoku-ai.worker.ts', import.meta.url)
            );
          }
          const worker = botWorkerRef.current;
          worker.onmessage = (
            event: MessageEvent<{
              requestId: number;
              move: { row: number; col: number };
            }>
          ) => {
            if (
              event.data.requestId !== botRequestIdRef.current ||
              outcomeRef.current
            ) {
              return;
            }
            applyMove(
              event.data.move.row,
              event.data.move.col,
              botColorActive,
              false
            );
          };
          worker.onerror = () => {
            worker.terminate();
            if (botWorkerRef.current === worker) {
              botWorkerRef.current = null;
            }
            runFallback(boardCopy);
          };
          worker.postMessage({
            requestId,
            board: boardCopy,
            botPlayer: botColorActive,
            difficulty: aiDiff,
          });
          return;
        } catch {
          // Graceful fallback to main-thread timer if Worker fails to initialize
        }
      }

      runFallback(boardCopy);
    }, delayMs);

    return () => {
      botRequestIdRef.current += 1;
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [isBotTurnNow, mode, botColorActive, difficulty, applyMove]);

  const isOnlineWaitingOpponent =
    mode === 'bet_online' && !outcome && currentPlayer !== playerColor;

  const boardInputDisabled =
    Boolean(outcome) ||
    isBotTurnNow ||
    (mode !== 'free_local' && currentPlayer !== playerColor);

  const handlePlacePiece = useCallback(
    (row: number, col: number) => {
      if (!requireAuth('Konekte anvan ou jwe sou tablo a.')) return;
      if (boardInputDisabled) return;
      applyMove(row, col, currentPlayer, mode === 'bet_online');
    },
    [requireAuth, boardInputDisabled, applyMove, currentPlayer, mode]
  );

  const isFreeMode = mode === 'free_local' || mode === 'free_bot';
  const canUndo = isFreeMode && !outcome && !isBotTurnNow && moves.length > 0;

  const handleUndo = () => {
    if (!canUndo) return;
    playClickSound(prefsRef.current.soundEnabled);
    clearBotTimer();

    const stepsToUndo = mode === 'free_bot' && moves.length >= 2 ? 2 : 1;
    const nextMoves = moves.slice(0, moves.length - stepsToUndo);
    const nextBoard = new Int8Array(board);
    for (const removed of moves.slice(moves.length - stepsToUndo)) {
      nextBoard[removed.row * 50 + removed.col] = 0;
    }

    setBoard(nextBoard);
    setMoves(nextMoves);
    setCurrentPlayer(nextMoves.length % 2 === 0 ? 1 : 2);
  };

  // Anti-cheat / anti-abandon lifecycle guards:
  // - Online PvP (playing): fire atomic/idempotent forfeit_room keepalive on pagehide / beforeunload.
  useEffect(() => {
    const handlePageExit = () => {
      // Active Online PvP room -> atomic idempotent keepalive RPC forfeit_room
      const roomSnap = activeRoomRef.current;
      if (
        screenRef.current === 'playing' &&
        modeRef.current === 'bet_online' &&
        roomSnap?.id &&
        roomSnap.status === 'playing' &&
        !outcomeRef.current
      ) {
        if (roomSnap.stake === 0 && roomSnap.is_public !== true) {
          const currProfile = profileRef.current;
          const winnerId =
            currProfile && roomSnap.host_id === currProfile.id
              ? roomSnap.guest_id
              : roomSnap.host_id;
          const winnerUsername =
            winnerId === roomSnap.host_id
              ? roomSnap.host_username || 'Nwa'
              : roomSnap.guest_username || 'Wouj';
          if (winnerId) {
            forfeitFreeSupabaseRoomKeepalive(
              roomSnap.id,
              winnerId,
              winnerUsername,
              accessTokenRef.current
            );
          }
        } else {
          forfeitSupabaseRoomKeepalive(roomSnap.id, accessTokenRef.current);
        }
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasActiveOnline =
        screenRef.current === 'playing' &&
        modeRef.current === 'bet_online' &&
        activeRoomRef.current?.status === 'playing' &&
        !outcomeRef.current;

      if (hasActiveOnline) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const forfeitActiveOnlineRoomIfNeeded = useCallback(async (): Promise<boolean> => {
    const roomSnap = activeRoomRef.current;
    const currProfile = profileRef.current;
    if (
      modeRef.current !== 'bet_online' ||
      !roomSnap?.id ||
      roomSnap.status !== 'playing' ||
      outcomeRef.current
    ) {
      return true;
    }

    if (roomSnap.stake === 0 && roomSnap.is_public !== true) {
      const winnerId =
        currProfile && roomSnap.host_id === currProfile.id
          ? roomSnap.guest_id
          : roomSnap.host_id;
      const winnerUsername =
        winnerId === roomSnap.host_id
          ? roomSnap.host_username || 'Nwa'
          : roomSnap.guest_username || 'Wouj';
      setForfeitBusy(true);
      const res = await finishFreeSupabaseRoom(
        roomSnap.id,
        winnerId ?? null,
        winnerUsername
      );
      setForfeitBusy(false);

      if (!res.ok) {
        showErrorToast(
          res.error || 'Nou pa rive anrejistre abandòn pati gratis la sou sèvè a.'
        );
        return false;
      }
      return true;
    }

    setForfeitBusy(true);
    const res = await forfeitSupabaseRoom(roomSnap.id);
    setForfeitBusy(false);

    if (!res.ok) {
      showErrorToast(
        res.error || 'Nou pa rive anrejistre abandòn pati a sou sèvè a.'
      );
      return false;
    }

    if (typeof res.newBalance === 'number') {
      setProfile((prev) =>
        prev ? { ...prev, balance: res.newBalance! } : prev
      );
    }
    if (currProfile) {
      await refreshProfileAndTransactions(currProfile.id, currProfile.email);
    }
    return true;
  }, [refreshProfileAndTransactions, showErrorToast]);

  const executeRestart = async () => {
    if (modeRef.current === 'bet_online' && !outcomeRef.current) {
      const ok = await forfeitActiveOnlineRoomIfNeeded();
      if (!ok) return;
    }

    setConfirmLeave(null);
    if (mode === 'bet_online') {
      setOnlineModalInitialType(stake === 0 ? 'free' : 'paid');
      setActiveRoom(null);
      setScreen('menu');
      setShowOnlineModal(true);
    } else {
      resetBoardState();
    }
  };

  const executeGoMenu = async () => {
    if (modeRef.current === 'bet_online' && !outcomeRef.current) {
      const ok = await forfeitActiveOnlineRoomIfNeeded();
      if (!ok) return;
    }

    clearBotTimer();
    setConfirmLeave(null);
    setShowResultModal(false);
    setPublicJoinedRoom(null);
    setPendingHostRoom(null);
    setRespondError('');
    setShowPublicChallengeModal(false);
    setActiveRoom(null);
    setScreen('menu');
    const currProfile = profileRef.current;
    if (currProfile) {
      void refreshProfileAndTransactions(currProfile.id, currProfile.email);
    }
  };

  const handleRestartClick = () => {
    playClickSound(prefsRef.current.soundEnabled);
    if (!isFreeMode && !outcome) {
      setConfirmLeave({ action: 'restart' });
      return;
    }
    executeRestart();
  };

  const handleMainMenuClick = () => {
    playClickSound(prefsRef.current.soundEnabled);
    if (screen === 'playing' && !isFreeMode && !outcome) {
      setConfirmLeave({ action: 'menu' });
      return;
    }
    executeGoMenu();
  };

  const handlePlayAgainFromResult = () => {
    playClickSound(prefsRef.current.soundEnabled);
    setShowResultModal(false);
    const currProfile = profileRef.current;
    if (currProfile) {
      void refreshProfileAndTransactions(currProfile.id, currProfile.email);
    }
    if (mode === 'bet_online') {
      setOnlineModalInitialType(stake === 0 ? 'free' : 'paid');
      setActiveRoom(null);
      setShowOnlineModal(true);
    } else {
      resetBoardState();
    }
  };

  // Wallet Deposit / Withdraw — strictly require authenticated Supabase account (no unauthenticated demo payments)
  const handleSubmitDeposit = async (
    provider: WalletProvider,
    phone: string,
    amount: number
  ): Promise<{ ok: boolean; error?: string }> => {
    const currProfile = requireAuth('Konekte anvan ou fè yon demann depo.');
    if (!currProfile) {
      return { ok: false, error: 'Ou dwe konekte anvan ou fè yon demann depo.' };
    }

    const reference = `TZ${Math.floor(100000 + Math.random() * 900000)}`;
    const res = await submitSupabaseTransaction({
      userId: currProfile.id,
      type: 'deposit',
      provider,
      phone,
      amount,
      reference,
    });
    if (res.error || !res.tx) {
      console.error('[Tizè deposit] Supabase error:', res.error);
      return { ok: false, error: res.error || 'Nou pa rive voye demann depo a.' };
    }
    setRemoteTransactions((prev) => [res.tx!, ...prev].slice(0, 100));
    return { ok: true };
  };

  const handleSubmitWithdraw = async (
    provider: WalletProvider,
    phone: string,
    amount: number
  ): Promise<{ ok: boolean; error?: string }> => {
    const currProfile = requireAuth('Konekte anvan ou fè yon demann retrè.');
    if (!currProfile) {
      return { ok: false, error: 'Ou dwe konekte anvan ou fè yon demann retrè.' };
    }

    if (amount > currProfile.balance) {
      return {
        ok: false,
        error: `Ou pa gen ase kòb. Balans ou se ${formatHTG(currProfile.balance)}.`,
      };
    }

    const reference = `RT${Math.floor(100000 + Math.random() * 900000)}`;
    const res = await submitSupabaseTransaction({
      userId: currProfile.id,
      type: 'withdraw',
      provider,
      phone,
      amount,
      reference,
    });
    if (res.error || !res.tx) {
      console.error('[Tizè withdraw] Supabase error:', res.error);
      return { ok: false, error: res.error || 'Nou pa rive voye demann retrè a.' };
    }
    setRemoteTransactions((prev) => [res.tx!, ...prev].slice(0, 100));
    return { ok: true };
  };

  const handleCompleteDemoRequest = (_id: string) => {
    // Demo balance mutations disabled: all deposits must be approved on Supabase by an admin.
    showErrorToast('Sèlman administratè ki ka valide depo MonCash / NatCash sou Supabase.');
  };

  const lastMove = moves.length > 0 ? moves[moves.length - 1] : null;
  const pendingCount = profile
    ? remoteTransactions.filter((t) => t.status === 'pending').length
    : localRequests.filter((r) => r.status === 'pending').length;

  // Live Haitian Creole turn indicator text
  let statusText = '';
  if (outcome) {
    statusText =
      outcome.winner === 'draw'
        ? 'Egalite!'
        : `${getPlayerName(outcome.winner)} genyen!`;
  } else if (isBotTurnNow) {
    statusText = 'Bot ap reflechi...';
  } else if (isOnlineWaitingOpponent) {
    statusText = `Se tou ${getPlayerName(currentPlayer)} · Ap tann advèsè...`;
  } else {
    statusText = currentPlayer === 1 ? 'Se tou Nwa' : 'Se tou Wouj';
  }

  const contextLabel = (() => {
    if (mode === 'free_local') return '2 Jwè Lokal · Gratis';
    if (mode === 'free_bot') return `Kont Bot · ${getDifficultyLabel(difficulty)}`;
    const opponentName =
      playerColor === 1
        ? activeRoom?.guest_username || 'Wouj'
        : activeRoom?.host_username || 'Nwa';
    if (stake === 0) {
      return `Chanm ${activeRoom?.code ?? ''} · Kont ${opponentName} · Gratis (0 HTG)`;
    }
    const potInfo = computeBetBreakdown(stake, true);
    return `Chanm ${activeRoom?.code ?? ''} · Kont ${opponentName} · Pòt ${formatHTG(
      potInfo.winnerPayout
    )}`;
  })();

  const isDominoBoardActive =
    screen === 'menu' && activeGameTab === 'domino' && dominoMatchOpen;
  const isBasketBoardActive =
    screen === 'menu' && activeGameTab === 'basket' && basketMatchOpen;
  const isPenaltyBoardActive =
    screen === 'menu' && activeGameTab === 'penalty' && penaltyMatchOpen;

  if (!authChecked) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-5 bg-[#0b0b0d] text-white px-6">
        <Image
          src={tizeLogo}
          alt="Tizè"
          priority
          referrerPolicy="no-referrer"
          className="h-10 sm:h-12 w-auto object-contain mix-blend-lighten select-none"
        />
        <Loader2 className="h-5 w-5 animate-spin text-[#e50914]" aria-label="Ap chaje" />
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <LandingPage
          onSignUp={() => {
            setAuthMode('signup');
            setShowAuth(true);
          }}
          onLogin={() => {
            setAuthMode('login');
            setShowAuth(true);
          }}
        />

        {toastError && (
          <div
            role="alert"
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] sm:max-w-md flex items-start gap-2.5 rounded-xl bg-[#141418] border border-[#e50914] px-4 py-3 text-sm text-white shadow-2xl"
          >
            <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
            <span>{toastError}</span>
          </div>
        )}

        {showAuth && (
          <AuthModal
            profile={null}
            initialMode={authMode}
            onClose={() => setShowAuth(false)}
            onAuthenticated={(p) => {
              setProfile(p);
              setActiveGameTab('gomoku');
              setScreen('menu');
              void refreshProfileAndTransactions(p.id, p.email);
            }}
            onSignOut={() => {
              setProfile(null);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div
      className={`min-h-dvh flex flex-col bg-[#0b0b0d] text-white ${
        screen === 'playing' || isDominoBoardActive || isBasketBoardActive || isPenaltyBoardActive
          ? 'h-dvh overflow-hidden'
          : ''
      }`}
    >
      <Header
        balance={displayBalance}
        pendingCount={pendingCount}
        profile={profile}
        onLogoClick={handleMainMenuClick}
        onOpenWallet={() => {
          if (!requireAuth('Konekte oswa kreye yon kont pou louvri bous ou.')) return;
          setWalletModalTab('deposit');
        }}
        onOpenRules={() => setShowRules(true)}
        onOpenHistory={() => {
          const currProfile = requireAuth('Konekte oswa kreye yon kont pou wè istwa pati ou yo.');
          if (!currProfile) return;
          void refreshProfileAndTransactions(currProfile.id, currProfile.email);
          setShowHistory(true);
        }}
        onOpenAuth={() => setShowAuth(true)}
        onOpenAdmin={() => {
          if (profile?.is_admin) setShowAdmin(true);
        }}
      />

      {toastError && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] sm:max-w-md flex items-start gap-2.5 rounded-xl bg-[#141418] border border-[#e50914] px-4 py-3 text-sm text-white shadow-2xl"
        >
          <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
          <span>{toastError}</span>
        </div>
      )}

      {screen === 'menu' ? (
        <>
          {!dominoMatchOpen && !basketMatchOpen && !penaltyMatchOpen && (
            <div className="border-b border-white/[0.08] bg-[#0b0b0d]/95">
              <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-3 pb-3 flex items-center justify-center sm:justify-start">
                <div
                  role="tablist"
                  aria-label="Chwazi jwèt la"
                  className="inline-grid grid-cols-4 gap-1 rounded-xl bg-[#141418] p-1 border border-white/[0.08] w-full max-w-[440px] sm:w-auto sm:max-w-none"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeGameTab === 'gomoku'}
                    onClick={() => setActiveGameTab('gomoku')}
                    className={`h-10 sm:min-w-[108px] px-2 sm:px-5 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                      activeGameTab === 'gomoku'
                        ? 'bg-[#e50914] text-white shadow-sm'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    Gomoku
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeGameTab === 'domino'}
                    onClick={() => setActiveGameTab('domino')}
                    className={`h-10 sm:min-w-[108px] px-2 sm:px-5 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                      activeGameTab === 'domino'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    Domino
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeGameTab === 'basket'}
                    onClick={() => setActiveGameTab('basket')}
                    className={`h-10 sm:min-w-[108px] px-2 sm:px-5 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                      activeGameTab === 'basket'
                        ? 'bg-orange-500 text-[#0b0b0d] shadow-sm'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    Basket
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeGameTab === 'penalty'}
                    onClick={() => setActiveGameTab('penalty')}
                    className={`h-10 sm:min-w-[108px] px-2 sm:px-5 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                      activeGameTab === 'penalty'
                        ? 'bg-cyan-400 text-[#04111d] shadow-sm shadow-cyan-500/30'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    Pènalte
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeGameTab === 'penalty' ? (
            <PenaltyWorkspace
              isActiveTab={activeGameTab === 'penalty'}
              isSignedIn={Boolean(profile)}
              balance={displayBalance}
              penaltyHistory={penaltyHistory}
              onRecordPenaltyHistory={handleRecordPenaltyHistory}
              onBalanceUpdate={(nextBal) => {
                setProfile((prev) => (prev ? { ...prev, balance: nextBal } : prev));
              }}
              onOpenAuth={() => setShowAuth(true)}
              onOpenWallet={(tab) => {
                if (!requireAuth('Konekte oswa kreye yon kont pou fè depo oswa retrè.')) return;
                setWalletModalTab(tab);
              }}
              onOpenHistory={() => setShowHistory(true)}
              onOpenRules={() => setShowRules(true)}
              onMatchActiveChange={setPenaltyMatchOpen}
            />
          ) : activeGameTab === 'basket' ? (
            <BasketWorkspace
              isActiveTab={activeGameTab === 'basket'}
              isSignedIn={Boolean(profile)}
              balance={displayBalance}
              basketHistory={basketHistory}
              onRecordBasketHistory={handleRecordBasketHistory}
              onBalanceUpdate={(nextBal) => {
                setProfile((prev) => (prev ? { ...prev, balance: nextBal } : prev));
              }}
              onOpenAuth={() => setShowAuth(true)}
              onOpenWallet={(tab) => {
                if (!requireAuth('Konekte oswa kreye yon kont pou fè depo oswa retrè.')) return;
                setWalletModalTab(tab);
              }}
              onOpenHistory={() => setShowHistory(true)}
              onOpenRules={() => setShowRules(true)}
              onMatchActiveChange={setBasketMatchOpen}
            />
          ) : activeGameTab === 'domino' ? (
            <DominoWorkspace
              profile={profile}
              balance={displayBalance}
              isActiveTab={activeGameTab === 'domino'}
              soundEnabled={prefs.soundEnabled}
              dominoHistory={dominoHistory}
              onOpenHistory={() => setShowHistory(true)}
              onOpenRules={() => setShowRules(true)}
              onRecordDominoHistory={handleRecordDominoHistory}
              onOnlineMatchEnded={() => {
                const curr = profileRef.current;
                if (curr) void refreshDominoHistory(curr.id);
              }}
              onOpenAuth={() => setShowAuth(true)}
              onOpenWallet={(tab) => {
                if (!requireAuth('Konekte oswa kreye yon kont pou fè depo oswa retrè.')) return;
                setWalletModalTab(tab);
              }}
              onRefreshProfile={() => {
                const curr = profileRef.current;
                if (!curr) return;
                void refreshProfileAndTransactions(curr.id, curr.email);
              }}
              onToastError={showErrorToast}
              onMatchActiveChange={setDominoMatchOpen}
            />
          ) : (
        <MainMenu
          balance={displayBalance}
          history={history}
          onStartLocalFree={startLocalFree}
          onStartBotFree={startBotFree}
          onOpenFreePrivateOnline={() => {
            const currProfile = requireAuth(
              'Konekte oswa kreye yon kont pou kreye oswa antre nan yon Pati Prive Gratis.'
            );
            if (!currProfile) return;
            setOnlineModalInitialType('free');
            setShowOnlineModal(true);
            void fetchMyActiveRoom(currProfile.id).then((myActive) => {
              if (!myActive) return;
              setActiveRoom(myActive);
            });
          }}
          onOpenBetOnline={() => {
            const currProfile = requireAuth(
              'Konekte oswa kreye yon kont pou jwe Pari Anliy.'
            );
            if (!currProfile) return;
            setOnlineModalInitialType('paid');
            setShowOnlineModal(true);
            void fetchMyActiveRoom(currProfile.id).then((myActive) => {
              if (!myActive) return;
              setActiveRoom(myActive);
            });
          }}
          onOpenPublicChallenge={() => {
            const currProfile = requireAuth(
              'Konekte oswa kreye yon kont pou lanse yon Defi Piblik.'
            );
            if (!currProfile) return;
            setPublicPopupError('');
            setPublicChallengeModalView('lobby');
            setShowPublicChallengeModal(true);
            void fetchMyActiveRoom(currProfile.id).then((myActive) => {
              if (!myActive) return;
              setActiveRoom(myActive);
              if (myActive.status === 'pending_host') {
                setShowPublicChallengeModal(false);
                setRespondError('');
                setPublicJoinedRoom(myActive);
              }
            });
          }}
          onOpenWallet={(tab) => {
            if (!requireAuth('Konekte oswa kreye yon kont pou fè depo oswa retrè.')) return;
            setWalletModalTab(tab);
          }}
          onOpenRules={() => setShowRules(true)}
          onOpenHistory={() => {
            const currProfile = requireAuth('Konekte oswa kreye yon kont pou wè istwa pati ou yo.');
            if (!currProfile) return;
            void refreshProfileAndTransactions(currProfile.id, currProfile.email);
            setShowHistory(true);
          }}
        />
          )}
        </>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Compact Game HUD Strip */}
          <div className="border-b border-white/[0.08] bg-[#141418] px-3 sm:px-6 py-2">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:gap-4">
              {/* Turn indicator */}
              <div className="flex items-center gap-2.5 min-w-0">
                {isBotTurnNow ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#e50914] shrink-0" />
                ) : (
                  <span
                    className={`h-3.5 w-3.5 rounded-full shrink-0 ${
                      (outcome && outcome.winner === 2) ||
                      (!outcome && currentPlayer === 2)
                        ? 'bg-[#e50914]'
                        : 'bg-[#121216] border-2 border-white/80'
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white leading-tight truncate">
                    {statusText}
                  </p>
                  <p className="hidden sm:block text-xs text-[#a1a1aa] leading-tight truncate">
                    {contextLabel}
                  </p>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {isFreeMode && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!canUndo}
                    title="Anile (Undo)"
                    aria-label="Anile"
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 px-2.5 text-xs font-semibold text-white disabled:opacity-35 disabled:cursor-not-allowed transition whitespace-nowrap"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Anile</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRestartClick}
                  title="Rekòmanse"
                  aria-label="Rekòmanse"
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 px-2.5 text-xs font-semibold text-white transition whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Rekòmanse</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
                  }
                  title={prefs.soundEnabled ? 'Koupe son' : 'Limen son'}
                  aria-label={prefs.soundEnabled ? 'Koupe son' : 'Limen son'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-[#a1a1aa] hover:text-white transition"
                >
                  {prefs.soundEnabled ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleMainMenuClick}
                  title="Meni Prensipal"
                  aria-label="Meni Prensipal"
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-[#e50914] hover:bg-[#cc0812] px-2.5 sm:px-3 text-xs font-bold text-white transition whitespace-nowrap"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Meni</span>
                </button>
              </div>
            </div>
          </div>
{mode === 'bet_online' && activeRoom && (
  <div className="border-b border-white/[0.06] bg-[#0b0b0d]/95 px-3 sm:px-6 py-1.5">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
      {/* Host / X / Nwa */}
      <div
        className={`flex items-center gap-2 min-w-0 rounded-lg px-2 py-1 border transition ${
          !outcome && currentPlayer === 1
            ? 'border-white/40 bg-white/[0.06]'
            : 'border-transparent'
        }`}
      >
        <PlayerAvatar
          username={hostProfileBadge?.username || activeRoom.host_username}
          avatarUrl={hostProfileBadge?.avatar_url}
          size="sm"
          ringClassName="border-white/50"
        />
        <div className="min-w-0 leading-tight">
          <p className="text-xs font-bold text-white truncate max-w-[96px] sm:max-w-[160px]">
            {hostProfileBadge?.username || activeRoom.host_username}
            {playerColor === 1 ? ' (Ou)' : ''}
          </p>
          <p className="text-[10px] font-semibold text-[#a1a1aa]">X · Nwa</p>
        </div>
      </div>

      {/* Center 45s timer or VS */}
      <div className="shrink-0">
        {!outcome && activeRoom.status === 'playing' && moves.length > 0 ? (
          <span
            className={
              isDanger
                ? 'inline-flex items-center px-2.5 py-0.5 rounded-md bg-red-600/20 border border-red-500/40 text-red-400 font-mono font-bold text-xs sm:text-sm'
                : 'inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-white font-mono font-semibold text-xs sm:text-sm'
            }
          >
            {secondsLeft}s
          </span>
        ) : (
          <span className="text-xs font-extrabold text-[#e50914] px-1">VS</span>
        )}
      </div>

      {/* Guest / O / Wouj */}
      <div
        className={`flex items-center gap-2 min-w-0 flex-row-reverse rounded-lg px-2 py-1 border transition ${
          !outcome && currentPlayer === 2
            ? 'border-[#e50914]/60 bg-[#e50914]/10'
            : 'border-transparent'
        }`}
      >
        <PlayerAvatar
          username={guestProfileBadge?.username || activeRoom.guest_username || '?'}
          avatarUrl={guestProfileBadge?.avatar_url}
          size="sm"
          ringClassName={activeRoom.guest_id ? 'border-[#e50914]/80' : 'border-white/15'}
        />
        <div className="min-w-0 text-right leading-tight">
          <p className="text-xs font-bold text-white truncate max-w-[96px] sm:max-w-[160px]">
            {guestProfileBadge?.username || activeRoom.guest_username || 'Ap tann...'}
            {playerColor === 2 ? ' (Ou)' : ''}
          </p>
          <p className="text-[10px] font-semibold text-[#a1a1aa]">O · Wouj</p>
        </div>
      </div>
    </div>
  </div>
)}

          {/* 50×50 HTML5 Canvas Notebook Grid */}
          <div className="relative flex-1 min-h-0 flex">
            <GomokuCanvas
              board={board}
              lastMove={lastMove}
              winLine={outcome?.winLine ?? []}
              currentPlayer={currentPlayer}
              disabled={boardInputDisabled}
              notebookTheme={prefs.notebookTheme}
              onToggleNotebookTheme={() =>
                setPrefs((p) => ({
                  ...p,
                  notebookTheme: p.notebookTheme === 'paper' ? 'dark' : 'paper',
                }))
              }
              onPlacePiece={handlePlacePiece}
              resetSignal={resetSignal}
            />

            {outcome && !showResultModal && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20">
                <button
                  type="button"
                  onClick={() => setShowResultModal(true)}
                  className="h-10 px-4 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-xs sm:text-sm font-bold shadow-xl shadow-black/50 transition whitespace-nowrap"
                >
                  Wè Rezilta a
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {showRules && (
        <RulesModal
          activeGameTab={activeGameTab}
          onClose={() => setShowRules(false)}
        />
      )}

      {showHistory && (
        <HistoryModal
          history={history}
          dominoHistory={dominoHistory}
          basketHistory={basketHistory}
          penaltyHistory={penaltyHistory}
          initialTab={activeGameTab}
          onClose={() => setShowHistory(false)}
          onClearHistory={() => setHistory([])}
          onClearDominoHistory={handleClearDominoHistory}
          onClearBasketHistory={() => setBasketHistory([])}
          onClearPenaltyHistory={() => setPenaltyHistory([])}
        />
      )}

      {showAuth && (
        <AuthModal
          profile={profile}
          initialMode={authMode}
          onClose={() => setShowAuth(false)}
          onAuthenticated={(p) => {
            setProfile(p);
            setActiveGameTab('gomoku');
            setScreen('menu');
            void refreshProfileAndTransactions(p.id, p.email);
          }}
          onProfileUpdated={(updated) => {
            setProfile(updated);
            setRoomProfiles((prev) => ({
              ...prev,
              [updated.id]: {
                id: updated.id,
                username: updated.username,
                avatar_url: updated.avatar_url,
              },
            }));
          }}
          onSignOut={() => {
            clearBotTimer();
            void signOutAccount();
            setProfile(null);
            setRemoteTransactions([]);
            setActiveRoom(null);
            setRoomProfiles({});
            setWalletModalTab(null);
            setShowOnlineModal(false);
            setShowPublicChallengeModal(false);
            setPublicChallengeModalView('lobby');
            setPublicJoinedRoom(null);
            setPendingHostRoom(null);
            setRespondBusy(false);
            setRespondError('');
            setIncomingPublicChallenges([]);
            setDismissedPopupIds([]);
            setHiddenListChallengeIds([]);
            setAcceptingChallengeId(null);
            setPublicPopupError('');
            setShowAdmin(false);
            setShowHistory(false);
            setShowResultModal(false);
            setScreen('menu');
          }}
        />
      )}

      {showAdmin && profile?.is_admin && (
        <AdminModal
          onClose={() => setShowAdmin(false)}
          onBalancePossiblyChanged={() => {
            if (profile) {
              void refreshProfileAndTransactions(profile.id, profile.email);
            }
          }}
        />
      )}

      {walletModalTab && profile && (
        <WalletModal
          initialTab={walletModalTab}
          balance={displayBalance}
          isSupabaseSignedIn={Boolean(profile)}
          localRequests={localRequests}
          remoteTransactions={remoteTransactions}
          onClose={() => setWalletModalTab(null)}
          onSubmitDeposit={handleSubmitDeposit}
          onSubmitWithdraw={handleSubmitWithdraw}
          onCompleteDemoRequest={handleCompleteDemoRequest}
        />
      )}

      {showOnlineModal && (
        <OnlineRoomModal
          profile={profile}
          balance={displayBalance}
          activeRoom={
            activeRoom && activeRoom.status === 'waiting' && !activeRoom.is_public
              ? activeRoom
              : null
          }
          myActiveRoom={
            profile &&
            activeRoom &&
            activeRoom.host_id === profile.id &&
            (activeRoom.status === 'waiting' ||
              activeRoom.status === 'pending_host' ||
              activeRoom.status === 'playing')
              ? activeRoom
              : null
          }
          hostProfile={hostProfileBadge}
          guestProfile={guestProfileBadge}
          busy={onlineBusy}
          initialRoomType={onlineModalInitialType}
          onClose={() => setShowOnlineModal(false)}
          onOpenAuth={() => setShowAuth(true)}
          onCreateRoom={handleCreateOnlineRoom}
          onJoinRoom={handleJoinOnlineRoom}
          onCancelWaitingRoom={handleCancelWaitingRoom}
          onViewActiveRoom={handleViewActiveRoom}
          onCancelActiveRoom={handleCancelPublicChallenge}
        />
      )}

      {showPublicChallengeModal && (
        <PublicChallengeModal
          profile={profile}
          balance={displayBalance}
          myActiveChallenge={
            profile &&
            activeRoom &&
            activeRoom.host_id === profile.id &&
            (activeRoom.status === 'waiting' ||
              activeRoom.status === 'pending_host' ||
              activeRoom.status === 'playing')
              ? activeRoom
              : null
          }
          availableChallenges={incomingPublicChallenges.filter(
            (c) => !hiddenListChallengeIds.includes(c.id)
          )}
          roomProfiles={roomProfiles}
          initialView={publicChallengeModalView}
          busy={onlineBusy}
          acceptingChallengeId={acceptingChallengeId}
          listError={publicPopupError}
          refreshing={isRefreshingChallenges}
          onCloseKeepActive={handleClosePublicChallengeKeepActive}
          onOpenAuth={() => setShowAuth(true)}
          onCreatePublicChallenge={handleCreatePublicChallenge}
          onCancelChallengeById={handleCancelPublicChallenge}
          onViewMyActiveChallenge={() => {
            if (activeRoom) {
              handleViewActiveRoom(activeRoom);
            }
          }}
          onAcceptChallenge={handleAcceptPublicChallenge}
          onHideFromList={handleHideChallengeFromList}
          onRefreshChallenges={handleManualRefreshPublicChallenges}
        />
      )}

      {publicJoinedRoom && (
        <ChallengeJoinedModal
          room={publicJoinedRoom}
          opponentProfile={
            publicJoinedRoom.guest_id
              ? roomProfiles[publicJoinedRoom.guest_id] || {
                  id: publicJoinedRoom.guest_id,
                  username: publicJoinedRoom.guest_username || 'Advèsè',
                  avatar_url: null,
                }
              : null
          }
          busy={respondBusy}
          error={respondError}
          onAccept={() => void handleHostRespondToChallenge(true)}
          onCancel={() => void handleHostRespondToChallenge(false)}
        />
      )}

      {pendingHostRoom && (
        <PendingHostModal
          room={pendingHostRoom}
          hostProfile={
            roomProfiles[pendingHostRoom.host_id] || {
              id: pendingHostRoom.host_id,
              username: pendingHostRoom.host_username || 'Kreyatè a',
              avatar_url: null,
            }
          }
          busy={respondBusy}
          error={respondError}
          onCancel={() => void handleGuestCancelPendingHost()}
        />
      )}

      {screen === 'menu' &&
        activeGameTab === 'gomoku' &&
        profile &&
        !showPublicChallengeModal &&
        !publicJoinedRoom &&
        !pendingHostRoom &&
        !(activeRoom && (activeRoom.status === 'waiting' || activeRoom.status === 'pending_host')) &&
        (() => {
          const activePopupChallenge = incomingPublicChallenges.find(
            (c) =>
              c.is_public === true &&
              c.status === 'waiting' &&
              !c.guest_id &&
              c.host_id !== profile.id &&
              !dismissedPopupIds.includes(c.id)
          );
          if (!activePopupChallenge) return null;
          return (
            <PublicChallengePopup
              key={activePopupChallenge.id}
              challenge={activePopupChallenge}
              hostProfile={
                roomProfiles[activePopupChallenge.host_id] || {
                  id: activePopupChallenge.host_id,
                  username: activePopupChallenge.host_username || 'Jwè Tizè',
                  avatar_url: null,
                }
              }
              accepting={acceptingChallengeId === activePopupChallenge.id}
              error={publicPopupError}
              onAccept={handleAcceptPublicChallenge}
              onDecline={handleDeclinePublicChallenge}
            />
          );
        })()}

      {showResultModal &&
        outcome &&
        (mode !== 'bet_online' ||
          outcome.winner === 'draw' ||
          outcome.reason === 'forfeit' ||
          (outcome.reason === 'timeout' && moves.length >= 1) ||
          moves.length >= 9) && (
          <ResultModal
            outcome={outcome}
            mode={mode}
            movesCount={moves.length}
            hostProfile={mode === 'bet_online' ? hostProfileBadge : null}
            guestProfile={mode === 'bet_online' ? guestProfileBadge : null}
            onPlayAgain={handlePlayAgainFromResult}
            onInspectBoard={() => setShowResultModal(false)}
            onMainMenu={() => void executeGoMenu()}
          />
        )}

      {/* Forfeit confirmation modal when leaving/restarting an active bet */}
      {confirmLeave && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={forfeitBusy ? undefined : () => setConfirmLeave(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/10 p-6 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">
              Kite pati a?
            </h3>
            <p className="mt-2 text-sm text-[#a1a1aa] leading-relaxed">
              {stake === 0
                ? 'Si ou soti, ou ap pèdi pati a otomatikman (0 HTG).'
                : `Si ou soti, ou ap pèdi pati a otomatikman (miz ${formatHTG(stake)}).`}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={forfeitBusy}
                onClick={() => setConfirmLeave(null)}
                className="h-11 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white disabled:opacity-50 transition"
              >
                Rete
              </button>
              <button
                type="button"
                disabled={forfeitBusy}
                onClick={() =>
                  void (confirmLeave.action === 'restart'
                    ? executeRestart()
                    : executeGoMenu())
                }
                className="h-11 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-sm font-bold text-white transition"
              >
                {forfeitBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Kite</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
