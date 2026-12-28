'use client';

import React from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { formatHTG, PlayerBadgeInfo, SupabaseRoom } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface PendingHostModalProps {
  room: SupabaseRoom;
  hostProfile?: PlayerBadgeInfo | null;
  busy?: boolean;
  error?: string;
  onCancel: () => void;
}

export default function PendingHostModal({
  room,
  hostProfile,
  busy = false,
  error,
  onCancel,
}: PendingHostModalProps) {
  const hostName = hostProfile?.username || room.host_username || 'Kreyatè a';

  return (
    <div
      className="fixed inset-0 z-[58] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-host-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm rounded-2xl bg-[#141418] border border-amber-400/40 p-6 text-center shadow-2xl space-y-5"
      >
        <div className="flex justify-center">
          <PlayerAvatar
            username={hostName}
            avatarUrl={hostProfile?.avatar_url}
            size="xl"
            ringClassName="border-amber-400 ring-4 ring-amber-400/20"
          />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Defi Piblik · An Atant</span>
          </div>
          <h2
            id="pending-host-title"
            className="font-display text-lg font-extrabold text-white leading-snug"
          >
            N ap tann konfimasyon {hostName}...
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

        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-white/10 border border-white/15 text-sm font-semibold text-[#a1a1aa] hover:text-white disabled:opacity-50 transition"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <X className="h-4 w-4" />
          )}
          <span>Anile</span>
        </button>
      </motion.div>
    </div>
  );
}
