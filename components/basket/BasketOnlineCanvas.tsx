'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Home,
  Loader2,
  Users,
} from 'lucide-react';
import {
  BasketRoom,
  computeBallisticShotFromCharge,
  COURT,
  formatBasketClock,
} from '@/lib/basket';
import { supabase } from '@/lib/supabase';
import { formatHTG } from '@/lib/types';

interface BasketOnlineCanvasProps {
  room: BasketRoom;
  myUserId: string;
  isActiveTab: boolean;
  isSettling: boolean;
  settleError: string;
  forfeitReason: string | null;
  onForfeitExit: () => void;
  onExitToLobby: () => void;
  onFinishMatch: (hostScore: number, guestScore: number) => void;
  onScoreSnapshot?: (hostScore: number, guestScore: number) => void;
}

interface Actor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  stealCooldown: number;
  shootAnim: number;
  charging: boolean;
  chargePower: number;
  chargeDir: 1 | -1;
}

interface BallState {
  x: number;
  y: number;
  prevY: number;
  vx: number;
  vy: number;
  spin: number;
  owner: 'host' | 'guest' | null;
  lastShooter: 'host' | 'guest' | null;
  shotValue: 2 | 3;
  pickupCooldown: number;
  scoredForCurrentFlight: boolean;
  trail: Array<{ x: number; y: number }>;
  rimTouches: number;
}

interface PopText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface PlayerInputState {
  left: boolean;
  right: boolean;
  jumpPressed: boolean;
  shootHeld: boolean;
  shootReleased: boolean;
  shootActionTap: boolean;
}

interface NetworkStatePacket {
  h: [number, number, number, number, number, number, number, number, number]; // x, y, vx, facing, grounded, shootAnim, charging, chargePower, vy
  g: [number, number, number, number, number, number, number, number, number];
  b: [number, number, number, number, number, number, number]; // x, y, vx, vy, spin, owner(0/1/2), shotVal
  hs: number;
  gs: number;
  tl: number;
  sd: number;
  en: number;
  nl: number;
  nr: number;
  el: number;
  pop?: { x: number; y: number; text: string; color: string };
}

interface OnlineSim {
  host: Actor;
  guest: Actor;
  ball: BallState;
  pops: PopText[];
  netSway: { left: number; right: number };
  hostScore: number;
  guestScore: number;
  timeLeft: number;
  suddenDeath: boolean;
  resetPause: number;
  nextPossession: 'host' | 'guest' | 'center';
  contactContestTimer: number;
  contactContestToggle: boolean;
  elapsed: number;
  ended: boolean;
  pendingNetPop?: { x: number; y: number; text: string; color: string };
}

function createInitialOnlineSim(): OnlineSim {
  return {
    host: {
      x: 118,
      y: COURT.floorY,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      stealCooldown: 0,
      shootAnim: 0,
      charging: false,
      chargePower: 0,
      chargeDir: 1,
    },
    guest: {
      x: 302,
      y: COURT.floorY,
      vx: 0,
      vy: 0,
      facing: -1,
      grounded: true,
      stealCooldown: 0,
      shootAnim: 0,
      charging: false,
      chargePower: 0,
      chargeDir: 1,
    },
    ball: {
      x: COURT.centerX,
      y: 230,
      prevY: 230,
      vx: 0,
      vy: -70,
      spin: 0,
      owner: null,
      lastShooter: null,
      shotValue: 2,
      pickupCooldown: 0,
      scoredForCurrentFlight: false,
      trail: [],
      rimTouches: 0,
    },
    pops: [],
    netSway: { left: 0, right: 0 },
    hostScore: 0,
    guestScore: 0,
    timeLeft: COURT.matchDurationSec,
    suddenDeath: false,
    resetPause: 0,
    nextPossession: 'center',
    contactContestTimer: 0,
    contactContestToggle: false,
    elapsed: 0,
    ended: false,
  };
}

function resetPositions(sim: OnlineSim, possession: 'host' | 'guest' | 'center') {
  sim.host.x = 114;
  sim.host.y = COURT.floorY;
  sim.host.vx = 0;
  sim.host.vy = 0;
  sim.host.facing = 1;
  sim.host.grounded = true;
  sim.host.stealCooldown = 0.25;
  sim.host.shootAnim = 0;
  sim.host.charging = false;
  sim.host.chargePower = 0;
  sim.host.chargeDir = 1;

  sim.guest.x = 306;
  sim.guest.y = COURT.floorY;
  sim.guest.vx = 0;
  sim.guest.vy = 0;
  sim.guest.facing = -1;
  sim.guest.grounded = true;
  sim.guest.stealCooldown = 0.25;
  sim.guest.shootAnim = 0;
  sim.guest.charging = false;
  sim.guest.chargePower = 0;
  sim.guest.chargeDir = 1;

  sim.ball.trail = [];
  sim.ball.scoredForCurrentFlight = false;
  sim.ball.lastShooter = null;
  sim.ball.shotValue = 2;
  sim.ball.pickupCooldown = 0.16;
  sim.ball.spin = 0;
  sim.ball.rimTouches = 0;
  sim.contactContestTimer = 0;

  if (possession === 'host') {
    sim.ball.owner = 'host';
    sim.ball.x = sim.host.x + 19;
    sim.ball.y = sim.host.y - 30;
    sim.ball.prevY = sim.ball.y;
    sim.ball.vx = 0;
    sim.ball.vy = 0;
  } else if (possession === 'guest') {
    sim.ball.owner = 'guest';
    sim.ball.x = sim.guest.x - 19;
    sim.ball.y = sim.guest.y - 30;
    sim.ball.prevY = sim.ball.y;
    sim.ball.vx = 0;
    sim.ball.vy = 0;
  } else {
    sim.ball.owner = null;
    sim.ball.x = COURT.centerX;
    sim.ball.y = 228;
    sim.ball.prevY = 228;
    sim.ball.vx = 0;
    sim.ball.vy = -80;
  }
}

function playBeep(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.075
) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // ignore audio errors
  }
}

export default function BasketOnlineCanvas({
  room,
  myUserId,
  isActiveTab,
  isSettling,
  settleError,
  forfeitReason,
  onForfeitExit,
  onExitToLobby,
  onFinishMatch,
  onScoreSnapshot,
}: BasketOnlineCanvasProps) {
  const isHost = room.host_id === myUserId;
  const myRole: 'host' | 'guest' = isHost ? 'host' : 'guest';
  const oppRole: 'host' | 'guest' = isHost ? 'guest' : 'host';
  const opponentName = isHost
    ? room.guest_username || 'Advèsè'
    : room.host_username || 'Advèsè';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<OnlineSim>(createInitialOnlineSim());
  const localInputRef = useRef<PlayerInputState>({
    left: false,
    right: false,
    jumpPressed: false,
    shootHeld: false,
    shootReleased: false,
    shootActionTap: false,
  });
  const remoteInputRef = useRef<PlayerInputState>({
    left: false,
    right: false,
    jumpPressed: false,
    shootHeld: false,
    shootReleased: false,
    shootActionTap: false,
  });
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const onFinishMatchRef = useRef(onFinishMatch);
  const onScoreSnapshotRef = useRef(onScoreSnapshot);
  const opponentNameRef = useRef(opponentName);
  const reportedRef = useRef(false);

  const [hud, setHud] = useState({
    hostScore: room.host_score,
    guestScore: room.guest_score,
    clockLabel: formatBasketClock(COURT.matchDurationSec),
    timeLow: false,
    suddenDeath: false,
    possession: 'center' as 'host' | 'guest' | 'center',
    isCharging: false,
  });

  const isRoomClosed =
    room.status === 'finished' || room.status === 'forfeited' || room.status === 'draw';
  const isMatchOver = isRoomClosed || forfeitReason !== null;

  useEffect(() => {
    onFinishMatchRef.current = onFinishMatch;
    onScoreSnapshotRef.current = onScoreSnapshot;
    opponentNameRef.current = opponentName;
  }, [onFinishMatch, onScoreSnapshot, opponentName]);

  // Helper: guest pushes current input snapshot to host immediately
  const sendGuestInput = (overrides?: Partial<PlayerInputState>) => {
    if (isHost || !channelRef.current) return;
    const inp = localInputRef.current;
    void channelRef.current.send({
      type: 'broadcast',
      event: 'basket:input',
      payload: {
        left: inp.left,
        right: inp.right,
        shootHeld: inp.shootHeld,
        jumpPressed: overrides?.jumpPressed ?? false,
        shootReleased: overrides?.shootReleased ?? false,
        shootActionTap: overrides?.shootActionTap ?? false,
      },
    });
  };

  // Realtime Broadcast channel strictly scoped to this Basket room ID
  useEffect(() => {
    if (!isActiveTab || !supabase || isMatchOver) return;
    const client = supabase;
    const channel = client.channel(`basket-match-${room.id}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    if (isHost) {
      channel.on('broadcast', { event: 'basket:input' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const p = payload as Record<string, unknown>;
        remoteInputRef.current.left = Boolean(p.left);
        remoteInputRef.current.right = Boolean(p.right);
        remoteInputRef.current.shootHeld = Boolean(p.shootHeld);
        if (p.jumpPressed) remoteInputRef.current.jumpPressed = true;
        if (p.shootReleased) remoteInputRef.current.shootReleased = true;
        if (p.shootActionTap) remoteInputRef.current.shootActionTap = true;
      });
    } else {
      channel.on('broadcast', { event: 'basket:state' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const pkt = payload as NetworkStatePacket;
        const sim = simRef.current;
        if (Array.isArray(pkt.h) && pkt.h.length >= 9) {
          sim.host.x = pkt.h[0];
          sim.host.y = pkt.h[1];
          sim.host.vx = pkt.h[2];
          sim.host.facing = pkt.h[3] >= 0 ? 1 : -1;
          sim.host.grounded = pkt.h[4] === 1;
          sim.host.shootAnim = pkt.h[5];
          sim.host.charging = pkt.h[6] === 1;
          sim.host.chargePower = pkt.h[7];
          sim.host.vy = pkt.h[8];
        }
        if (Array.isArray(pkt.g) && pkt.g.length >= 9) {
          sim.guest.x = pkt.g[0];
          sim.guest.y = pkt.g[1];
          sim.guest.vx = pkt.g[2];
          sim.guest.facing = pkt.g[3] >= 0 ? 1 : -1;
          sim.guest.grounded = pkt.g[4] === 1;
          sim.guest.shootAnim = pkt.g[5];
          sim.guest.charging = pkt.g[6] === 1;
          sim.guest.chargePower = pkt.g[7];
          sim.guest.vy = pkt.g[8];
        }
        if (Array.isArray(pkt.b) && pkt.b.length >= 7) {
          sim.ball.prevY = sim.ball.y;
          sim.ball.x = pkt.b[0];
          sim.ball.y = pkt.b[1];
          sim.ball.vx = pkt.b[2];
          sim.ball.vy = pkt.b[3];
          sim.ball.spin = pkt.b[4];
          sim.ball.owner = pkt.b[5] === 1 ? 'host' : pkt.b[5] === 2 ? 'guest' : null;
          sim.ball.shotValue = pkt.b[6] === 3 ? 3 : 2;
          if (sim.ball.owner === null) {
            sim.ball.trail.push({ x: sim.ball.x, y: sim.ball.y });
            if (sim.ball.trail.length > 12) sim.ball.trail.shift();
          } else {
            sim.ball.trail = [];
          }
        }
        sim.hostScore = pkt.hs;
        sim.guestScore = pkt.gs;
        sim.timeLeft = pkt.tl;
        sim.suddenDeath = pkt.sd === 1;
        sim.ended = pkt.en === 1;
        sim.netSway.left = pkt.nl;
        sim.netSway.right = pkt.nr;
        sim.elapsed = pkt.el;
        if (pkt.pop && pkt.pop.text) {
          sim.pops.push({
            x: pkt.pop.x,
            y: pkt.pop.y,
            text: pkt.pop.text,
            color: pkt.pop.color,
            life: 1.05,
            maxLife: 1.05,
          });
        }
      });
    }

    channel.subscribe();

    return () => {
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [isActiveTab, isHost, isMatchOver, room.id]);

  // Desktop keyboard support
  useEffect(() => {
    if (!isActiveTab || isMatchOver) return;

    const input = localInputRef.current;
    const emitInput = (overrides?: Partial<PlayerInputState>) => {
      if (isHost || !channelRef.current) return;
      void channelRef.current.send({
        type: 'broadcast',
        event: 'basket:input',
        payload: {
          left: input.left,
          right: input.right,
          shootHeld: input.shootHeld,
          jumpPressed: overrides?.jumpPressed ?? false,
          shootReleased: overrides?.shootReleased ?? false,
          shootActionTap: overrides?.shootActionTap ?? false,
        },
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        if (!input.left) {
          input.left = true;
          emitInput();
        }
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        if (!input.right) {
          input.right = true;
          emitInput();
        }
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          input.jumpPressed = true;
          emitInput({ jumpPressed: true });
        }
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) {
          input.shootHeld = true;
          input.shootActionTap = true;
          emitInput({ shootActionTap: true });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        input.left = false;
        emitInput();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        input.right = false;
        emitInput();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (input.shootHeld) {
          input.shootHeld = false;
          input.shootReleased = true;
          emitInput({ shootReleased: true });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      input.left = false;
      input.right = false;
      input.shootHeld = false;
    };
  }, [isActiveTab, isHost, isMatchOver]);

  // Main Canvas 2D loop (host runs physics & broadcasts ~20Hz; guest renders synced state)
  useEffect(() => {
    if (!isActiveTab || isMatchOver) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;
    let netTimer = 0;
    let cancelled = false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(COURT.width * dpr);
    canvas.height = Math.round(COURT.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const addPop = (sim: OnlineSim, x: number, y: number, text: string, color: string) => {
      sim.pops.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
      sim.pendingNetPop = { x, y, text, color };
    };

    const emitStatePacket = (sim: OnlineSim) => {
      const ch = channelRef.current;
      if (!isHost || !ch) return;
      const pkt: NetworkStatePacket = {
        h: [
          Math.round(sim.host.x * 10) / 10,
          Math.round(sim.host.y * 10) / 10,
          Math.round(sim.host.vx),
          sim.host.facing,
          sim.host.grounded ? 1 : 0,
          Math.round(sim.host.shootAnim * 100) / 100,
          sim.host.charging ? 1 : 0,
          Math.round(sim.host.chargePower * 100) / 100,
          Math.round(sim.host.vy),
        ],
        g: [
          Math.round(sim.guest.x * 10) / 10,
          Math.round(sim.guest.y * 10) / 10,
          Math.round(sim.guest.vx),
          sim.guest.facing,
          sim.guest.grounded ? 1 : 0,
          Math.round(sim.guest.shootAnim * 100) / 100,
          sim.guest.charging ? 1 : 0,
          Math.round(sim.guest.chargePower * 100) / 100,
          Math.round(sim.guest.vy),
        ],
        b: [
          Math.round(sim.ball.x * 10) / 10,
          Math.round(sim.ball.y * 10) / 10,
          Math.round(sim.ball.vx),
          Math.round(sim.ball.vy),
          Math.round(sim.ball.spin * 100) / 100,
          sim.ball.owner === 'host' ? 1 : sim.ball.owner === 'guest' ? 2 : 0,
          sim.ball.shotValue,
        ],
        hs: sim.hostScore,
        gs: sim.guestScore,
        tl: Math.round(sim.timeLeft * 100) / 100,
        sd: sim.suddenDeath ? 1 : 0,
        en: sim.ended ? 1 : 0,
        nl: Math.round(sim.netSway.left * 100) / 100,
        nr: Math.round(sim.netSway.right * 100) / 100,
        el: Math.round(sim.elapsed * 100) / 100,
        pop: sim.pendingNetPop,
      };
      sim.pendingNetPop = undefined;
      void ch.send({ type: 'broadcast', event: 'basket:state', payload: pkt });
    };

    const finishMatch = (sim: OnlineSim) => {
      if (sim.ended) return;
      sim.ended = true;
      emitStatePacket(sim);
      playBeep(sim.hostScore === sim.guestScore ? 392 : 587, 0.18, 'triangle', 0.09);
      if (!reportedRef.current) {
        reportedRef.current = true;
        onFinishMatchRef.current(sim.hostScore, sim.guestScore);
      }
    };

    const releaseShot = (sim: OnlineSim, shooter: 'host' | 'guest', power: number) => {
      const actor = shooter === 'host' ? sim.host : sim.guest;
      const shootsRight = shooter === 'host';
      const targetX = shootsRight ? COURT.rightRimCenterX : COURT.leftRimCenterX;
      const targetY = COURT.rimY + 2;
      const startX = actor.x + (shootsRight ? 11 : -11);
      const startY = actor.y - COURT.playerHeight + 2;
      const isThree = shootsRight
        ? actor.x <= COURT.playerThreePtMaxX
        : actor.x >= COURT.botThreePtMinX;

      const spec = computeBallisticShotFromCharge(
        startX,
        startY,
        targetX,
        targetY,
        power,
        COURT.gravityBall,
        isThree,
        !actor.grounded
      );

      const diff = power - spec.sweetSpot;
      if (Math.abs(diff) <= spec.sweetSpotHalfWidth * 0.65) {
        addPop(sim, actor.x, actor.y - 78, 'PÈFÈ!', '#4ade80');
      } else if (diff < -spec.sweetSpotHalfWidth * 1.45) {
        addPop(sim, actor.x, actor.y - 78, 'TWÒ FÈB', '#fca5a5');
      } else if (diff > spec.sweetSpotHalfWidth * 1.45) {
        addPop(sim, actor.x, actor.y - 78, 'TWÒ FÒ', '#fde047');
      }

      sim.ball.owner = null;
      sim.ball.x = startX;
      sim.ball.y = startY;
      sim.ball.prevY = startY;
      sim.ball.vx = spec.vx;
      sim.ball.vy = spec.vy;
      sim.ball.lastShooter = shooter;
      sim.ball.shotValue = isThree ? 3 : 2;
      sim.ball.pickupCooldown = 0.28;
      sim.ball.scoredForCurrentFlight = false;
      sim.ball.trail = [];
      sim.ball.rimTouches = 0;
      sim.ball.spin = shootsRight ? -11 : 11;

      actor.charging = false;
      actor.chargePower = 0;
      actor.chargeDir = 1;
      actor.shootAnim = 0.3;
      playBeep(shootsRight ? 410 : 340, 0.08, 'sine', 0.055);
    };

    const collideCircleWithRim = (ball: BallState, rimX: number, rimY: number) => {
      const dx = ball.x - rimX;
      const dy = ball.y - rimY;
      const minDist = COURT.ballRadius + COURT.rimRadius;
      const distSq = dx * dx + dy * dy;
      if (distSq > 0 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = rimX + nx * minDist;
        ball.y = rimY + ny * minDist;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          const restitution = 0.64;
          ball.vx = (ball.vx - (1 + restitution) * dot * nx) * 0.9;
          ball.vy = (ball.vy - (1 + restitution) * dot * ny) * 0.9;
          ball.spin = -ball.spin * 0.65 + ball.vx * 0.015;
          ball.rimTouches += 1;
          playBeep(205, 0.05, 'square', 0.03);
        }
      }
    };

    const collideWithBackboard = (
      ball: BallState,
      xLeft: number,
      xRight: number,
      yTop: number,
      yBottom: number
    ) => {
      const closestX = Math.max(xLeft, Math.min(ball.x, xRight));
      const closestY = Math.max(yTop, Math.min(ball.y, yBottom));
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < COURT.ballRadius * COURT.ballRadius && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = COURT.ballRadius - dist;
        ball.x += nx * overlap;
        ball.y += ny * overlap;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          const restitution = 0.66;
          ball.vx = (ball.vx - (1 + restitution) * dot * nx) * 0.92;
          ball.vy = (ball.vy - (1 + restitution) * dot * ny) * 0.9;
          ball.spin *= -0.7;
          playBeep(175, 0.05, 'triangle', 0.035);
        }
      }
    };

    const applyActorInput = (
      sim: OnlineSim,
      role: 'host' | 'guest',
      inp: PlayerInputState,
      dt: number
    ) => {
      const actor = role === 'host' ? sim.host : sim.guest;
      const opp = role === 'host' ? sim.guest : sim.host;
      const oppRoleKey: 'host' | 'guest' = role === 'host' ? 'guest' : 'host';
      const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const jump = inp.jumpPressed;
      const released = inp.shootReleased;
      const tap = inp.shootActionTap;
      inp.jumpPressed = false;
      inp.shootReleased = false;
      inp.shootActionTap = false;

      actor.stealCooldown = Math.max(0, actor.stealCooldown - dt);
      actor.shootAnim = Math.max(0, actor.shootAnim - dt);

      actor.vx = moveDir * COURT.playerSpeed * (actor.charging ? 0.55 : 1);
      if (actor.charging) {
        actor.facing = role === 'host' ? 1 : -1;
      } else if (moveDir !== 0) {
        actor.facing = moveDir > 0 ? 1 : -1;
      }

      if (jump && actor.grounded) {
        actor.vy = COURT.playerJumpVy;
        actor.grounded = false;
        playBeep(175, 0.05, 'sine', 0.025);
      }

      if (sim.ball.owner === role) {
        if (inp.shootHeld) {
          if (!actor.charging) {
            actor.charging = true;
            actor.chargePower = 0.12;
            actor.chargeDir = 1;
          } else {
            actor.chargePower += actor.chargeDir * dt * 1.18;
            if (actor.chargePower >= 1) {
              actor.chargePower = 1;
              actor.chargeDir = -1;
            } else if (actor.chargePower <= 0.1) {
              actor.chargePower = 0.1;
              actor.chargeDir = 1;
            }
          }
        } else if (actor.charging || released) {
          releaseShot(sim, role, Math.max(0.14, actor.chargePower || 0.2));
        }
      } else {
        actor.charging = false;
        actor.chargePower = 0;
        actor.chargeDir = 1;
        if (tap && sim.ball.owner === oppRoleKey && actor.stealCooldown <= 0) {
          const dist = Math.hypot(actor.x - opp.x, actor.y - opp.y);
          actor.shootAnim = 0.22;
          actor.stealCooldown = 0.55;
          if (dist < 46) {
            sim.ball.owner = role;
            sim.ball.pickupCooldown = 0.24;
            opp.stealCooldown = 0.85;
            opp.charging = false;
            opp.chargePower = 0;
            addPop(sim, actor.x, actor.y - 74, 'VÒLÈ!', role === 'host' ? '#fbbf24' : '#67e8f9');
            playBeep(480, 0.075, 'triangle', 0.065);
          }
        }
      }
    };

    const stepHostPhysics = (dt: number) => {
      const sim = simRef.current;
      if (sim.ended) return;
      sim.elapsed += dt;

      sim.netSway.left *= Math.pow(0.09, dt);
      sim.netSway.right *= Math.pow(0.09, dt);
      for (let i = sim.pops.length - 1; i >= 0; i--) {
        sim.pops[i].life -= dt;
        sim.pops[i].y -= 34 * dt;
        if (sim.pops[i].life <= 0) sim.pops.splice(i, 1);
      }

      if (sim.resetPause > 0) {
        sim.resetPause -= dt;
        sim.ball.prevY = sim.ball.y;
        sim.ball.vy += COURT.gravityBall * dt;
        sim.ball.x += sim.ball.vx * dt;
        sim.ball.y += sim.ball.vy * dt;
        if (sim.ball.y + COURT.ballRadius > COURT.floorY) {
          sim.ball.y = COURT.floorY - COURT.ballRadius;
          sim.ball.vy = -Math.abs(sim.ball.vy) * 0.45;
          sim.ball.vx *= 0.82;
        }
        if (sim.resetPause <= 0) {
          resetPositions(sim, sim.nextPossession);
        }
        return;
      }

      sim.timeLeft -= dt;
      if (sim.timeLeft <= 0) {
        sim.timeLeft = 0;
        if (sim.hostScore !== sim.guestScore) {
          finishMatch(sim);
          return;
        }
        if (!sim.suddenDeath) {
          sim.suddenDeath = true;
          sim.timeLeft = COURT.suddenDeathSec;
          addPop(sim, COURT.centerX, 155, 'SUDDEN DEATH!', '#f59e0b');
        } else {
          finishMatch(sim);
          return;
        }
      }

      applyActorInput(sim, 'host', localInputRef.current, dt);
      applyActorInput(sim, 'guest', remoteInputRef.current, dt);

      const h = sim.host;
      const g = sim.guest;
      for (const actor of [h, g]) {
        actor.vy += COURT.gravityPlayer * dt;
        actor.x += actor.vx * dt;
        actor.y += actor.vy * dt;
        const minX = COURT.leftWallX + COURT.playerRadius + 14;
        const maxX = COURT.rightWallX - COURT.playerRadius - 14;
        if (actor.x < minX) actor.x = minX;
        if (actor.x > maxX) actor.x = maxX;
        if (actor.y >= COURT.floorY) {
          actor.y = COURT.floorY;
          actor.vy = 0;
          actor.grounded = true;
        }
      }

      // Separation + anti-stuck contact contest
      const sepDx = g.x - h.x;
      const minSep = COURT.playerRadius * 2.15;
      const inCloseContact = Math.abs(sepDx) < 48 && Math.abs(g.y - h.y) < 44;
      if (Math.abs(sepDx) < minSep && Math.abs(g.y - h.y) < 42) {
        const push = (minSep - Math.abs(sepDx)) * 0.55;
        const dir = sepDx >= 0 ? 1 : -1;
        h.x = Math.max(COURT.leftWallX + 30, h.x - dir * push);
        g.x = Math.min(COURT.rightWallX - 30, g.x + dir * push);
      }

      if (inCloseContact && sim.ball.owner !== null) {
        const holder = sim.ball.owner;
        const defender = holder === 'host' ? g : h;
        const holderActor = holder === 'host' ? h : g;
        if (defender.stealCooldown <= 0) {
          sim.contactContestTimer += dt;
          if (sim.contactContestTimer >= 0.58) {
            sim.contactContestTimer = 0;
            const pushDir = sepDx >= 0 ? 1 : -1;
            h.x = Math.max(COURT.leftWallX + 30, h.x - pushDir * 18);
            g.x = Math.min(COURT.rightWallX - 30, g.x + pushDir * 18);
            holderActor.charging = false;
            holderActor.chargePower = 0;

            if (sim.contactContestToggle) {
              const newOwner: 'host' | 'guest' = holder === 'host' ? 'guest' : 'host';
              sim.ball.owner = newOwner;
              sim.ball.pickupCooldown = 0.25;
              holderActor.stealCooldown = 0.95;
              defender.stealCooldown = 0.55;
              defender.shootAnim = 0.22;
              addPop(sim, defender.x, defender.y - 76, 'VÒLÈ!', newOwner === 'host' ? '#fbbf24' : '#67e8f9');
            } else {
              sim.ball.owner = null;
              sim.ball.x = (h.x + g.x) * 0.5;
              sim.ball.y = Math.min(h.y, g.y) - 52;
              sim.ball.prevY = sim.ball.y;
              sim.ball.vx = (holder === 'host' ? -1 : 1) * pushDir * 115;
              sim.ball.vy = -255;
              sim.ball.pickupCooldown = 0.28;
              sim.ball.scoredForCurrentFlight = false;
              sim.ball.trail = [];
              holderActor.stealCooldown = 0.75;
              defender.stealCooldown = 0.75;
              addPop(sim, sim.ball.x, sim.ball.y - 16, 'DEGAJE!', '#fde047');
            }
            sim.contactContestToggle = !sim.contactContestToggle;
          }
        }
      } else {
        sim.contactContestTimer = Math.max(0, sim.contactContestTimer - dt * 2.2);
      }

      const ball = sim.ball;
      ball.prevY = ball.y;
      ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);

      if (ball.owner === 'host') {
        if (h.charging) {
          ball.x = h.x + 12;
          ball.y = h.y - COURT.playerHeight + 8;
        } else {
          const dribble = h.grounded ? Math.abs(Math.sin(sim.elapsed * 11)) * 12 : 0;
          ball.x = h.x + h.facing * 19;
          ball.y = h.y - 30 + dribble;
        }
        ball.vx = h.vx;
        ball.vy = h.vy;
        ball.trail = [];
        ball.spin += h.vx * dt * 0.06;
      } else if (ball.owner === 'guest') {
        if (g.charging) {
          ball.x = g.x - 12;
          ball.y = g.y - COURT.playerHeight + 8;
        } else {
          const dribble = g.grounded ? Math.abs(Math.sin(sim.elapsed * 11 + 1.5)) * 12 : 0;
          ball.x = g.x + g.facing * 19;
          ball.y = g.y - 30 + dribble;
        }
        ball.vx = g.vx;
        ball.vy = g.vy;
        ball.trail = [];
        ball.spin += g.vx * dt * 0.06;
      } else {
        ball.vy += COURT.gravityBall * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.spin += ball.vx * 0.028 * dt;
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 14) ball.trail.shift();

        if (ball.y + COURT.ballRadius > COURT.floorY) {
          ball.y = COURT.floorY - COURT.ballRadius;
          ball.vy = Math.abs(ball.vy) > 90 ? -Math.abs(ball.vy) * 0.72 : 0;
          ball.vx *= 0.87;
        }
        if (ball.y - COURT.ballRadius < 12) {
          ball.y = 12 + COURT.ballRadius;
          ball.vy = Math.abs(ball.vy) * 0.6;
        }
        if (ball.x - COURT.ballRadius < COURT.leftWallX) {
          ball.x = COURT.leftWallX + COURT.ballRadius;
          ball.vx = Math.abs(ball.vx) * 0.72;
        }
        if (ball.x + COURT.ballRadius > COURT.rightWallX) {
          ball.x = COURT.rightWallX - COURT.ballRadius;
          ball.vx = -Math.abs(ball.vx) * 0.72;
        }

        collideWithBackboard(ball, COURT.leftBackboardX, COURT.leftBackboardX + COURT.backboardWidth, COURT.backboardTopY, COURT.backboardBottomY);
        collideWithBackboard(ball, COURT.rightBackboardX - COURT.backboardWidth, COURT.rightBackboardX, COURT.backboardTopY, COURT.backboardBottomY);
        collideCircleWithRim(ball, COURT.leftRimOuterX, COURT.rimY);
        collideCircleWithRim(ball, COURT.leftRimInnerX, COURT.rimY);
        collideCircleWithRim(ball, COURT.rightRimOuterX, COURT.rimY);
        collideCircleWithRim(ball, COURT.rightRimInnerX, COURT.rimY);

        if (!ball.scoredForCurrentFlight && ball.vy > 0 && ball.prevY <= COURT.rimY && ball.y >= COURT.rimY) {
          if (ball.x > COURT.rightRimOuterX + 2 && ball.x < COURT.rightRimInnerX - 2) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'host' ? ball.shotValue : 2;
            const swish = ball.rimTouches === 0;
            sim.hostScore += pts;
            sim.netSway.right = 1.25;
            addPop(sim, COURT.rightRimCenterX, COURT.rimY - 24, swish ? `SWISH +${pts}!` : `+${pts}!`, pts === 3 ? '#fbbf24' : '#ffffff');
            playBeep(pts === 3 ? 660 : 523, 0.14, 'triangle', 0.09);
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'guest';
            sim.resetPause = 0.9;
          } else if (ball.x > COURT.leftRimInnerX + 2 && ball.x < COURT.leftRimOuterX - 2) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'guest' ? ball.shotValue : 2;
            const swish = ball.rimTouches === 0;
            sim.guestScore += pts;
            sim.netSway.left = 1.25;
            addPop(sim, COURT.leftRimCenterX, COURT.rimY - 24, swish ? `SWISH +${pts}!` : `+${pts}!`, '#67e8f9');
            playBeep(pts === 3 ? 620 : 440, 0.14, 'triangle', 0.08);
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'host';
            sim.resetPause = 0.9;
          }
        }

        // Jump blocks
        if (ball.pickupCooldown <= 0.16 && ball.vy < 0 && !ball.scoredForCurrentFlight) {
          if (ball.lastShooter === 'host' && !g.grounded && Math.hypot(ball.x - g.x, ball.y - (g.y - COURT.playerHeight + 10)) < 26) {
            ball.vx = -120;
            ball.vy = -120;
            ball.lastShooter = 'guest';
            addPop(sim, g.x, g.y - 74, 'BLÒKE!', '#67e8f9');
          } else if (ball.lastShooter === 'guest' && !h.grounded && Math.hypot(ball.x - h.x, ball.y - (h.y - COURT.playerHeight + 10)) < 26) {
            ball.vx = 120;
            ball.vy = -120;
            ball.lastShooter = 'host';
            addPop(sim, h.x, h.y - 74, 'BLÒKE!', '#fbbf24');
          }
        }

        if (ball.pickupCooldown <= 0 && !ball.scoredForCurrentFlight) {
          const dh = Math.hypot(ball.x - h.x, ball.y - (h.y - 30));
          const dg = Math.hypot(ball.x - g.x, ball.y - (g.y - 30));
          if (dh < 31 && dh <= dg) {
            ball.owner = 'host';
            ball.pickupCooldown = 0.16;
            ball.trail = [];
          } else if (dg < 31) {
            ball.owner = 'guest';
            ball.pickupCooldown = 0.16;
            ball.trail = [];
          }
        }
      }
    };

    const stepGuestVisuals = (dt: number) => {
      const sim = simRef.current;
      for (let i = sim.pops.length - 1; i >= 0; i--) {
        sim.pops[i].life -= dt;
        sim.pops[i].y -= 34 * dt;
        if (sim.pops[i].life <= 0) sim.pops.splice(i, 1);
      }
    };

    const drawCloud = (cx: number, cy: number, scale: number) => {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
      ctx.beginPath();
      ctx.arc(cx, cy, 16 * scale, 0, Math.PI * 2);
      ctx.arc(cx + 15 * scale, cy - 6 * scale, 20 * scale, 0, Math.PI * 2);
      ctx.arc(cx + 34 * scale, cy - 2 * scale, 15 * scale, 0, Math.PI * 2);
      ctx.arc(cx + 20 * scale, cy + 4 * scale, 14 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawPalmTree = (tx: number, baseY: number, height: number, lean: number) => {
      ctx.save();
      const topX = tx + lean;
      const topY = baseY - height;
      ctx.strokeStyle = 'rgba(67, 41, 31, 0.45)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.quadraticCurveTo(tx + lean * 0.3, baseY - height * 0.55, topX, topY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(22, 101, 52, 0.45)';
      ctx.lineWidth = 4;
      for (const a of [-2.6, -2.0, -1.2, -0.5, 0.25, 0.9]) {
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(
          topX + Math.cos(a) * 18,
          topY + Math.sin(a) * 12 - 6,
          topX + Math.cos(a) * 32,
          topY + Math.sin(a) * 20 + 8
        );
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawCartoonActor = (actor: Actor, isHostActor: boolean, hasBall: boolean) => {
      const jerseyMain = isHostActor ? '#f97316' : '#2563eb';
      const jerseyShade = isHostActor ? '#c2410c' : '#1d4ed8';
      const shortsColor = isHostActor ? '#1c1917' : '#0f172a';
      const accent = isHostActor ? '#fde047' : '#67e8f9';
      const skin = isHostActor ? '#c98856' : '#a36b42';
      const skinShade = isHostActor ? '#a56739' : '#7e4e2d';
      const ink = '#18181b';

      const heightRatio = Math.max(0.32, 1 - (COURT.floorY - actor.y) / 185);
      ctx.save();
      ctx.fillStyle = `rgba(28, 25, 23, ${0.3 * heightRatio})`;
      ctx.beginPath();
      ctx.ellipse(actor.x, COURT.floorY + 3, 22 * heightRatio, 6 * heightRatio, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyBottom = actor.y;
      const torsoTop = actor.y - 45;
      const running = actor.grounded && Math.abs(actor.vx) > 12;
      const stride = running ? Math.sin(simRef.current.elapsed * 16) * 8 : 0;
      const legLift = !actor.grounded ? 5 : 0;
      const bob = running ? -Math.abs(Math.cos(simRef.current.elapsed * 16)) * 2.8 : 0;

      // Back arm
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(actor.x - actor.facing * 9, torsoTop + 7 + bob);
      ctx.lineTo(actor.x - actor.facing * (actor.charging ? 4 : 15), torsoTop + (actor.charging ? -10 : 18) + bob);
      ctx.stroke();
      ctx.strokeStyle = skinShade;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Legs
      const legs = [
        { hipX: actor.x - 5, footX: actor.x - 7 - stride, footY: bodyBottom - 4 - legLift, shade: true },
        { hipX: actor.x + 5, footX: actor.x + 7 + stride, footY: bodyBottom - 4 - legLift * 0.4, shade: false },
      ];
      for (const leg of legs) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(leg.hipX, bodyBottom - 19 + bob);
        ctx.lineTo(leg.footX, leg.footY);
        ctx.stroke();
        ctx.strokeStyle = leg.shade ? skinShade : skin;
        ctx.lineWidth = 5.2;
        ctx.stroke();
        ctx.fillStyle = isHostActor ? '#f97316' : '#0284c7';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(leg.footX - 6 + actor.facing * 2, leg.footY - 3, 14, 7.5, 3.5);
        ctx.fill();
        ctx.stroke();
      }

      // Shorts & Jersey
      ctx.fillStyle = shortsColor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(actor.x - 13, bodyBottom - 26 + bob, 26, 13, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(actor.x - 12, bodyBottom - 16 + bob, 24, 2.5);

      ctx.fillStyle = jerseyMain;
      ctx.beginPath();
      ctx.roundRect(actor.x - 13.5, torsoTop + bob, 27, 22, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = jerseyShade;
      ctx.beginPath();
      ctx.roundRect(actor.x - actor.facing * 12, torsoTop + 2 + bob, 6, 18, 3);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isHostActor ? '10' : '24', actor.x, torsoTop + 13 + bob);

      // Head
      const headX = actor.x;
      const headY = torsoTop - 12 + bob;
      ctx.fillStyle = skin;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(headX, headY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.arc(headX, headY - 4, 13.2, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = isHostActor ? '#f97316' : '#38bdf8';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(headX - 13, headY - 7.5, 26, 5, 2.5);
      ctx.fill();
      ctx.stroke();

      // Eyes
      const eyeBaseX = headX + actor.facing * 4.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(eyeBaseX - 2.5, headY + 1, 3, 3.6, 0, 0, Math.PI * 2);
      ctx.ellipse(eyeBaseX + 4.5, headY + 1, 2.7, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(eyeBaseX - 1.5 + actor.facing * 1.1, headY + 1.2, 1.4, 0, Math.PI * 2);
      ctx.arc(eyeBaseX + 5.2 + actor.facing * 0.9, headY + 1.2, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Tag marker ("OU") above my player
      const isMe = (myRole === 'host' && isHostActor) || (myRole === 'guest' && !isHostActor);
      if (isMe) {
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.6;
        ctx.font = '900 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('OU', headX, headY - 21);
        ctx.fillText('OU', headX, headY - 21);
      }

      // Front arm
      const handX =
        actor.charging || actor.shootAnim > 0
          ? actor.x + actor.facing * (actor.shootAnim > 0 ? 15 : 11)
          : hasBall
          ? actor.x + actor.facing * 18
          : actor.x + actor.facing * 15;
      const handY = actor.charging
        ? torsoTop - 16 + bob
        : actor.shootAnim > 0
        ? torsoTop - 22 + bob
        : torsoTop + (hasBall ? 14 : 18) + bob;

      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(actor.x + actor.facing * 9, torsoTop + 6 + bob);
      ctx.lineTo(handX, handY);
      ctx.stroke();
      ctx.strokeStyle = skin;
      ctx.lineWidth = 5.4;
      ctx.stroke();
      ctx.restore();
    };

    const drawHoop = (side: 'left' | 'right', sway: number) => {
      const isLeft = side === 'left';
      const bbX = isLeft ? COURT.leftBackboardX : COURT.rightBackboardX;
      const rimInner = isLeft ? COURT.leftRimInnerX : COURT.rightRimInnerX;
      const rimOuter = isLeft ? COURT.leftRimOuterX : COURT.rightRimOuterX;
      const minRim = Math.min(rimInner, rimOuter);
      const maxRim = Math.max(rimInner, rimOuter);
      const rimColor = isLeft ? '#3b82f6' : '#ef4444';

      ctx.save();
      const poleX = isLeft ? 8 : COURT.width - 18;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.fillRect(poleX, COURT.backboardTopY + 12, 10, COURT.floorY - (COURT.backboardTopY + 12));
      ctx.fillStyle = isLeft ? '#1d4ed8' : '#ea580c';
      ctx.beginPath();
      ctx.roundRect(poleX - 2, COURT.floorY - 92, 14, 92, 3);
      ctx.fill();
      ctx.stroke();

      const boardLeft = isLeft ? bbX : bbX - COURT.backboardWidth;
      ctx.fillStyle = '#f8fafc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(boardLeft, COURT.backboardTopY, COURT.backboardWidth, COURT.backboardBottomY - COURT.backboardTopY, 3);
      ctx.fill();
      ctx.stroke();

      const swayX = sway * (isLeft ? 9 : -9);
      const netBottomY = COURT.rimY + 34;
      const w = maxRim - minRim;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        ctx.beginPath();
        ctx.moveTo(minRim + 3 + t * (w - 6), COURT.rimY + 2);
        ctx.lineTo(minRim + 10 + t * (w - 20) + swayX, netBottomY);
        ctx.stroke();
      }
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(minRim, COURT.rimY);
      ctx.lineTo(maxRim, COURT.rimY);
      ctx.stroke();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    };

    const drawShotChargeOverlay = (sim: OnlineSim) => {
      const me = myRole === 'host' ? sim.host : sim.guest;
      if (!me.charging || sim.ball.owner !== myRole) return;
      const shootsRight = myRole === 'host';
      const startX = me.x + (shootsRight ? 11 : -11);
      const startY = me.y - COURT.playerHeight + 2;
      const targetX = shootsRight ? COURT.rightRimCenterX : COURT.leftRimCenterX;
      const isThree = shootsRight
        ? me.x <= COURT.playerThreePtMaxX
        : me.x >= COURT.botThreePtMinX;

      const spec = computeBallisticShotFromCharge(
        startX,
        startY,
        targetX,
        COURT.rimY + 2,
        me.chargePower,
        COURT.gravityBall,
        isThree,
        !me.grounded
      );

      ctx.save();
      for (let i = 1; i <= 9; i++) {
        const t = i * 0.055;
        const px = startX + spec.vx * t;
        const py = startY + spec.vy * t + 0.5 * COURT.gravityBall * t * t;
        if (py > COURT.floorY - 6 || px > COURT.rightWallX || px < COURT.leftWallX) break;
        const alpha = 1 - i / 11;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.85})`;
        ctx.beginPath();
        ctx.arc(px, py, 3.6 - i * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }

      const barW = 11;
      const barH = 74;
      const barX = shootsRight
        ? Math.max(COURT.leftWallX + 8, me.x - 36)
        : Math.min(COURT.rightWallX - 19, me.x + 25);
      const barY = Math.max(36, me.y - 102);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 6);
      ctx.fill();
      ctx.stroke();

      const swTopFrac = Math.min(1, spec.sweetSpot + spec.sweetSpotHalfWidth);
      const swBotFrac = Math.max(0, spec.sweetSpot - spec.sweetSpotHalfWidth);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(
        barX + 2,
        barY + barH * (1 - swTopFrac),
        barW - 4,
        Math.max(6, barH * (swTopFrac - swBotFrac))
      );

      const markerY = barY + barH * (1 - Math.max(0, Math.min(1, me.chargePower)));
      const inSweet = Math.abs(me.chargePower - spec.sweetSpot) <= spec.sweetSpotHalfWidth;
      ctx.fillStyle = inSweet ? '#fde047' : '#f97316';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(barX - 3, markerY - 3, barW + 6, 6, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const render = () => {
      const sim = simRef.current;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, COURT.floorY);
      skyGrad.addColorStop(0, '#0ea5e9');
      skyGrad.addColorStop(0.55, '#7dd3fc');
      skyGrad.addColorStop(0.84, '#fed7aa');
      skyGrad.addColorStop(1, '#fdba74');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, COURT.width, COURT.floorY);

      const sunGrad = ctx.createRadialGradient(315, 92, 10, 315, 92, 74);
      sunGrad.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
      sunGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.45)');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(230, 10, 175, 170);

      drawCloud(72, 82, 0.9);
      drawCloud(192, 118, 0.72);
      drawCloud(320, 152, 0.65);

      ctx.fillStyle = 'rgba(51, 65, 85, 0.24)';
      for (const [bx, by, bw, bh] of [
        [20, 355, 42, 117],
        [66, 330, 36, 142],
        [106, 368, 48, 104],
        [162, 344, 42, 128],
        [218, 322, 52, 150],
        [274, 354, 44, 118],
        [324, 336, 38, 136],
        [366, 362, 42, 110],
      ]) {
        ctx.fillRect(bx, by, bw, bh);
      }

      drawPalmTree(44, COURT.floorY - 38, 118, 16);
      drawPalmTree(380, COURT.floorY - 38, 126, -18);

      const floorGrad = ctx.createLinearGradient(0, COURT.floorY, 0, COURT.height);
      floorGrad.addColorStop(0, '#c27a3a');
      floorGrad.addColorStop(0.35, '#a85f25');
      floorGrad.addColorStop(1, '#6f3812');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, COURT.floorY, COURT.width, COURT.height - COURT.floorY);

      ctx.fillStyle = 'rgba(234, 88, 12, 0.35)';
      ctx.fillRect(COURT.leftWallX, COURT.floorY, 82, COURT.height - COURT.floorY);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.35)';
      ctx.fillRect(COURT.rightWallX - 82, COURT.floorY, 82, COURT.height - COURT.floorY);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(COURT.leftWallX, COURT.floorY + 1);
      ctx.lineTo(COURT.rightWallX, COURT.floorY + 1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(COURT.centerX, COURT.floorY);
      ctx.lineTo(COURT.centerX, COURT.height);
      ctx.stroke();

      // 3-point lines for both sides
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(COURT.playerThreePtMaxX, COURT.floorY);
      ctx.lineTo(COURT.playerThreePtMaxX, COURT.floorY + 34);
      ctx.moveTo(COURT.botThreePtMinX, COURT.floorY);
      ctx.lineTo(COURT.botThreePtMinX, COURT.floorY + 34);
      ctx.stroke();

      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 3;
      const oppShort = opponentNameRef.current.slice(0, 8);
      ctx.strokeText(isHost ? 'OU ↓' : `${oppShort} ↓`, COURT.rightRimCenterX, COURT.backboardTopY - 12);
      ctx.fillStyle = '#fde047';
      ctx.fillText(isHost ? 'OU ↓' : `${oppShort} ↓`, COURT.rightRimCenterX, COURT.backboardTopY - 12);
      ctx.strokeText(!isHost ? 'OU ↓' : `${oppShort} ↓`, COURT.leftRimCenterX, COURT.backboardTopY - 12);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(!isHost ? 'OU ↓' : `${oppShort} ↓`, COURT.leftRimCenterX, COURT.backboardTopY - 12);

      drawCartoonActor(sim.host, true, sim.ball.owner === 'host');
      drawCartoonActor(sim.guest, false, sim.ball.owner === 'guest');
      drawShotChargeOverlay(sim);

      // Ball trail & ball
      for (let i = 0; i < sim.ball.trail.length; i++) {
        const pt = sim.ball.trail[i];
        const ratio = (i + 1) / (sim.ball.trail.length + 1);
        ctx.fillStyle = `rgba(255, 255, 255, ${ratio * 0.55})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.5 + ratio * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(sim.ball.x, sim.ball.y);
      ctx.rotate(sim.ball.spin);
      const grad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, COURT.ballRadius);
      grad.addColorStop(0, '#fed7aa');
      grad.addColorStop(0.5, '#f97316');
      grad.addColorStop(1, '#c2410c');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, COURT.ballRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#271409';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      drawHoop('left', sim.netSway.left);
      drawHoop('right', sim.netSway.right);

      if (sim.suddenDeath) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.beginPath();
        ctx.roundRect(COURT.centerX - 148, 16, 296, 26, 8);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SUDDEN DEATH · PWOCHEN PANYEN AN GENYEN', COURT.centerX, 33);
      }

      for (const pop of sim.pops) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
        ctx.font = '900 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4.5;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }
    };

    const tick = (ts: number) => {
      if (cancelled) return;
      const dt = Math.min(0.045, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (isHost) {
        stepHostPhysics(dt);
        netTimer += dt;
        if (netTimer >= 0.05) {
          netTimer = 0;
          emitStatePacket(simRef.current);
        }
      } else {
        stepGuestVisuals(dt);
      }

      render();

      hudTimer += dt;
      if (hudTimer >= 0.08) {
        hudTimer = 0;
        const s = simRef.current;
        onScoreSnapshotRef.current?.(s.hostScore, s.guestScore);
        setHud({
          hostScore: s.hostScore,
          guestScore: s.guestScore,
          clockLabel: formatBasketClock(s.timeLeft),
          timeLow: s.timeLeft <= 10 || s.suddenDeath,
          suddenDeath: s.suddenDeath,
          possession: s.ball.owner ?? 'center',
          isCharging: myRole === 'host' ? s.host.charging : s.guest.charging,
        });
      }

      if (!simRef.current.ended && !cancelled) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isActiveTab, isHost, isMatchOver, myRole]);

  const setDirInput = (dir: 'left' | 'right', active: boolean) => {
    if (localInputRef.current[dir] !== active) {
      localInputRef.current[dir] = active;
      sendGuestInput();
    }
  };

  const triggerJump = () => {
    localInputRef.current.jumpPressed = true;
    sendGuestInput({ jumpPressed: true });
  };

  const handleShootDown = () => {
    localInputRef.current.shootHeld = true;
    localInputRef.current.shootActionTap = true;
    sendGuestInput({ shootActionTap: true });
  };

  const handleShootUp = () => {
    if (localInputRef.current.shootHeld) {
      localInputRef.current.shootHeld = false;
      localInputRef.current.shootReleased = true;
      sendGuestInput({ shootReleased: true });
    }
  };

  const myScore = isHost ? room.status === 'playing' ? hud.hostScore : room.host_score : room.status === 'playing' ? hud.guestScore : room.guest_score;
  const oppScore = isHost ? room.status === 'playing' ? hud.guestScore : room.guest_score : room.status === 'playing' ? hud.hostScore : room.host_score;
  const didIWin = room.winner_id === myUserId;
  const isDraw = room.status === 'draw';
  const iForfeited = forfeitReason !== null || (room.status === 'forfeited' && room.forfeited_by === myUserId);

  return (
    <div className="flex-1 flex flex-col bg-[#0b0b0d] overflow-hidden select-none">
      {/* Compact Scoreboard Header */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#141418] px-3 sm:px-4 py-2">
        <div className="mx-auto max-w-md flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={isMatchOver ? onExitToLobby : onForfeitExit}
            aria-label={isMatchOver ? 'Meni Prensipal' : 'Kite match la'}
            className={`flex h-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold transition ${
              !isMatchOver
                ? 'px-2.5 gap-1 border-[#e50914]/40 bg-[#e50914]/10 text-[#ff6b72] hover:bg-[#e50914]/20'
                : 'w-10 border-white/10 bg-[#0b0b0d] text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!isMatchOver && <span className="hidden sm:inline">Kite</span>}
          </button>

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-center min-w-[46px]">
              <p className="text-[11px] font-semibold text-orange-400">Ou</p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {myScore}
              </p>
            </div>

            <div className="text-center px-3 py-1 rounded-lg bg-[#0b0b0d] border border-amber-500/40">
              <p className={`font-mono tabular-nums text-lg font-black leading-none ${hud.timeLow ? 'text-amber-400' : 'text-white'}`}>
                {hud.clockLabel}
              </p>
              <p className="mt-0.5 text-[10px] font-bold text-amber-400 whitespace-nowrap flex items-center justify-center gap-1">
                <Users className="h-2.5 w-2.5 shrink-0" />
                <span>
                  {hud.suddenDeath
                    ? 'Sudden Death'
                    : room.is_free
                    ? `Prive · ${room.code}`
                    : `Pari · ${formatHTG(room.stake)}`}
                </span>
              </p>
            </div>

            <div className="text-center min-w-[46px]">
              <p className="text-[11px] font-semibold text-sky-400 truncate max-w-[74px]">
                {opponentName}
              </p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {oppScore}
              </p>
            </div>
          </div>

          <div className="w-10 shrink-0" aria-hidden="true" />
        </div>
      </div>

      {/* Portrait Canvas */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 pt-2">
        <div className="relative h-full max-h-full aspect-[420/540] max-w-full rounded-2xl overflow-hidden border border-amber-400/50 bg-[#0ea5e9] shadow-2xl">
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label="Teren Basket 1v1 Anliy"
          />

          {!isMatchOver && hud.possession === myRole && !hud.isCharging && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-lg bg-[#0f172a]/75 px-2.5 py-1 text-[10px] font-bold text-white whitespace-nowrap backdrop-blur-sm">
              Kenbe &laquo;Tire&raquo; epi lage nan zòn vèt la
            </div>
          )}

          {/* End-of-match / Forfeit Overlay — STRICTLY ONLY "Meni Prensipal" (no "Nouvo Pari") */}
          {isMatchOver && (
            <div className="absolute inset-0 bg-black/82 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-[304px] rounded-2xl bg-[#141418] border border-amber-400/45 p-5 text-center shadow-2xl">
                <p className="text-xs font-bold text-amber-400">
                  {room.is_public ? 'Defi Piblik Basket' : `Pati Prive · ${room.code}`}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {iForfeited
                    ? 'Pèdi pa Abandòn'
                    : room.status === 'forfeited' && didIWin
                    ? 'Ou Genyen (Abandòn)!'
                    : isDraw
                    ? 'Egalite!'
                    : didIWin
                    ? 'Ou Genyen!'
                    : `${opponentName} Genyen`}
                </h2>

                {forfeitReason && (
                  <p className="mt-2 text-xs text-[#d4d4d8] leading-relaxed">{forfeitReason}</p>
                )}

                <div className="my-4 py-3 px-4 rounded-xl bg-[#0b0b0d] border border-white/[0.08] flex items-center justify-center gap-6">
                  <div>
                    <p className="text-xs text-orange-400 font-medium">Ou</p>
                    <p className="font-mono tabular-nums text-3xl font-black text-white">
                      {myScore}
                    </p>
                  </div>
                  <span className="text-[#52525b] font-bold">−</span>
                  <div>
                    <p className="text-xs text-sky-400 font-medium truncate max-w-[84px]">
                      {opponentName}
                    </p>
                    <p className="font-mono tabular-nums text-3xl font-black text-white">
                      {oppScore}
                    </p>
                  </div>
                </div>

                {!room.is_free && room.stake > 0 && (
                  <div className="mb-4 py-2.5 px-3 rounded-xl bg-[#0b0b0d] border border-white/[0.08]">
                    {isSettling ? (
                      <p className="text-xs text-amber-300 flex items-center justify-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>N ap mete balans ou ajou...</span>
                      </p>
                    ) : settleError ? (
                      <p className="text-xs text-[#ff6b72]">{settleError}</p>
                    ) : isDraw ? (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Egalite — miz ranbouse</p>
                        <p className="font-mono tabular-nums text-lg font-bold text-amber-400">
                          {formatHTG(room.stake)}
                        </p>
                      </>
                    ) : didIWin ? (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Peman 90% pòt kredite</p>
                        <p className="font-mono tabular-nums text-xl font-black text-emerald-400">
                          +{formatHTG(room.winner_payout)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Miz pèdi</p>
                        <p className="font-mono tabular-nums text-xl font-black text-[#ff5c63]">
                          −{formatHTG(room.stake)}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={onExitToLobby}
                  className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-bold transition flex items-center justify-center gap-2"
                >
                  <Home className="h-4 w-4" />
                  <span>Meni Prensipal</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Touch Controls */}
      <div className="shrink-0 px-3 sm:px-4 pt-3 pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.5rem))] bg-[#0b0b0d]">
        <div className="mx-auto max-w-md grid grid-cols-4 gap-2 sm:gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setDirInput('left', true);
            }}
            onPointerUp={() => setDirInput('left', false)}
            onPointerCancel={() => setDirInput('left', false)}
            onPointerLeave={() => setDirInput('left', false)}
            className="touch-none select-none h-14 min-w-0 px-1.5 rounded-2xl border border-white/15 bg-[#141418] active:bg-orange-500/25 active:border-orange-400 text-white flex flex-col items-center justify-center gap-0.5 transition"
            aria-label="Ale a gòch"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">Gòch</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setDirInput('right', true);
            }}
            onPointerUp={() => setDirInput('right', false)}
            onPointerCancel={() => setDirInput('right', false)}
            onPointerLeave={() => setDirInput('right', false)}
            className="touch-none select-none h-14 min-w-0 px-1.5 rounded-2xl border border-white/15 bg-[#141418] active:bg-orange-500/25 active:border-orange-400 text-white flex flex-col items-center justify-center gap-0.5 transition"
            aria-label="Ale a dwat"
          >
            <ArrowRight className="h-5 w-5 shrink-0" />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">Dwat</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              triggerJump();
            }}
            className="touch-none select-none h-14 min-w-0 px-1.5 rounded-2xl border border-amber-500/35 bg-[#1a1510] active:bg-amber-500/30 text-amber-300 flex flex-col items-center justify-center gap-0.5 transition"
            aria-label="Sote"
          >
            <ArrowUp className="h-5 w-5 shrink-0" />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">Sote</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handleShootDown();
            }}
            onPointerUp={handleShootUp}
            onPointerCancel={handleShootUp}
            onPointerLeave={handleShootUp}
            className={`touch-none select-none h-14 min-w-0 px-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition shadow-lg shadow-orange-950/50 ${
              hud.isCharging
                ? 'bg-amber-400 text-[#0b0b0d] scale-[0.97]'
                : 'bg-orange-500 hover:bg-orange-400 active:scale-[0.97] text-[#0b0b0d]'
            }`}
            aria-label="Tire"
          >
            <CircleDot className="h-5 w-5 shrink-0" />
            <span className="text-[11px] font-black leading-none whitespace-nowrap">
              {hud.possession === oppRole ? 'Vòlè' : hud.isCharging ? 'Lage!' : 'Tire'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
