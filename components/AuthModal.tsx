'use client';

import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  LogOut,
  Save,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, SUPABASE_MISSING_CONFIG_MSG } from '@/lib/supabase';
import {
  signInWithEmail,
  signUpWithEmail,
  updateProfileDetails,
  uploadProfileAvatar,
} from '@/lib/supabase-service';
import { formatHTG, UserProfile } from '@/lib/types';
import PlayerAvatar from './PlayerAvatar';

interface AuthModalProps {
  profile: UserProfile | null;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (profile: UserProfile) => void;
  onProfileUpdated?: (profile: UserProfile) => void;
  onSignOut: () => void;
}

export default function AuthModal({
  profile,
  initialMode = 'login',
  onClose,
  onAuthenticated,
  onProfileUpdated,
  onSignOut,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Signed-in Profile Editor state
  const [editUsername, setEditUsername] = useState(profile?.username ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setProfileError('');
    setProfileSuccess('');

    const cleanName = editUsername.trim();
    if (cleanName.length < 2) {
      setProfileError('Non itilizatè (username) la pa ka vid (minimòm 2 karaktè).');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await updateProfileDetails(
        profile.id,
        { username: cleanName },
        profile.email
      );
      if (res.error || !res.profile) {
        setProfileError(res.error || 'Nou pa rive sove nouvo non itilizatè a.');
        return;
      }
      setEditUsername(res.profile.username);
      onProfileUpdated?.(res.profile);
      setProfileSuccess('Non itilizatè w la mete ajou!');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !profile) return;

    setProfileError('');
    setProfileSuccess('');
    setUploadingAvatar(true);
    try {
      const res = await uploadProfileAvatar(profile.id, file, profile.email);
      if (res.error || !res.profile) {
        setProfileError(
          res.error || 'Nou pa rive upload foto profil la. Eseye ankò.'
        );
        return;
      }
      onProfileUpdated?.(res.profile);
      setProfileSuccess('Foto profil ou a mete ajou!');
    } finally {
      setUploadingAvatar(false);
    }
  };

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
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 p-5 sm:p-6 shadow-2xl max-h-[92dvh] overflow-y-auto"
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
            {/* Avatar Upload Section */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="relative">
                <PlayerAvatar
                  username={editUsername.trim() || profile.username}
                  avatarUrl={profile.avatar_url}
                  size="xl"
                  ringClassName="border-white/20 ring-2 ring-[#e50914]/30"
                />
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  title="Chanje foto profil"
                  aria-label="Chanje foto profil"
                  className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#e50914] hover:bg-[#cc0812] border-2 border-[#141418] text-white shadow-lg disabled:opacity-60 transition"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleAvatarSelected}
                  className="hidden"
                />
              </div>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold text-[#a1a1aa] hover:text-white transition disabled:opacity-50"
              >
                {uploadingAvatar ? 'Ap upload foto a...' : 'Chanje foto profil la (JPG, PNG, WEBP)'}
              </button>
            </div>

            {/* Username Editor Form */}
            <form onSubmit={handleSaveUsername} className="space-y-3">
              <div>
                <label
                  htmlFor="profile-edit-username"
                  className="block text-sm font-medium text-white mb-1.5"
                >
                  Non jwè (Username)
                </label>
                <div className="flex gap-2">
                  <input
                    id="profile-edit-username"
                    type="text"
                    required
                    minLength={2}
                    maxLength={28}
                    value={editUsername}
                    onChange={(e) => {
                      setEditUsername(e.target.value);
                      setProfileError('');
                      setProfileSuccess('');
                    }}
                    placeholder="Antre non jwè w"
                    className="flex-1 h-11 rounded-xl bg-[#0b0b0d] border border-white/15 px-3.5 text-sm text-white focus:border-[#e50914] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingProfile || editUsername.trim() === profile.username}
                    className="h-11 px-4 flex items-center gap-1.5 rounded-xl bg-[#e50914] hover:bg-[#cc0812] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold transition whitespace-nowrap"
                  >
                    {savingProfile ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>Sove</span>
                  </button>
                </div>
              </div>

              {profileError && (
                <div className="flex items-start gap-2 rounded-xl bg-[#e50914]/15 border border-[#e50914]/35 p-3 text-xs text-white leading-relaxed">
                  <AlertCircle className="h-4 w-4 text-[#e50914] shrink-0 mt-0.5" />
                  <span>{profileError}</span>
                </div>
              )}

              {profileSuccess && (
                <div className="flex items-start gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3 text-xs text-emerald-100">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{profileSuccess}</span>
                </div>
              )}
            </form>

            {/* Account summary */}
            <div className="rounded-xl bg-[#0b0b0d] border border-white/[0.08] p-4 space-y-2.5 text-sm">
              {profile.email && (
                <div className="flex justify-between gap-4">
                  <span className="text-[#a1a1aa]">Imèl</span>
                  <span className="text-white truncate">{profile.email}</span>
                </div>
              )}
              <div
                className={`flex justify-between gap-4 ${
                  profile.email ? 'pt-2 border-t border-white/[0.08]' : ''
                }`}
              >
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
