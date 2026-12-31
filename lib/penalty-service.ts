'use client';

import { PenaltyMatchResult } from './penalty';
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';

function extractNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return undefined;
}

function formatPenaltyRpcError(message?: string): string {
  const lower = (message || '').toLowerCase();
  if (
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist')
  ) {
    return 'Fonksyon Pari Pènalte la poko enstale sou Supabase. Egzekite fichye supabase/penalty_bot_bet.sql nan SQL Editor la.';
  }
  return message || 'Erè sèvè pou Pari Pènalte la.';
}

export async function startPenaltyBotBet(betAmount: number): Promise<{
  ok: boolean;
  matchId?: string;
  betAmount?: number;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Sèvè Supabase poko konfigire. Ou ka jwe nan Mòd Gratis kont Bot.',
    };
  }

  const safeAmount = Math.round(betAmount);
  const { data, error } = await supabase.rpc('start_penalty_bot_bet', {
    p_bet_amount: safeAmount,
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true || typeof rec.match_id !== 'string') {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Pa kapab lanse pari Pènalte la.',
    };
  }

  return {
    ok: true,
    matchId: rec.match_id,
    betAmount: extractNumber(rec.bet_amount) ?? safeAmount,
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function settlePenaltyBotBet(params: {
  matchId: string;
  result: PenaltyMatchResult;
  myScore: number;
  botScore: number;
  wentToSuddenDeath: boolean;
}): Promise<{
  ok: boolean;
  status?: string;
  payout?: number;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Sèvè Supabase poko konfigire.' };
  }

  const { data, error } = await supabase.rpc('settle_penalty_bot_bet', {
    p_match_id: params.matchId,
    p_result: params.result,
    p_my_score: Math.max(0, Math.round(params.myScore)),
    p_bot_score: Math.max(0, Math.round(params.botScore)),
    p_sudden_death: Boolean(params.wentToSuddenDeath),
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string'
          ? rec.error
          : 'Erè lè n ap peye match Pènalte la.',
    };
  }

  return {
    ok: true,
    status: typeof rec.status === 'string' ? rec.status : undefined,
    payout: extractNumber(rec.payout),
    newBalance: extractNumber(rec.new_balance),
  };
}

export async function forfeitPenaltyBotBet(matchId: string): Promise<{
  ok: boolean;
  newBalance?: number;
  error?: string;
}> {
  if (!supabase || !matchId) {
    return { ok: false, error: 'Match pa valid.' };
  }

  const { data, error } = await supabase.rpc('forfeit_penalty_bot_bet', {
    p_match_id: matchId,
  });

  if (error) {
    return { ok: false, error: formatPenaltyRpcError(error.message) };
  }

  const rec = (data ?? {}) as Record<string, unknown>;
  if (rec.ok !== true) {
    return {
      ok: false,
      error:
        typeof rec.error === 'string' ? rec.error : 'Erè pandan abandòn match la.',
    };
  }

  return {
    ok: true,
    newBalance: extractNumber(rec.new_balance),
  };
}

/**
 * Fire-and-forget keepalive call for pagehide / beforeunload / hidden visibility
 * ONLY during active Penalty Bet ("Lejand") matches.
 */
export function forfeitPenaltyBotBetKeepalive(
  matchId: string,
  accessToken: string | null
): void {
  if (!matchId || !accessToken || !supabaseUrl || !supabaseAnonKey) return;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/forfeit_penalty_bot_bet`;
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ p_match_id: matchId }),
    }).catch(() => {});
  } catch {
    // ignore unload fetch failures
  }
}
