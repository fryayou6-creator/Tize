'use client';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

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
        noiseBuffer = null;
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

function getSharedNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.28);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function attachNodeCleanup(...nodes: AudioNode[]) {
  const first = nodes[0] as AudioScheduledSourceNode | undefined;
  if (!first) return;
  first.onended = () => {
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
  };
}

export const BASKET_SOUND_STORAGE_KEY = 'tize_basket_sound_enabled';

export function loadBasketSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(BASKET_SOUND_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveBasketSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BASKET_SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function playSharedTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.08,
  enabled = true
) {
  if (!enabled) return;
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

export function playBasketDribble(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(66, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch {
    // ignore audio errors
  }
}

export function playBasketRimClank(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();
    const jitter = Math.random() * 26 - 13;
    oscA.type = 'triangle';
    oscB.type = 'square';
    oscA.frequency.setValueAtTime(240 + jitter, now);
    oscA.frequency.exponentialRampToValueAtTime(175, now + 0.09);
    oscB.frequency.setValueAtTime(518 + jitter, now);
    oscB.frequency.exponentialRampToValueAtTime(360, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(oscA, oscB, gain);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 0.1);
    oscB.stop(now + 0.09);
  } catch {
    // ignore audio errors
  }
}

export function playBasketBackboardHit(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(102, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.068);
  } catch {
    // ignore audio errors
  }
}

export function playBasketSwish(
  enabled = true,
  isThree = false,
  isSwish = true,
  isOpponent = false
) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Soft filtered net swish
    const noise = ctx.createBufferSource();
    noise.buffer = getSharedNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isSwish ? 2200 : 1550, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.18);
    filter.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(isSwish ? 0.11 : 0.065, now + 0.02);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    attachNodeCleanup(noise, filter, nGain);
    noise.start(now);
    noise.stop(now + 0.22);

    // Subtle score chord (special bright chord for 3-pointers)
    const chord = isOpponent
      ? isThree
        ? [349.23, 293.66]
        : [311.13]
      : isThree
      ? [523.25, 659.25, 783.99, 1046.5]
      : isSwish
      ? [523.25, 659.25]
      : [493.88, 659.25];

    chord.forEach((freq, idx) => {
      const start = now + idx * (isThree ? 0.055 : 0.045);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isOpponent ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(isOpponent ? 0.04 : isThree ? 0.08 : 0.065, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (isThree ? 0.34 : 0.2));
      osc.connect(gain);
      gain.connect(ctx.destination);
      attachNodeCleanup(osc, gain);
      osc.start(start);
      osc.stop(start + (isThree ? 0.36 : 0.22));
    });
  } catch {
    // ignore audio errors
  }
}

export function playBasketBuzzerTick(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(780, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.1);
  } catch {
    // ignore audio errors
  }
}

export function playBasketWhistle(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Authentic short referee whistle with mild warble
    const carrier = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(2680, now);
    carrier.frequency.linearRampToValueAtTime(2560, now + 0.42);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(26, now);
    lfoGain.gain.setValueAtTime(65, now);
    lfo.connect(lfoGain);
    lfoGain.connect(carrier.frequency);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.025);
    gain.gain.setValueAtTime(0.06, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    carrier.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(carrier, lfo, lfoGain, gain);
    carrier.start(now);
    lfo.start(now);
    carrier.stop(now + 0.48);
    lfo.stop(now + 0.48);
  } catch {
    // ignore audio errors
  }
}

export const PENALTY_SOUND_STORAGE_KEY = 'tize_penalty_sound_enabled';

export function loadPenaltySoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(PENALTY_SOUND_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function savePenaltySoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PENALTY_SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function playPenaltyWhistle(enabled = true) {
  playBasketWhistle(enabled);
}

export function playPenaltyKick(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.11);
  } catch {
    // ignore audio errors
  }
}

export function playPenaltyNet(enabled = true, isOpponent = false) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = getSharedNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.24);
    filter.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.12, now + 0.018);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    attachNodeCleanup(noise, filter, nGain);
    noise.start(now);
    noise.stop(now + 0.26);

    const chord = isOpponent ? [330, 261.63] : [523.25, 659.25, 783.99];
    chord.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isOpponent ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isOpponent ? 0.045 : 0.075, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      attachNodeCleanup(osc, gain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  } catch {
    // ignore audio errors
  }
}

export function playPenaltySave(enabled = true, isPlayerSave = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isPlayerSave ? 320 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isPlayerSave ? 540 : 115, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // ignore audio errors
  }
}

export function playPenaltyPost(enabled = true) {
  playBasketRimClank(enabled);
}

export function playPenaltyBuzzer(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.linearRampToValueAtTime(165, now + 0.34);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.38);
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

// Domino Tab Web Audio SFX (shares the single AudioContext & noise buffer)
export function playDominoPlace(enabled = true, isDouble = false) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // 1. Short crisp dry wood/ivory transient click
    const noise = ctx.createBufferSource();
    noise.buffer = getSharedNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isDouble ? 2250 : 1850, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.026);
    filter.Q.value = 2.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(isDouble ? 0.095 : 0.08, now + 0.003);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    attachNodeCleanup(noise, filter, nGain);
    noise.start(now);
    noise.stop(now + 0.036);

    // 2. Subtle woody/ivory body knock (low gain to prevent clipping)
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(isDouble ? 490 : 415, now);
    body.frequency.exponentialRampToValueAtTime(isDouble ? 178 : 152, now + 0.052);
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(isDouble ? 0.095 : 0.082, now + 0.004);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.064);
    body.connect(bGain);
    bGain.connect(ctx.destination);
    attachNodeCleanup(body, bGain);
    body.start(now);
    body.stop(now + 0.07);

    // 3. Light crisp secondary overtone on doubles
    if (isDouble) {
      const start = now + 0.014;
      const tick = ctx.createOscillator();
      const tGain = ctx.createGain();
      tick.type = 'sine';
      tick.frequency.setValueAtTime(840, start);
      tick.frequency.exponentialRampToValueAtTime(560, start + 0.042);
      tGain.gain.setValueAtTime(0.001, start);
      tGain.gain.linearRampToValueAtTime(0.032, start + 0.004);
      tGain.gain.exponentialRampToValueAtTime(0.001, start + 0.048);
      tick.connect(tGain);
      tGain.connect(ctx.destination);
      attachNodeCleanup(tick, tGain);
      tick.start(start);
      tick.stop(start + 0.052);
    }
  } catch {
    // ignore audio errors
  }
}

export function playDominoDraw(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // Soft gentle tap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.058);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc.connect(gain);
    gain.connect(ctx.destination);
    attachNodeCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.074);

    // Very soft brush noise
    const noise = ctx.createBufferSource();
    noise.buffer = getSharedNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(750, now + 0.04);
    filter.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.026, now + 0.009);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.046);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    attachNodeCleanup(noise, filter, nGain);
    noise.start(now);
    noise.stop(now + 0.05);
  } catch {
    // ignore audio errors
  }
}

export function playDominoPass(enabled = true) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const taps = [
      { offset: 0, startFreq: 245, endFreq: 185 },
      { offset: 0.062, startFreq: 198, endFreq: 148 },
    ];
    taps.forEach(({ offset, startFreq, endFreq }) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.036);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.046, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.044);
      osc.connect(gain);
      gain.connect(ctx.destination);
      attachNodeCleanup(osc, gain);
      osc.start(t);
      osc.stop(t + 0.048);
    });
  } catch {
    // ignore audio errors
  }
}

export function playDominoWin(enabled = true, isRoundOnly = false) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const notes = isRoundOnly
      ? [523.25, 659.25, 783.99]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * (isRoundOnly ? 0.065 : 0.075);
      const dur = isRoundOnly ? 0.24 : 0.34;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.072, start + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      attachNodeCleanup(osc, gain);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  } catch {
    // ignore audio errors
  }
}

export function playDominoLoss(enabled = true, isRoundOnly = false) {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const notes = isRoundOnly ? [277.18, 220] : [293.66, 246.94, 196];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.095;
      const dur = isRoundOnly ? 0.2 : 0.26;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.064, start + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      attachNodeCleanup(osc, gain);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  } catch {
    // ignore audio errors
  }
}

