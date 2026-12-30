'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BASKET_MIN_BET,
  BasketDifficulty,
  BasketMatchHistoryItem,
  createBasketHistoryId,
} from '@/lib/basket';
import {
  forfeitBasketBotBet,
  forfeitBasketBotBetKeepalive,
  settleBasketBotBet,
  startBasketBotBet,
} from '@/lib/basket-service';
import { supabase } from '@/lib/supabase';
import BasketGameCanvas, {
  BasketFinishedSummary,
  BasketForfeitInfo,
  BasketSettleInfo,
} from './BasketGameCanvas';
import BasketLobby from './BasketLobby';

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
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [matchMode, setMatchMode] = useState<'free' | 'bet'>('free');
  const [difficulty, setDifficulty] = useState<BasketDifficulty>('medium');

  // Betting state
  const [betError, setBetError] = useState('');
  const [isStartingBet, setIsStartingBet] = useState(false);
  const [activeBetMatchId, setActiveBetMatchId] = useState<string | null>(null);
  const [activeBetAmount, setActiveBetAmount] = useState<number>(0);
  const [isSettling, setIsSettling] = useState(false);
  const [settleInfo, setSettleInfo] = useState<BasketSettleInfo | null>(null);
  const [forfeitInfo, setForfeitInfo] = useState<BasketForfeitInfo | null>(null);

  // Refs for anti-double-click, listener freshness & instant idempotent forfeit
  const startingBetRef = useRef(false);
  const betSettledRef = useRef(false);
  const accessTokenRef = useRef<string | null>(null);
  const activeBetMatchIdRef = useRef<string | null>(activeBetMatchId);
  const activeBetAmountRef = useRef<number>(activeBetAmount);
  const liveScoreRef = useRef({ myScore: 0, botScore: 0, wentToSuddenDeath: false });
  const onBalanceUpdateRef = useRef(onBalanceUpdate);
  const onRecordBasketHistoryRef = useRef(onRecordBasketHistory);

  useEffect(() => {
    activeBetMatchIdRef.current = activeBetMatchId;
    activeBetAmountRef.current = activeBetAmount;
    onBalanceUpdateRef.current = onBalanceUpdate;
    onRecordBasketHistoryRef.current = onRecordBasketHistory;
  }, [activeBetMatchId, activeBetAmount, onBalanceUpdate, onRecordBasketHistory]);

  useEffect(() => {
    onMatchActiveChange(isActiveTab && view === 'playing');
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  // Execute instant forfeit ONLY for active Bet ("Lejand") matches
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

  // Attach automatic forfeit listeners ONLY during active BET matches.
  // Never attached in Free Bot mode, and strictly cleaned up on exit/end/tab switch!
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

  const handleStartFreeMatch = useCallback(() => {
    setBetError('');
    setMatchMode('free');
    setDifficulty('medium'); // Always launch Free Bot directly on medium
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
      if (startingBetRef.current) return; // strict synchronous double-click guard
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

  const handleScoreSnapshot = useCallback(
    (myScore: number, botScore: number, wentToSuddenDeath: boolean) => {
      liveScoreRef.current = { myScore, botScore, wentToSuddenDeath };
    },
    []
  );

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

      // Free Bot match (local history only, zero HTG balance impact)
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
    <BasketLobby
      balance={balance}
      isSignedIn={isSignedIn}
      isStartingBet={isStartingBet}
      betError={betError}
      basketHistory={basketHistory}
      onStartFreeMatch={handleStartFreeMatch}
      onStartBetMatch={(amount) => {
        void handleStartBetMatch(amount);
      }}
      onOpenAuth={onOpenAuth}
      onOpenWallet={onOpenWallet}
      onOpenHistory={onOpenHistory}
      onOpenRules={onOpenRules}
    />
  );
}
