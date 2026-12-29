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
  LocalDominoState,
} from '@/lib/domino';
import {
  cancelDominoRoom,
  createDominoRoom,
  drawDominoTile,
  fetchActivePublicDominoChallenges,
  fetchDominoHand,
  fetchDominoRoomById,
  fetchMyActiveDominoRoom,
  joinDominoRoom,
  joinDominoRoomByCode,
  passDominoTurn,
  playDominoTile,
  subscribeToDominoHand,
  subscribeToDominoPublicChallenges,
  subscribeToDominoRoom,
} from '@/lib/domino-service';
import { UserProfile } from '@/lib/types';
import DominoBoard from './DominoBoard';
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
  const [fallbackTurnMs, setFallbackTurnMs] = useState<number>(() => Date.now());

  const profileRef = useRef<UserProfile | null>(profile);
  const onRefreshProfileRef = useRef(onRefreshProfile);
  const viewRef = useRef(view);
  const lastFinishedRoomIdRef = useRef<string | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    onRefreshProfileRef.current = onRefreshProfile;
  }, [onRefreshProfile]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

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

    const refreshRoomAndHand = async () => {
      const [room, hand] = await Promise.all([
        fetchDominoRoomById(activeRoomId),
        fetchDominoHand(activeRoomId, userId),
      ]);
      if (cancelled) return;

      if (room) {
        setActiveRoom(room);
        setFallbackTurnMs(
          room.turn_started_at ? Date.parse(room.turn_started_at) || Date.now() : Date.now()
        );
        if (room.status === 'playing' && viewRef.current !== 'online' && viewRef.current !== 'bot') {
          setPrivateModalState((s) => ({ ...s, open: false }));
          setPublicModalState((s) => ({ ...s, open: false }));
          setView('online');
        }
        if (
          (room.status === 'finished' || room.status === 'draw') &&
          lastFinishedRoomIdRef.current !== room.id
        ) {
          lastFinishedRoomIdRef.current = room.id;
          void onRefreshProfileRef.current();
        }
      }

      if (hand !== null) {
        setMyHand(hand);
      }
    };

    void refreshRoomAndHand();

    const unsubRoom = subscribeToDominoRoom(activeRoomId, (nextRoom, deleted) => {
      if (cancelled) return;
      if (deleted) {
        setActiveRoom(null);
        setView((v) => (v === 'online' ? 'lobby' : v));
        void onRefreshProfileRef.current();
        return;
      }
      if (nextRoom) {
        setActiveRoom(nextRoom);
        setFallbackTurnMs(
          nextRoom.turn_started_at
            ? Date.parse(nextRoom.turn_started_at) || Date.now()
            : Date.now()
        );
        if (nextRoom.status === 'playing') {
          setPrivateModalState((s) => ({ ...s, open: false }));
          setPublicModalState((s) => ({ ...s, open: false }));
          setView('online');
        }
        if (
          (nextRoom.status === 'finished' || nextRoom.status === 'draw') &&
          lastFinishedRoomIdRef.current !== nextRoom.id
        ) {
          lastFinishedRoomIdRef.current = nextRoom.id;
          void onRefreshProfileRef.current();
        }
        void fetchDominoHand(activeRoomId, userId).then((h) => {
          if (!cancelled && h !== null) setMyHand(h);
        });
      } else {
        void refreshRoomAndHand();
      }
    });

    const unsubHand = subscribeToDominoHand(activeRoomId, userId, (tiles) => {
      if (cancelled) return;
      if (tiles !== null) {
        setMyHand(tiles);
      } else {
        void fetchDominoHand(activeRoomId, userId).then((h) => {
          if (!cancelled && h !== null) setMyHand(h);
        });
      }
    });

    const pollId = window.setInterval(() => {
      void refreshRoomAndHand();
    }, 4000);

    return () => {
      cancelled = true;
      unsubRoom();
      unsubHand();
      window.clearInterval(pollId);
    };
  }, [activeRoomId, userId]);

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
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
        void onRefreshProfile();
        return {};
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile]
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
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
        void onRefreshProfile();
        return {};
      } finally {
        setBusy(false);
      }
    },
    [onRefreshProfile]
  );

  const handleJoinByCode = useCallback(
    async (code: string) => {
      setBusy(true);
      try {
        const res = await joinDominoRoomByCode(code);
        if (res.error || !res.room) {
          return { error: res.error || 'Pa rive antre nan chanm Domino a.' };
        }
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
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
    [onRefreshProfile]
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
        setActiveRoom(res.room);
        lastFinishedRoomIdRef.current = null;
        setPublicModalState((s) => ({ ...s, open: false }));
        setView('online');
        void onRefreshProfile();
        const hand = await fetchDominoHand(res.room.id, profileRef.current.id);
        if (hand !== null) setMyHand(hand);
      } finally {
        setAcceptingId(null);
      }
    },
    [onOpenAuth, onRefreshProfile, onToastError]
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
      if (!activeRoom || !profileRef.current) return;
      setActionBusy(true);
      setActionError('');
      try {
        const res = await playDominoTile(activeRoom.id, tileIndex, side);
        if (!res.ok) {
          setActionError(res.error || 'Kou a pa pase.');
          return;
        }
        if (res.room) setActiveRoom(res.room);
        const [freshRoom, freshHand] = await Promise.all([
          fetchDominoRoomById(activeRoom.id),
          fetchDominoHand(activeRoom.id, profileRef.current.id),
        ]);
        if (freshRoom) setActiveRoom(freshRoom);
        if (freshHand !== null) setMyHand(freshHand);
      } finally {
        setActionBusy(false);
      }
    },
    [activeRoom]
  );

  const handleOnlineDraw = useCallback(async () => {
    if (!activeRoom || !profileRef.current) return;
    setActionBusy(true);
    setActionError('');
    try {
      const res = await drawDominoTile(activeRoom.id);
      if (!res.ok) {
        setActionError(res.error || 'Pa rive tire zo nan pil la.');
        return;
      }
      if (res.room) setActiveRoom(res.room);
      const [freshRoom, freshHand] = await Promise.all([
        fetchDominoRoomById(activeRoom.id),
        fetchDominoHand(activeRoom.id, profileRef.current.id),
      ]);
      if (freshRoom) setActiveRoom(freshRoom);
      if (freshHand !== null) setMyHand(freshHand);
    } finally {
      setActionBusy(false);
    }
  }, [activeRoom]);

  const handleOnlinePass = useCallback(async () => {
    if (!activeRoom || !profileRef.current) return;
    setActionBusy(true);
    setActionError('');
    try {
      const res = await passDominoTurn(activeRoom.id);
      if (!res.ok) {
        setActionError(res.error || 'Pa rive pase tou a.');
        return;
      }
      if (res.room) setActiveRoom(res.room);
      const [freshRoom, freshHand] = await Promise.all([
        fetchDominoRoomById(activeRoom.id),
        fetchDominoHand(activeRoom.id, profileRef.current.id),
      ]);
      if (freshRoom) setActiveRoom(freshRoom);
      if (freshHand !== null) setMyHand(freshHand);
    } finally {
      setActionBusy(false);
    }
  }, [activeRoom]);

  const handleIgnoreChallenge = useCallback((roomId: string) => {
    setIgnoredIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
    setPopupDismissedIds((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
  }, []);

  const handleBackToLobby = useCallback(() => {
    setActionError('');
    if (view === 'online' && activeRoom && (activeRoom.status === 'finished' || activeRoom.status === 'draw')) {
      setActiveRoom(null);
      setMyHand([]);
    }
    setLocalMatch(null);
    setView('lobby');
    void onRefreshProfile();
  }, [view, activeRoom, onRefreshProfile]);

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

    const matchStatus: 'playing' | 'finished' | 'draw' =
      activeRoom.status === 'finished'
        ? 'finished'
        : activeRoom.status === 'draw'
        ? 'draw'
        : 'playing';

    const matchResult: 'win' | 'loss' | 'draw' | null =
      activeRoom.status === 'draw'
        ? 'draw'
        : activeRoom.status === 'finished'
        ? activeRoom.winner_id === profile.id
          ? 'win'
          : 'loss'
        : null;

    const resultMessage =
      activeRoom.status === 'draw'
        ? 'Manch la fini bloke ak egalite pwen.'
        : activeRoom.status === 'finished'
        ? activeRoom.winner_id === profile.id
          ? 'Felisitasyon! Ou genyen pati Domino a.'
          : `${activeRoom.winner_username || opponentName} genyen pati Domino a.`
        : '';

    const isMyTurn =
      activeRoom.status === 'playing' &&
      activeRoom.current_turn === profile.id;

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
        status={matchStatus}
        matchResult={matchResult}
        resultMessage={resultMessage || noMoveHint}
        actionBusy={actionBusy}
        actionError={actionError}
        onPlayTile={handleOnlinePlay}
        onDrawTile={handleOnlineDraw}
        onPassTurn={handleOnlinePass}
        onBackToLobby={handleBackToLobby}
      />
    );
  }

  return (
    <>
      <DominoLobby
        balance={balance}
        activeWaitingRoom={
          activeRoom && (activeRoom.status === 'waiting' || activeRoom.status === 'playing')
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
