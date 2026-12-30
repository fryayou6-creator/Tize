'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BasketDifficulty,
  BasketMatchHistoryItem,
  createBasketHistoryId,
} from '@/lib/basket';
import BasketGameCanvas, { BasketFinishedSummary } from './BasketGameCanvas';
import BasketLobby from './BasketLobby';

interface BasketWorkspaceProps {
  isActiveTab: boolean;
  basketHistory: BasketMatchHistoryItem[];
  onRecordBasketHistory: (item: BasketMatchHistoryItem) => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function BasketWorkspace({
  isActiveTab,
  basketHistory,
  onRecordBasketHistory,
  onOpenHistory,
  onOpenRules,
  onMatchActiveChange,
}: BasketWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [difficulty, setDifficulty] = useState<BasketDifficulty>('medium');

  useEffect(() => {
    onMatchActiveChange(isActiveTab && view === 'playing');
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  const handleStartBotMatch = useCallback((diff: BasketDifficulty) => {
    setDifficulty(diff);
    setView('playing');
  }, []);

  const handleExitToLobby = useCallback(() => {
    setView('lobby');
  }, []);

  const handleMatchFinished = useCallback(
    (summary: BasketFinishedSummary) => {
      const record: BasketMatchHistoryItem = {
        id: createBasketHistoryId(),
        date: new Date().toISOString(),
        difficulty: summary.difficulty,
        myScore: summary.myScore,
        botScore: summary.botScore,
        result: summary.result,
        wentToSuddenDeath: summary.wentToSuddenDeath,
        twoPointersMade: summary.twoPointersMade,
        threePointersMade: summary.threePointersMade,
      };
      onRecordBasketHistory(record);
    },
    [onRecordBasketHistory]
  );

  if (view === 'playing') {
    return (
      <BasketGameCanvas
        difficulty={difficulty}
        isActiveTab={isActiveTab}
        onExitToLobby={handleExitToLobby}
        onMatchFinished={handleMatchFinished}
      />
    );
  }

  return (
    <BasketLobby
      basketHistory={basketHistory}
      onStartBotMatch={handleStartBotMatch}
      onOpenHistory={onOpenHistory}
      onOpenRules={onOpenRules}
    />
  );
}
