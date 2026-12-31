'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Trash2, X } from 'lucide-react';
import {
  BasketMatchHistoryItem,
  formatBasketDifficulty,
} from '@/lib/basket';
import {
  DominoMatchHistoryItem,
  formatDominoModeLabel,
} from '@/lib/domino';
import {
  PenaltyMatchHistoryItem,
  formatPenaltyDifficulty,
} from '@/lib/penalty';
import {
  formatHTG,
  getModeLabel,
  getPlayerName,
  MatchHistoryItem,
} from '@/lib/types';

interface HistoryModalProps {
  history: MatchHistoryItem[];
  dominoHistory?: DominoMatchHistoryItem[];
  basketHistory?: BasketMatchHistoryItem[];
  penaltyHistory?: PenaltyMatchHistoryItem[];
  initialTab?: 'gomoku' | 'domino' | 'basket' | 'penalty';
  onClose: () => void;
  onClearHistory: () => void;
  onClearDominoHistory?: () => void;
  onClearBasketHistory?: () => void;
  onClearPenaltyHistory?: () => void;
}

export default function HistoryModal({
  history,
  dominoHistory = [],
  basketHistory = [],
  penaltyHistory = [],
  initialTab = 'gomoku',
  onClose,
  onClearHistory,
  onClearDominoHistory,
  onClearBasketHistory,
  onClearPenaltyHistory,
}: HistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'gomoku' | 'domino' | 'basket' | 'penalty'>(initialTab);
  const isDomino = activeTab === 'domino';
  const isBasket = activeTab === 'basket';
  const isPenalty = activeTab === 'penalty';

  const gomokuNetTotal = history.reduce((sum, item) => sum + item.netChange, 0);
  const dominoNetTotal = dominoHistory.reduce((sum, item) => sum + item.netChange, 0);
  const currentNetTotal = isDomino ? dominoNetTotal : gomokuNetTotal;
  const currentCount = isPenalty
    ? penaltyHistory.length
    : isBasket
    ? basketHistory.length
    : isDomino
    ? dominoHistory.length
    : history.length;

  const basketWins = basketHistory.filter((item) => item.result === 'win').length;
  const basketBestScore = basketHistory.reduce(
    (max, item) => (item.myScore > max ? item.myScore : max),
    0
  );

  const penaltyWins = penaltyHistory.filter((item) => item.result === 'win').length;
  const penaltyGoals = penaltyHistory.reduce((sum, item) => sum + item.myScore, 0);

  const canClear = isPenalty
    ? Boolean(onClearPenaltyHistory) && penaltyHistory.length > 0
    : isBasket
    ? Boolean(onClearBasketHistory) && basketHistory.length > 0
    : isDomino
    ? Boolean(onClearDominoHistory) && dominoHistory.some((item) => item.source === 'bot')
    : history.length > 0;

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
        className={`w-full sm:max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border ${
          isPenalty
            ? 'border-lime-500/30'
            : isBasket
            ? 'border-orange-500/30'
            : isDomino
            ? 'border-emerald-500/30'
            : 'border-white/10'
        } shadow-2xl overflow-hidden`}
      >
        <div className="p-5 sm:p-6 pb-4 border-b border-white/[0.08] space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p
                className={`text-xs font-medium ${
                  isPenalty
                    ? 'text-lime-400'
                    : isBasket
                    ? 'text-orange-400'
                    : isDomino
                    ? 'text-emerald-400'
                    : 'text-[#a1a1aa]'
                }`}
              >
                {isPenalty
                  ? `${currentCount} pati Pènalte anrejistre`
                  : isBasket
                  ? `${currentCount} pati Basket anrejistre`
                  : isDomino
                  ? `${currentCount} pati Domino anrejistre`
                  : `${currentCount} pati anrejistre`}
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

          <div
            role="tablist"
            aria-label="Chwazi istorik jwèt la"
            className="grid grid-cols-4 gap-1 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gomoku'}
              onClick={() => setActiveTab('gomoku')}
              className={`h-10 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap px-1 ${
                activeTab === 'gomoku'
                  ? 'bg-[#e50914] text-white shadow-sm'
                  : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              Gomoku ({history.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'domino'}
              onClick={() => setActiveTab('domino')}
              className={`h-10 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap px-1 ${
                activeTab === 'domino'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              Domino ({dominoHistory.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'basket'}
              onClick={() => setActiveTab('basket')}
              className={`h-10 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap px-1 ${
                activeTab === 'basket'
                  ? 'bg-orange-500 text-[#0b0b0d] shadow-sm'
                  : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              Basket ({basketHistory.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'penalty'}
              onClick={() => setActiveTab('penalty')}
              className={`h-10 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap px-1 ${
                activeTab === 'penalty'
                  ? 'bg-lime-500 text-[#0b0b0d] shadow-sm'
                  : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              Pènalte ({penaltyHistory.length})
            </button>
          </div>
        </div>

        {currentCount > 0 && (
          <div className="px-5 sm:px-6 py-3 bg-[#0b0b0d] border-b border-white/[0.08] flex items-center justify-between text-sm">
            {isPenalty ? (
              <>
                <span className="text-[#a1a1aa]">
                  Viktwa: <strong className="text-lime-400 font-mono">{penaltyWins}</strong>
                </span>
                <span className="text-[#a1a1aa]">
                  Total gòl:{' '}
                  <strong className="font-mono tabular-nums text-amber-400">
                    {penaltyGoals}
                  </strong>
                </span>
              </>
            ) : isBasket ? (
              <>
                <span className="text-[#a1a1aa]">
                  Viktwa: <strong className="text-orange-400 font-mono">{basketWins}</strong>
                </span>
                <span className="text-[#a1a1aa]">
                  Pi bon skò:{' '}
                  <strong className="font-mono tabular-nums text-amber-400">
                    {basketBestScore} pts
                  </strong>
                </span>
              </>
            ) : (
              <>
                <span className="text-[#a1a1aa]">Bilan total HTG</span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    currentNetTotal > 0
                      ? 'text-emerald-400'
                      : currentNetTotal < 0
                      ? 'text-[#e50914]'
                      : 'text-white'
                  }`}
                >
                  {currentNetTotal > 0 ? '+' : ''}
                  {formatHTG(currentNetTotal)}
                </span>
              </>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-2">
          {isPenalty ? (
            penaltyHistory.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-white">
                  Poko gen pati Pènalte nan istorik ou
                </p>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Chak match Pènalte 1v1 ou jwe kont Bot ap parèt isit la.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {penaltyHistory.map((item) => {
                  const resultLabel =
                    item.result === 'win'
                      ? 'Genyen'
                      : item.result === 'loss'
                      ? 'Pèdi'
                      : 'Egalite';
                  const resultClass =
                    item.result === 'win'
                      ? 'text-lime-400'
                      : item.result === 'loss'
                      ? 'text-[#e50914]'
                      : 'text-amber-400';

                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {item.mode === 'bet_bot'
                            ? 'Pari Pènalte · Lejand'
                            : `Pènalte 1v1 · ${formatPenaltyDifficulty(item.difficulty)}`}
                          {item.wentToSuddenDeath ? ' · Sudden Death' : ''}
                          {item.forfeited ? ' · Abandòn' : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa]">
                          <span className={`font-semibold ${resultClass}`}>
                            {resultLabel}
                          </span>{' '}
                          · Skò <span className="font-mono text-white">{item.myScore}−{item.botScore}</span> ·{' '}
                          {new Date(item.date).toLocaleDateString('fr-HT', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        {item.mode === 'bet_bot' && item.betAmount > 0 ? (
                          <>
                            <p
                              className={`font-mono tabular-nums text-sm font-bold ${
                                item.netChange > 0
                                  ? 'text-emerald-400'
                                  : item.netChange < 0
                                  ? 'text-[#e50914]'
                                  : 'text-amber-400'
                              }`}
                            >
                              {item.netChange > 0 ? '+' : ''}
                              {formatHTG(item.netChange)}
                            </p>
                            <p className="text-xs text-[#a1a1aa] font-mono tabular-nums">
                              Miz {formatHTG(item.betAmount)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-mono tabular-nums text-sm font-bold text-white">
                              {item.myScore} − {item.botScore}
                            </p>
                            <p className="text-xs text-lime-400/90">Gratis</p>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : isBasket ? (
            basketHistory.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-white">
                  Poko gen pati Basket nan istorik ou
                </p>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Chak match Basket 1v1 ou jwe kont Bot ap parèt isit la.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {basketHistory.map((item) => {
                  const resultLabel =
                    item.result === 'win'
                      ? 'Genyen'
                      : item.result === 'loss'
                      ? 'Pèdi'
                      : 'Egalite';
                  const resultClass =
                    item.result === 'win'
                      ? 'text-orange-400'
                      : item.result === 'loss'
                      ? 'text-[#e50914]'
                      : 'text-amber-400';

                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {item.isOnlineMatch
                            ? `${item.isBetMatch ? 'Pari Anliy' : 'Pati Prive Gratis'}${item.roomCode ? ` · ${item.roomCode}` : ''}`
                            : item.isBetMatch
                            ? 'Pari Basket · Lejand'
                            : `Basket 1v1 · ${formatBasketDifficulty(item.difficulty)}`}
                          {item.wentToSuddenDeath ? ' · Sudden Death' : ''}
                          {item.forfeited ? ' · Abandòn' : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa]">
                          <span className={`font-semibold ${resultClass}`}>
                            {resultLabel}
                          </span>{' '}
                          · Skò <span className="font-mono text-white">{item.myScore}−{item.botScore}</span>
                          {item.isOnlineMatch && item.opponentName ? (
                            <>
                              {' '}· kont <span className="text-white">{item.opponentName}</span>
                            </>
                          ) : (
                            !item.forfeited && (
                              <>
                                {' '}· 2pt: <span className="font-mono text-white">{item.twoPointersMade}</span> ·
                                3pt: <span className="font-mono text-amber-400">{item.threePointersMade}</span>
                              </>
                            )
                          )}{' '}
                          ·{' '}
                          {new Date(item.date).toLocaleDateString('fr-HT', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        {item.isBetMatch && typeof item.betAmount === 'number' ? (
                          <>
                            <p
                              className={`font-mono tabular-nums text-sm font-bold ${
                                (item.netChange ?? 0) > 0
                                  ? 'text-emerald-400'
                                  : (item.netChange ?? 0) < 0
                                  ? 'text-[#e50914]'
                                  : 'text-amber-400'
                              }`}
                            >
                              {(item.netChange ?? 0) > 0 ? '+' : ''}
                              {formatHTG(item.netChange ?? 0)}
                            </p>
                            <p className="text-xs text-[#a1a1aa] font-mono tabular-nums">
                              Miz {formatHTG(item.betAmount)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-mono tabular-nums text-sm font-bold text-white">
                              {item.myScore} − {item.botScore}
                            </p>
                            <p className="text-xs text-amber-400/90">Gratis</p>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : isDomino ? (
            dominoHistory.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-white">
                  Poko gen pati Domino nan istorik ou
                </p>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Chak pati Domino ou jwe (kont Bot oswa anliy) ap parèt isit la.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {dominoHistory.map((item) => {
                  const resultLabel =
                    item.result === 'win'
                      ? 'Genyen'
                      : item.result === 'loss'
                      ? 'Pèdi'
                      : 'Egalite';
                  const resultClass =
                    item.result === 'win'
                      ? 'text-emerald-400'
                      : item.result === 'loss'
                      ? 'text-[#e50914]'
                      : 'text-amber-400';

                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {formatDominoModeLabel(item.mode)} · Best of{' '}
                          {item.roundsToWin > 0 ? item.roundsToWin * 2 - 1 : 3}
                          {item.roomCode ? ` · ${item.roomCode}` : item.source === 'bot' ? ' · Kont Bot' : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa]">
                          <span className={`font-semibold ${resultClass}`}>
                            {resultLabel}
                          </span>{' '}
                          · Skò <span className="font-mono text-white">{item.myScore}-{item.opponentScore}</span> ·{' '}
                          {item.opponentName} ·{' '}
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
                          <span className="text-xs font-medium text-emerald-400/90">
                            Gratis (0 HTG)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : history.length === 0 ? (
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
          {canClear ? (
            <button
              type="button"
              onClick={() => {
                if (isPenalty) {
                  onClearPenaltyHistory?.();
                } else if (isBasket) {
                  onClearBasketHistory?.();
                } else if (isDomino) {
                  onClearDominoHistory?.();
                } else {
                  onClearHistory();
                }
              }}
              className="flex h-11 items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-[#a1a1aa] hover:text-[#e50914] transition"
            >
              <Trash2 className="h-4 w-4" />
              <span>
                {isPenalty
                  ? 'Efase istwa Pènalte'
                  : isBasket
                  ? 'Efase istwa Basket'
                  : isDomino
                  ? 'Efase pati lokal yo'
                  : 'Efase istwa'}
              </span>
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
