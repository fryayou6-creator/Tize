'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  loadHistory,
  loadPreferences,
  loadWalletRequests,
  saveBalance,
  saveHistory,
  savePreferences,
  saveWalletRequests,
} from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { useTurnTimer } from '@/hooks/useTurnTimer';

  appendSupabaseMove,
  createSupabaseRoom,
  fetchMySupabaseTransactions,
  fetchProfileById,
  finishSupabaseMatch,
  joinSupabaseRoom,
  loadOrCreateProfile,
  signOutAccount,
  submitSupabaseTransaction,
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
  ScreenView,
  SupabaseRoom,
  SupabaseTransaction,
  UserProfile,
  WalletProvider,
  WalletRequest,
} from '@/lib/types';
import AdminModal from './AdminModal';
import AuthModal from './AuthModal';
import BetSetupModal from './BetSetupModal';
import GomokuCanvas from './GomokuCanvas';
import Header from './Header';
import HistoryModal from './HistoryModal';
import MainMenu from './MainMenu';
import OnlineRoomModal from './OnlineRoomModal';
import ResultModal from './ResultModal';
import RulesModal from './RulesModal';
import WalletModal from './WalletModal';

type ActiveConfirm = {
  action: 'restart' | 'menu';
} | null;

export default function TizeApp() {
  // Persisted local state (Free / Bot demo mode)
  const [hydrated, setHydrated] = useState(false);
  const [localBalance, setLocalBalance] = useState<number>(INITIAL_BALANCE);
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [localRequests, setLocalRequests] = useState<WalletRequest[]>([]);
  const [prefs, setPrefs] = useState<AppPreferences>({
    notebookTheme: 'paper',
    soundEnabled: true,
  });

  // Supabase Auth & Profile state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [remoteTransactions, setRemoteTransactions] = useState<SupabaseTransaction[]>([]);

  // Navigation & modals
  const [screen, setScreen] = useState<ScreenView>('menu');
  const [showRules, setShowRules] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<
    'deposit' | 'withdraw' | 'requests' | null
  >(null);
  const [showBetBotModal, setShowBetBotModal] = useState(false);
  const [showOnlineModal, setShowOnlineModal] = useState(false);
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

  const botTimerRef = useRef<number | null>(null);
  const boardRef = useRef<Int8Array>(board);
  const outcomeRef = useRef<MatchOutcome | null>(outcome);
  const movesRef = useRef<MoveRecord[]>(moves);
  const localBalanceRef = useRef<number>(localBalance);
  const profileRef = useRef<UserProfile | null>(profile);
  const prefsRef = useRef<AppPreferences>(prefs);
  const activeRoomRef = useRef<SupabaseRoom | null>(activeRoom);
  const finishCalledForRoomRef = useRef<string | null>(null);
  const betBotSettledRef = useRef<boolean>(false);

  // Authoritative balance: Supabase profile balance when signed in, localStorage demo otherwise
  const displayBalance = profile ? profile.balance : localBalance;

  useEffect(() => {
    boardRef.current = board;
    outcomeRef.current = outcome;
    movesRef.current = moves;
    localBalanceRef.current = localBalance;
    profileRef.current = profile;
    prefsRef.current = prefs;
    activeRoomRef.current = activeRoom;
  }, [board, outcome, moves, localBalance, profile, prefs, activeRoom]);

  const showErrorToast = useCallback((msg: string) => {
    setToastError(msg);
    window.setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 5000);
  }, []);

  const refreshProfileAndTransactions = useCallback(async (userId: string, email?: string) => {
    const fresh = await fetchProfileById(userId, email);
    if (fresh) {
      setProfile(fresh);
    }
    const txs = await fetchMySupabaseTransactions(userId);
    setRemoteTransactions(txs);
  }, []);

  // Hydrate persisted local state from localStorage after mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setLocalBalance(loadBalance());
      setHistory(loadHistory());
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
      const { data } = await supabase!.auth.getSession();
      const user = data.session?.user;
      if (!active || !user) return;
      const fallbackName =
        (user.user_metadata?.username as string | undefined) ||
        user.email?.split('@')[0] ||
        'Jwè Tizè';
      const loaded = await loadOrCreateProfile(user.id, user.email, fallbackName);
      if (active && loaded) {
        setProfile(loaded);
        const txs = await fetchMySupabaseTransactions(loaded.id);
        if (active) setRemoteTransactions(txs);
      }
    };

    void syncSession();

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (!user) {
        setProfile(null);
        setRemoteTransactions([]);
        return;
      }
      const fallbackName =
        (user.user_metadata?.username as string | undefined) ||
        user.email?.split('@')[0] ||
        'Jwè Tizè';
      void loadOrCreateProfile(user.id, user.email, fallbackName).then(async (loaded) => {
        if (!active || !loaded) return;
        setProfile(loaded);
        const txs = await fetchMySupabaseTransactions(loaded.id);
        if (active) setRemoteTransactions(txs);
      });
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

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
    saveWalletRequests(localRequests);
  }, [localRequests, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    savePreferences(prefs);
  }, [prefs, hydrated]);

  const clearBotTimer = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearBotTimer();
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
      triggerServerFinish?: boolean
    ) => {
      const isOnline = matchMode === 'bet_online';
      const isBetting = matchMode === 'bet_bot' || isOnline;
      const breakdown = computeBetBreakdown(matchStake, isOnline);

      let playerWon: boolean | undefined;
      let netChange = 0;
      let payout = 0;

      const currProfile = profileRef.current;
      const isOnlineBetBot = matchMode === 'bet_bot' && Boolean(supabase && currProfile);

      if (winner === 'draw') {
        playerWon = undefined;
        if (matchMode === 'bet_bot') {
          payout = breakdown.stake;
          netChange = 0;
          if (!isOnlineBetBot) {
            setLocalBalance((prev) => prev + breakdown.stake);
          }
        } else if (isOnline) {
          payout = breakdown.stake;
          netChange = 0;
        }
      } else if (matchMode === 'free_local') {
        playerWon = undefined;
      } else {
        playerWon = winner === matchPlayerColor;
        if (matchMode === 'bet_bot') {
          if (playerWon) {
            payout = breakdown.winnerPayout;
            netChange = payout - breakdown.stake;
            if (!isOnlineBetBot) {
              setLocalBalance((prev) => prev + payout);
            }
          } else {
            payout = 0;
            netChange = -breakdown.stake;
          }
        } else if (isOnline) {
          if (playerWon) {
            payout = breakdown.winnerPayout;
            netChange = payout - breakdown.stake;
          } else {
            payout = 0;
            netChange = -breakdown.stake;
          }
        }
      }

      // Bot Betting (Supabase signed in): settle win/loss via RPC instead of local deduction/credit
      if (
        isOnlineBetBot &&
        supabase &&
        currProfile &&
        winner !== 'draw' &&
        !betBotSettledRef.current
      ) {
        betBotSettledRef.current = true;
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          'settle_bet_bot_match',
          {
            p_stake: breakdown.stake,
            p_won: Boolean(playerWon),
          }
        );

        if (rpcError) {
          betBotSettledRef.current = false;
          showErrorToast(
            rpcError.message || 'Nou pa rive regle rezilta pari kont bot la sou sèvè a.'
          );
        } else {
          const returnedBalance =
            typeof rpcData === 'number' && Number.isFinite(rpcData)
              ? rpcData
              : rpcData &&
                typeof rpcData === 'object' &&
                'balance' in rpcData &&
                typeof (rpcData as { balance?: unknown }).balance === 'number'
              ? (rpcData as { balance: number }).balance
              : null;

          if (returnedBalance !== null) {
            setProfile((prev) =>
              prev ? { ...prev, balance: returnedBalance } : prev
            );
          }

          await refreshProfileAndTransactions(currProfile.id, currProfile.email);
        }
      }

      // Online Betting: call server RPC finish_match instead of modifying balance on client
      if (
        isOnline &&
        triggerServerFinish &&
        roomSnapshot &&
        finishCalledForRoomRef.current !== roomSnapshot.id
      ) {
        finishCalledForRoomRef.current = roomSnapshot.id;
        const winnerId =
          winner === 'draw'
            ? null
            : winner === 1
            ? roomSnapshot.host_id
            : roomSnapshot.guest_id;
        const rpcRes = await finishSupabaseMatch(roomSnapshot.id, winnerId);
        if (!rpcRes.ok) {
          showErrorToast(
            rpcRes.error || 'Nou pa rive finalize rezilta pari a sou sèvè a.'
          );
        }
        const currProfile = profileRef.current;
        if (currProfile) {
          await refreshProfileAndTransactions(currProfile.id, currProfile.email);
        }
      }

      const nextOutcome: MatchOutcome = {
        winner,
        winLine,
        playerWon,
        stake: isBetting ? breakdown.stake : 0,
        pot: isBetting ? breakdown.pot : 0,
        fee: isBetting ? breakdown.fee : 0,
        netChange,
        payout,
      };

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
          matchMode === 'free_bot' || matchMode === 'bet_bot'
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
    playClickSound(prefsRef.current.soundEnabled);
    setMode('free_local');
    setStake(0);
    setPlayerColor(1);
    setActiveRoom(null);
    resetBoardState();
    setScreen('playing');
  }, [resetBoardState]);

  const startBotFree = useCallback(
    (diff: BotDifficulty) => {
      playClickSound(prefsRef.current.soundEnabled);
      setMode('free_bot');
      setDifficulty(diff);
      setStake(0);
      setPlayerColor(1);
      setActiveRoom(null);
      resetBoardState();
      setScreen('playing');
    },
    [resetBoardState]
  );

  const startBetBot = useCallback(
    (betAmount: number) => {
      const currProfile = profileRef.current;
      const useSupabaseBetBot = Boolean(supabase && currProfile);
      const availableBalance = useSupabaseBetBot
        ? currProfile!.balance
        : localBalanceRef.current;

      if (betAmount < 250 || betAmount > availableBalance) return;
      playClickSound(prefsRef.current.soundEnabled);
      betBotSettledRef.current = false;

      // Only deduct locally in offline demo mode; Supabase mode settles atomically via RPC
      if (!useSupabaseBetBot) {
        setLocalBalance((prev) => prev - betAmount);
      }

      setMode('bet_bot');
      setDifficulty('unbeatable');
      setStake(betAmount);
      setPlayerColor(1);
      setActiveRoom(null);
      setShowBetBotModal(false);
      resetBoardState();
      setScreen('playing');
    },
    [resetBoardState]
  );

  const enterOnlineMatch = useCallback(
    (room: SupabaseRoom, myColor: Player) => {
      finishCalledForRoomRef.current = null;
      setMode('bet_online');
      setDifficulty('hard');
      setStake(room.stake);
      setPlayerColor(myColor);
      setActiveRoom(room);
      setShowOnlineModal(false);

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
  async (_loserPlayer: Player, winnerPlayer: Player) => {
    if (!activeRoom?.id || finishCalledForRoomRef.current) return;
    finishCalledForRoomRef.current = activeRoom.id;
    await finishSupabaseMatch({
      roomId: activeRoom.id,
      winner: winnerPlayer,
    });
  },
  [activeRoom?.id]
);

const { secondsLeft, isDanger } = useTurnTimer({
  turnStartedAt: activeRoom?.turn_started_at ?? null,
  durationSeconds: 45,
  currentTurnUserId: activeRoom?.current_turn ?? null,
  myUserId: playerColor != null ? String(playerColor) : null,
  opponentUserId: null,
  isGameOver: mode !== 'bet_online' || activeRoom?.status === 'finished',
  onTimeoutForfeit: handleTimeoutForfeit,
});


  const handleCreateOnlineRoom = useCallback(
    async (betAmount: number): Promise<{ error?: string }> => {
      const currProfile = profileRef.current;
      if (!currProfile) {
        return { error: 'Ou dwe konekte anvan ou kreye yon chanm.' };
      }

      setOnlineBusy(true);
      const res = await createSupabaseRoom(currProfile, betAmount);
      setOnlineBusy(false);

      if (res.error || !res.room) {
        return { error: res.error || 'Nou pa rive kreye chanm nan.' };
      }

      playClickSound(prefsRef.current.soundEnabled);
      setActiveRoom(res.room);
      return {};
    },
    []
  );

  const handleJoinOnlineRoom = useCallback(
    async (code: string): Promise<{ error?: string }> => {
      const currProfile = profileRef.current;
      if (!currProfile) {
        return { error: 'Ou dwe konekte anvan ou antre nan yon chanm.' };
      }

      setOnlineBusy(true);
      const res = await joinSupabaseRoom(code, currProfile);
      setOnlineBusy(false);

      if (res.error || !res.room) {
        return { error: res.error || 'Nou pa ka antre nan chanm sa a.' };
      }

      playClickSound(prefsRef.current.soundEnabled);
      const myColor: Player = res.room.host_id === currProfile.id ? 1 : 2;
      setActiveRoom(res.room);

      if (res.room.status === 'playing' || res.room.guest_id) {
        enterOnlineMatch(res.room, myColor);
      }

      return {};
    },
    [enterOnlineMatch]
  );

  const handleCancelWaitingRoom = useCallback(() => {
    setActiveRoom(null);
    setShowOnlineModal(false);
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

      if (pushToSupabase && mode === 'bet_online' && roomSnap) {
        const remoteMoves: OnlineRoomMove[] = nextMoves.map((m) => ({
          row: m.row,
          col: m.col,
          player: m.player,
          moveNumber: m.moveNumber,
          timestamp: Date.now(),
        }));
        void appendSupabaseMove(roomSnap.id, remoteMoves, nextTurn).then((res) => {
          if (!res.ok) {
            showErrorToast(
              res.error || 'Nou pa rive voye kou sa a sou sèvè Supabase la.'
            );
          }
        });
      }

      const winResult = checkWinAtMove(nextBoard, row, col, movingPlayer);
      if (winResult) {
        void recordMatchAndSettle(
          winResult.winner,
          winResult.line,
          mode,
          difficulty,
          stake,
          playerColor,
          moveNumber,
          roomSnap,
          pushToSupabase && mode === 'bet_online'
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
          pushToSupabase && mode === 'bet_online'
        );
        return true;
      }

      setCurrentPlayer(nextTurn);
      return true;
    },
    [mode, difficulty, stake, playerColor, recordMatchAndSettle, showErrorToast]
  );

  // Real-time Supabase channel subscription on rooms table filtered by code
  const activeRoomCode = activeRoom?.code ?? null;
  useEffect(() => {
    if (!activeRoomCode) return;

    const unsubscribe = subscribeToSupabaseRoom(activeRoomCode, (updated) => {
      setActiveRoom(updated);
      const currProfile = profileRef.current;
      if (!currProfile) return;

      const myColor: Player = updated.host_id === currProfile.id ? 1 : 2;

      // Transition from waiting lobby to active match immediately when guest joins
      if (
        updated.status === 'playing' &&
        updated.guest_id &&
        showOnlineModal
      ) {
        enterOnlineMatch(updated, myColor);
        return;
      }

      // Sync incoming opponent moves live
      if (screen === 'playing' && mode === 'bet_online') {
        if (updated.moves.length > movesRef.current.length) {
          const latest = updated.moves[updated.moves.length - 1];
          if (latest && latest.player !== myColor) {
            applyMove(latest.row, latest.col, latest.player, false);
          }
        }

        // If the remote room was marked finished by server/opponent, refresh profile balance
        if (updated.status === 'finished' && !outcomeRef.current) {
          const remoteWinner: Player | 'draw' =
            updated.winner_id === null
              ? 'draw'
              : updated.winner_id === updated.host_id
              ? 1
              : 2;
          void refreshProfileAndTransactions(currProfile.id, currProfile.email);
          void recordMatchAndSettle(
            remoteWinner,
            [],
            'bet_online',
            'hard',
            updated.stake,
            myColor,
            updated.moves.length,
            updated,
            false
          );
        } else if (updated.status === 'finished') {
          void refreshProfileAndTransactions(currProfile.id, currProfile.email);
        }
      }
    });

    return unsubscribe;
  }, [
    activeRoomCode,
    showOnlineModal,
    screen,
    mode,
    enterOnlineMatch,
    applyMove,
    refreshProfileAndTransactions,
    recordMatchAndSettle,
  ]);

  const isBotMatchActive =
    screen === 'playing' &&
    !outcome &&
    (mode === 'free_bot' || mode === 'bet_bot');

  const botColorActive: Player = playerColor === 1 ? 2 : 1;
  const isBotTurnNow = isBotMatchActive && currentPlayer === botColorActive;

  // Bot turn scheduler (Free Bot & Bet vs Bot Enbatab)
  useEffect(() => {
    if (!isBotTurnNow) return;

    const delayMs = mode === 'bet_bot' ? 320 : 280;

    botTimerRef.current = window.setTimeout(() => {
      botTimerRef.current = null;
      const aiDiff: BotDifficulty = mode === 'bet_bot' ? 'unbeatable' : difficulty;
      const move = computeBotMove(boardRef.current, botColorActive, aiDiff);
      applyMove(move.row, move.col, botColorActive, false);
    }, delayMs);

    return () => {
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
      if (boardInputDisabled) return;
      applyMove(row, col, currentPlayer, mode === 'bet_online');
    },
    [boardInputDisabled, applyMove, currentPlayer, mode]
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

  const settleBetBotForfeitIfNeeded = useCallback(async () => {
    const currProfile = profileRef.current;
    if (
      mode === 'bet_bot' &&
      !outcomeRef.current &&
      stake >= 250 &&
      supabase &&
      currProfile &&
      !betBotSettledRef.current
    ) {
      betBotSettledRef.current = true;
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'settle_bet_bot_match',
        {
          p_stake: stake,
          p_won: false,
        }
      );
      if (rpcError) {
        betBotSettledRef.current = false;
        showErrorToast(
          rpcError.message || 'Nou pa rive anrejistre abandòn pari kont bot la.'
        );
      } else {
        const returnedBalance =
          typeof rpcData === 'number' && Number.isFinite(rpcData)
            ? rpcData
            : rpcData &&
              typeof rpcData === 'object' &&
              'balance' in rpcData &&
              typeof (rpcData as { balance?: unknown }).balance === 'number'
            ? (rpcData as { balance: number }).balance
            : null;
        if (returnedBalance !== null) {
          setProfile((prev) =>
            prev ? { ...prev, balance: returnedBalance } : prev
          );
        }
        await refreshProfileAndTransactions(currProfile.id, currProfile.email);
      }
    }
  }, [mode, stake, refreshProfileAndTransactions, showErrorToast]);

  const executeRestart = () => {
    void settleBetBotForfeitIfNeeded();
    setConfirmLeave(null);
    if (mode === 'bet_bot') {
      setShowBetBotModal(true);
    } else if (mode === 'bet_online') {
      setActiveRoom(null);
      setShowOnlineModal(true);
    } else {
      resetBoardState();
    }
  };

  const executeGoMenu = () => {
    void settleBetBotForfeitIfNeeded();
    clearBotTimer();
    setConfirmLeave(null);
    setShowResultModal(false);
    setActiveRoom(null);
    setScreen('menu');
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
    if (mode === 'bet_bot') {
      setShowBetBotModal(true);
    } else if (mode === 'bet_online') {
      setActiveRoom(null);
      setShowOnlineModal(true);
    } else {
      resetBoardState();
    }
  };

  // Wallet Deposit / Withdraw (Supabase transactions table when logged in, localStorage demo otherwise)
  const handleSubmitDeposit = async (
    provider: WalletProvider,
    phone: string,
    amount: number
  ): Promise<{ ok: boolean; error?: string }> => {
    const reference = `TZ${Math.floor(100000 + Math.random() * 900000)}`;
    const currProfile = profileRef.current;

    if (currProfile) {
      const res = await submitSupabaseTransaction({
        userId: currProfile.id,
        type: 'deposit',
        provider,
        phone,
        amount,
        reference,
      });
      if (res.error || !res.tx) {
        return { ok: false, error: res.error || 'Nou pa rive voye demann rechaj la.' };
      }
      setRemoteTransactions((prev) => [res.tx!, ...prev]);
      return { ok: true };
    }

    const req: WalletRequest = {
      id: `req_${Date.now()}`,
      reference,
      type: 'deposit',
      provider,
      phone,
      amount,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setLocalRequests((prev) => [req, ...prev]);
    return { ok: true };
  };

  const handleSubmitWithdraw = async (
    provider: WalletProvider,
    phone: string,
    amount: number
  ): Promise<{ ok: boolean; error?: string }> => {
    const reference = `RT${Math.floor(100000 + Math.random() * 900000)}`;
    const currProfile = profileRef.current;

    if (currProfile) {
      if (amount > currProfile.balance) {
        return {
          ok: false,
          error: `Ou pa gen ase kòb. Balans ou se ${formatHTG(currProfile.balance)}.`,
        };
      }
      const res = await submitSupabaseTransaction({
        userId: currProfile.id,
        type: 'withdraw',
        provider,
        phone,
        amount,
        reference,
      });
      if (res.error || !res.tx) {
        return { ok: false, error: res.error || 'Nou pa rive voye demann retrè a.' };
      }
      setRemoteTransactions((prev) => [res.tx!, ...prev]);
      return { ok: true };
    }

    if (amount > localBalanceRef.current) {
      return {
        ok: false,
        error: `Ou pa gen ase kòb. Balans ou se ${formatHTG(localBalanceRef.current)}.`,
      };
    }
    setLocalBalance((prev) => prev - amount);
    const req: WalletRequest = {
      id: `req_${Date.now()}`,
      reference,
      type: 'withdraw',
      provider,
      phone,
      amount,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setLocalRequests((prev) => [req, ...prev]);
    return { ok: true };
  };

  const handleCompleteDemoRequest = (id: string) => {
    const target = localRequests.find((r) => r.id === id);
    if (!target || target.status === 'completed') return;
    setLocalRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: 'completed' } : r))
    );
    if (target.type === 'deposit') {
      setLocalBalance((prev) => prev + target.amount);
    }
    playWinSound(prefsRef.current.soundEnabled);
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
    if (mode === 'bet_bot') return `Pari ${formatHTG(stake)} · Bot Enbatab`;
    const potInfo = computeBetBreakdown(stake, true);
    const opponentName =
      playerColor === 1
        ? activeRoom?.guest_username || 'Wouj'
        : activeRoom?.host_username || 'Nwa';
    return `Chanm ${activeRoom?.code ?? ''} · Kont ${opponentName} · Pòt ${formatHTG(
      potInfo.winnerPayout
    )}`;
  })();

  return (
    <div
      className={`min-h-dvh flex flex-col bg-[#0b0b0d] text-white ${
        screen === 'playing' ? 'h-dvh overflow-hidden' : ''
      }`}
    >
      <Header
        balance={displayBalance}
        pendingCount={pendingCount}
        profile={profile}
        onLogoClick={handleMainMenuClick}
        onOpenWallet={() => setWalletModalTab('deposit')}
        onOpenRules={() => setShowRules(true)}
        onOpenHistory={() => setShowHistory(true)}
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
        <MainMenu
          balance={displayBalance}
          history={history}
          onStartLocalFree={startLocalFree}
          onStartBotFree={startBotFree}
          onOpenBetBot={() => setShowBetBotModal(true)}
          onOpenBetOnline={() => setShowOnlineModal(true)}
          onOpenWallet={(tab) => setWalletModalTab(tab)}
          onOpenRules={() => setShowRules(true)}
          onOpenHistory={() => setShowHistory(true)}
        />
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
{mode === 'bet_online' && (
  <div className="flex justify-center py-1">
    <span
      className={
        isDanger
          ? 'px-2.5 py-0.5 rounded bg-red-600/20 text-red-400 font-bold text-sm'
          : 'px-2.5 py-0.5 rounded bg-white/10 text-white font-semibold text-sm'
      }
    >
      {secondsLeft}s
    </span>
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
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {showHistory && (
        <HistoryModal
          history={history}
          onClose={() => setShowHistory(false)}
          onClearHistory={() => setHistory([])}
        />
      )}

      {showAuth && (
        <AuthModal
          profile={profile}
          onClose={() => setShowAuth(false)}
          onAuthenticated={(p) => {
            setProfile(p);
            void refreshProfileAndTransactions(p.id, p.email);
          }}
          onSignOut={() => {
            void signOutAccount();
            setProfile(null);
            setRemoteTransactions([]);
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

      {walletModalTab && (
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

      {showBetBotModal && (
        <BetSetupModal
          mode="bet_bot"
          balance={displayBalance}
          onClose={() => setShowBetBotModal(false)}
          onConfirm={startBetBot}
          onOpenDeposit={() => {
            setShowBetBotModal(false);
            setWalletModalTab('deposit');
          }}
        />
      )}

      {showOnlineModal && (
        <OnlineRoomModal
          profile={profile}
          balance={displayBalance}
          activeRoom={activeRoom && activeRoom.status === 'waiting' ? activeRoom : null}
          busy={onlineBusy}
          onClose={() => setShowOnlineModal(false)}
          onOpenAuth={() => setShowAuth(true)}
          onCreateRoom={handleCreateOnlineRoom}
          onJoinRoom={handleJoinOnlineRoom}
          onCancelWaitingRoom={handleCancelWaitingRoom}
        />
      )}

      {showResultModal && outcome && (
        <ResultModal
          outcome={outcome}
          mode={mode}
          movesCount={moves.length}
          onPlayAgain={handlePlayAgainFromResult}
          onInspectBoard={() => setShowResultModal(false)}
          onMainMenu={executeGoMenu}
        />
      )}

      {/* Forfeit confirmation modal when leaving/restarting an active bet */}
      {confirmLeave && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmLeave(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/10 p-6 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">
              Pati pari a poko fini
            </h3>
            <p className="mt-2 text-sm text-[#a1a1aa] leading-relaxed">
              Si ou kite pati sa a kounye a, ou ap pèdi miz {formatHTG(stake)} ou te mete a.
              Èske ou vle kontinye?
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmLeave(null)}
                className="h-11 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition"
              >
                Rete nan pati a
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmLeave.action === 'restart' ? executeRestart() : executeGoMenu()
                }
                className="h-11 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-sm font-bold text-white transition"
              >
                Wi, kite li
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
