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

    let triggered = false;

    const tick = async () => {
      const startMs = new Date(turnStartedAt).getTime();
      const elapsedSec = Math.floor((Date.now() - startMs) / 1000);
      const remaining = Math.max(0, durationSeconds - elapsedSec);

      setSecondsLeft(remaining);

      if (remaining === 0 && !triggered) {
        triggered = true;
        // Se sèlman jwè ki gen tou a (oswa deklanchman pwoteje sou baz done) ki voye forfè a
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
