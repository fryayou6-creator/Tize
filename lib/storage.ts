'use client';

import {
  AppPreferences,
  INITIAL_BALANCE,
  MatchHistoryItem,
  WalletRequest,
} from './types';

const KEYS = {
  balance: 'tize_wallet_balance_v1',
  history: 'tize_match_history_v1',
  requests: 'tize_wallet_requests_v1',
  prefs: 'tize_preferences_v1',
  activeBotMatch: 'tize_active_bot_match',
} as const;

export interface ActiveBotMatchState {
  stake: number;
  startedAt: number;
  status: 'playing' | 'lost';
}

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

export function loadActiveBotMatch(): ActiveBotMatchState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEYS.activeBotMatch);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveBotMatchState>;
    const stake = Number(parsed?.stake);
    const startedAt = Number(parsed?.startedAt);
    const status = parsed?.status === 'lost' ? 'lost' : parsed?.status === 'playing' ? 'playing' : null;
    if (!Number.isFinite(stake) || stake <= 0 || !status) return null;
    return {
      stake: Math.round(stake),
      startedAt: Number.isFinite(startedAt) ? startedAt : Date.now(),
      status,
    };
  } catch {
    return null;
  }
}

export function saveActiveBotMatch(state: ActiveBotMatchState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.activeBotMatch, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function clearActiveBotMatch(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEYS.activeBotMatch);
  } catch {
    // ignore
  }
}
