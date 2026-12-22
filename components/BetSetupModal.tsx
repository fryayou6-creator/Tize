'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, X } from 'lucide-react';
import { computeBetBreakdown } from '@/lib/gomoku-core';
import { formatHTG, MIN_BET } from '@/lib/types';

interface BetSetupModalProps {
  mode: 'bet_bot' | 'bet_online';
  balance: number;
  onClose: () => void;
  onConfirm: (stake: number) => void;
  onOpenDeposit: () => void;
}

const PRESETS = [250, 500, 1000];

export default function BetSetupModal({
  mode,
  balance,
  onClose,
  onConfirm,
  onOpenDeposit,
}: BetSetupModalProps) {
  const defaultValue = Math.min(Math.max(MIN_BET, 250), Math.max(MIN_BET, balance));
  const [stakeText, setStakeText] = useState<string>(String(defaultValue));
  const [error, setError] = useState<string>('');

  const parsedStake = Math.floor(Number(stakeText));
  const isValidNumber = Number.isFinite(parsedStake) && parsedStake > 0;
  const isOnline = mode === 'bet_online';
  const breakdown = computeBetBreakdown(isValidNumber ? parsedStake : 0, isOnline);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedStake) || parsedStake < MIN_BET) {
      setError(`Miz minimòm nan se ${formatHTG(MIN_BET)}.`);
      return;
    }
    if (parsedStake > balance) {
      setError(`Ou pa gen ase kòb. Balans ou se ${formatHTG(balance)}.`);
      return;
    }
    setError('');
    onConfirm(parsedStake);
  };

  const applyPreset = (amount: number) => {
    setStakeText(String(amount));
    if (amount > balance) {
      setError(`Balans ou (${formatHTG(balance)}) pi piti pase ${formatHTG(amount)}.`);
    } else {
      setError('');
    }
  };

  const insufficientFunds = balance < MIN_BET;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bet-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-medium text-[#e50914] mb-1">Mòd Pari (HTG)</p>
            <h2 id="bet-modal-title" className="font-display text-xl font-bold text-white">
              {isOnline ? 'Pari Enliy · Chwazi Miz la' : 'Bot Enbatab · Chwazi Miz la'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center justify-between text-sm pb-3 border-b border-white/[0.08]">
            <span className="text-[#a1a1aa]">Balans disponib</span>
            <span className="font-mono tabular-nums font-bold text-white">
              {formatHTG(balance)}
            </span>
          </div>

          <div>
            <label
              htmlFor="stake-input"
              className="block text-sm font-medium text-white mb-2"
            >
              Montan miz la (HTG)
            </label>
            <div className="relative">
              <input
                id="stake-input"
                type="number"
                inputMode="numeric"
                min={MIN_BET}
                max={balance}
                step={50}
                value={stakeText}
                onChange={(e) => {
                  setStakeText(e.target.value);
                  setError('');
                }}
                placeholder="250"
                className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 pr-14 font-mono tabular-nums text-lg font-bold text-white focus:border-[#e50914] transition"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono text-[#a1a1aa]">
                HTG
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => applyPreset(amt)}
                  disabled={amt > balance}
                  className="h-10 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-mono tabular-nums font-semibold text-white disabled:opacity-35 disabled:cursor-not-allowed transition"
                >
                  {amt}
                </button>
              ))}
              <button
                type="button"
                onClick={() => applyPreset(balance)}
                disabled={balance < MIN_BET}
                className="h-10 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white disabled:opacity-35 disabled:cursor-not-allowed transition"
              >
                Tout
              </button>
            </div>
          </div>

          {/* Exact Payout Breakdown */}
          <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#a1a1aa]">Miz ou</span>
              <span className="font-mono tabular-nums text-white font-semibold">
                {formatHTG(breakdown.stake)}
              </span>
            </div>
            {isOnline ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[#a1a1aa]">Pòt total (2 jwè)</span>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {formatHTG(breakdown.pot)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#a1a1aa]">Frè Tizè (10%)</span>
                  <span className="font-mono tabular-nums text-[#a1a1aa]">
                    −{formatHTG(breakdown.fee)}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between">
                  <span className="font-semibold text-white">Ganyan an pran (90%)</span>
                  <span className="font-mono tabular-nums text-base font-bold text-emerald-400">
                    {formatHTG(breakdown.winnerPayout)}
                  </span>
                </div>
              </>
            ) : (
              <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between">
                <span className="font-semibold text-white">Si ou genyen (× 2)</span>
                <span className="font-mono tabular-nums text-base font-bold text-emerald-400">
                  {formatHTG(breakdown.winnerPayout)}
                </span>
              </div>
            )}
          </div>

          {(error || insufficientFunds) && (
            <div className="flex items-start gap-2.5 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
              <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
              <div className="flex-1">
                <p>
                  {insufficientFunds
                    ? `Balans ou pa rive ${formatHTG(MIN_BET)}. Rechaje kont ou pou kapab mize.`
                    : error}
                </p>
                {insufficientFunds && (
                  <button
                    type="button"
                    onClick={onOpenDeposit}
                    className="mt-1.5 text-xs font-bold text-[#e50914] underline underline-offset-2"
                  >
                    Rechaje ak MonCash / NatCash
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-sm font-semibold text-white transition"
            >
              Anile
            </button>
            <button
              type="submit"
              disabled={insufficientFunds}
              className="flex-1 h-12 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold text-white transition active:scale-[0.98]"
            >
              {isOnline ? 'Kontinye nan Chanm' : 'Kòmanse Pari a'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
