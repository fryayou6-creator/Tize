'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Trash2, X } from 'lucide-react';
import {
  formatHTG,
  getModeLabel,
  getPlayerName,
  MatchHistoryItem,
} from '@/lib/types';

interface HistoryModalProps {
  history: MatchHistoryItem[];
  onClose: () => void;
  onClearHistory: () => void;
}

export default function HistoryModal({
  history,
  onClose,
  onClearHistory,
}: HistoryModalProps) {
  const netTotal = history.reduce((sum, item) => sum + item.netChange, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 pb-4 border-b border-white/[0.08]">
          <div>
            <p className="text-xs text-[#a1a1aa]">
              {history.length} pati anrejistre
            </p>
            <h2 id="history-modal-title" className="font-display text-2xl font-bold text-white">
              Istwa Pati yo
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

        {history.length > 0 && (
          <div className="px-5 sm:px-6 py-3 bg-[#0b0b0d] border-b border-white/[0.08] flex items-center justify-between text-sm">
            <span className="text-[#a1a1aa]">Bilan total HTG</span>
            <span
              className={`font-mono tabular-nums font-bold ${
                netTotal > 0
                  ? 'text-emerald-400'
                  : netTotal < 0
                  ? 'text-[#e50914]'
                  : 'text-white'
              }`}
            >
              {netTotal > 0 ? '+' : ''}
              {formatHTG(netTotal)}
            </span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-2">
          {history.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-white">
                Ou poko fini okenn pati ankò.
              </p>
              <p className="mt-1 text-xs text-[#a1a1aa]">
                Chak pati ou jwe ap sove otomatikman isit la.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {history.map((item) => {
                const winnerText =
                  item.winner === 'draw'
                    ? 'Egalite'
                    : `${getPlayerName(item.winner)} genyen`;
                return (
                  <div
                    key={item.id}
                    className="py-3.5 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {item.mode === 'bet_online' && item.stake === 0
                          ? 'Pati Prive Gratis (0 HTG)'
                          : getModeLabel(item.mode, item.difficulty)}
                        {item.roomCode ? ` · ${item.roomCode}` : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-[#a1a1aa]">
                        {winnerText} · {item.movesCount} kou ·{' '}
                        {new Date(item.date).toLocaleDateString('fr-HT', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      {item.stake > 0 ? (
                        <>
                          <p
                            className={`font-mono tabular-nums text-sm font-bold ${
                              item.netChange > 0
                                ? 'text-emerald-400'
                                : item.netChange < 0
                                ? 'text-[#e50914]'
                                : 'text-[#a1a1aa]'
                            }`}
                          >
                            {item.netChange > 0 ? '+' : ''}
                            {formatHTG(item.netChange)}
                          </p>
                          <p className="text-xs text-[#a1a1aa] font-mono tabular-nums">
                            Miz {formatHTG(item.stake)}
                          </p>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-[#a1a1aa]">
                          Gratis (0 HTG)
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-white/[0.08] flex items-center justify-between gap-3">
          {history.length > 0 ? (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex h-11 items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-[#a1a1aa] hover:text-[#e50914] transition"
            >
              <Trash2 className="h-4 w-4" />
              <span>Efase istwa</span>
            </button>
          ) : (
            <span />
          )}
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
