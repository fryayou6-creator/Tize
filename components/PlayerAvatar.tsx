'use client';

import React, { useState } from 'react';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface PlayerAvatarProps {
  username?: string | null;
  avatarUrl?: string | null;
  size?: AvatarSize;
  ringClassName?: string;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-20 w-20 text-2xl',
};

function getInitials(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export default function PlayerAvatar({
  username,
  avatarUrl,
  size = 'md',
  ringClassName = 'border-white/15',
  className = '',
}: PlayerAvatarProps) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const safeUrl =
    avatarUrl && avatarUrl.trim().length > 0 && brokenUrl !== avatarUrl
      ? avatarUrl.trim()
      : null;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-[#1d1d24] font-display font-extrabold text-white select-none ${SIZE_CLASSES[size]} ${ringClassName} ${className}`}
      aria-label={username || 'Avatar jwè'}
    >
      {safeUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeUrl}
          alt={username || 'Foto profil'}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setBrokenUrl(avatarUrl ?? null)}
        />
      ) : (
        <span>{getInitials(username)}</span>
      )}
    </span>
  );
}
