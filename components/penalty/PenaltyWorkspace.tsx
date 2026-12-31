'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PENALTY_MIN_BET,
  PenaltyDifficulty,
  PenaltyMatchHistoryItem,
} from '@/lib/penalty';
import {
  forfeitPenaltyBotBet,
  forfeitPenaltyBotBetKeepalive,
  settlePenaltyBotBet,
  startPenaltyBotBet,
} from '@/lib/penalty-service';
import { supabase } from '@/lib/supabase';
import { formatHTG } from '@/lib/types';
import PenaltyGameCanvas, {
  PenaltyMatchFinishPayload,
} from './PenaltyGameCanvas';
import PenaltyLobby from './PenaltyLobby';

interface PenaltyWorkspaceProps {
  isActiveTab: boolean;
  isSignedIn: boolean;
  balance: number;
  penaltyHistory: PenaltyMatchHistoryItem[];
  onRecordPenaltyHistory: (item: PenaltyMatchHistoryItem) => void;
  onBalanceUpdate: (nextBalance: number) => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function PenaltyWorkspace({
  isActiveTab,
  isSignedIn,
  balance,
  penaltyHistory,
  onRecordPenaltyHistory,
  onBalanceUpdate,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
  onMatchActiveChange,
}: PenaltyWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [matchKey, setMatchKey] = useState(1);
  const [difficulty, setDifficulty] = useState<PenaltyDifficulty>('medium');
  const [isBetMatch, setIsBetMatch] = useState(false);
  const [activeBetMatchId, setActiveBetMatchId] = useState<string | null>(null);
  const [activeBetAmount, setActiveBetAmount] = useState(0);
  const [isStartingBet, setIsStartingBet] = useState(false);
  const [betError, setBetError] = useState('');
  const [isSettlingBet, setIsSettlingBet] = useState(false);
  const [betSettleMessage, setBetSettleMessage] = useState('');

  // Guard refs against double-debit, double-settle, and stale closures
  const startingBetRef = useRef(false);
  const settledMatchIdsRef = useRef<Set<string>>(new Set());
  const accessTokenRef = useRef<string | null>(null);
  const activeBetMatchIdRef = useRef<string | null>(null);
  const activeBetAmountRef = useRef(0);
  const isBetMatchRef = useRef(false);
  const viewRef = useRef<'lobby' | 'playing'>('lobby');
  const prevIsActiveTabRef = useRef(isActiveTab);
  const liveScoreRef = useRef({
    myScore: 0,
    botScore: 0,
    wentToSuddenDeath: false,
  });
  const onBalanceUpdateRef = useRef(onBalanceUpdate);
  const onRecordPenaltyHistoryRef = useRef(onRecordPenaltyHistory);

  useEffect(() => {
    activeBetMatchIdRef.current = activeBetMatchId;
    activeBetAmountRef.current = activeBetAmount;
    isBetMatchRef.current = isBetMatch;
    viewRef.current = view;
    onBalanceUpdateRef.current = onBalanceUpdate;
    onRecordPenaltyHistoryRef.current = onRecordPenaltyHistory;
  }, [
    activeBetMatchId,
    activeBetAmount,
    isBetMatch,
    view,
    onBalanceUpdate,
    onRecordPenaltyHistory,
  ]);

  // Track Supabase access token for keepalive forfeit on unload/tab-hide
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      accessTokenRef.current = data.session?.access_token ?? null;
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      accessTokenRef.current = session?.access_token ?? null;
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [isSignedIn]);

  // Lock layout & hide outer tab bar while Penalty match is active
  useEffect(() => {
    onMatchActiveChange(isActiveTab && view === 'playing');
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  const executeForfeit = useCallback((useKeepalive: boolean) => {
    const matchId = activeBetMatchIdRef.current;
    const betAmt = activeBetAmountRef.current;
    if (!matchId || settledMatchIdsRef.current.has(matchId)) return;

    settledMatchIdsRef.current.add(matchId);
    activeBetMatchIdRef.current = null;
    setActiveBetMatchId(null);

    const score = liveScoreRef.current;
    onRecordPenaltyHistoryRef.current({
      id: `pen-forfeit-${matchId}`,
      date: new Date().toISOString(),
      mode: 'bet_bot',
      difficulty: 'legend',
      myScore: score.myScore,
      botScore: score.botScore,
      result: 'loss',
      wentToSuddenDeath: score.wentToSuddenDeath,
      betAmount: betAmt,
      netChange: -betAmt,
      forfeited: true,
    });

    if (useKeepalive) {
      forfeitPenaltyBotBetKeepalive(matchId, accessTokenRef.current);
    } else {
      void forfeitPenaltyBotBet(matchId).then((res) => {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
      });
    }

    setIsBetMatch(false);
    setActiveBetAmount(0);
    setBetError(
      `Match Pari a abandone e konte kòm pèdi (-${formatHTG(betAmt)}).`
    );
    setView('lobby');
  }, []);

  // Auto-forfeit if user switches to another game tab during an active Bet match
  useEffect(() => {
    const wasActive = prevIsActiveTabRef.current;
    prevIsActiveTabRef.current = isActiveTab;
    if (
      wasActive &&
      !isActiveTab &&
      viewRef.current === 'playing' &&
      isBetMatchRef.current &&
      activeBetMatchIdRef.current
    ) {
      executeForfeit(false);
    }
  }, [isActiveTab, executeForfeit]);

  // Auto-forfeit on visibilitychange (hidden), pagehide, and beforeunload during active Bet match
  useEffect(() => {
    if (view !== 'playing' || !isBetMatch || !activeBetMatchId) return;

    const handleVisibilityChange = () => {
      if (document.hidden && activeBetMatchIdRef.current) {
        executeForfeit(true);
      }
    };
    const handlePageHide = () => {
      if (activeBetMatchIdRef.current) {
        executeForfeit(true);
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeBetMatchIdRef.current) {
        executeForfeit(true);
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [view, isBetMatch, activeBetMatchId, executeForfeit]);

  const handleStartFreeMatch = useCallback(() => {
    setBetError('');
    setBetSettleMessage('');
    setIsSettlingBet(false);
    setDifficulty('medium');
    setIsBetMatch(false);
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
    setMatchKey((k) => k + 1);
    setView('playing');
  }, []);

  const handleStartBetMatch = useCallback(
    async (requestedAmount: number) => {
      if (startingBetRef.current) return;
      if (!isSignedIn) {
        onOpenAuth();
        return;
      }

      const amount = Math.round(requestedAmount);
      if (amount < PENALTY_MIN_BET) {
        setBetError(`Miz minimòm lan se ${formatHTG(PENALTY_MIN_BET)}.`);
        return;
      }
      if (amount > balance) {
        setBetError(`Balans ensifizan (${formatHTG(balance)}).`);
        return;
      }

      startingBetRef.current = true;
      setIsStartingBet(true);
      setBetError('');
      setBetSettleMessage('');
      setIsSettlingBet(false);

      const res = await startPenaltyBotBet(amount);
      startingBetRef.current = false;
      setIsStartingBet(false);

      if (!res.ok || !res.matchId) {
        setBetError(res.error || 'Pa kapab lanse pari Pènalte la.');
        return;
      }

      if (typeof res.newBalance === 'number') {
        onBalanceUpdate(res.newBalance);
      }

      settledMatchIdsRef.current.delete(res.matchId);
      setDifficulty('legend');
      setIsBetMatch(true);
      setActiveBetMatchId(res.matchId);
      setActiveBetAmount(res.betAmount ?? amount);
      liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
      setMatchKey((k) => k + 1);
      setView('playing');
    },
    [balance, isSignedIn, onBalanceUpdate, onOpenAuth]
  );

  const handleMatchFinish = useCallback((payload: PenaltyMatchFinishPayload) => {
    const matchId = activeBetMatchIdRef.current;
    const betAmt = activeBetAmountRef.current;

    if (!isBetMatchRef.current || !matchId) {
      onRecordPenaltyHistoryRef.current({
        id: `pen-free-${Date.now()}`,
        date: new Date().toISOString(),
        mode: 'free_bot',
        difficulty: payload.difficulty,
        myScore: payload.myScore,
        botScore: payload.botScore,
        result: payload.result,
        wentToSuddenDeath: payload.wentToSuddenDeath,
        betAmount: 0,
        netChange: 0,
      });
      return;
    }

    if (settledMatchIdsRef.current.has(matchId)) return;
    settledMatchIdsRef.current.add(matchId);
    activeBetMatchIdRef.current = null;
    setActiveBetMatchId(null);

    const netChange =
      payload.result === 'win'
        ? betAmt
        : payload.result === 'draw'
        ? 0
        : -betAmt;

    onRecordPenaltyHistoryRef.current({
      id: `pen-bet-${matchId}`,
      date: new Date().toISOString(),
      mode: 'bet_bot',
      difficulty: 'legend',
      myScore: payload.myScore,
      botScore: payload.botScore,
      result: payload.result,
      wentToSuddenDeath: payload.wentToSuddenDeath,
      betAmount: betAmt,
      netChange,
    });

    setIsSettlingBet(true);
    void settlePenaltyBotBet({
      matchId,
      result: payload.result,
      myScore: payload.myScore,
      botScore: payload.botScore,
      wentToSuddenDeath: payload.wentToSuddenDeath,
    }).then((res) => {
      setIsSettlingBet(false);
      if (res.ok) {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
        if (payload.result === 'win') {
          setBetSettleMessage(`Peman 2× (${formatHTG(betAmt * 2)}) kredite.`);
        } else if (payload.result === 'draw') {
          setBetSettleMessage(`Miz ${formatHTG(betAmt)} ranbouse.`);
        } else {
          setBetSettleMessage('Bot Lejand ranpòte pari sa a.');
        }
      } else {
        setBetSettleMessage(res.error || 'Erè pandan reglman pari a.');
      }
    });
  }, []);

  const handleExitMatch = useCallback(() => {
    if (isBetMatchRef.current && activeBetMatchIdRef.current) {
      executeForfeit(false);
      return;
    }
    setIsBetMatch(false);
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setBetSettleMessage('');
    setView('lobby');
  }, [executeForfeit]);

  if (view === 'playing') {
    return (
      <PenaltyGameCanvas
        key={matchKey}
        difficulty={difficulty}
        isBetMatch={isBetMatch}
        betAmount={activeBetAmount}
        isSettlingBet={isSettlingBet}
        betSettleMessage={betSettleMessage}
        onLiveScoreChange={(score) => {
          liveScoreRef.current = score;
        }}
        onMatchFinish={handleMatchFinish}
        onExit={handleExitMatch}
        onRestartFree={isBetMatch ? undefined : handleStartFreeMatch}
      />
    );
  }

  return (
    <PenaltyLobby
      balance={balance}
      isSignedIn={isSignedIn}
      isStartingBet={isStartingBet}
      betError={betError}
      penaltyHistory={penaltyHistory}
      onStartFreeMatch={handleStartFreeMatch}
      onStartBetMatch={handleStartBetMatch}
      onOpenAuth={onOpenAuth}
      onOpenWallet={onOpenWallet}
      onOpenHistory={onOpenHistory}
      onOpenRules={onOpenRules}
    />
  );
}
