'use client';

import { useEffect, useState } from 'react';

interface UseTurnTimerParams {
  turnStartedAt: string | null;
  durationSeconds?: number;
  currentTurnUserId: string | null;
  myUserId: string | null;
  opponentUserId: string | null;
  isGameOver: boolean;
  onTimeoutForfeit: (loserId: string, winnerId: string) => Promise<void> | void;
}

export function useTurnTimer({
  turnStartedAt,
  durationSeconds = 45,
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

    const parsedStart = new Date(turnStartedAt).getTime();
    const nowInit = Date.now();
    // Guard against stale waiting-room timestamps or device/server clock skew
    // so a freshly mounted turn never immediately expires at 0s.
    const effectiveStartMs =
      !Number.isFinite(parsedStart) ||
      nowInit - parsedStart >= durationSeconds * 1000 ||
      parsedStart > nowInit + 5000
        ? nowInit
        : parsedStart;

    let triggered = false;

    const tick = async () => {
      const elapsedSec = Math.max(0, Math.floor((Date.now() - effectiveStartMs) / 1000));
      const remaining = Math.max(0, durationSeconds - elapsedSec);

      setSecondsLeft(remaining);

      if (remaining === 0 && !triggered) {
        triggered = true;
        // Se sèlman jwè ki gen tou a ki voye forfè a
        if (currentTurnUserId === myUserId) {
          await onTimeoutForfeit(myUserId, opponentUserId);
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
      window.cancelAnimationFrame(rafId);
      clearInterval(interval);
    };
  }, [
    turnStartedAt,
    durationSeconds,
    currentTurnUserId,
    myUserId,
    opponentUserId,
    isGameOver,
    onTimeoutForfeit,
  ]);

  return {
    secondsLeft,
    isDanger: secondsLeft <= 10,
  };
}
