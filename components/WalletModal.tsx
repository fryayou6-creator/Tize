'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Clock, Loader2, X, XCircle } from 'lucide-react';
import {
  formatHTG,
  MIN_BET,
  SupabaseTransaction,
  WalletProvider,
  WalletRequest,
} from '@/lib/types';

interface WalletModalProps {
  initialTab: 'deposit' | 'withdraw' | 'requests';
  balance: number;
  isSupabaseSignedIn: boolean;
  localRequests: WalletRequest[];
  remoteTransactions: SupabaseTransaction[];
  onClose: () => void;
  onSubmitDeposit: (
    provider: WalletProvider,
    phone: string,
    amount: number
  ) => Promise<{ ok: boolean; error?: string }>;
  onSubmitWithdraw: (
    provider: WalletProvider,
    phone: string,
    amount: number
  ) => Promise<{ ok: boolean; error?: string }>;
  onCompleteDemoRequest: (id: string) => void;
}

const QUICK_DEPOSITS = [250, 500, 1000, 2500];

export default function WalletModal({
  initialTab,
  balance,
  isSupabaseSignedIn,
  localRequests,
  remoteTransactions,
  onClose,
  onSubmitDeposit,
  onSubmitWithdraw,
  onCompleteDemoRequest,
}: WalletModalProps) {
  const [tab, setTab] = useState<'deposit' | 'withdraw' | 'requests'>(initialTab);
  const [provider, setProvider] = useState<WalletProvider>('MonCash');
  const [phone, setPhone] = useState('');
  const [amountText, setAmountText] = useState('500');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const cleanPhone = (val: string) => val.replace(/[^\d]/g, '').slice(0, 8);
  const requestCount = isSupabaseSignedIn
    ? remoteTransactions.length
    : localRequests.length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const digits = cleanPhone(phone);
    if (digits.length < 8) {
      setError('Antre yon nimewo telefòn ayisyen valid (8 chif).');
      return;
    }

    const amount = Math.floor(Number(amountText));
    if (!Number.isFinite(amount) || amount < MIN_BET) {
      setError(`Montan minimòm nan se ${formatHTG(MIN_BET)}.`);
      return;
    }

    const formattedPhone = `+509 ${digits.slice(0, 4)}-${digits.slice(4)}`;

    setSubmitting(true);
    try {
      if (tab === 'deposit') {
        const res = await onSubmitDeposit(provider, formattedPhone, amount);
        if (!res.ok) {
          setError(res.error || 'Nou pa ka anrejistre rechaj sa a.');
          return;
        }
        setSuccessMsg(
          isSupabaseSignedIn
            ? `Demann rechaj ${formatHTG(amount)} via ${provider} voye nan Supabase (an atant validasyon admin).`
            : `Demann rechaj ${formatHTG(amount)} via ${provider} anrejistre. Li an atant konfimasyon.`
        );
        setPhone('');
        setTab('requests');
      } else {
        const res = await onSubmitWithdraw(provider, formattedPhone, amount);
        if (!res.ok) {
          setError(res.error || 'Nou pa ka trete retrè sa a.');
          return;
        }
        setSuccessMsg(
          isSupabaseSignedIn
            ? `Demann retrè ${formatHTG(amount)} sou ${provider} voye nan Supabase (an atant validasyon admin).`
            : `Demann retrè ${formatHTG(amount)} sou ${provider} (${formattedPhone}) voye avèk siksè.`
        );
        setPhone('');
        setTab('requests');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs text-[#a1a1aa]">
              {isSupabaseSignedIn ? 'Balans kont Supabase' : 'Balans aktyèl (Demo lokal)'}
            </p>
            <h2
              id="wallet-modal-title"
              className="font-mono tabular-nums text-2xl font-extrabold text-white mt-0.5"
            >
              {formatHTG(balance)}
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

        {/* Segmented Tabs */}
        <div className="px-5 sm:px-6 pt-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setTab('deposit');
                setError('');
                setSuccessMsg('');
              }}
              className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                tab === 'deposit'
                  ? 'bg-[#e50914] text-white'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Rechaje
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('withdraw');
                setError('');
                setSuccessMsg('');
              }}
              className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                tab === 'withdraw'
                  ? 'bg-[#e50914] text-white'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Retrè
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('requests');
                setError('');
              }}
              className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                tab === 'requests'
                  ? 'bg-[#e50914] text-white'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Demann ({requestCount})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {successMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3 text-sm text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'requests' ? (
            isSupabaseSignedIn ? (
              remoteTransactions.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-white">
                    Ou poko gen okenn tranzaksyon MonCash oswa NatCash.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {remoteTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {tx.type === 'deposit' ? 'Rechaj' : 'Retrè'} · {tx.provider}
                        </p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa] font-mono tabular-nums">
                          {tx.phone} · Ref: {tx.reference}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs">
                          {tx.status === 'pending' && (
                            <>
                              <Clock className="h-3.5 w-3.5 text-amber-400" />
                              <span className="text-amber-300">An atant</span>
                            </>
                          )}
                          {tx.status === 'approved' && (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-300">Apwouve</span>
                            </>
                          )}
                          {tx.status === 'rejected' && (
                            <>
                              <XCircle className="h-3.5 w-3.5 text-[#e50914]" />
                              <span className="text-[#e50914]">Rejte</span>
                            </>
                          )}
                          <span className="text-[#a1a1aa]">·</span>
                          <span className="text-[#a1a1aa]">
                            {new Date(tx.created_at).toLocaleDateString('fr-HT', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </p>
                      </div>

                      <span
                        className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                          tx.type === 'deposit' ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {tx.type === 'deposit' ? '+' : '−'}
                        {formatHTG(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : localRequests.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-white">
                  Ou poko gen okenn demann MonCash oswa NatCash.
                </p>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Demann rechaj ak retrè ou yo ap parèt isit la.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {localRequests.map((req) => (
                  <div
                    key={req.id}
                    className="py-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {req.type === 'deposit' ? 'Rechaj' : 'Retrè'} · {req.provider}
                      </p>
                      <p className="mt-0.5 text-xs text-[#a1a1aa] font-mono tabular-nums">
                        {req.phone} · Ref: {req.reference}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-xs">
                        {req.status === 'pending' ? (
                          <>
                            <Clock className="h-3.5 w-3.5 text-amber-400" />
                            <span className="text-amber-300">An atant</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-300">Konfime</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-2">
                      <span
                        className={`font-mono tabular-nums text-sm font-bold ${
                          req.type === 'deposit' ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {req.type === 'deposit' ? '+' : '−'}
                        {formatHTG(req.amount)}
                      </span>
                      {req.status === 'pending' && req.type === 'deposit' && (
                        <button
                          type="button"
                          onClick={() => onCompleteDemoRequest(req.id)}
                          className="text-xs font-semibold text-[#e50914] hover:text-white underline underline-offset-2 transition whitespace-nowrap"
                        >
                          Konfime (Demo)
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <p className="text-sm font-medium text-white mb-2">
                  Chwazi sèvis peman an
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {(['MonCash', 'NatCash'] as WalletProvider[]).map((prov) => {
                    const active = provider === prov;
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => setProvider(prov)}
                        className={`h-12 rounded-xl border text-sm font-bold transition ${
                          active
                            ? 'bg-[#e50914]/15 border-[#e50914] text-white'
                            : 'bg-[#0b0b0d] border-white/10 text-[#a1a1aa] hover:text-white'
                        }`}
                      >
                        {prov}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="wallet-phone"
                  className="block text-sm font-medium text-white mb-2"
                >
                  Nimewo {provider} (+509)
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm text-[#a1a1aa]">
                    +509
                  </span>
                  <input
                    id="wallet-phone"
                    type="tel"
                    inputMode="numeric"
                    placeholder="3456 7890"
                    value={phone}
                    onChange={(e) => {
                      setPhone(cleanPhone(e.target.value));
                      setError('');
                    }}
                    className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 pl-16 pr-4 font-mono tabular-nums text-base text-white focus:border-[#e50914]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="wallet-amount"
                  className="block text-sm font-medium text-white mb-2"
                >
                  Montan (HTG) · Min. {formatHTG(MIN_BET)}
                </label>
                <input
                  id="wallet-amount"
                  type="number"
                  inputMode="numeric"
                  min={MIN_BET}
                  step={50}
                  value={amountText}
                  onChange={(e) => {
                    setAmountText(e.target.value);
                    setError('');
                  }}
                  className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 font-mono tabular-nums text-lg font-bold text-white focus:border-[#e50914]"
                />
                {tab === 'deposit' && (
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {QUICK_DEPOSITS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setAmountText(String(amt));
                          setError('');
                        }}
                        className="h-9 rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 font-mono tabular-nums text-xs font-semibold text-white transition"
                      >
                        {amt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                {isSupabaseSignedIn
                  ? 'Demann lan ap anrejistre sou sèvè Supabase avèk estati "An atant" pou administratè a valide li.'
                  : 'Ou pa konekte sou Supabase: demann sa a ap sove lokalman nan aparèy ou a (mòd demo).'}
              </p>

              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
                  <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition active:scale-[0.98]"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {tab === 'deposit'
                    ? `Voye demann rechaj (${provider})`
                    : `Voye demann retrè (${provider})`}
                </span>
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
