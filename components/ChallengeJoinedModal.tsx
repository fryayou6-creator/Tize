'use client';

import React from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Loader2, Play, X } from 'lucide-react';
import { formatHTG, PlayerBadgeInfo, SupabaseRoom } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface ChallengeJoinedModalProps {
  room: SupabaseRoom;
  opponentProfile?: PlayerBadgeInfo | null;
  busy?: boolean;
  error?: string;
  onAccept: () => void;
  onCancel: () => void;
}

export default function ChallengeJoinedModal({
  room,
  opponentProfile,
  busy = false,
  error,
  onAccept,
  onCancel,
}: ChallengeJoinedModalProps) {
  const opponentName =
    opponentProfile?.username || room.guest_username || 'Advèsè';

  return (
    <div
      className="fixed inset-0 z-[58] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="challenge-joined-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm rounded-2xl bg-[#141418] border border-emerald-500/45 p-6 text-center shadow-2xl space-y-5"
      >
        <div className="flex justify-center">
          <PlayerAvatar
            username={opponentName}
            avatarUrl={opponentProfile?.avatar_url}
            size="xl"
            ringClassName="border-emerald-400 ring-4 ring-emerald-400/20"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-400">
            Defi Piblik · Konfimasyon
          </p>
          <h2
            id="challenge-joined-title"
            className="font-display text-lg font-extrabold text-white leading-snug"
          >
            {opponentName} antre nan defi ou a. Èske ou vle jwe?
          </h2>
          <p className="text-xs text-[#a1a1aa]">
            Miz: <span className="font-mono font-bold text-white">{formatHTG(room.stake)}</span>
            {' · '}
            Ganyan an pran:{' '}
            <span className="font-mono font-bold text-emerald-400">
              {formatHTG(room.winner_payout)}
            </span>
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/40 p-3 text-xs text-white text-left">
            <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-12 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-white text-sm font-semibold disabled:opacity-50 transition"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <X className="h-4 w-4" />
            )}
            <span>Anile</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onAccept}
            className="h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-50 text-white text-sm font-bold transition active:scale-[0.98]"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>Jwe</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
