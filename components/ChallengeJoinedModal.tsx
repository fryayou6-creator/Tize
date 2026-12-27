'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Play } from 'lucide-react';
import { formatHTG, PlayerBadgeInfo, SupabaseRoom } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface ChallengeJoinedModalProps {
  room: SupabaseRoom;
  opponentProfile?: PlayerBadgeInfo | null;
  onPlayNow: () => void;
}

export default function ChallengeJoinedModal({
  room,
  opponentProfile,
  onPlayNow,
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
            Advèsè Jwenn!
          </p>
          <h2
            id="challenge-joined-title"
            className="font-display text-lg font-extrabold text-white leading-snug"
          >
            Gen yon moun ki antre nan chanm ou an ({opponentName}). Jwe?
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

        <button
          type="button"
          onClick={onPlayNow}
          className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] text-white text-sm font-bold transition active:scale-[0.98]"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Jwe</span>
        </button>
      </motion.div>
    </div>
  );
}
