'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BASKET_MIN_BET,
  BasketDifficulty,
  BasketMatchHistoryItem,
  BasketRoom,
  basketRoomToHistoryItem,
  createBasketHistoryId,
} from '@/lib/basket';
import {
  fetchBasketRoomById,
  fetchMyActiveBasketRoom,
  fetchMyBasketMatchHistory,
  fetchPublicBasketChallenges,
  finishBasketRoom,
  forfeitBasketBotBet,
  forfeitBasketBotBetKeepalive,
  forfeitBasketRoom,
  forfeitBasketRoomKeepalive,
  settleBasketBotBet,
  startBasketBotBet,
  subscribeToBasketRoom,
  subscribeToPublicBasketChallenges,
} from '@/lib/basket-service';
import { supabase } from '@/lib/supabase';
import BasketGameCanvas, {
  BasketFinishedSummary,
  BasketForfeitInfo,
  BasketSettleInfo,
} from './BasketGameCanvas';
import BasketLobby from './BasketLobby';
import BasketOnlineCanvas from './BasketOnlineCanvas';
import {
  BasketPrivateRoomModal,
  BasketPublicChallengeModal,
} from './BasketOnlineModals';

interface BasketWorkspaceProps {
  isActiveTab: boolean;
  isSignedIn: boolean;
  balance: number;
  basketHistory: BasketMatchHistoryItem[];
  onRecordBasketHistory: (item: BasketMatchHistoryItem) => void;
  onBalanceUpdate: (newBalance: number) => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function BasketWorkspace({
  isActiveTab,
  isSignedIn,
  balance,
  basketHistory,
  onRecordBasketHistory,
  onBalanceUpdate,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
  onMatchActiveChange,
}: BasketWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'playing' | 'online_playing'>('lobby');
  const [matchMode, setMatchMode] = useState<'free' | 'bet'>('free');
  const [difficulty, setDifficulty] = useState<BasketDifficulty>('medium');

  // Auth user ID (kept local so TizeApp.tsx remains untouched)
  const [myUserId, setMyUserId] = useState<string | null>(null);

  // Bot Lejand bet state
  const [betError, setBetError] = useState('');
  const [isStartingBet, setIsStartingBet] = useState(false);
  const [activeBetMatchId, setActiveBetMatchId] = useState<string | null>(null);
  const [activeBetAmount, setActiveBetAmount] = useState<number>(0);
  const [isSettling, setIsSettling] = useState(false);
  const [settleInfo, setSettleInfo] = useState<BasketSettleInfo | null>(null);
  const [forfeitInfo, setForfeitInfo] = useState<BasketForfeitInfo | null>(null);

  // Isolated online multiplayer state
  const [publicChallenges, setPublicChallenges] = useState<BasketRoom[]>([]);
  const [activeOnlineRoom, setActiveOnlineRoom] = useState<BasketRoom | null>(null);
  const [remoteHistory, setRemoteHistory] = useState<BasketMatchHistoryItem[]>([]);
  const [privateModalMode, setPrivateModalMode] = useState<'free' | 'bet' | null>(null);
  const [publicModalOpen, setPublicModalOpen] = useState(false);
  const [onlineSettling, setOnlineSettling] = useState(false);
  const [onlineSettleError, setOnlineSettleError] = useState('');
  const [onlineForfeitReason, setOnlineForfeitReason] = useState<string | null>(null);

  // Refs for anti-double-click, listener freshness & instant idempotent forfeit
  const startingBetRef = useRef(false);
  const betSettledRef = useRef(false);
  const onlineSettledRef = useRef(false);
  const accessTokenRef = useRef<string | null>(null);
  const activeBetMatchIdRef = useRef<string | null>(activeBetMatchId);
  const activeBetAmountRef = useRef<number>(activeBetAmount);
  const activeOnlineRoomRef = useRef<BasketRoom | null>(activeOnlineRoom);
  const myUserIdRef = useRef<string | null>(myUserId);
  const liveScoreRef = useRef({ myScore: 0, botScore: 0, wentToSuddenDeath: false });
  const liveOnlineScoreRef = useRef({ hostScore: 0, guestScore: 0 });
  const onBalanceUpdateRef = useRef(onBalanceUpdate);
  const onRecordBasketHistoryRef = useRef(onRecordBasketHistory);

  useEffect(() => {
    activeBetMatchIdRef.current = activeBetMatchId;
    activeBetAmountRef.current = activeBetAmount;
    activeOnlineRoomRef.current = activeOnlineRoom;
    myUserIdRef.current = myUserId;
    onBalanceUpdateRef.current = onBalanceUpdate;
    onRecordBasketHistoryRef.current = onRecordBasketHistory;
  }, [activeBetMatchId, activeBetAmount, activeOnlineRoom, myUserId, onBalanceUpdate, onRecordBasketHistory]);

  // Load current session user ID & access token when signed in
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const syncSession = () => {
      void supabase?.auth.getSession().then(({ data }) => {
        if (!active) return;
        setMyUserId(data.session?.user?.id ?? null);
        accessTokenRef.current = data.session?.access_token ?? null;
      });
    };
    syncSession();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setMyUserId(session?.user?.id ?? null);
      accessTokenRef.current = session?.access_token ?? null;
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [isSignedIn]);

  // Notify parent when any match (local Bot, Bet Lejand, or Online PvP) is active
  useEffect(() => {
    onMatchActiveChange(isActiveTab && (view === 'playing' || view === 'online_playing'));
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  // Strictly isolated public challenge board & active room sync (ONLY while Basket tab is active & signed in)
  useEffect(() => {
    if (!isActiveTab || !isSignedIn || !supabase) return;
    let active = true;

    const refreshLobby = () => {
      void fetchPublicBasketChallenges().then((rows) => {
        if (active) setPublicChallenges(rows);
      });
      if (myUserId) {
        void fetchMyBasketMatchHistory(myUserId).then((items) => {
          if (active) setRemoteHistory(items);
        });
        void fetchMyActiveBasketRoom(myUserId).then((room) => {
          if (!active) return;
          if (room) {
            setActiveOnlineRoom((prev) => {
              if (prev && prev.id === room.id && prev.status === room.status) return prev;
              return room;
            });
          } else {
            setActiveOnlineRoom((prev) =>
              prev && (prev.status === 'finished' || prev.status === 'forfeited' || prev.status === 'draw')
                ? prev
                : null
            );
          }
        });
      }
    };

    refreshLobby();
    const unsub = subscribeToPublicBasketChallenges(refreshLobby);
    const poll = window.setInterval(refreshLobby, 6000);

    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [isActiveTab, isSignedIn, myUserId]);

  // Record finished online room into Basket history cleanly (deduped by room.id)
  const recordOnlineRoomResult = useCallback((room: BasketRoom) => {
    const uid = myUserIdRef.current;
    if (!uid) return;
    const item = basketRoomToHistoryItem(room, uid);
    if (!item) return;
    onRecordBasketHistoryRef.current(item);
    setRemoteHistory((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev];
    });
  }, []);

  // Watch active online room for opponent joining, finishing, or forfeiting
  const activeOnlineRoomId = activeOnlineRoom?.id ?? null;
  const activeOnlineRoomStatus = activeOnlineRoom?.status ?? null;
  useEffect(() => {
    if (!isActiveTab || !activeOnlineRoomId || !supabase) return;
    if (
      activeOnlineRoomStatus === 'finished' ||
      activeOnlineRoomStatus === 'forfeited' ||
      activeOnlineRoomStatus === 'draw' ||
      activeOnlineRoomStatus === 'cancelled'
    ) {
      return;
    }

    let active = true;
    const applyUpdate = (updated: BasketRoom) => {
      if (!active) return;
      setActiveOnlineRoom(updated);
      if (updated.status === 'playing') {
        setPrivateModalMode(null);
        setPublicModalOpen(false);
        setView('online_playing');
      } else if (
        updated.status === 'finished' ||
        updated.status === 'forfeited' ||
        updated.status === 'draw'
      ) {
        onlineSettledRef.current = true;
        recordOnlineRoomResult(updated);
        // Refresh balance via current profile query if available
        const uid = myUserIdRef.current;
        if (uid && supabase && !updated.is_free) {
          void supabase
            .from('profiles')
            .select('balance')
            .eq('id', uid)
            .maybeSingle()
            .then(({ data }) => {
              if (active && data && typeof data.balance === 'number') {
                onBalanceUpdateRef.current(Math.round(data.balance));
              }
            });
        }
      } else if (updated.status === 'cancelled') {
        setActiveOnlineRoom(null);
        if (view === 'online_playing') setView('lobby');
      }
    };

    const unsub = subscribeToBasketRoom(activeOnlineRoomId, applyUpdate);
    const poll = window.setInterval(() => {
      void fetchBasketRoomById(activeOnlineRoomId).then((room) => {
        if (room) applyUpdate(room);
      });
    }, 2500);

    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [activeOnlineRoomId, activeOnlineRoomStatus, isActiveTab, recordOnlineRoomResult, view]);

  // Execute instant forfeit ONLY for active Bot Lejand Bet matches
  const triggerImmediateForfeit = useCallback((reason: string, useKeepalive = false) => {
    const matchId = activeBetMatchIdRef.current;
    if (!matchId || betSettledRef.current) return;
    betSettledRef.current = true;

    const betAmt = activeBetAmountRef.current;
    const { myScore, botScore, wentToSuddenDeath } = liveScoreRef.current;

    if (useKeepalive) {
      forfeitBasketBotBetKeepalive(matchId, accessTokenRef.current);
    }

    void forfeitBasketBotBet(matchId).then((res) => {
      if (typeof res.newBalance === 'number') {
        onBalanceUpdateRef.current(res.newBalance);
      }
    });

    onRecordBasketHistoryRef.current({
      id: matchId,
      date: new Date().toISOString(),
      difficulty: 'legend',
      myScore,
      botScore,
      result: 'loss',
      wentToSuddenDeath,
      twoPointersMade: 0,
      threePointersMade: 0,
      isBetMatch: true,
      betAmount: betAmt,
      payout: 0,
      netChange: -betAmt,
      forfeited: true,
    });

    setForfeitInfo({ reason });
  }, []);

  // Execute instant forfeit for active online PvP Basket match
  const triggerImmediateOnlineForfeit = useCallback(
    (reason: string, useKeepalive = false) => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      onlineSettledRef.current = true;

      setOnlineForfeitReason(reason);
      if (useKeepalive) {
        forfeitBasketRoomKeepalive(room.id, accessTokenRef.current);
      }

      void forfeitBasketRoom(room.id).then((res) => {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
        if (res.room) {
          setActiveOnlineRoom(res.room);
          recordOnlineRoomResult(res.room);
        }
      });
    },
    [recordOnlineRoomResult]
  );

  // Automatic forfeit listeners for active Bot Lejand Bet matches
  const isLiveBetActive =
    isActiveTab &&
    view === 'playing' &&
    matchMode === 'bet' &&
    Boolean(activeBetMatchId) &&
    forfeitInfo === null &&
    settleInfo === null &&
    !isSettling;

  useEffect(() => {
    if (!isLiveBetActive) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerImmediateForfeit(
          'Ou te kite onglet oswa navigatè a pandan match Pari a t ap jwe. Match la pèdi otomatikman epi miz la pa retounen.',
          true
        );
      }
    };
    const onPageHide = () => {
      triggerImmediateForfeit(
        'Ou te fèmen oswa kite paj la pandan match Pari a t ap jwe. Match la pèdi otomatikman epi miz la pa retounen.',
        true
      );
    };
    const onBeforeUnload = () => {
      const matchId = activeBetMatchIdRef.current;
      if (!matchId || betSettledRef.current) return;
      forfeitBasketBotBetKeepalive(matchId, accessTokenRef.current);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isLiveBetActive, triggerImmediateForfeit]);

  // Automatic forfeit listeners for active Online PvP Basket matches
  const isLiveOnlineActive =
    isActiveTab &&
    view === 'online_playing' &&
    activeOnlineRoom?.status === 'playing' &&
    onlineForfeitReason === null &&
    !onlineSettling;

  useEffect(() => {
    if (!isLiveOnlineActive) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerImmediateOnlineForfeit(
          'Ou te kite onglet oswa navigatè a pandan match anliy lan. Match la pèdi otomatikman.',
          true
        );
      }
    };
    const onPageHide = () => {
      triggerImmediateOnlineForfeit(
        'Ou te fèmen oswa kite paj la pandan match anliy lan. Match la pèdi otomatikman.',
        true
      );
    };
    const onBeforeUnload = () => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      forfeitBasketRoomKeepalive(room.id, accessTokenRef.current);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isLiveOnlineActive, triggerImmediateOnlineForfeit]);

  const handleStartFreeMatch = useCallback(() => {
    setBetError('');
    setMatchMode('free');
    setDifficulty('medium');
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setSettleInfo(null);
    setForfeitInfo(null);
    betSettledRef.current = false;
    liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
    setView('playing');
  }, []);

  const handleStartBetMatch = useCallback(
    async (amount: number) => {
      if (startingBetRef.current) return;
      setBetError('');

      if (!isSignedIn) {
        onOpenAuth();
        return;
      }

      const safeAmount = Math.round(amount);
      if (safeAmount < BASKET_MIN_BET) {
        setBetError(`Miz minimòm lan se ${BASKET_MIN_BET} HTG.`);
        return;
      }
      if (safeAmount > balance) {
        setBetError('Balans ou ensifizan pou miz sa a.');
        return;
      }

      startingBetRef.current = true;
      setIsStartingBet(true);

      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          accessTokenRef.current = data.session?.access_token ?? null;
        }
        const res = await startBasketBotBet(safeAmount);
        if (!res.ok || !res.matchId) {
          setBetError(res.error || 'Pa kapab lanse pari a.');
          return;
        }

        if (typeof res.newBalance === 'number') {
          onBalanceUpdate(res.newBalance);
        }

        betSettledRef.current = false;
        setMatchMode('bet');
        setDifficulty('legend');
        setActiveBetMatchId(res.matchId);
        setActiveBetAmount(res.betAmount ?? safeAmount);
        setSettleInfo(null);
        setForfeitInfo(null);
        liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
        setView('playing');
      } finally {
        startingBetRef.current = false;
        setIsStartingBet(false);
      }
    },
    [balance, isSignedIn, onBalanceUpdate, onOpenAuth]
  );

  const handleForfeitExit = useCallback(() => {
    triggerImmediateForfeit(
      'Ou te klike kite match Pari a anvan li fini. Match la konte kòm pèdi epi miz la pa retounen.',
      false
    );
  }, [triggerImmediateForfeit]);

  const handleExitToLobby = useCallback(() => {
    setView('lobby');
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setSettleInfo(null);
    setForfeitInfo(null);
    setBetError('');
    betSettledRef.current = false;
  }, []);

  const handleExitOnlineToLobby = useCallback(() => {
    setView('lobby');
    setActiveOnlineRoom(null);
    setOnlineSettleError('');
    setOnlineForfeitReason(null);
    setOnlineSettling(false);
    onlineSettledRef.current = false;
  }, []);

  const handleScoreSnapshot = useCallback(
    (myScore: number, botScore: number, wentToSuddenDeath: boolean) => {
      liveScoreRef.current = { myScore, botScore, wentToSuddenDeath };
    },
    []
  );

  const handleOnlineScoreSnapshot = useCallback((hostScore: number, guestScore: number) => {
    liveOnlineScoreRef.current = { hostScore, guestScore };
  }, []);

  const handleMatchFinished = useCallback(
    (summary: BasketFinishedSummary) => {
      if (matchMode === 'bet' && activeBetMatchId) {
        if (betSettledRef.current) return;
        betSettledRef.current = true;

        const matchId = activeBetMatchId;
        const betAmt = activeBetAmount;
        const expectedPayout =
          summary.result === 'win'
            ? betAmt * 2
            : summary.result === 'draw'
            ? betAmt
            : 0;
        const netChange = expectedPayout - betAmt;

        setIsSettling(true);
        void settleBasketBotBet({
          matchId,
          result: summary.result,
          myScore: summary.myScore,
          botScore: summary.botScore,
          wentToSuddenDeath: summary.wentToSuddenDeath,
        })
          .then((res) => {
            if (!res.ok) {
              setSettleInfo({
                payout: 0,
                error: res.error || 'Erè lè n ap mete balans ou ajou.',
              });
              return;
            }
            if (typeof res.newBalance === 'number') {
              onBalanceUpdateRef.current(res.newBalance);
            }
            setSettleInfo({
              payout: typeof res.payout === 'number' ? res.payout : expectedPayout,
            });
          })
          .finally(() => {
            setIsSettling(false);
          });

        onRecordBasketHistoryRef.current({
          id: matchId,
          date: new Date().toISOString(),
          difficulty: 'legend',
          myScore: summary.myScore,
          botScore: summary.botScore,
          result: summary.result,
          wentToSuddenDeath: summary.wentToSuddenDeath,
          twoPointersMade: summary.twoPointersMade,
          threePointersMade: summary.threePointersMade,
          isBetMatch: true,
          betAmount: betAmt,
          payout: expectedPayout,
          netChange,
        });
        return;
      }

      onRecordBasketHistoryRef.current({
        id: createBasketHistoryId(),
        date: new Date().toISOString(),
        difficulty: summary.difficulty,
        myScore: summary.myScore,
        botScore: summary.botScore,
        result: summary.result,
        wentToSuddenDeath: summary.wentToSuddenDeath,
        twoPointersMade: summary.twoPointersMade,
        threePointersMade: summary.threePointersMade,
        isBetMatch: false,
      });
    },
    [activeBetAmount, activeBetMatchId, matchMode]
  );

  const handleFinishOnlineMatch = useCallback(
    (hostScore: number, guestScore: number) => {
      const room = activeOnlineRoomRef.current;
      if (!room || onlineSettledRef.current) return;
      onlineSettledRef.current = true;
      setOnlineSettling(true);
      setOnlineSettleError('');

      void finishBasketRoom({
        roomId: room.id,
        hostScore,
        guestScore,
      })
        .then((res) => {
          if (!res.ok) {
            setOnlineSettleError(res.error || 'Erè lè n ap mete balans ou ajou.');
            return;
          }
          if (typeof res.newBalance === 'number') {
            onBalanceUpdateRef.current(res.newBalance);
          }
          if (res.room) {
            setActiveOnlineRoom(res.room);
            recordOnlineRoomResult(res.room);
          }
        })
        .finally(() => {
          setOnlineSettling(false);
        });
    },
    [recordOnlineRoomResult]
  );

  const handleRoomCreated = useCallback(
    (room: BasketRoom, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setActiveOnlineRoom(room);
      if (room.is_public) {
        setPublicChallenges((prev) =>
          prev.some((r) => r.id === room.id) ? prev : [room, ...prev]
        );
      }
    },
    [onBalanceUpdate]
  );

  const handleRoomJoined = useCallback(
    (room: BasketRoom, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setActiveOnlineRoom(room);
      setPrivateModalMode(null);
      setPublicModalOpen(false);
      setView('online_playing');
    },
    [onBalanceUpdate]
  );

  const handleRoomCancelled = useCallback(
    (roomId: string, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      setPublicChallenges((prev) => prev.filter((r) => r.id !== roomId));
      setActiveOnlineRoom((prev) => (prev?.id === roomId ? null : prev));
    },
    [onBalanceUpdate]
  );

  const handleResumeActiveRoom = useCallback(() => {
    if (!activeOnlineRoom) return;
    if (activeOnlineRoom.status === 'playing') {
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setView('online_playing');
      return;
    }
    if (activeOnlineRoom.is_public) {
      setPublicModalOpen(true);
    } else {
      setPrivateModalMode(activeOnlineRoom.is_free ? 'free' : 'bet');
    }
  }, [activeOnlineRoom]);

  // Merge local Bot history + remote online PvP history for the Basket stats strip
  const mergedHistory = useMemo(() => {
    const map = new Map<string, BasketMatchHistoryItem>();
    for (const item of basketHistory) map.set(item.id, item);
    for (const item of remoteHistory) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [basketHistory, remoteHistory]);

  if (view === 'online_playing' && activeOnlineRoom && myUserId) {
    return (
      <BasketOnlineCanvas
        room={activeOnlineRoom}
        myUserId={myUserId}
        isActiveTab={isActiveTab}
        isSettling={onlineSettling}
        settleError={onlineSettleError}
        forfeitReason={onlineForfeitReason}
        onForfeitExit={() =>
          triggerImmediateOnlineForfeit(
            'Ou te klike kite match Basket anliy lan anvan li fini. Match la konte kòm pèdi.',
            false
          )
        }
        onExitToLobby={handleExitOnlineToLobby}
        onFinishMatch={handleFinishOnlineMatch}
        onScoreSnapshot={handleOnlineScoreSnapshot}
      />
    );
  }

  if (view === 'playing') {
    return (
      <BasketGameCanvas
        difficulty={difficulty}
        isActiveTab={isActiveTab}
        isBetMatch={matchMode === 'bet'}
        betAmount={activeBetAmount}
        isSettling={isSettling}
        settleInfo={settleInfo}
        forfeitInfo={forfeitInfo}
        onExitToLobby={handleExitToLobby}
        onForfeitExit={handleForfeitExit}
        onMatchFinished={handleMatchFinished}
        onScoreSnapshot={handleScoreSnapshot}
      />
    );
  }

  return (
    <>
      <BasketLobby
        balance={balance}
        isSignedIn={isSignedIn}
        isStartingBet={isStartingBet}
        betError={betError}
        basketHistory={mergedHistory}
        publicChallengesCount={publicChallenges.length}
        activeOnlineRoom={activeOnlineRoom}
        onStartFreeMatch={handleStartFreeMatch}
        onStartBetMatch={(amount) => {
          void handleStartBetMatch(amount);
        }}
        onOpenPrivateFree={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPrivateModalMode('free');
        }}
        onOpenPrivateBet={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPrivateModalMode('bet');
        }}
        onOpenPublicChallenges={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPublicModalOpen(true);
        }}
        onResumeActiveRoom={handleResumeActiveRoom}
        onOpenAuth={onOpenAuth}
        onOpenWallet={onOpenWallet}
        onOpenHistory={onOpenHistory}
        onOpenRules={onOpenRules}
      />

      {privateModalMode && (
        <BasketPrivateRoomModal
          isFree={privateModalMode === 'free'}
          isSignedIn={isSignedIn}
          balance={balance}
          waitingRoom={
            activeOnlineRoom &&
            activeOnlineRoom.status === 'waiting' &&
            !activeOnlineRoom.is_public
              ? activeOnlineRoom
              : null
          }
          onClose={() => setPrivateModalMode(null)}
          onOpenAuth={onOpenAuth}
          onOpenWallet={onOpenWallet}
          onRoomCreated={handleRoomCreated}
          onRoomJoined={handleRoomJoined}
          onRoomCancelled={handleRoomCancelled}
        />
      )}

      {publicModalOpen && (
        <BasketPublicChallengeModal
          isSignedIn={isSignedIn}
          myUserId={myUserId}
          balance={balance}
          challenges={publicChallenges}
          onClose={() => setPublicModalOpen(false)}
          onOpenAuth={onOpenAuth}
          onOpenWallet={onOpenWallet}
          onChallengeCreated={handleRoomCreated}
          onChallengeJoined={handleRoomJoined}
          onChallengeCancelled={handleRoomCancelled}
        />
      )}
    </>
  );
}
