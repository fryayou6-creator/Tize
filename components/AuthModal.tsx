'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Loader2, LogOut, X } from 'lucide-react';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import { signInWithEmail, signUpWithEmail } from '@/lib/supabase-service';
import { formatHTG, UserProfile } from '@/lib/types';

interface AuthModalProps {
  profile: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (profile: UserProfile) => void;
  onSignOut: () => void;
}

export default function AuthModal({
  profile,
  onClose,
  onAuthenticated,
  onSignOut,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (!isSupabaseConfigured) {
      setError(SUPABASE_MISSING_CONFIG_MSG);
      return;
    }

    if (!email.trim() || !password) {
      setError('Tanpri antre imèl ou ak modpas ou.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(email, password);
        if (res.error || !res.profile) {
          setError(res.error || 'Nou pa ka konekte w kounye a.');
          return;
        }
        onAuthenticated(res.profile);
        onClose();
      } else {
        const res = await signUpWithEmail(email, password, username);
        if (res.error) {
          setError(res.error);
          return;
        }
        if (res.needsConfirmation) {
          setInfoMsg(
            'Kont ou kreye! Tanpri ouvri imèl ou pou konfime adrès la, epi konekte.'
          );
          setMode('login');
          setPassword('');
          return;
        }
        if (res.profile) {
          onAuthenticated(res.profile);
          onClose();
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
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
            <p className="text-xs font-medium text-[#e50914] mb-1">Kont Supabase</p>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-white">
              {profile
                ? 'Pwofil Ou'
                : mode === 'login'
                ? 'Konekte sou Tizè'
                : 'Kreye yon Kont'}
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

        {profile ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[#a1a1aa]">Non jwè</span>
                <span className="font-bold text-white">{profile.username}</span>
              </div>
              {profile.email && (
                <div className="flex justify-between gap-4">
                  <span className="text-[#a1a1aa]">Imèl</span>
                  <span className="text-white truncate">{profile.email}</span>
                </div>
              )}
              <div className="flex justify-between gap-4 pt-2 border-t border-white/[0.08]">
                <span className="text-[#a1a1aa]">Balans sèvè (HTG)</span>
                <span className="font-mono tabular-nums font-bold text-emerald-400">
                  {formatHTG(profile.balance)}
                </span>
              </div>
              {profile.is_admin && (
                <p className="text-xs text-[#e50914] pt-1">
                  Kont sa a gen aksè Administratè.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#0b0b0d] hover:bg-[#e50914]/15 border border-white/15 hover:border-[#e50914]/50 text-sm font-semibold text-white transition"
            >
              <LogOut className="h-4 w-4" />
              <span>Dekonekte</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {!isSupabaseConfigured && (
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 p-3 text-xs text-amber-200 leading-relaxed">
                <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{SUPABASE_MISSING_CONFIG_MSG}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0b0b0d] p-1 border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMsg('');
                }}
                className={`h-10 rounded-lg text-sm font-semibold transition ${
                  mode === 'login'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Konekte
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                  setInfoMsg('');
                }}
                className={`h-10 rounded-lg text-sm font-semibold transition ${
                  mode === 'signup'
                    ? 'bg-[#e50914] text-white'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Enskri
              </button>
            </div>

            {infoMsg && (
              <div className="flex items-start gap-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3 text-sm text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-username" className="block text-sm font-medium text-white mb-1.5">
                    Non jwè (Username)
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={2}
                    maxLength={28}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Egzanp: JeanTizè"
                    className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-sm text-white focus:border-[#e50914]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-white mb-1.5">
                  Imèl
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ou@egzanp.com"
                  className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-sm text-white focus:border-[#e50914]"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-medium text-white mb-1.5">
                  Modpas
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Omwen 6 karaktè"
                  className="w-full h-12 rounded-xl bg-[#0b0b0d] border border-white/15 px-4 text-sm text-white focus:border-[#e50914]"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-sm text-white">
                  <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !isSupabaseConfigured}
                className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-bold transition active:scale-[0.98]"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{mode === 'login' ? 'Konekte' : 'Kreye Kont Lan'}</span>
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </div>
  );
}
