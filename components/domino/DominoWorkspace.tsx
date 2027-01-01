'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyLocalDraw,
  applyLocalPass,
  applyLocalPlay,
  chooseBestBotDominoMove,
  createLocalDominoRound,
  DominoMatchHistoryItem,
  DominoMode,
  DominoRoom,
  dominoRoomToHistoryItem,
  DominoSide,
  DominoTile,
  hasAnyLegalMove,
  isDominoRoomActive,
  isDominoRoomEnded,
  LocalDominoState,
} from '@/lib/domino';
import {
  cancelDominoRoom,
  claimDominoTimeout,
  createDominoRoom,
  DominoConfirmChannelHandle,
  drawDominoTile,
  fetchActivePublicDominoChallenges,
  fetchDominoHand,
  fetchDominoRoomById,
  fetchMyActiveDominoRoom,
  forfeitDominoRoom,
  joinDominoRoom,
  joinDominoRoomByCode,
  openDominoConfirmChannel,
  passDominoTurn,
  playDominoTile,
  subscribeToDominoHand,
  subscribeToDominoPublicChallenges,
  subscribeToDominoRoom,
} from '@/lib/domino-service';
import { playDominoPass } from '@/lib/sound';
import { fetchProfilesByIds } from '@/lib/supabase-service';
import { formatHTG, PlayerBadgeInfo, UserProfile } from '@/lib/types';
import DominoBoard, { DominoRoundTransition } from './DominoBoard';
import DominoLobby from './DominoLobby';
import {
  DominoHostConfirmModal,
  DominoPendingHostModal,
  DominoPublicChallengeModal,
  DominoPublicChallengePopup,
  DominoRoomModal,
} from './DominoModals';

interface PendingDominoConfirm {
  role: 'host' | 'guest';
  room: DominoRoom;
  opponentId: string;
  opponentName: string;
  opponentAvatarUrl: string | null;
  hostConfirmed: boolean;
  lastPingAt: number;
  confirmedAt?: number;
}

interface DominoWorkspaceProps {
  profile: UserProfile | null;
  balance: number;
  isActiveTab: boolean;
  soundEnabled?: boolean;
  dominoHistory?: DominoMatchHistoryItem[];
  onOpenHistory?: () => void;
  onOpenRules?: () => void;
  onRecordDominoHistory?: (item: DominoMatchHistoryItem) => void;
  onOnlineMatchEnded?: () => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onRefreshProfile: () => Promise<void> | void;
  onToastError: (msg: string) => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function DominoWorkspace({
  profile,
  balance,
  isActiveTab,
  soundEnabled = true,
  dominoHistory = [],
  onOpenHistory,
  onOpenRules,
  onRecordDominoHistory,
  onOnlineMatchEnded,
  onOpenAuth,
  onOpenWallet,
  onRefreshProfile,
  onToastError,
  onMatchActiveChange,
}: DominoWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'bot' | 'online'>('lobby');
  const [localMatch, setLocalMatch] = useState<LocalDominoState | null>(null);
  const [activeRoom, setActiveRoom] = useState<DominoRoom | null>(null);
  const [myHand, setMyHand] = useState<DominoTile[]>([]);

  // Public Domino challenges state + profiles cache (avatar_url / username)
  const [publicChallenges, setPublicChallenges] = useState<DominoRoom[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, PlayerBadgeInfo>>({});
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  const [popupDismissedIds, setPopupDismissedIds] = useState<string[]>([]);
  const [refreshingChallenges, setRefreshingChallenges] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [challengeError, setChallengeError] = useState('');

  // 2-step confirmation flow state (guest_pending / host_confirmed)
  const [pendingConfirm, setPendingConfirm] = useState<PendingDominoConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  // Modals
  const [privateModalState, setPrivateModalState] = useState<{
    open: boolean;
    isFree: boolean;
  }>({ open: false, isFree: true });
  const [publicModalState, setPublicModalState] = useState<{
    open: boolean;
    tab: 'create' | 'list';
  }>({ open: false, tab: 'create' });

  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [fallbackTurnMs, setFallbackTurnMs] = useState<number>(0);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [isRoomHydrated, setIsRoomHydrated] = useState<boolean>(false);
  const [roundTransition, setRoundTransition] =
    useState<DominoRoundTransition | null>(null);

  const profileRef = useRef<UserProfile | null>(profile);
  const localMatchRef = useRef<LocalDominoState | null>(localMatch);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const onRefreshProfileRef = useRef(onRefreshProfile);
  const onRecordDominoHistoryRef = useRef(onRecordDominoHistory);
  const onOnlineMatchEndedRef = useRef(onOnlineMatchEnded);
  const onToastErrorRef = useRef(onToastError);
  const viewRef = useRef(view);
  const lastFinishedRoomIdRef = useRef<string | null>(null);
  const lastBalanceRefreshedRoomIdRef = useRef<string | null>(null);
  const lastRecordedLocalBotRef = useRef<string | null>(null);
  const localMatchSessionRef = useRef<number>(0);
  const claimingRef = useRef<string | null>(null);
  const activeRoomRef = useRef<DominoRoom | null>(activeRoom);
  const pendingConfirmRef = useRef<PendingDominoConfirm | null>(pendingConfirm);
  const confirmChannelRef = useRef<DominoConfirmChannelHandle | null>(null);
  const guestJoinStartedRef = useRef<string | null>(null);
  const isRoomHydratedRef = useRef<boolean>(false);
  const roundTransitionRef = useRef<DominoRoundTransition | null>(null);
  const lastSeenTurnStartedAtRef = useRef<{ roomId: string; value: string } | null>(
    null
  );
  const prevRoundSnapRef = useRef<{
    roomId: string;
    roundNumber: number;
    hostScore: number;
    guestScore: number;
  } | null>(null);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    pendingConfirmRef.current = pendingConfirm;
  }, [pendingConfirm]);

  useEffect(() => {
    isRoomHydratedRef.current = isRoomHydrated;
  }, [isRoomHydrated]);

  useEffect(() => {
    roundTransitionRef.current = roundTransition;
  }, [roundTransition]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    localMatchRef.current = localMatch;
  }, [localMatch]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    onRefreshProfileRef.current = onRefreshProfile;
  }, [onRefreshProfile]);

  useEffect(() => {
    onToastErrorRef.current = onToastError;
  }, [onToastError]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    onRecordDominoHistoryRef.current = onRecordDominoHistory;
  }, [onRecordDominoHistory]);

  useEffect(() => {
    onOnlineMatchEndedRef.current = onOnlineMatchEnded;
  }, [onOnlineMatchEnded]);

  // Load usernames & avatar_url from public.profiles for visible Domino challenge hosts & confirmation opponent
  const challengeHostIdsKey = Array.from(
    new Set(
      [
        ...publicChallenges.map((c) => c.host_id),
        activeRoom?.host_id ?? '',
        activeRoom?.guest_id ?? '',
        pendingConfirm?.opponentId ?? '',
      ].filter(Boolean)
    )
  )
    .sort()
    .join(',');

  useEffect(() => {
    if (!challengeHostIdsKey) return;
    const ids = challengeHostIdsKey.split(',').filter(Boolean);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchProfilesByIds(ids).then((loaded) => {
      if (cancelled || Object.keys(loaded).length === 0) return;
      setProfilesById((prev) => ({ ...prev, ...loaded }));
    });

    return () => {
      cancelled = true;
    };
  }, [challengeHostIdsKey]);

  const resetOnlineSyncState = useCallback(() => {
    setFallbackTurnMs(0);
    setServerTimeOffsetMs(0);
    setIsRoomHydrated(false);
    isRoomHydratedRef.current = false;
    setRoundTransition(null);
    roundTransitionRef.current = null;
    lastSeenTurnStartedAtRef.current = null;
    prevRoundSnapRef.current = null;
    claimingRef.current = null;
  }, []);

  // Re-fetch authoritative profile/balance from Supabase ONCE per ended Domino room
  // (single source of truth, prevents duplicate fetches across RPC + Realtime + polling).
  const refreshBalanceOnceForRoom = useCallback((roomId: string) => {
    if (!roomId || lastBalanceRefreshedRoomIdRef.current === roomId) return;
    lastBalanceRefreshedRoomIdRef.current = roomId;
    void onRefreshProfileRef.current();
  }, []);

  const applyOnlineRoomSnapshot = useCallback(
    (
      room: DominoRoom,
      options?: { fromFreshServerFetch?: boolean; fromJoin?: boolean }
    ) => {
      const prevRoom = activeRoomRef.current;
      const prevSnap = prevRoundSnapRef.current;
      const roomChanged = Boolean(prevRoom && prevRoom.id !== room.id);

      if (roomChanged) {
        setServerTimeOffsetMs(0);
        setIsRoomHydrated(false);
        isRoomHydratedRef.current = false;
        setRoundTransition(null);
        roundTransitionRef.current = null;
        lastSeenTurnStartedAtRef.current = null;
        prevRoundSnapRef.current = null;
      }

      activeRoomRef.current = room;
      setActiveRoom(room);

      const hasBoardArray = Array.isArray(room.board);
      const parsedTurn = room.turn_started_at ? Date.parse(room.turn_started_at) : NaN;
      const hasValidTurnStart = Number.isFinite(parsedTurn) && parsedTurn > 0;

      if (
        (options?.fromFreshServerFetch || options?.fromJoin) &&
        hasBoardArray &&
        hasValidTurnStart
      ) {
        isRoomHydratedRef.current = true;
        setIsRoomHydrated(true);
      } else if (!hasValidTurnStart && room.status === 'playing') {
        isRoomHydratedRef.current = false;
        setIsRoomHydrated(false);
      }

      if (hasValidTurnStart && room.turn_started_at) {
        setFallbackTurnMs(parsedTurn);
        const now = Date.now();
        const diff = parsedTurn - now;
        const seen = lastSeenTurnStartedAtRef.current;
        const isNewTurnTimestamp = Boolean(
          seen && seen.roomId === room.id && seen.value !== room.turn_started_at
        );
        const justEnteredPlaying = Boolean(
          prevRoom && prevRoom.id === room.id && prevRoom.status === 'waiting'
        );
        const isFutureSkew = parsedTurn > now + 2000;

        if (options?.fromJoin) {
          setServerTimeOffsetMs(Math.abs(diff) > 2000 ? diff : 0);
        } else if (
          room.status === 'playing' &&
          (isNewTurnTimestamp || justEnteredPlaying || isFutureSkew)
        ) {
          setServerTimeOffsetMs(Math.abs(diff) > 2000 ? diff : 0);
        }

        lastSeenTurnStartedAtRef.current = {
          roomId: room.id,
          value: room.turn_started_at,
        };
      }

      // Detect round transition (Manch 1 -> 2, Manch 2 -> 3) while match stays playing
      if (isDominoRoomEnded(room.status)) {
        if (roundTransitionRef.current) {
          roundTransitionRef.current = null;
          setRoundTransition(null);
        }
      } else if (
        room.status === 'playing' &&
        prevSnap &&
        prevSnap.roomId === room.id &&
        room.round_number > prevSnap.roundNumber
      ) {
        const completedRound = prevSnap.roundNumber;
        const nextRound = room.round_number;
        const currUserId = profileRef.current?.id;
        const isHost = Boolean(currUserId && room.host_id === currUserId);

        let winnerText = 'Manch lan fini egalite / bloke.';
        if (room.host_score > prevSnap.hostScore) {
          winnerText = isHost
            ? `Ou genyen manch ${completedRound}!`
            : `${room.host_username || 'Advèsè'} genyen manch ${completedRound}!`;
        } else if (room.guest_score > prevSnap.guestScore) {
          winnerText = !isHost
            ? `Ou genyen manch ${completedRound}!`
            : `${room.guest_username || 'Advèsè'} genyen manch ${completedRound}!`;
        }

        const transition: DominoRoundTransition = {
          completedRound,
          nextRound,
          hostScore: room.host_score,
          guestScore: room.guest_score,
          winnerText,
          countdown: 3,
        };
        roundTransitionRef.current = transition;
        setRoundTransition(transition);
      }

      prevRoundSnapRef.current = {
        roomId: room.id,
        roundNumber: room.round_number,
        hostScore: room.host_score,
        guestScore: room.guest_score,
      };

      if (
        room.status === 'playing' &&
        viewRef.current !== 'online' &&
        viewRef.current !== 'bot'
      ) {
        pendingConfirmRef.current = null;
        setPendingConfirm(null);
        setConfirmBusy(false);
        setConfirmError('');
        setPrivateModalState((s) => ({ ...s, open: false }));
        setPublicModalState((s) => ({ ...s, open: false }));
        setView('online');
      }

      if (isDominoRoomEnded(room.status)) {
        if (lastFinishedRoomIdRef.current !== room.id) {
          lastFinishedRoomIdRef.current = room.id;
          claimingRef.current = null;
          if (pendingConfirmRef.current?.room.id === room.id) {
            pendingConfirmRef.current = null;
            setPendingConfirm(null);
            setConfirmBusy(false);
            setConfirmError('');
          }
          const currProfile = profileRef.current;
          if (currProfile) {
            const histItem = dominoRoomToHistoryItem(room, currProfile.id);
            if (histItem) {
              onRecordDominoHistoryRef.current?.(histItem);
            }
          }
          onOnlineMatchEndedRef.current?.();
        }
        refreshBalanceOnceForRoom(room.id);
      }
    },
    [refreshBalanceOnceForRoom]
  );

  // 3-2-1 countdown timer for online round transition overlay
  const hasRoundTransition = roundTransition !== null;
  const activeRoomStatus = activeRoom?.status ?? null;

  useEffect(() => {
    if (!hasRoundTransition || activeRoomStatus !== 'playing') return;

    const timerId = window.setInterval(() => {
      setRoundTransition((prev) => {
        if (!prev) return null;
        if (prev.countdown <= 1) {
          roundTransitionRef.current = null;
          return null;
        }
        const next = { ...prev, countdown: prev.countdown - 1 };
        roundTransitionRef.current = next;
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [hasRoundTransition, activeRoomStatus]);

  // Notify parent when Domino board is actively displayed
  useEffect(() => {
    const isPlayingBoard = view === 'bot' || view === 'online';
    onMatchActiveChange(isPlayingBoard);
    return () => {
      onMatchActiveChange(false);
    };
  }, [view, onMatchActiveChange]);

  const userId = profile?.id ?? null;

  // Load user's active Domino room when logged in
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void fetchMyActiveDominoRoom(userId).then((room) => {
      if (cancelled || !room) return;
      setActiveRoom((prev) => prev ?? room);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Public Domino challenges Realtime subscription + polling fallback
  // Strictly isolated: only runs when activeGameTab === 'domino' (isActiveTab).
  // Re-fetches immediately on entering the Domino tab.
  useEffect(() => {
    if (!userId || !isActiveTab) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;

    const syncChallenges = async () => {
      const list = await fetchActivePublicDominoChallenges(userId);
      if (cancelled || list === null) return;
      setPublicChallenges(list);
    };

    const scheduleRefetch = () => {
      if (cancelled) return;
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        void syncChallenges();
      }, 150);
    };

    void syncChallenges();

    const unsubscribe = subscribeToDominoPublicChallenges((deletedId) => {
      if (cancelled) return;
      if (deletedId) {
        setPublicChallenges((prev) => prev.filter((r) => r.id !== deletedId));
      }
      scheduleRefetch();
    });

    const pollId = window.setInterval(() => {
      void syncChallenges();
    }, 5000);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      unsubscribe();
      window.clearInterval(pollId);
    };
  }, [userId, isActiveTab]);

  // Dedicated 2-step confirmation Realtime channel (`domino-confirm-${roomId}`) + 2s fallback polling
  const hostWaitingPublicRoomId =
    activeRoom &&
    activeRoom.status === 'waiting' &&
    activeRoom.is_public &&
    userId &&
    activeRoom.host_id === userId
      ? activeRoom.id
      : null;
  const confirmRoomId = pendingConfirm?.room.id ?? hostWaitingPublicRoomId;

  useEffect(() => {
    if (!confirmRoomId || !userId) return;

    let cancelled = false;

    const clearPending = () => {
      pendingConfirmRef.current = null;
      setPendingConfirm(null);
      setConfirmBusy(false);
      setConfirmError('');
      guestJoinStartedRef.current = null;
    };

    const sendGuestPing = () => {
      const curr = profileRef.current;
      const pend = pendingConfirmRef.current;
      if (!curr || !pend || pend.role !== 'guest' || pend.room.id !== confirmRoomId) return;
      void confirmChannelRef.current?.send({
        type: 'guest_pending',
        roomId: confirmRoomId,
        guestId: curr.id,
        guestUsername: curr.username || 'Jwè Tizè',
        guestAvatarUrl: curr.avatar_url ?? null,
        sentAt: Date.now(),
      });
    };

    const handle = openDominoConfirmChannel(
      confirmRoomId,
      (evt) => {
        if (cancelled) return;
        const curr = profileRef.current;
        if (!curr) return;
        const currRoom = activeRoomRef.current;
        const currPend = pendingConfirmRef.current;

        if (evt.type === 'guest_pending') {
          if (
            !currRoom ||
            currRoom.id !== evt.roomId ||
            currRoom.status !== 'waiting' ||
            currRoom.guest_id ||
            currRoom.host_id !== curr.id
          ) {
            return;
          }
          // Ignore a different guest while actively confirming someone fresh
          if (
            currPend &&
            currPend.role === 'host' &&
            currPend.opponentId !== evt.guestId &&
            Date.now() - currPend.lastPingAt < 8000
          ) {
            return;
          }

          setPublicModalState((s) => ({ ...s, open: false }));
          setConfirmError('');
          const nextPend: PendingDominoConfirm = {
            role: 'host',
            room: currRoom,
            opponentId: evt.guestId,
            opponentName: evt.guestUsername || 'Advèsè',
            opponentAvatarUrl: evt.guestAvatarUrl ?? null,
            hostConfirmed:
              currPend?.role === 'host' && currPend.opponentId === evt.guestId
                ? currPend.hostConfirmed
                : false,
            lastPingAt: Date.now(),
            confirmedAt:
              currPend?.role === 'host' && currPend.opponentId === evt.guestId
                ? currPend.confirmedAt
                : undefined,
          };
          pendingConfirmRef.current = nextPend;
          setPendingConfirm(nextPend);
          return;
        }

        if (evt.type === 'guest_cancelled') {
          if (
            currPend?.role === 'host' &&
            currPend.room.id === evt.roomId &&
            currPend.opponentId === evt.guestId
          ) {
            clearPending();
          }
          return;
        }

        if (evt.type === 'host_confirmed') {
          if (
            currPend?.role !== 'guest' ||
            currPend.room.id !== evt.roomId ||
            evt.guestId !== curr.id
          ) {
            return;
          }
          if (guestJoinStartedRef.current === evt.roomId) return;
          guestJoinStartedRef.current = evt.roomId;
          setConfirmBusy(true);
          setConfirmError('');

          void joinDominoRoom(evt.roomId).then(async (res) => {
            if (cancelled) return;
            if (res.error || !res.room) {
              const msg = res.error || 'Defi Domino sa a pa disponib ankò.';
              void confirmChannelRef.current?.send({
                type: 'guest_join_failed',
                roomId: evt.roomId,
                guestId: curr.id,
                error: msg,
              });
              clearPending();
              setChallengeError(msg);
              onToastErrorRef.current(msg);
              return;
            }

            void confirmChannelRef.current?.send({
              type: 'guest_joined',
              roomId: evt.roomId,
              guestId: curr.id,
            });
            setPublicChallenges((prev) => prev.filter((r) => r.id !== evt.roomId));
            resetOnlineSyncState();
            lastFinishedRoomIdRef.current = null;
            lastBalanceRefreshedRoomIdRef.current = null;
            clearPending();
            applyOnlineRoomSnapshot(res.room, {
              fromFreshServerFetch: true,
              fromJoin: true,
            });
            setPublicModalState((s) => ({ ...s, open: false }));
            setView('online');
            void onRefreshProfileRef.current();
            const hand = await fetchDominoHand(res.room.id, curr.id);
            if (!cancelled && hand !== null) setMyHand(hand);
          });
          return;
        }

        if (evt.type === 'host_cancelled') {
          if (currPend?.role === 'guest' && currPend.room.id === evt.roomId) {
            const hostLabel = currPend.opponentName || 'Kreyatè a';
            clearPending();
            const msg = `${hostLabel} pa t aksepte defi Domino a.`;
            setChallengeError(msg);
            onToastErrorRef.current(msg);
            void fetchActivePublicDominoChallenges(curr.id).then((list) => {
              if (!cancelled && list !== null) setPublicChallenges(list);
            });
          }
          return;
        }

        if (evt.type === 'guest_joined') {
          if (currRoom?.id === evt.roomId && currRoom.host_id === curr.id) {
            void fetchDominoRoomById(evt.roomId).then((fresh) => {
              if (!cancelled && fresh) {
                applyOnlineRoomSnapshot(fresh, { fromFreshServerFetch: true });
              }
            });
          }
          return;
        }

        if (evt.type === 'guest_join_failed') {
          if (currPend?.role === 'host' && currPend.room.id === evt.roomId) {
            clearPending();
            onToastErrorRef.current(
              evt.error || 'Advèsè a pa rive antre nan defi Domino a.'
            );
          }
        }
      },
      () => {
        if (cancelled) return;
        sendGuestPing();
      }
    );

    confirmChannelRef.current = handle;

    // 2s fallback polling + heartbeat so neither phone ever gets stuck
    const pollId = window.setInterval(() => {
      if (cancelled) return;
      const curr = profileRef.current;
      const currPend = pendingConfirmRef.current;
      if (!curr) return;

      if (currPend?.role === 'guest' && currPend.room.id === confirmRoomId) {
        if (guestJoinStartedRef.current !== confirmRoomId) {
          sendGuestPing();
        }
        void fetchDominoRoomById(confirmRoomId).then((latest) => {
          if (cancelled || !pendingConfirmRef.current) return;
          if (!latest || latest.status === 'cancelled' || latest.status === 'expired') {
            clearPending();
            const msg = 'Defi Domino sa a pa disponib ankò.';
            setChallengeError(msg);
            onToastErrorRef.current(msg);
            return;
          }
          if (latest.status === 'playing' && latest.guest_id === curr.id) {
            clearPending();
            applyOnlineRoomSnapshot(latest, {
              fromFreshServerFetch: true,
              fromJoin: true,
            });
            setView('online');
            void onRefreshProfileRef.current();
            void fetchDominoHand(latest.id, curr.id).then((hand) => {
              if (!cancelled && hand !== null) setMyHand(hand);
            });
            return;
          }
          if (latest.guest_id && latest.guest_id !== curr.id) {
            clearPending();
            const msg = 'Yon lòt jwè gentan antre nan defi Domino sa a.';
            setChallengeError(msg);
            onToastErrorRef.current(msg);
          }
        });
        return;
      }

      if (currPend?.role === 'host' && currPend.room.id === confirmRoomId) {
        if (currPend.hostConfirmed) {
          void confirmChannelRef.current?.send({
            type: 'host_confirmed',
            roomId: confirmRoomId,
            hostId: curr.id,
            guestId: currPend.opponentId,
          });
          if (Date.now() - (currPend.confirmedAt ?? Date.now()) > 15000) {
            clearPending();
            onToastErrorRef.current(
              'Advèsè a pa t konplete antre a. Defi a toujou aktif.'
            );
            return;
          }
        } else if (Date.now() - currPend.lastPingAt > 9000) {
          // Guest left silently without pressing Anile
          clearPending();
          return;
        }

        void fetchDominoRoomById(confirmRoomId).then((latest) => {
          if (cancelled || !latest) return;
          if (latest.status === 'playing') {
            clearPending();
            applyOnlineRoomSnapshot(latest, { fromFreshServerFetch: true });
            void fetchDominoHand(latest.id, curr.id).then((hand) => {
              if (!cancelled && hand !== null) setMyHand(hand);
            });
          } else if (latest.status === 'cancelled' || latest.status === 'expired') {
            clearPending();
            applyOnlineRoomSnapshot(latest, { fromFreshServerFetch: true });
          }
        });
      }
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      handle.close();
      if (confirmChannelRef.current === handle) {
        confirmChannelRef.current = null;
      }
    };
  }, [confirmRoomId, userId, resetOnlineSyncState, applyOnlineRoomSnapshot]);

  const handleManualRefreshChallenges = useCallback(async () => {
    const curr = profileRef.current;
    if (!curr) return;
    setRefreshingChallenges(true);
    setChallengeError('');
    try {
      const list = await fetchActivePublicDominoChallenges(curr.id);
      if (list === null) return;
      setIgnoredIds([]);
      setPublicChallenges(list);
    } finally {
      setRefreshingChallenges(false);
    }
  }, []);

  // Online active room + private hand Realtime subscription + 4s polling fallback
  const activeRoomId = activeRoom?.id ?? null;

  useEffect(() => {
    if (!activeRoomId || !userId) return;

    let cancelled = false;
    let refetchTimer: number | null = null;

    const refreshRoomAndHand = async () => {
      const [room, hand] = await Promise.all([
        fetchDominoRoomById(activeRoomId),
        fetchDominoHand(activeRoomId, userId),
      ]);
      if (cancelled) return;

      if (room) {
        applyOnlineRoomSnapshot(room, { fromFreshServerFetch: true });
      }
      if (hand !== null) {
        setMyHand(hand);
      }
    };

    const scheduleRefreshRoomAndHand = () => {
      if (cancelled) return;
      if (refetchTimer !== null) window.clearTimeout(refetchTimer);
      refetchTimer = window.setTimeout(() => {
        refetchTimer = null;
        void refreshRoomAndHand();
      }, 120);
    };

    void refreshRoomAndHand();

    // Always re-fetch authoritative room + hand after ANY Realtime event on domino_rooms or domino_hands
    const unsubRoom = subscribeToDominoRoom(activeRoomId, (nextRoom, deleted) => {
      if (cancelled) return;
      if (deleted) {
        resetOnlineSyncState();
        setActiveRoom(null);
        setMyHand([]);
        setView((v) => (v === 'online' ? 'lobby' : v));
        refreshBalanceOnceForRoom(activeRoomId);
        return;
      }
      if (nextRoom) {
        applyOnlineRoomSnapshot(nextRoom);
      }
      scheduleRefreshRoomAndHand();
    });

    const unsubHand = subscribeToDominoHand(activeRoomId, userId, (tiles) => {
      if (cancelled) return;
      if (tiles !== null) {
        setMyHand(tiles);
      }
      scheduleRefreshRoomAndHand();
    });

    const pollId = window.setInterval(() => {
      void refreshRoomAndHand();
    }, 4000);

    return () => {
      cancelled = true;
      if (refetchTimer !== null) window.clearTimeout(refetchTimer);
      unsubRoom();
      unsubHand();
      window.clearInterval(pollId);
    };
  }, [activeRoomId, userId, applyOnlineRoomSnapshot, resetOnlineSyncState, refreshBalanceOnceForRoom]);

  // Local Bot turn automation (100% client-side, no Supabase)
  const localTurn = localMatch?.turn ?? null;
  const localStatus = localMatch?.status ?? null;
  const localTurnStartedAt = localMatch?.turnStartedAt ?? 0;

  useEffect(() => {
    if (view !== 'bot' || localStatus !== 'playing' || localTurn !== 'bot') {
      return;
    }

    const timerId = window.setTimeout(() => {
      const cur = localMatchRef.current;
      if (!cur || cur.status !== 'playing' || cur.turn !== 'bot') return;
      const curMove = chooseBestBotDominoMove(
        cur.botHand,
        cur.leftEnd,
        cur.rightEnd
      );
      if (!curMove && !(cur.mode === 'draw' && cur.boneyard.length > 0)) {
        playDominoPass(soundEnabledRef.current);
      }

      setLocalMatch((prev) => {
        if (!prev || prev.status !== 'playing' || prev.turn !== 'bot') return prev;
        const bestMove = chooseBestBotDominoMove(
          prev.botHand,
          prev.leftEnd,
          prev.rightEnd
        );
        if (bestMove) {
          return applyLocalPlay(prev, 'bot', bestMove.tileIndex, bestMove.side);
        }
        if (prev.mode === 'draw' && prev.boneyard.length > 0) {
          return applyLocalDraw(prev, 'bot');
        }
        return applyLocalPass(prev, 'bot');
      });
    }, 700);

    return () => window.clearTimeout(timerId);
  }, [view, localStatus, localTurn, localTurnStartedAt]);

  // Record finished local Bot Domino matches once into Domino history
  const localMatchStatus = localMatch?.status ?? null;
  const localMatchMode = localMatch?.mode ?? 'block';
  const localMatchWinner = localMatch?.matchWinner ?? null;
  const localHostScore = localMatch?.hostScore ?? 0;
  const localGuestScore = localMatch?.guestScore ?? 0;
  const localRoundsToWin = localMatch?.roundsToWin ?? 2;

  useEffect(() => {
    if (view !== 'bot') return;
    if (localMatchStatus !== 'finished' && localMatchStatus !== 'draw') return;
    const sessionId = localMatchSessionRef.current;
    const dedupeKey = `bot-${sessionId}`;
    if (lastRecordedLocalBotRef.current === dedupeKey) return;
    lastRecordedLocalBotRef.current = dedupeKey;

    const result: 'win' | 'loss' | 'draw' =
      localMatchWinner === 'player'
        ? 'win'
        : localMatchWinner === 'bot'
        ? 'loss'
        : 'draw';

    const item: DominoMatchHistoryItem = {
      id: `${dedupeKey}-${Date.now()}`,
      date: new Date().toISOString(),
      source: 'bot',
      mode: localMatchMode,
      myScore: localHostScore,
      opponentScore: localGuestScore,
      roundsToWin: localRoundsToWin,
      result,
      opponentName: 'Bot Domino',
      stake: 0,
      netChange: 0,
    };

    const rafId = window.requestAnimationFrame(() => {
      onRecordDominoHistoryRef.current?.(item);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    view,
    localMatchStatus,
    localMatchMode,
    localMatchWinner,
    localHostScore,
    localGuestScore,
    localRoundsToWin,
  ]);

  // Local Bot Actions
  const handleStartBotMatch = useCallback((mode: DominoMode) => {
    localMatchSessionRef.current += 1;
    lastRecordedLocalBotRef.current = null;
    setActionError('');
    setLocalMatch(createLocalDominoRound(mode));
    setView('bot');
  }, []);

  const handleLocalPlay = useCallback((tileIndex: number, side: DominoSide) => {
    setLocalMatch((prev) =>
      prev ? applyLocalPlay(prev, 'player', tileIndex, side) : prev
    );
  }, []);

  const handleLocalDraw = useCallback(() => {
    setLocalMatch((prev) => (prev ? applyLocalDraw(prev, 'player') : prev));
  }, []);

  const handleLocalPass = useCallback(() => {
    playDominoPass(soundEnabledRef.current);
    setLocalMatch((prev) => (prev ? applyLocalPass(prev, 'player') : prev));
  }, []);

  const handleNextLocalRound = useCallback(() => {
    setLocalMatch((prev) => {
      if (!prev) return prev;
      return createLocalDominoRound(prev.mode, {
        roundNumber: prev.roundNumber + 1,
        hostScore: prev.hostScore,
        guestScore: prev.guestScore,
        starter: prev.lastRoundStarter,
      });
    });
  }, []);

  // Online Room Actions
  const handleCreatePrivateRoom = useCallback(
    async (params: {
      stake: number;
      code: string;
      mode: DominoMode;
      isFree: boolean;
    }) => {
      setBusy(true);
      try {
        const res = await createDominoRoom({
          stake: params.stake,
          code: params.code,
          mode: params.mode,
          isPublic: false,
          isFree: params.isFree,
        });
        if (res.error || !res.room) {
          return { error: res.error || 'Pa rive kreye chanm Domino a.' };
        }
        resetOnlineSyncState();
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
        lastBalanceRefreshedRoomIdRef.current = null;
        void onRefreshProfile();
        return {};
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile, resetOnlineSyncState]
  );

  const handleCreatePublicChallenge = useCallback(
    async (params: { stake: number; code: string; mode: DominoMode }) => {
      setBusy(true);
      try {
        const res = await createDominoRoom({
          stake: params.stake,
          code: params.code,
          mode: params.mode,
          isPublic: true,
          isFree: false,
        });
        if (res.error || !res.room) {
          return { error: res.error || 'Pa rive lanse defi piblik Domino a.' };
        }
        resetOnlineSyncState();
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
        lastBalanceRefreshedRoomIdRef.current = null;
        void onRefreshProfile();
        return {};
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile, resetOnlineSyncState]
  );

  const handleJoinByCode = useCallback(
    async (code: string) => {
      setBusy(true);
      try {
        const res = await joinDominoRoomByCode(code);
        if (res.error || !res.room) {
          return { error: res.error || 'Pa rive antre nan chanm Domino a.' };
        }
        resetOnlineSyncState();
        lastFinishedRoomIdRef.current = null;
        lastBalanceRefreshedRoomIdRef.current = null;
        applyOnlineRoomSnapshot(res.room, {
          fromFreshServerFetch: true,
          fromJoin: true,
        });
        setPrivateModalState((s) => ({ ...s, open: false }));
        setView('online');
        void onRefreshProfile();
        if (profileRef.current) {
          const hand = await fetchDominoHand(res.room.id, profileRef.current.id);
          if (hand !== null) setMyHand(hand);
        }
        return {};
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile, resetOnlineSyncState, applyOnlineRoomSnapshot]
  );

  // Step 1 of 2-step Domino confirmation: Guest sends `guest_pending` and waits in modal
  // (No join_domino_room / HTG deduction happens until Host explicitly clicks "Jwe")
  const handleAcceptPublicChallenge = useCallback(
    async (room: DominoRoom) => {
      const curr = profileRef.current;
      if (!curr) {
        onOpenAuth();
        return;
      }
      if (!room.is_free && room.stake > balance) {
        const msg = `Ou pa gen ase kòb. Balans ou se ${formatHTG(balance)}.`;
        setChallengeError(msg);
        onToastError(msg);
        return;
      }
      if (pendingConfirmRef.current) return;

      setAcceptingId(room.id);
      setChallengeError('');
      setConfirmError('');
      setConfirmBusy(false);
      guestJoinStartedRef.current = null;

      try {
        const hostBadge = profilesById[room.host_id];
        const nextPending: PendingDominoConfirm = {
          role: 'guest',
          room,
          opponentId: room.host_id,
          opponentName: hostBadge?.username || room.host_username || 'Kreyatè a',
          opponentAvatarUrl: hostBadge?.avatar_url ?? room.host_avatar_url ?? null,
          hostConfirmed: false,
          lastPingAt: Date.now(),
        };
        pendingConfirmRef.current = nextPending;
        setPendingConfirm(nextPending);
        setPublicModalState((s) => ({ ...s, open: false }));
      } finally {
        setAcceptingId(null);
      }
    },
    [balance, onOpenAuth, onToastError, profilesById]
  );

  const handleGuestCancelPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const curr = profileRef.current;
    if (pend && pend.role === 'guest' && curr) {
      void confirmChannelRef.current?.send({
        type: 'guest_cancelled',
        roomId: pend.room.id,
        guestId: curr.id,
      });
    }
    guestJoinStartedRef.current = null;
    pendingConfirmRef.current = null;
    setPendingConfirm(null);
    setConfirmBusy(false);
    setConfirmError('');
    if (curr) {
      void fetchActivePublicDominoChallenges(curr.id).then((list) => {
        if (list !== null) setPublicChallenges(list);
      });
    }
  }, []);

  const handleHostCancelPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const curr = profileRef.current;
    if (pend && pend.role === 'host' && curr) {
      void confirmChannelRef.current?.send({
        type: 'host_cancelled',
        roomId: pend.room.id,
        hostId: curr.id,
        guestId: pend.opponentId,
      });
    }
    pendingConfirmRef.current = null;
    setPendingConfirm(null);
    setConfirmBusy(false);
    setConfirmError('');
  }, []);

  const handleHostAcceptPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const curr = profileRef.current;
    if (!pend || pend.role !== 'host' || !curr) return;

    const updated: PendingDominoConfirm = {
      ...pend,
      hostConfirmed: true,
      confirmedAt: Date.now(),
    };
    pendingConfirmRef.current = updated;
    setPendingConfirm(updated);
    setConfirmBusy(true);
    setConfirmError('');

    void confirmChannelRef.current?.send({
      type: 'host_confirmed',
      roomId: pend.room.id,
      hostId: curr.id,
      guestId: pend.opponentId,
    });
  }, []);

  const handleCancelRoom = useCallback(
    async (roomId: string) => {
      setBusy(true);
      try {
        const res = await cancelDominoRoom(roomId);
        if (!res.ok) {
          onToastError(res.error || 'Pa rive anile chanm Domino a.');
          return;
        }
        setActiveRoom((prev) => (prev?.id === roomId ? null : prev));
        setPrivateModalState((s) => ({ ...s, open: false }));
        setPublicModalState((s) => ({ ...s, open: false }));
        void onRefreshProfile();
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile, onToastError]
  );

  const handleOnlinePlay = useCallback(
    async (tileIndex: number, side: DominoSide) => {
      if (!activeRoom || !profileRef.current || roundTransitionRef.current) return;
      setActionBusy(true);
      setActionError('');
      try {
        const res = await playDominoTile(activeRoom.id, tileIndex, side);
        if (!res.ok) {
          const msg = res.error || 'Kou a pa pase.';
          setActionError(msg);
          onToastError(msg);
          return;
        }
        if (res.room) applyOnlineRoomSnapshot(res.room);
        const [freshRoom, freshHand] = await Promise.all([
          fetchDominoRoomById(activeRoom.id),
          fetchDominoHand(activeRoom.id, profileRef.current.id),
        ]);
        if (freshRoom) {
          applyOnlineRoomSnapshot(freshRoom, { fromFreshServerFetch: true });
        }
        if (freshHand !== null) setMyHand(freshHand);
      } finally {
        setActionBusy(false);
      }
    },
    [activeRoom, onToastError, applyOnlineRoomSnapshot]
  );

  const handleOnlineDraw = useCallback(async () => {
    if (!activeRoom || !profileRef.current || roundTransitionRef.current) return;
    setActionBusy(true);
    setActionError('');
    try {
      const res = await drawDominoTile(activeRoom.id);
      if (!res.ok) {
        const msg = res.error || 'Pa rive tire zo nan pil la.';
        setActionError(msg);
        onToastError(msg);
        return;
      }
      if (res.room) applyOnlineRoomSnapshot(res.room);
      const [freshRoom, freshHand] = await Promise.all([
        fetchDominoRoomById(activeRoom.id),
        fetchDominoHand(activeRoom.id, profileRef.current.id),
      ]);
      if (freshRoom) {
        applyOnlineRoomSnapshot(freshRoom, { fromFreshServerFetch: true });
      }
      if (freshHand !== null) setMyHand(freshHand);
    } finally {
      setActionBusy(false);
    }
  }, [activeRoom, onToastError, applyOnlineRoomSnapshot]);

  const handleOnlinePass = useCallback(async () => {
    if (!activeRoom || !profileRef.current || roundTransitionRef.current) return;
    setActionBusy(true);
    setActionError('');
    try {
      const res = await passDominoTurn(activeRoom.id);
      if (!res.ok) {
        const msg = res.error || 'Pa rive pase tou a.';
        setActionError(msg);
        onToastError(msg);
        return;
      }
      playDominoPass(soundEnabledRef.current);
      if (res.room) applyOnlineRoomSnapshot(res.room);
      const [freshRoom, freshHand] = await Promise.all([
        fetchDominoRoomById(activeRoom.id),
        fetchDominoHand(activeRoom.id, profileRef.current.id),
      ]);
      if (freshRoom) {
        applyOnlineRoomSnapshot(freshRoom, { fromFreshServerFetch: true });
      }
      if (freshHand !== null) setMyHand(freshHand);
    } finally {
      setActionBusy(false);
    }
  }, [activeRoom, onToastError, applyOnlineRoomSnapshot]);

  const handleForfeitOnlineMatch = useCallback(async () => {
    const room = activeRoomRef.current;
    if (!room) {
      resetOnlineSyncState();
      setView('lobby');
      return;
    }
    setActionBusy(true);
    setActionError('');
    try {
      const res = await forfeitDominoRoom(room.id);
      if (!res.ok) {
        const msg = res.error || 'Pa rive anrejistre abandòn lan.';
        setActionError(msg);
        onToastError(msg);
        return;
      }
      if (res.room) {
        applyOnlineRoomSnapshot(res.room, { fromFreshServerFetch: true });
      } else {
        lastFinishedRoomIdRef.current = room.id;
        refreshBalanceOnceForRoom(room.id);
      }
      resetOnlineSyncState();
      setActiveRoom(null);
      setMyHand([]);
      setView('lobby');
    } finally {
      setActionBusy(false);
    }
  }, [onToastError, resetOnlineSyncState, applyOnlineRoomSnapshot, refreshBalanceOnceForRoom]);

  const handleOnlineTurnTimeout = useCallback(() => {
    const room = activeRoomRef.current;
    const curr = profileRef.current;
    if (!room || !curr || room.status !== 'playing') return;
    // Never claim timeout before board/turn_started_at hydration or during round transition
    if (
      !isRoomHydratedRef.current ||
      !room.turn_started_at ||
      !Array.isArray(room.board) ||
      roundTransitionRef.current
    ) {
      return;
    }

    const currentTurnId = room.current_turn_id ?? room.current_turn;
    // Only claim timeout when it is NOT my turn
    if (!currentTurnId || currentTurnId === curr.id) return;

    const claimKey = `${room.id}:${room.turn_started_at}`;
    if (claimingRef.current === claimKey) return;
    claimingRef.current = claimKey;

    void claimDominoTimeout(room.id).then(async (res) => {
      if (!res.ok) {
        const msg = res.error || 'Pa rive reklame viktwa pa timeout la.';
        setActionError(msg);
        onToastError(msg);
        // Allow retry if the server said it wasn't expired yet
        if (msg.toLowerCase().includes('tan') || msg.toLowerCase().includes('poko')) {
          window.setTimeout(() => {
            if (claimingRef.current === claimKey) {
              claimingRef.current = null;
            }
          }, 2000);
        }
        return;
      }
      const freshRoom = res.room ?? (await fetchDominoRoomById(room.id));
      if (freshRoom) {
        applyOnlineRoomSnapshot(freshRoom, { fromFreshServerFetch: true });
      } else {
        refreshBalanceOnceForRoom(room.id);
      }
    });
  }, [onToastError, applyOnlineRoomSnapshot, refreshBalanceOnceForRoom]);

  const handleIgnoreChallenge = useCallback((roomId: string) => {
    setIgnoredIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
    setPopupDismissedIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
  }, []);

  const handleBackToLobby = useCallback(() => {
    setActionError('');
    const alreadyRefreshedEndedRoom = Boolean(
      view === 'online' &&
        activeRoom &&
        isDominoRoomEnded(activeRoom.status) &&
        lastBalanceRefreshedRoomIdRef.current === activeRoom.id
    );
    if (
      view === 'online' &&
      activeRoom &&
      isDominoRoomEnded(activeRoom.status)
    ) {
      resetOnlineSyncState();
      setActiveRoom(null);
      setMyHand([]);
    }
    claimingRef.current = null;
    setLocalMatch(null);
    setView('lobby');
    if (!alreadyRefreshedEndedRoom) {
      void onRefreshProfile();
    }
  }, [view, activeRoom, onRefreshProfile, resetOnlineSyncState]);

  const visibleChallenges = publicChallenges.filter(
    (c) =>
      c.status === 'waiting' &&
      !c.guest_id &&
      c.is_public === true &&
      (!profile || c.host_id !== profile.id) &&
      !ignoredIds.includes(c.id)
  );

  const activePopupChallenge =
    isActiveTab &&
    view === 'lobby' &&
    profile &&
    !pendingConfirm &&
    !publicModalState.open &&
    !privateModalState.open &&
    !(activeRoom && (activeRoom.status === 'waiting' || activeRoom.status === 'playing'))
      ? visibleChallenges.find((c) => !popupDismissedIds.includes(c.id)) ?? null
      : null;

  // Render Local Bot Board
  if (view === 'bot' && localMatch) {
    const matchResult: 'win' | 'loss' | 'draw' | null =
      localMatch.matchWinner === 'player'
        ? 'win'
        : localMatch.matchWinner === 'bot'
        ? 'loss'
        : localMatch.matchWinner === 'draw'
        ? 'draw'
        : null;

    return (
      <DominoBoard
        mode={localMatch.mode}
        isOnline={false}
        isFree={true}
        stake={0}
        winnerPayout={0}
        myName={profile?.username || 'Ou'}
        opponentName="Bot Domino"
        opponentTileCount={localMatch.botHand.length}
        myScore={localMatch.hostScore}
        opponentScore={localMatch.guestScore}
        roundNumber={localMatch.roundNumber}
        roundsToWin={localMatch.roundsToWin}
        board={localMatch.board}
        leftEnd={localMatch.leftEnd}
        rightEnd={localMatch.rightEnd}
        hand={localMatch.playerHand}
        boneyardCount={localMatch.boneyard.length}
        isMyTurn={localMatch.turn === 'player'}
        turnStartedAtMs={localMatch.turnStartedAt}
        status={localMatch.status}
        matchResult={matchResult}
        resultMessage={localMatch.roundMessage}
        actionBusy={false}
        soundEnabled={soundEnabled}
        isActiveTab={isActiveTab}
        onPlayTile={handleLocalPlay}
        onDrawTile={handleLocalDraw}
        onPassTurn={handleLocalPass}
        onNextRound={handleNextLocalRound}
        onReplay={() => handleStartBotMatch(localMatch.mode)}
        onBackToLobby={handleBackToLobby}
      />
    );
  }

  // Render Online 1v1 Domino Board
  if (view === 'online' && activeRoom && profile) {
    const isHost = activeRoom.host_id === profile.id;
    const myScore = isHost ? activeRoom.host_score : activeRoom.guest_score;
    const opponentScore = isHost ? activeRoom.guest_score : activeRoom.host_score;
    const opponentName = isHost
      ? activeRoom.guest_username || 'Ap tann advèsè...'
      : activeRoom.host_username || 'Advèsè';

    const isNormalFinished =
      activeRoom.status === 'finished' ||
      activeRoom.status === 'completed' ||
      activeRoom.status === 'settled';

    const matchStatus: 'playing' | 'finished' | 'forfeited' | 'draw' =
      isNormalFinished
        ? 'finished'
        : activeRoom.status === 'forfeited'
        ? 'forfeited'
        : activeRoom.status === 'draw'
        ? 'draw'
        : 'playing';

    const matchResult: 'win' | 'loss' | 'draw' | null =
      activeRoom.status === 'draw'
        ? 'draw'
        : isNormalFinished || activeRoom.status === 'forfeited'
        ? activeRoom.winner_id === profile.id
          ? 'win'
          : 'loss'
        : null;

    const winnerNameDisplay =
      activeRoom.winner_id === profile.id
        ? profile.username
        : activeRoom.winner_username || opponentName;

    const endReasonLower = (activeRoom.ended_reason || activeRoom.last_action || '').toLowerCase();
    const isTimeoutWin = endReasonLower.includes('timeout') || endReasonLower.includes('tan');
    const isForfeitWin =
      activeRoom.status === 'forfeited' ||
      endReasonLower.includes('forfeit') ||
      endReasonLower.includes('fòfe');

    const resultMessage =
      activeRoom.status === 'draw'
        ? 'Manch la fini bloke ak egalite pwen.'
        : isNormalFinished || activeRoom.status === 'forfeited'
        ? isTimeoutWin
          ? activeRoom.winner_id === profile.id
            ? `Ou genyen pa timeout! Tan ${opponentName} fini.`
            : `${winnerNameDisplay} genyen pa timeout (tan ou fini).`
          : isForfeitWin
          ? activeRoom.winner_id === profile.id
            ? `Ou genyen pa abandòn! ${opponentName} kite pati a.`
            : `${winnerNameDisplay} genyen pa abandòn.`
          : activeRoom.winner_id === profile.id
          ? 'Felisitasyon! Ou genyen pati Domino a.'
          : `${winnerNameDisplay} genyen pati Domino a.`
        : '';

    const currentTurnId = activeRoom.current_turn_id ?? activeRoom.current_turn;
    const isMyTurn =
      activeRoom.status === 'playing' &&
      currentTurnId === profile.id;
    const currentTurnName =
      currentTurnId === activeRoom.host_id
        ? activeRoom.host_username
        : currentTurnId === activeRoom.guest_id
        ? activeRoom.guest_username || opponentName
        : opponentName;

    // Gentle inline hint if player has no move
    const noMoveHint =
      isMyTurn && !hasAnyLegalMove(myHand, activeRoom.left_end, activeRoom.right_end)
        ? activeRoom.mode === 'draw' && activeRoom.boneyard_count > 0
          ? 'Ou pa gen zo ki ka jwe — klike "Tire nan Pil".'
          : 'Ou pa gen zo ki ka jwe — klike "Pase".'
        : '';

    return (
      <DominoBoard
        mode={activeRoom.mode}
        isOnline={true}
        isFree={activeRoom.is_free}
        stake={activeRoom.stake}
        winnerPayout={activeRoom.winner_payout}
        roomCode={activeRoom.code}
        myName={profile.username}
        opponentName={opponentName}
        myScore={myScore}
        opponentScore={opponentScore}
        roundNumber={activeRoom.round_number}
        roundsToWin={activeRoom.rounds_to_win}
        board={activeRoom.board}
        leftEnd={activeRoom.left_end}
        rightEnd={activeRoom.right_end}
        hand={myHand}
        boneyardCount={activeRoom.boneyard_count}
        isMyTurn={isMyTurn}
        turnStartedAtMs={fallbackTurnMs}
        turnDurationSeconds={activeRoom.turn_duration_seconds}
        serverTimeOffsetMs={serverTimeOffsetMs}
        isHydrated={isRoomHydrated}
        roundTransition={roundTransition}
        currentTurnName={currentTurnName}
        status={matchStatus}
        matchResult={matchResult}
        resultMessage={resultMessage || noMoveHint}
        actionBusy={actionBusy}
        actionError={actionError}
        soundEnabled={soundEnabled}
        isActiveTab={isActiveTab}
        onPlayTile={handleOnlinePlay}
        onDrawTile={handleOnlineDraw}
        onPassTurn={handleOnlinePass}
        onTurnTimeout={handleOnlineTurnTimeout}
        onForfeit={handleForfeitOnlineMatch}
        onBackToLobby={handleBackToLobby}
      />
    );
  }

  return (
    <>
      <DominoLobby
        balance={balance}
        activeWaitingRoom={
          activeRoom && isDominoRoomActive(activeRoom.status)
            ? activeRoom
            : null
        }
        availableChallenges={visibleChallenges}
        profilesById={profilesById}
        refreshingChallenges={refreshingChallenges}
        acceptingChallengeId={acceptingId}
        challengeError={challengeError}
        onStartBotMatch={handleStartBotMatch}
        onOpenPrivateRoom={(isFree) => {
          if (!profile) {
            onOpenAuth();
            return;
          }
          setPrivateModalState({ open: true, isFree });
        }}
        onOpenPublicChallenge={(tab) => {
          if (!profile) {
            onOpenAuth();
            return;
          }
          setChallengeError('');
          setPublicModalState({ open: true, tab });
        }}
        onResumeActiveRoom={(room) => {
          if (room.status === 'playing') {
            setView('online');
          } else if (room.is_public) {
            setPublicModalState({ open: true, tab: 'create' });
          } else {
            setPrivateModalState({ open: true, isFree: room.is_free });
          }
        }}
        onAcceptChallenge={handleAcceptPublicChallenge}
        onIgnoreChallenge={handleIgnoreChallenge}
        onRefreshChallenges={handleManualRefreshChallenges}
        onOpenWallet={onOpenWallet}
        dominoHistory={dominoHistory}
        onOpenHistory={onOpenHistory}
        onOpenRules={onOpenRules}
      />

      {privateModalState.open && (
        <DominoRoomModal
          profile={profile}
          balance={balance}
          initialIsFree={privateModalState.isFree}
          waitingRoom={
            activeRoom && activeRoom.status === 'waiting' && !activeRoom.is_public
              ? activeRoom
              : null
          }
          busy={busy}
          onClose={() => setPrivateModalState((s) => ({ ...s, open: false }))}
          onOpenAuth={onOpenAuth}
          onCreateRoom={handleCreatePrivateRoom}
          onJoinByCode={handleJoinByCode}
          onCancelRoom={handleCancelRoom}
        />
      )}

      {publicModalState.open && (
        <DominoPublicChallengeModal
          profile={profile}
          balance={balance}
          waitingRoom={
            activeRoom && activeRoom.status === 'waiting' && activeRoom.is_public
              ? activeRoom
              : null
          }
          availableChallenges={visibleChallenges}
          profilesById={profilesById}
          initialTab={publicModalState.tab}
          busy={busy}
          refreshing={refreshingChallenges}
          acceptingId={acceptingId}
          errorMsg={challengeError}
          onClose={() => setPublicModalState((s) => ({ ...s, open: false }))}
          onOpenAuth={onOpenAuth}
          onCreatePublicChallenge={handleCreatePublicChallenge}
          onCancelRoom={handleCancelRoom}
          onAcceptChallenge={handleAcceptPublicChallenge}
          onIgnoreChallenge={handleIgnoreChallenge}
          onRefresh={handleManualRefreshChallenges}
        />
      )}

      {pendingConfirm && pendingConfirm.role === 'guest' && (
        <DominoPendingHostModal
          room={pendingConfirm.room}
          hostProfile={
            profilesById[pendingConfirm.opponentId] || {
              id: pendingConfirm.opponentId,
              username: pendingConfirm.opponentName,
              avatar_url: pendingConfirm.opponentAvatarUrl,
            }
          }
          busy={confirmBusy}
          error={confirmError}
          onCancel={handleGuestCancelPending}
        />
      )}

      {pendingConfirm && pendingConfirm.role === 'host' && (
        <DominoHostConfirmModal
          room={pendingConfirm.room}
          guestName={
            profilesById[pendingConfirm.opponentId]?.username ||
            pendingConfirm.opponentName
          }
          guestAvatarUrl={
            profilesById[pendingConfirm.opponentId]?.avatar_url ??
            pendingConfirm.opponentAvatarUrl
          }
          busy={confirmBusy}
          error={confirmError}
          onAccept={handleHostAcceptPending}
          onCancel={handleHostCancelPending}
        />
      )}

      {activePopupChallenge && (
        <DominoPublicChallengePopup
          challenge={activePopupChallenge}
          hostProfile={
            profilesById[activePopupChallenge.host_id] || {
              id: activePopupChallenge.host_id,
              username: activePopupChallenge.host_username || 'Jwè Tizè',
              avatar_url: activePopupChallenge.host_avatar_url ?? null,
            }
          }
          accepting={acceptingId === activePopupChallenge.id}
          error={challengeError}
          onAccept={(c) => void handleAcceptPublicChallenge(c)}
          onIgnore={(roomId) => handleIgnoreChallenge(roomId)}
        />
      )}
    </>
  );
}
