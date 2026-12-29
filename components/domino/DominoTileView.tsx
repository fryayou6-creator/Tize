'use client';

import React from 'react';
import { DominoTile } from '@/lib/domino';

interface DominoTileViewProps {
  tile: DominoTile;
  orientation?: 'vertical' | 'horizontal';
  size?: 'sm' | 'md' | 'lg';
  playable?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

// 3x3 pip positions for standard 0-6 domino faces
const PIP_MAP: Record<number, number[]> = {
  0: [],
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function PipFace({
  value,
  pipSize,
}: {
  value: number;
  pipSize: string;
}) {
  const active = PIP_MAP[value] ?? [];
  const pipColor =
    value === 6
      ? 'bg-[#e50914]'
      : value === 5
      ? 'bg-[#065f46]'
      : 'bg-[#121216]';

  return (
    <div className="grid grid-cols-3 grid-rows-3 w-full h-full place-items-center p-[12%]">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={
            active.includes(idx)
              ? `${pipSize} rounded-full ${pipColor} shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]`
              : `${pipSize} opacity-0`
          }
        />
      ))}
    </div>
  );
}

export default function DominoTileView({
  tile,
  orientation = 'vertical',
  size = 'md',
  playable = false,
  selected = false,
  dimmed = false,
  disabled = false,
  onClick,
  ariaLabel,
}: DominoTileViewProps) {
  const [a, b] = tile;
  const isVertical = orientation === 'vertical';

  const dims =
    size === 'sm'
      ? isVertical
        ? 'w-9 h-[72px]'
        : 'w-[70px] h-9'
      : size === 'lg'
      ? isVertical
        ? 'w-14 h-28'
        : 'w-24 h-12'
      : isVertical
      ? 'w-12 h-24 sm:w-[52px] sm:h-[104px]'
      : 'w-20 h-10 sm:w-[88px] sm:h-11';

  const pipSize =
    size === 'sm'
      ? 'w-1.5 h-1.5'
      : size === 'lg'
      ? 'w-2.5 h-2.5'
      : 'w-2 h-2';

  const interactiveClasses = onClick
    ? disabled
      ? 'cursor-not-allowed'
      : playable
      ? 'cursor-pointer hover:-translate-y-1.5 active:scale-[0.97]'
      : 'cursor-default'
    : '';

  const ringClasses = selected
    ? 'ring-2 ring-emerald-400 -translate-y-2 shadow-[0_10px_22px_rgba(16,185,129,0.35)] border-emerald-400'
    : playable
    ? 'border-emerald-400/70 shadow-[0_6px_16px_rgba(16,185,129,0.18)]'
    : 'border-black/25 shadow-md shadow-black/40';

  const content = (
    <>
      <div className="flex-1 w-full h-full flex items-center justify-center">
        <PipFace value={a} pipSize={pipSize} />
      </div>
      <div
        aria-hidden="true"
        className={
          isVertical
            ? 'h-[1.5px] w-[78%] bg-[#2a2a32]/35 shrink-0'
            : 'w-[1.5px] h-[78%] bg-[#2a2a32]/35 shrink-0'
        }
      />
      <div className="flex-1 w-full h-full flex items-center justify-center">
        <PipFace value={b} pipSize={pipSize} />
      </div>
    </>
  );

  const className = `relative shrink-0 flex ${
    isVertical ? 'flex-col' : 'flex-row'
  } items-center justify-between rounded-lg bg-gradient-to-br from-[#faf8f2] via-[#f0ece2] to-[#e4ded0] border ${dims} ${ringClasses} ${interactiveClasses} ${
    dimmed ? 'opacity-45' : 'opacity-100'
  } transition-all duration-150 select-none`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel ?? `Domino ${a} - ${b}`}
        className={className}
      >
        {content}
      </button>
    );
  }

  return (
    <div aria-label={ariaLabel ?? `Domino ${a} - ${b}`} className={className}>
      {content}
    </div>
  );
}
