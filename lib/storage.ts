'use client';

import { BasketMatchHistoryItem } from './basket';
import { DominoMatchHistoryItem } from './domino';
import { PenaltyMatchHistoryItem } from './penalty';
import {
  AppPreferences,
  INITIAL_BALANCE,
  MatchHistoryItem,
  WalletRequest,
} from './types';

const KEYS = {
  balance: 'tize_wallet_balance_v1',
  history: 'tize_match_history_v1',
  dominoHistory: 'tize_domino_history_v1',
  basketHistory: 'tize_basket_history_v1',
  penaltyHistory: 'tize_penalty_history_v1',
  requests: 'tize_wallet_requests_v1',
  prefs: 'tize_preferences_v1',
} as const;

export function loadBalance(): number {
  if (typeof window === 'undefined') return INITIAL_BALANCE;
  try {
    const raw = window.localStorage.getItem(KEYS.balance);
    if (raw === null) return INITIAL_BALANCE;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : INITIAL_BALANCE;
  } catch {
    return INITIAL_BALANCE;
  }
}

export function saveBalance(amount: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.balance, String(Math.max(0, Math.round(amount))));
  } catch {
    // ignore storage quota errors
  }
}

export function loadHistory(): MatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(items: MatchHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.history, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadDominoHistory(): DominoMatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEYS.dominoHistory);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDominoHistory(items: DominoMatchHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      KEYS.dominoHistory,
      JSON.stringify(items.slice(0, 100))
    );
  } catch {
    // ignore
  }
}

export function loadDominoHistoryClearedAt(userId: string): string | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const val = window.localStorage.getItem(`${KEYS.dominoHistory}_cleared_at_${userId}`);
    return val && Number.isFinite(Date.parse(val)) ? val : null;
  } catch {
    return null;
  }
}

export function saveDominoHistoryClearedAt(userId: string, iso: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${KEYS.dominoHistory}_cleared_at_${userId}`, iso);
  } catch {
    // ignore
  }
}

export function loadBasketHistory(): BasketMatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEYS.basketHistory);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBasketHistory(items: BasketMatchHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      KEYS.basketHistory,
      JSON.stringify(items.slice(0, 100))
    );
  } catch {
    // ignore
  }
}

export function loadPenaltyHistory(): PenaltyMatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEYS.penaltyHistory);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePenaltyHistory(items: PenaltyMatchHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      KEYS.penaltyHistory,
      JSON.stringify(items.slice(0, 100))
    );
  } catch {
    // ignore
  }
}

export function loadWalletRequests(): WalletRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEYS.requests);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWalletRequests(items: WalletRequest[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.requests, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadPreferences(): AppPreferences {
  if (typeof window === 'undefined') {
    return { notebookTheme: 'paper', soundEnabled: true };
  }
  try {
    const raw = window.localStorage.getItem(KEYS.prefs);
    if (!raw) return { notebookTheme: 'paper', soundEnabled: true };
    const parsed = JSON.parse(raw);
    return {
      notebookTheme: parsed?.notebookTheme === 'dark' ? 'dark' : 'paper',
      soundEnabled: typeof parsed?.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
    };
  } catch {
    return { notebookTheme: 'paper', soundEnabled: true };
  }
}

export function savePreferences(prefs: AppPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.prefs, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}
