'use client';

import { useEffect, useState } from 'react';

interface UseTurnTimerParams {
  turnStartedAt: string | null;
  durationSeconds?: number;
  serverTimeOffsetMs?: number;
  currentTurnUserId: string | null;
  myUserId: string | null;
  opponentUserId: string | null;
  isGameOver: boolean;
  onTimeoutForfeit: (loserId: string, winnerId: string) => Promise<void> | void;
}

export function useTurnTimer({
  turnStartedAt,
  durationSeconds = 45,
  serverTimeOffsetMs = 0,
  currentTurnUserId,
  myUserId,
  opponentUserId,
  isGameOver,
  onTimeoutForfeit,
}: UseTurnTimerParams) {
  const [secondsLeft, setSecondsLeft] = useState<number>(durationSeconds);

  useEffect(() => {
    if (isGameOver || !turnStartedAt || !currentTurnUserId || !myUserId || !opponentUserId) {
      return;
    }

    const safeOffsetMs = Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0;
    const parsedStart = new Date(turnStartedAt).getTime();
    const effectiveNowInit = Date.now() + safeOffsetMs;
    // Guard against stale waiting-room timestamps or unexpected clock skew
    // relative to server time so a freshly mounted turn never starts expired.
    const effectiveStartMs =
      !Number.isFinite(parsedStart) ||
      effectiveNowInit - parsedStart >= durationSeconds * 1000 ||
      parsedStart > effectiveNowInit + 5000
        ? effectiveNowInit
        : parsedStart;

    let cancelled = false;
    let triggered = false;
    const isMyTurn = currentTurnUserId === myUserId;

    const tick = async () => {
      if (cancelled) return;
      const effectiveNow = Date.now() + safeOffsetMs;
      const elapsedSec = Math.max(0, Math.floor((effectiveNow - effectiveStartMs) / 1000));
      const remaining = Math.min(durationSeconds, Math.max(0, durationSeconds - elapsedSec));

      setSecondsLeft(remaining);

      if (!triggered) {
        if (isMyTurn && elapsedSec >= durationSeconds) {
          triggered = true;
          await onTimeoutForfeit(myUserId, opponentUserId);
        } else if (!isMyTurn && elapsedSec >= durationSeconds + 2) {
          // If the opponent disconnected on mobile and couldn't send forfeit,
          // the waiting player triggers settlement after a 2s grace buffer;
          // the server RPC verifies the real elapsed clock before paying out.
          triggered = true;
          await onTimeoutForfeit(opponentUserId, myUserId);
        }
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      void tick();
    });
    const interval = setInterval(() => {
      void tick();
    }, 1000);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      clearInterval(interval);
    };
  }, [
    turnStartedAt,
    durationSeconds,
    serverTimeOffsetMs,
    currentTurnUserId,
    myUserId,
    opponentUserId,
    isGameOver,
    onTimeoutForfeit,
  ]);

  const clampedSecondsLeft = Math.min(durationSeconds, Math.max(0, secondsLeft));

  return {
    secondsLeft: clampedSecondsLeft,
    isDanger: !isGameOver && clampedSecondsLeft <= 10,
  };
}
