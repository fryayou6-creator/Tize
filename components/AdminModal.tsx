'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  approveDepositRpc,
  fetchPendingAdminTransactions,
  updateTransactionStatus,
} from '@/lib/supabase-service';
import { formatHTG, SupabaseTransaction } from '@/lib/types';

interface AdminModalProps {
  onClose: () => void;
  onBalancePossiblyChanged: () => void;
}

export default function AdminModal({
  onClose,
  onBalancePossiblyChanged,
}: AdminModalProps) {
  const [items, setItems] = useState<SupabaseTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadPending = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await fetchPendingAdminTransactions();
    if (res.error) {
      setError(res.error);
    } else {
      setItems(res.items);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void loadPending();
    });
    return () => window.cancelAnimationFrame(id);
  }, [loadPending]);

  const handleApproveDeposit = async (tx: SupabaseTransaction) => {
    setBusyId(tx.id);
    setError('');
    setFeedback('');

    const res = await approveDepositRpc(tx.id);
    setBusyId(null);

    if (!res.ok) {
      setError(res.error || 'Nou pa rive apwouve depo sa a.');
      return;
    }

    setFeedback(`Depo ${formatHTG(tx.amount)} (${tx.reference}) apwouve avèk siksè.`);
    setItems((prev) => prev.filter((item) => item.id !== tx.id));
    onBalancePossiblyChanged();
  };

  const handleApproveWithdraw = async (tx: SupabaseTransaction) => {
    setBusyId(tx.id);
    setError('');
    setFeedback('');

    const res = await updateTransactionStatus(tx.id, 'approved');
    setBusyId(null);

    if (!res.ok) {
      setError(res.error || 'Nou pa rive make retrè sa a kòm peye.');
      return;
    }

    setFeedback(`Retrè ${formatHTG(tx.amount)} (${tx.reference}) make kòm apwouve.`);
    setItems((prev) => prev.filter((item) => item.id !== tx.id));
  };

  const handleReject = async (tx: SupabaseTransaction) => {
    setBusyId(tx.id);
    setError('');
    setFeedback('');

    const res = await updateTransactionStatus(tx.id, 'rejected');
    setBusyId(null);

    if (!res.ok) {
      setError(res.error || 'Nou pa rive rejte demann sa a.');
      return;
    }

    setFeedback(`Demann ${tx.reference} rejte.`);
    setItems((prev) => prev.filter((item) => item.id !== tx.id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-[#e50914]/35 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs font-medium text-[#e50914] mb-1">
              Jesyon MonCash / NatCash
            </p>
            <h2 id="admin-modal-title" className="font-display text-2xl font-bold text-white">
              Panèl Administratè
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadPending()}
              disabled={loading}
              aria-label="Rafrechi lis la"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0b0b0d] hover:bg-white/10 border border-white/10 text-white disabled:opacity-50 transition"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fèmen"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {feedback && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3 text-sm text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
              <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-[#a1a1aa]">
              <Loader2 className="h-6 w-6 animate-spin text-[#e50914]" />
              <span>Ap chaje demann an atant yo...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-white">
                Pa gen okenn demann an atant pou kounye a.
              </p>
              <p className="mt-1 text-xs text-[#a1a1aa]">
                Nouvo demann rechaj oswa retrè MonCash/NatCash ap parèt isit la.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {items.map((tx) => {
                const isDeposit = tx.type === 'deposit';
                const busy = busyId === tx.id;
                return (
                  <div
                    key={tx.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white">
                        {isDeposit ? 'Rechaj (Depo)' : 'Retrè'} · {tx.provider} ·{' '}
                        <span className="font-mono tabular-nums text-emerald-400">
                          {formatHTG(tx.amount)}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-[#a1a1aa]">
                        Jwè: <span className="text-white">{tx.profiles?.username || tx.user_id.slice(0, 8)}</span> ·{' '}
                        <span className="font-mono tabular-nums">{tx.phone}</span> · Ref:{' '}
                        <span className="font-mono">{tx.reference}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          isDeposit
                            ? void handleApproveDeposit(tx)
                            : void handleApproveWithdraw(tx)
                        }
                        className="flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 text-xs font-bold text-white transition whitespace-nowrap"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>{isDeposit ? 'Apwouve Depo' : 'Apwouve Retrè'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReject(tx)}
                        className="flex h-10 items-center gap-1 rounded-lg bg-[#0b0b0d] hover:bg-[#e50914]/20 border border-white/15 hover:border-[#e50914]/50 disabled:opacity-50 px-3 text-xs font-semibold text-white transition whitespace-nowrap"
                      >
                        <span>Rejte</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-6 rounded-xl bg-white hover:bg-white/90 text-[#0b0b0d] text-sm font-bold transition"
          >
            Fèmen
          </button>
        </div>
      </motion.div>
    </div>
  );
}
