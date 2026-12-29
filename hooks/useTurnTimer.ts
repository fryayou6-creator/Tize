'use client';

import { useEffect, useRef, useState } from 'react';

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
  const onTimeoutForfeitRef = useRef(onTimeoutForfeit);
  const lastTurnKeyRef = useRef<string | null>(null);
  const triggeredTurnKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onTimeoutForfeitRef.current = onTimeoutForfeit;
  }, [onTimeoutForfeit]);

  useEffect(() => {
    if (isGameOver || !turnStartedAt || !currentTurnUserId || !myUserId || !opponentUserId) {
      if (isGameOver) {
        lastTurnKeyRef.current = null;
        triggeredTurnKeyRef.current = null;
      }
      return;
    }

    // Never replace turnStartedAt with local device time when the effect re-runs
    const parsedStart = Date.parse(turnStartedAt);
    if (!Number.isFinite(parsedStart) || parsedStart <= 0) {
      return;
    }

    const safeOffsetMs = Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0;
    const turnKey = `${currentTurnUserId}:${turnStartedAt}`;
    const isNewTurn = lastTurnKeyRef.current !== turnKey;
    if (isNewTurn) {
      lastTurnKeyRef.current = turnKey;
      triggeredTurnKeyRef.current = null;
    }

    let cancelled = false;
    const isMyTurn = currentTurnUserId === myUserId;

    const tick = async (allowTimeout: boolean) => {
      if (cancelled) return;
      const effectiveNow = Date.now() + safeOffsetMs;
      const elapsedSec = Math.max(0, Math.floor((effectiveNow - parsedStart) / 1000));
      const remaining = Math.min(durationSeconds, Math.max(0, durationSeconds - elapsedSec));

      setSecondsLeft(remaining);

      if (allowTimeout && triggeredTurnKeyRef.current !== turnKey) {
        if (isMyTurn && elapsedSec >= durationSeconds) {
          triggeredTurnKeyRef.current = turnKey;
          await onTimeoutForfeitRef.current(myUserId, opponentUserId);
        } else if (!isMyTurn && elapsedSec >= durationSeconds + 2) {
          // If the opponent disconnected on mobile and couldn't send forfeit,
          // the waiting player triggers settlement after a 2s grace buffer;
          // the server RPC verifies the real elapsed clock before paying out.
          triggeredTurnKeyRef.current = turnKey;
          await onTimeoutForfeitRef.current(opponentUserId, myUserId);
        }
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (isNewTurn) {
        // Reset cleanly to 45s on turn switch without firing a false timeout
        setSecondsLeft(durationSeconds);
        return;
      }
      void tick(true);
    });
    const interval = setInterval(() => {
      void tick(true);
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
  ]);

  const clampedSecondsLeft = Math.min(durationSeconds, Math.max(0, secondsLeft));

  return {
    secondsLeft: clampedSecondsLeft,
    isDanger: !isGameOver && clampedSecondsLeft <= 10,
  };
}
