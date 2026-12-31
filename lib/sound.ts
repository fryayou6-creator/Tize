'use client';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function attachNodeCleanup(osc: OscillatorNode, gain: GainNode) {
  osc.onended = () => {
    try {
      osc.disconnect();
    } catch {
      // ignore disconnect errors
    }
    try {
      gain.disconnect();
    } catch {
      // ignore disconnect errors
    }
  };
}

export function playSharedTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.08
) {
  const ctx = getContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio errors
  }
}

export function playStoneSound(player: 1 | 2, enabled: boolean) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(player === 1 ? 240 : 320, now);
  osc.frequency.exponentialRampToValueAtTime(player === 1 ? 95 : 135, now + 0.065);

  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

  osc.connect(gain);
  gain.connect(ctx.destination);
  attachNodeCleanup(osc, gain);
  osc.start(now);
  osc.stop(now + 0.085);
}

export function playWinSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    const now = ctx.currentTime + i * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.35);
  });
}

export function playLossSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const notes = [330, 293.66, 220];
  notes.forEach((freq, i) => {
    const now = ctx.currentTime + i * 0.12;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.3);
  });
}

export function playClickSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(620, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  osc.connect(gain);
  gain.connect(ctx.destination);
  attachNodeCleanup(osc, gain);
  osc.start(now);
  osc.stop(now + 0.045);
}
