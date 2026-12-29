'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyLocalDraw,
  applyLocalPass,
  applyLocalPlay,
  chooseBestBotDominoMove,
  createLocalDominoRound,
  DominoMode,
  DominoRoom,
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
  drawDominoTile,
  fetchActivePublicDominoChallenges,
  fetchDominoHand,
  fetchDominoRoomById,
  fetchMyActiveDominoRoom,
  forfeitDominoRoom,
  joinDominoRoom,
  joinDominoRoomByCode,
  passDominoTurn,
  playDominoTile,
  subscribeToDominoHand,
  subscribeToDominoPublicChallenges,
  subscribeToDominoRoom,
} from '@/lib/domino-service';
import { UserProfile } from '@/lib/types';
import DominoBoard, { DominoRoundTransition } from './DominoBoard';
import DominoLobby from './DominoLobby';
import {
  DominoPublicChallengeModal,
  DominoPublicChallengePopup,
  DominoRoomModal,
} from './DominoModals';

interface DominoWorkspaceProps {
  profile: UserProfile | null;
  balance: number;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onRefreshProfile: () => Promise<void> | void;
  onToastError: (msg: string) => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function DominoWorkspace({
  profile,
  balance,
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

  // Public Domino challenges state
  const [publicChallenges, setPublicChallenges] = useState<DominoRoom[]>([]);
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  const [popupDismissedIds, setPopupDismissedIds] = useState<string[]>([]);
  const [refreshingChallenges, setRefreshingChallenges] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [challengeError, setChallengeError] = useState('');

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
  const onRefreshProfileRef = useRef(onRefreshProfile);
  const viewRef = useRef(view);
  const lastFinishedRoomIdRef = useRef<string | null>(null);
  const claimingRef = useRef<string | null>(null);
  const activeRoomRef = useRef<DominoRoom | null>(activeRoom);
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
    isRoomHydratedRef.current = isRoomHydrated;
  }, [isRoomHydrated]);

  useEffect(() => {
    roundTransitionRef.current = roundTransition;
  }, [roundTransition]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    onRefreshProfileRef.current = onRefreshProfile;
  }, [onRefreshProfile]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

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
        setPrivateModalState((s) => ({ ...s, open: false }));
        setPublicModalState((s) => ({ ...s, open: false }));
        setView('online');
      }

      if (isDominoRoomEnded(room.status) && lastFinishedRoomIdRef.current !== room.id) {
        lastFinishedRoomIdRef.current = room.id;
        claimingRef.current = null;
        void onRefreshProfileRef.current();
      }
    },
    []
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
  // Never wipes out publicChallenges on fetch error; no expires_at / created_at filtering
  useEffect(() => {
    if (!userId) {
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
  }, [userId]);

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
        void onRefreshProfileRef.current();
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
  }, [activeRoomId, userId, applyOnlineRoomSnapshot, resetOnlineSyncState]);

  // Local Bot turn automation (100% client-side, no Supabase)
  const localTurn = localMatch?.turn ?? null;
  const localStatus = localMatch?.status ?? null;
  const localTurnStartedAt = localMatch?.turnStartedAt ?? 0;

  useEffect(() => {
    if (view !== 'bot' || localStatus !== 'playing' || localTurn !== 'bot') {
      return;
    }

    const timerId = window.setTimeout(() => {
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

  // Local Bot Actions
  const handleStartBotMatch = useCallback((mode: DominoMode) => {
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

  const handleAcceptPublicChallenge = useCallback(
    async (room: DominoRoom) => {
      if (!profileRef.current) {
        onOpenAuth();
        return;
      }
      setAcceptingId(room.id);
      setChallengeError('');
      try {
        const res = await joinDominoRoom(room.id);
        if (res.error || !res.room) {
          const msg = res.error || 'Defi Domino sa a pa disponib ankò.';
          setChallengeError(msg);
          onToastError(msg);
          return;
        }
        setPublicChallenges((prev) => prev.filter((r) => r.id !== room.id));
        resetOnlineSyncState();
        lastFinishedRoomIdRef.current = null;
        applyOnlineRoomSnapshot(res.room, {
          fromFreshServerFetch: true,
          fromJoin: true,
        });
        setPublicModalState((s) => ({ ...s, open: false }));
        setView('online');
        void onRefreshProfile();
        const hand = await fetchDominoHand(res.room.id, profileRef.current.id);
        if (hand !== null) setMyHand(hand);
      } finally {
        setAcceptingId(null);
      }
    },
    [onOpenAuth, onRefreshProfile, onToastError, resetOnlineSyncState, applyOnlineRoomSnapshot]
  );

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
        const msg = res.error || 'Pa rive anrejistre fòfe a.';
        setActionError(msg);
        onToastError(msg);
        return;
      }
      resetOnlineSyncState();
      lastFinishedRoomIdRef.current = room.id;
      setActiveRoom(null);
      setMyHand([]);
      setView('lobby');
      await onRefreshProfileRef.current();
    } finally {
      setActionBusy(false);
    }
  }, [onToastError, resetOnlineSyncState]);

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
      }
      await onRefreshProfileRef.current();
    });
  }, [onToastError, applyOnlineRoomSnapshot]);

  const handleIgnoreChallenge = useCallback((roomId: string) => {
    setIgnoredIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
    setPopupDismissedIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
  }, []);

  const handleBackToLobby = useCallback(() => {
    setActionError('');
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
    void onRefreshProfile();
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
    view === 'lobby' &&
    profile &&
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

    const matchStatus: 'playing' | 'finished' | 'forfeited' | 'draw' =
      activeRoom.status === 'finished'
        ? 'finished'
        : activeRoom.status === 'forfeited'
        ? 'forfeited'
        : activeRoom.status === 'draw'
        ? 'draw'
        : 'playing';

    const matchResult: 'win' | 'loss' | 'draw' | null =
      activeRoom.status === 'draw'
        ? 'draw'
        : activeRoom.status === 'finished' || activeRoom.status === 'forfeited'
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
        : activeRoom.status === 'finished' || activeRoom.status === 'forfeited'
        ? isTimeoutWin
          ? activeRoom.winner_id === profile.id
            ? `Ou genyen pa timeout! Tan ${opponentName} fini.`
            : `${winnerNameDisplay} genyen pa timeout (tan ou fini).`
          : isForfeitWin
          ? activeRoom.winner_id === profile.id
            ? `Ou genyen pa fòfe! ${opponentName} kite pati a.`
            : `${winnerNameDisplay} genyen pa fòfe.`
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

      {activePopupChallenge && (
        <DominoPublicChallengePopup
          challenge={activePopupChallenge}
          accepting={acceptingId === activePopupChallenge.id}
          error={challengeError}
          onAccept={(c) => void handleAcceptPublicChallenge(c)}
          onIgnore={(roomId) => handleIgnoreChallenge(roomId)}
        />
      )}
    </>
  );
}
