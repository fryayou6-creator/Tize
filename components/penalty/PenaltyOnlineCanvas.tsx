'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2,
  LogOut,
  Shield,
  Target,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PENALTY_REGULATION_SHOTS,
  PENALTY_ZONES,
  PenaltyCol,
  PenaltyOnlineMatchEvent,
  PenaltyRoom,
  PenaltyShotOutcome,
  PenaltyZone,
  getZoneById,
  resolvePvpPenaltyShot,
} from '@/lib/penalty';
import {
  PenaltyMatchChannelHandle,
  openPenaltyMatchChannel,
} from '@/lib/penalty-service';
import { drawPenaltyGoalkeeper } from '@/lib/penalty-render';
import {
  loadPenaltySoundEnabled,
  playPenaltyKick,
  playPenaltyNet,
  playPenaltySave,
  playPenaltyWhistle,
  savePenaltySoundEnabled,
} from '@/lib/sound';
import { formatHTG } from '@/lib/types';

interface PenaltyOnlineCanvasProps {
  room: PenaltyRoom;
  myUserId: string;
  isSettling: boolean;
  settleError: string;
  forfeitReason: string | null;
  onForfeitExit: () => void;
  onExitToLobby: () => void;
  onFinishMatch: (
    hostScore: number,
    guestScore: number,
    wentToSuddenDeath: boolean
  ) => void;
  onScoreSnapshot?: (
    hostScore: number,
    guestScore: number,
    wentToSuddenDeath: boolean
  ) => void;
}

type OnlineStep = 'picking' | 'waiting_opponent' | 'animating' | 'result_pause' | 'phase_banner' | 'finished';

interface ShotAnimState {
  active: boolean;
  isMyShot: boolean;
  startTime: number;
  durationMs: number;
  targetNormX: number;
  targetNormY: number;
  keeperTargetNormX: number;
  keeperTargetNormY: number;
  keeperTargetCol: PenaltyCol;
  keeperTargetRow: 'high' | 'low';
  outcome: 'goal' | 'saved';
  resolvedAtImpact: boolean;
  impactTime: number;
  postBounceX: number;
  postBounceY: number;
}

interface PopBadge {
  text: string;
  color: string;
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface ImpactRing {
  x: number;
  y: number;
  color: string;
  age: number;
  maxAge: number;
}

interface TrailPoint {
  x: number;
  y: number;
  r: number;
}

interface TurfPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  maxAge: number;
}

interface GoalGeometry {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  backLeft: number;
  backRight: number;
  backTop: number;
  backBottom: number;
  horizonY: number;
  spotX: number;
  spotY: number;
}

const TURN_SECONDS = 12;
const MAX_POPS = 6;
const MAX_RINGS = 4;
const MAX_TRAIL = 10;
const MAX_PUFFS = 8;

function computeGoalGeometry(w: number, h: number): GoalGeometry {
  const goalWidth = Math.min(w * 0.8, 376);
  const goalHeight = Math.min(h * 0.33, goalWidth * 0.44);
  const left = (w - goalWidth) / 2;
  const right = left + goalWidth;
  const top = Math.max(46, h * 0.21);
  const bottom = top + goalHeight;
  const depthInsetX = goalWidth * 0.085;
  const depthInsetTop = goalHeight * 0.14;
  const depthInsetBottom = goalHeight * 0.12;
  return {
    left,
    right,
    top,
    bottom,
    width: goalWidth,
    height: goalHeight,
    backLeft: left + depthInsetX,
    backRight: right - depthInsetX,
    backTop: top + depthInsetTop,
    backBottom: bottom - depthInsetBottom,
    horizonY: bottom - goalHeight * 0.15,
    spotX: w * 0.5,
    spotY: Math.min(h - 34, h * 0.85),
  };
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

function easeInOutQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function getShooterForTurn(turnIndex: number): 'host' | 'guest' {
  if (turnIndex < PENALTY_REGULATION_SHOTS) return 'host';
  if (turnIndex < PENALTY_REGULATION_SHOTS * 2) return 'guest';
  return (turnIndex - PENALTY_REGULATION_SHOTS * 2) % 2 === 0 ? 'host' : 'guest';
}

function renderDotColor(outcome?: PenaltyShotOutcome): string {
  if (!outcome) return 'bg-slate-900 border-cyan-400/20';
  if (outcome === 'goal') {
    return 'bg-cyan-400 border-cyan-100 shadow-[0_0_7px_rgba(34,211,238,0.75)]';
  }
  return 'bg-slate-600 border-slate-400';
}

export default function PenaltyOnlineCanvas({
  room,
  myUserId,
  isSettling,
  settleError,
  forfeitReason,
  onForfeitExit,
  onExitToLobby,
  onFinishMatch,
  onScoreSnapshot,
}: PenaltyOnlineCanvasProps) {
  const isHost = room.host_id === myUserId;
  const myName = isHost ? room.host_username : room.guest_username || 'Ou';
  const oppName = isHost ? room.guest_username || 'Advèsè' : room.host_username;

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadPenaltySoundEnabled()
  );
  const soundEnabledRef = useRef(soundEnabled);

  const [turnIndex, setTurnIndex] = useState(0);
  const [step, setStep] = useState<OnlineStep>('picking');
  const [hostShots, setHostShots] = useState<PenaltyShotOutcome[]>([]);
  const [guestShots, setGuestShots] = useState<PenaltyShotOutcome[]>([]);
  const [isSuddenDeath, setIsSuddenDeath] = useState(false);
  const [myPickedZoneId, setMyPickedZoneId] = useState<string | null>(null);
  const [opponentReady, setOpponentReady] = useState(false);
  const [countdownDisplay, setCountdownDisplay] = useState(TURN_SECONDS);
  const [bannerText, setBannerText] = useState('');
  const [lastCallout, setLastCallout] = useState<{ text: string; color: string } | null>(
    null
  );
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [matchFinishedLocal, setMatchFinishedLocal] = useState(false);

  const hostScore = hostShots.filter((s) => s === 'goal').length;
  const guestScore = guestShots.filter((s) => s === 'goal').length;
  const myScore = isHost ? hostScore : guestScore;
  const oppScore = isHost ? guestScore : hostScore;
  const myShots = isHost ? hostShots : guestShots;
  const oppShots = isHost ? guestShots : hostShots;

  const shooterSide = getShooterForTurn(turnIndex);
  const amIShooter = (isHost && shooterSide === 'host') || (!isHost && shooterSide === 'guest');

  // Refs for 60fps canvas & race-free real-time sync
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const timeoutRefs = useRef<number[]>([]);
  const channelRef = useRef<PenaltyMatchChannelHandle | null>(null);
  const retryIntervalRef = useRef<number | null>(null);

  const turnIndexRef = useRef(0);
  const stepRef = useRef<OnlineStep>('picking');
  const hostShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const guestShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const isSuddenDeathRef = useRef(false);
  const finishSentRef = useRef(false);
  const turnDeadlineRef = useRef(0);
  const resolvedTurnsRef = useRef<Set<number>>(new Set());
  const myPicksRef = useRef<Record<number, string>>({});
  const oppPicksRef = useRef<Record<number, string>>({});
  const amIShooterRef = useRef(amIShooter);
  const onFinishMatchRef = useRef(onFinishMatch);
  const onScoreSnapshotRef = useRef(onScoreSnapshot);

  // Animation refs
  const netRippleRef = useRef(0);
  const flashAlphaRef = useRef(0);
  const flashColorRef = useRef('#06b6d4');
  const keeperIdlePhaseRef = useRef(0);
  const trailRef = useRef<TrailPoint[]>([]);
  const popsRef = useRef<PopBadge[]>([]);
  const ringsRef = useRef<ImpactRing[]>([]);
  const puffsRef = useRef<TurfPuff[]>([]);
  const divePuffSpawnedRef = useRef(false);

  const shotAnimRef = useRef<ShotAnimState>({
    active: false,
    isMyShot: true,
    startTime: 0,
    durationMs: 520,
    targetNormX: 0.5,
    targetNormY: 0.5,
    keeperTargetNormX: 0.5,
    keeperTargetNormY: 0.5,
    keeperTargetCol: 'center',
    keeperTargetRow: 'low',
    outcome: 'goal',
    resolvedAtImpact: false,
    impactTime: 0,
    postBounceX: 0.5,
    postBounceY: 0.5,
  });

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    amIShooterRef.current = amIShooter;
    onFinishMatchRef.current = onFinishMatch;
    onScoreSnapshotRef.current = onScoreSnapshot;
  }, [soundEnabled, amIShooter, onFinishMatch, onScoreSnapshot]);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timeoutRefs.current = timeoutRefs.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutRefs.current.push(id);
    return id;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    for (const id of timeoutRefs.current) window.clearTimeout(id);
    timeoutRefs.current = [];
  }, []);

  const stopPickRetry = useCallback(() => {
    if (retryIntervalRef.current !== null) {
      window.clearInterval(retryIntervalRef.current);
      retryIntervalRef.current = null;
    }
  }, []);

  const addPop = useCallback((text: string, color: string, x: number, y: number) => {
    if (popsRef.current.length >= MAX_POPS) popsRef.current.shift();
    popsRef.current.push({ text, color, x, y, age: 0, maxAge: 1.0 });
  }, []);

  const addRing = useCallback((x: number, y: number, color: string) => {
    if (ringsRef.current.length >= MAX_RINGS) ringsRef.current.shift();
    ringsRef.current.push({ x, y, color, age: 0, maxAge: 0.5 });
  }, []);

  const addTurfBurst = useCallback((x: number, y: number, dir: number) => {
    for (let i = 0; i < 4; i++) {
      if (puffsRef.current.length >= MAX_PUFFS) puffsRef.current.shift();
      puffsRef.current.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 2,
        vx: -dir * (24 + Math.random() * 28),
        vy: -(16 + Math.random() * 22),
        r: 3 + Math.random() * 2.5,
        age: 0,
        maxAge: 0.42 + Math.random() * 0.2,
      });
    }
  }, []);

  const beginTurn = useCallback((idx: number) => {
    stopPickRetry();
    turnIndexRef.current = idx;
    setTurnIndex(idx);
    const shooter = getShooterForTurn(idx);
    amIShooterRef.current = (isHost && shooter === 'host') || (!isHost && shooter === 'guest');
    setMyPickedZoneId(null);
    setOpponentReady(Boolean(oppPicksRef.current[idx]));
    setLastCallout(null);
    setCountdownDisplay(TURN_SECONDS);
    turnDeadlineRef.current = performance.now() + TURN_SECONDS * 1000;
    stepRef.current = 'picking';
    setStep('picking');
  }, [isHost, stopPickRetry]);

  const finishOnlineMatchNow = useCallback(
    (finalHostScore: number, finalGuestScore: number, sd: boolean) => {
      stopPickRetry();
      stepRef.current = 'finished';
      setStep('finished');
      setMatchFinishedLocal(true);
      playPenaltyWhistle(soundEnabledRef.current);
      if (!finishSentRef.current) {
        finishSentRef.current = true;
        onFinishMatchRef.current(finalHostScore, finalGuestScore, sd);
      }
    },
    [stopPickRetry]
  );

  const playTurnResolution = useCallback(
    (params: {
      idx: number;
      shooterZoneId: string;
      keeperZoneId: string;
      outcome: 'goal' | 'saved';
      nextHostScore?: number;
      nextGuestScore?: number;
    }) => {
      const { idx, shooterZoneId, keeperZoneId, outcome } = params;
      if (resolvedTurnsRef.current.has(idx)) return;
      resolvedTurnsRef.current.add(idx);
      stopPickRetry();

      const shooterZone = getZoneById(shooterZoneId);
      const keeperZone = getZoneById(keeperZoneId);
      const turnShooterSide = getShooterForTurn(idx);
      const isMyShot =
        (isHost && turnShooterSide === 'host') || (!isHost && turnShooterSide === 'guest');

      const nextHostShots =
        turnShooterSide === 'host'
          ? [...hostShotsRef.current, outcome]
          : hostShotsRef.current;
      const nextGuestShots =
        turnShooterSide === 'guest'
          ? [...guestShotsRef.current, outcome]
          : guestShotsRef.current;

      hostShotsRef.current = nextHostShots;
      guestShotsRef.current = nextGuestShots;

      const nextHS = nextHostShots.filter((s) => s === 'goal').length;
      const nextGS = nextGuestShots.filter((s) => s === 'goal').length;

      onScoreSnapshotRef.current?.(nextHS, nextGS, isSuddenDeathRef.current);

      stepRef.current = 'animating';
      setStep('animating');

      const animDuration = 510;
      playPenaltyKick(soundEnabledRef.current);
      trailRef.current = [];
      divePuffSpawnedRef.current = false;

      shotAnimRef.current = {
        active: true,
        isMyShot,
        startTime: performance.now(),
        durationMs: animDuration,
        targetNormX: shooterZone.normX,
        targetNormY: shooterZone.normY,
        keeperTargetNormX: keeperZone.normX,
        keeperTargetNormY: keeperZone.normY,
        keeperTargetCol: keeperZone.col,
        keeperTargetRow: keeperZone.row,
        outcome,
        resolvedAtImpact: false,
        impactTime: 0,
        postBounceX: shooterZone.normX + (shooterZone.normX < 0.5 ? -0.18 : 0.18),
        postBounceY: shooterZone.normY + 0.14,
      };

      const badge =
        outcome === 'goal'
          ? {
              text: isMyShot ? 'GÒL!' : `GÒL ${oppName.toUpperCase().slice(0, 8)}`,
              color: isMyShot ? '#22d3ee' : '#cbd5e1',
            }
          : {
              text: isMyShot ? 'BLÒKE!' : 'ARÈ PÈFÈ!',
              color: isMyShot ? '#e2e8f0' : '#38bdf8',
            };

      scheduleTimeout(() => {
        setHostShots(nextHostShots);
        setGuestShots(nextGuestShots);
        setLastCallout(badge);
        stepRef.current = 'result_pause';
        setStep('result_pause');
      }, animDuration + 20);

      scheduleTimeout(() => {
        shotAnimRef.current.active = false;
        const totalDone = idx + 1;

        // Role swap after first 5 shots (Host -> Guest)
        if (totalDone === PENALTY_REGULATION_SHOTS) {
          stepRef.current = 'phase_banner';
          setStep('phase_banner');
          setBannerText(isHost ? 'OU VIN GADYEN!' : 'OU VIN TIRÈ!');
          playPenaltyWhistle(soundEnabledRef.current);
          scheduleTimeout(() => {
            setBannerText('');
            beginTurn(totalDone);
          }, 1150);
          return;
        }

        // End of regulation (5-5 shots completed)
        if (totalDone === PENALTY_REGULATION_SHOTS * 2) {
          if (nextHS !== nextGS) {
            finishOnlineMatchNow(nextHS, nextGS, false);
            return;
          }
          isSuddenDeathRef.current = true;
          setIsSuddenDeath(true);
          onScoreSnapshotRef.current?.(nextHS, nextGS, true);
          stepRef.current = 'phase_banner';
          setStep('phase_banner');
          setBannerText('SUDDEN DEATH!');
          playPenaltyWhistle(soundEnabledRef.current);
          scheduleTimeout(() => {
            setBannerText('');
            beginTurn(totalDone);
          }, 1150);
          return;
        }

        // Sudden Death check ONLY after both Host & Guest shoot the pair
        if (
          totalDone > PENALTY_REGULATION_SHOTS * 2 &&
          (totalDone - PENALTY_REGULATION_SHOTS * 2) % 2 === 0
        ) {
          if (nextHS !== nextGS) {
            finishOnlineMatchNow(nextHS, nextGS, true);
            return;
          }
          stepRef.current = 'phase_banner';
          setStep('phase_banner');
          setBannerText('EGALITE · PWOSÈN TOU!');
          scheduleTimeout(() => {
            setBannerText('');
            beginTurn(totalDone);
          }, 950);
          return;
        }

        beginTurn(totalDone);
      }, 1360);
    },
    [beginTurn, finishOnlineMatchNow, isHost, oppName, scheduleTimeout, stopPickRetry]
  );

  const tryResolveTurn = useCallback(
    (idx: number) => {
      if (resolvedTurnsRef.current.has(idx)) return;
      const myZoneId = myPicksRef.current[idx];
      const oppZoneId = oppPicksRef.current[idx];
      if (!myZoneId || !oppZoneId) return;

      const turnShooterSide = getShooterForTurn(idx);
      const shooterZoneId =
        (isHost && turnShooterSide === 'host') || (!isHost && turnShooterSide === 'guest')
          ? myZoneId
          : oppZoneId;
      const keeperZoneId = shooterZoneId === myZoneId ? oppZoneId : myZoneId;
      const outcome = resolvePvpPenaltyShot(
        getZoneById(shooterZoneId),
        getZoneById(keeperZoneId)
      );

      // Host also emits turn_resolve for extra safety against missed packets
      if (isHost) {
        const nextHS =
          hostShotsRef.current.filter((s) => s === 'goal').length +
          (turnShooterSide === 'host' && outcome === 'goal' ? 1 : 0);
        const nextGS =
          guestShotsRef.current.filter((s) => s === 'goal').length +
          (turnShooterSide === 'guest' && outcome === 'goal' ? 1 : 0);
        void channelRef.current?.send({
          type: 'turn_resolve',
          roomId: room.id,
          turnIndex: idx,
          shooterZoneId,
          keeperZoneId,
          outcome,
          hostScore: nextHS,
          guestScore: nextGS,
          wentToSuddenDeath: isSuddenDeathRef.current,
        });
      }

      playTurnResolution({
        idx,
        shooterZoneId,
        keeperZoneId,
        outcome,
      });
    },
    [isHost, playTurnResolution, room.id]
  );

  const submitMyPick = useCallback(
    (zone: PenaltyZone) => {
      const idx = turnIndexRef.current;
      if (
        stepRef.current !== 'picking' ||
        resolvedTurnsRef.current.has(idx) ||
        myPicksRef.current[idx]
      ) {
        return;
      }

      myPicksRef.current[idx] = zone.id;
      setMyPickedZoneId(zone.id);
      stepRef.current = 'waiting_opponent';
      setStep('waiting_opponent');

      const role: 'shooter' | 'keeper' = amIShooterRef.current ? 'shooter' : 'keeper';
      const payload: PenaltyOnlineMatchEvent = {
        type: 'turn_pick',
        roomId: room.id,
        turnIndex: idx,
        senderId: myUserId,
        role,
        zoneId: zone.id,
        sentAt: Date.now(),
      };

      void channelRef.current?.send(payload);
      stopPickRetry();
      retryIntervalRef.current = window.setInterval(() => {
        if (resolvedTurnsRef.current.has(idx) || turnIndexRef.current !== idx) {
          stopPickRetry();
          return;
        }
        void channelRef.current?.send({ ...payload, sentAt: Date.now() });
      }, 1300);

      tryResolveTurn(idx);
    },
    [myUserId, room.id, stopPickRetry, tryResolveTurn]
  );

  // Sync terminal room status (e.g. opponent forfeited mid-match)
  const roomTerminal =
    room.status === 'finished' || room.status === 'forfeited' || room.status === 'draw';
  const showEndModal = matchFinishedLocal || roomTerminal || Boolean(forfeitReason);

  useEffect(() => {
    if (!roomTerminal) return;
    stopPickRetry();
    stepRef.current = 'finished';
  }, [roomTerminal, stopPickRetry]);

  // Open isolated Realtime broadcast channel for 1v1 Penalty turn sync
  useEffect(() => {
    turnDeadlineRef.current = performance.now() + TURN_SECONDS * 1000;
    const whistleTimer = window.setTimeout(() => {
      playPenaltyWhistle(soundEnabledRef.current);
    }, 180);

    const handle = openPenaltyMatchChannel(room.id, (evt) => {
      if (evt.type === 'turn_pick') {
        if (evt.senderId === myUserId) return;
        oppPicksRef.current[evt.turnIndex] = evt.zoneId;
        if (evt.turnIndex === turnIndexRef.current) {
          setOpponentReady(true);
        }
        tryResolveTurn(evt.turnIndex);
        return;
      }

      if (evt.type === 'turn_resolve') {
        if (evt.turnIndex !== turnIndexRef.current) return;
        playTurnResolution({
          idx: evt.turnIndex,
          shooterZoneId: evt.shooterZoneId,
          keeperZoneId: evt.keeperZoneId,
          outcome: evt.outcome,
          nextHostScore: evt.hostScore,
          nextGuestScore: evt.guestScore,
        });
      }
    });

    channelRef.current = handle;

    return () => {
      window.clearTimeout(whistleTimer);
      stopPickRetry();
      clearAllTimeouts();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      handle.close();
      if (channelRef.current === handle) channelRef.current = null;
      trailRef.current = [];
      popsRef.current = [];
      ringsRef.current = [];
      puffsRef.current = [];
    };
  }, [clearAllTimeouts, myUserId, playTurnResolution, room.id, stopPickRetry, tryResolveTurn]);

  // 60fps Canvas Loop (Electric Cyan / Night Stadium Blue + Natural Green Turf + Clean Goal)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTimerUiSync = 0;
    lastFrameRef.current = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(260, Math.floor(canvas.clientWidth));
      const cssH = Math.max(300, Math.floor(canvas.clientHeight));
      const targetW = Math.floor(cssW * dpr);
      const targetH = Math.floor(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const g = computeGoalGeometry(cssW, cssH);
      keeperIdlePhaseRef.current += dt * 3.2;
      netRippleRef.current = Math.max(0, netRippleRef.current - dt * 1.45);
      flashAlphaRef.current = Math.max(0, flashAlphaRef.current - dt * 2.2);

      // Turn countdown while picking (defaults to center-low if time runs out)
      if (stepRef.current === 'picking' || stepRef.current === 'waiting_opponent') {
        const remainingMs = Math.max(0, turnDeadlineRef.current - now);
        if (now - lastTimerUiSync > 80) {
          lastTimerUiSync = now;
          setCountdownDisplay(remainingMs / 1000);
        }
        if (remainingMs <= 0 && stepRef.current === 'picking') {
          submitMyPick(PENALTY_ZONES[4]);
        }
      }

      // 1. Night stadium sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, g.horizonY);
      skyGrad.addColorStop(0, '#020612');
      skyGrad.addColorStop(0.52, '#061a36');
      skyGrad.addColorStop(1, '#0c345e');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cssW, g.horizonY + 8);

      // Floodlight beams
      const drawLightBeam = (lx: number, dir: number) => {
        const beamGrad = ctx.createLinearGradient(
          lx,
          18,
          lx + dir * cssW * 0.38,
          g.bottom + 60
        );
        beamGrad.addColorStop(0, 'rgba(224, 242, 254, 0.28)');
        beamGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.09)');
        beamGrad.addColorStop(1, 'rgba(6, 182, 212, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(lx - 11, 18);
        ctx.lineTo(lx + 11, 18);
        ctx.lineTo(lx + dir * cssW * 0.64 + 84, g.bottom + 68);
        ctx.lineTo(lx + dir * cssW * 0.16 - 72, g.bottom + 68);
        ctx.closePath();
        ctx.fill();
      };
      drawLightBeam(cssW * 0.12, 1);
      drawLightBeam(cssW * 0.88, -1);

      // Floodlight towers
      const drawTower = (tx: number, phaseOffset: number) => {
        ctx.fillStyle = '#081a30';
        ctx.fillRect(tx - 2.5, 22, 5, Math.max(20, g.top - 32));
        const twinkle = 0.88 + Math.sin(now * 0.004 + phaseOffset) * 0.12;
        const halo = ctx.createRadialGradient(tx, 22, 2, tx, 22, 62);
        halo.addColorStop(0, `rgba(240, 249, 255, ${(0.82 * twinkle).toFixed(3)})`);
        halo.addColorStop(0.32, `rgba(56, 189, 248, ${(0.28 * twinkle).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(12, 74, 110, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(tx, 22, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0a2240';
        drawRoundedRect(ctx, tx - 16, 15, 32, 13, 3);
        ctx.fill();
        ctx.fillStyle = '#f0f9ff';
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 4; c++) {
            ctx.fillRect(tx - 12 + c * 7, 17.5 + r * 4.5, 4.5, 2.8);
          }
        }
      };
      drawTower(cssW * 0.12, 0);
      drawTower(cssW * 0.88, 1.8);

      // Crowd tier + electric cyan ribbon
      const crowdTop = Math.max(42, g.top - 36);
      ctx.fillStyle = '#040c1a';
      ctx.beginPath();
      ctx.moveTo(0, crowdTop + 10);
      ctx.quadraticCurveTo(cssW * 0.5, crowdTop - 10, cssW, crowdTop + 10);
      ctx.lineTo(cssW, g.horizonY + 4);
      ctx.lineTo(0, g.horizonY + 4);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, crowdTop + 26);
      ctx.quadraticCurveTo(cssW * 0.5, crowdTop + 13, cssW, crowdTop + 26);
      ctx.stroke();

      for (let i = 0; i < 46; i++) {
        const px = ((i * 71) % 100) * 0.01 * cssW;
        const py =
          crowdTop + 10 + ((i * 29) % Math.max(12, Math.floor(g.horizonY - crowdTop - 16)));
        ctx.fillStyle =
          i % 6 === 0
            ? 'rgba(34, 211, 238, 0.42)'
            : i % 4 === 0
            ? 'rgba(186, 230, 253, 0.26)'
            : 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(px, py, 2.4, 2.4);
      }

      // Electric cyan LED perimeter board
      const adH = 14;
      const adY = g.horizonY - adH;
      ctx.fillStyle = '#041226';
      ctx.fillRect(0, adY, cssW, adH);
      const boardGrad = ctx.createLinearGradient(0, adY, cssW, adY);
      boardGrad.addColorStop(0, '#0369a1');
      boardGrad.addColorStop(0.5, '#22d3ee');
      boardGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = boardGrad;
      ctx.fillRect(0, adY + 2, cssW, adH - 4);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      for (let b = 0; b < 5; b++) {
        ctx.fillRect(b * (cssW / 5) + 10, adY + 4, cssW / 5 - 24, adH - 8);
      }

      // 2. Natural green mowed grass turf
      const grassH = cssH - g.horizonY;
      const stripeCount = 9;
      for (let i = 0; i < stripeCount; i++) {
        const y0 = g.horizonY + Math.pow(i / stripeCount, 1.24) * grassH;
        const y1 = g.horizonY + Math.pow((i + 1) / stripeCount, 1.24) * grassH;
        ctx.fillStyle = i % 2 === 0 ? '#106031' : '#15763d';
        ctx.fillRect(0, y0, cssW, y1 - y0 + 1);
      }

      const turfSheen = ctx.createRadialGradient(
        cssW * 0.5,
        g.bottom + 24,
        18,
        cssW * 0.5,
        g.bottom + 55,
        cssW * 0.74
      );
      turfSheen.addColorStop(0, 'rgba(224, 242, 254, 0.16)');
      turfSheen.addColorStop(1, 'rgba(2, 6, 23, 0.34)');
      ctx.fillStyle = turfSheen;
      ctx.fillRect(0, g.horizonY, cssW, grassH);

      // Chalk pitch lines
      ctx.strokeStyle = 'rgba(240, 253, 244, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, g.bottom);
      ctx.lineTo(cssW, g.bottom);
      ctx.stroke();

      const boxTopInset = g.width * 0.08;
      const boxBottomY = g.bottom + (g.spotY - g.bottom) * 0.35;
      const boxSpread = g.width * 0.15;
      ctx.beginPath();
      ctx.moveTo(g.left - boxTopInset, g.bottom);
      ctx.lineTo(g.left - boxTopInset - boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset + boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset, g.bottom);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.ellipse(g.spotX, g.spotY + 2, 11, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. Clean 3D Goal & reactive woven net (NO targets/labels inside)
      const innerGrad = ctx.createLinearGradient(0, g.top, 0, g.bottom);
      innerGrad.addColorStop(0, 'rgba(2, 8, 23, 0.68)');
      innerGrad.addColorStop(0.6, 'rgba(4, 18, 38, 0.44)');
      innerGrad.addColorStop(1, 'rgba(6, 36, 24, 0.28)');
      ctx.fillStyle = innerGrad;
      ctx.fillRect(g.left, g.top, g.width, g.height);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(g.left, g.top);
      ctx.lineTo(g.backLeft, g.backTop);
      ctx.lineTo(g.backLeft, g.backBottom);
      ctx.lineTo(g.left, g.bottom);
      ctx.moveTo(g.right, g.top);
      ctx.lineTo(g.backRight, g.backTop);
      ctx.lineTo(g.backRight, g.backBottom);
      ctx.lineTo(g.right, g.bottom);
      ctx.moveTo(g.backLeft, g.backTop);
      ctx.lineTo(g.backRight, g.backTop);
      ctx.moveTo(g.backLeft, g.backBottom);
      ctx.lineTo(g.backRight, g.backBottom);
      ctx.stroke();

      const ripple = netRippleRef.current;
      const anim = shotAnimRef.current;
      const impactPxX = g.left + anim.targetNormX * g.width;
      const impactPxY = g.top + anim.targetNormY * g.height;
      const rippleWave = (x: number, y: number) => {
        if (ripple <= 0.01) return { dx: 0, dy: 0 };
        const dist = Math.hypot(x - impactPxX, y - impactPxY);
        const falloff = Math.exp(-dist * 0.012);
        const wave = Math.sin(dist * 0.085 - now * 0.032) * falloff * ripple * 12;
        const bulgeX = ((x - impactPxX) / Math.max(24, dist)) * falloff * ripple * 11;
        const bulgeY = ((y - impactPxY) / Math.max(24, dist)) * falloff * ripple * 7;
        return { dx: wave * 0.65 + bulgeX, dy: wave * 0.45 + bulgeY };
      };

      const bw = g.backRight - g.backLeft;
      const bh = g.backBottom - g.backTop;
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.3)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 14; i++) {
        const bx = g.backLeft + (i / 14) * bw;
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) {
          const by = g.backTop + (s / 6) * bh;
          const off = rippleWave(bx, by);
          if (s === 0) ctx.moveTo(bx + off.dx, by + off.dy);
          else ctx.lineTo(bx + off.dx, by + off.dy);
        }
        ctx.stroke();
      }
      for (let j = 0; j <= 7; j++) {
        const by = g.backTop + (j / 7) * bh;
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const bx = g.backLeft + (s / 10) * bw;
          const off = rippleWave(bx, by);
          if (s === 0) ctx.moveTo(bx + off.dx, by + off.dy);
          else ctx.lineTo(bx + off.dx, by + off.dy);
        }
        ctx.stroke();
      }

      // 4. Articulated goalkeeper
      let kX = g.left + g.width * 0.5;
      let kY = g.bottom - 2;
      let kTilt = 0;
      let reachX = 0;
      let reachY = 0;
      let diveProgress = 0;

      if (anim.active) {
        const progress = Math.min(1, (now - anim.startTime) / anim.durationMs);
        diveProgress = easeOutCubic(Math.min(1, progress * 1.2));
        const targetKX = g.left + anim.keeperTargetNormX * g.width;
        kX =
          g.left +
          g.width * 0.5 +
          (targetKX - (g.left + g.width * 0.5)) * diveProgress;

        if (anim.keeperTargetCol !== 'center') {
          const sign = anim.keeperTargetCol === 'left' ? -1 : 1;
          const jumpArc = Math.sin(Math.min(1, diveProgress) * Math.PI * 0.7);
          const jumpHeight =
            anim.keeperTargetRow === 'high' ? g.height * 0.44 : g.height * 0.19;
          kY = g.bottom - 2 - jumpArc * jumpHeight;
          kTilt =
            sign * (anim.keeperTargetRow === 'high' ? 1.26 : 1.44) * diveProgress;
          reachX = sign * 8 * diveProgress;
          reachY = anim.keeperTargetRow === 'high' ? -14 * diveProgress : -3 * diveProgress;
          if (!divePuffSpawnedRef.current && progress > 0.18) {
            divePuffSpawnedRef.current = true;
            addTurfBurst(g.left + g.width * 0.5, g.bottom, sign);
          }
        } else if (anim.keeperTargetRow === 'high') {
          const jumpArc = Math.sin(Math.min(1, diveProgress) * Math.PI * 0.65);
          kY = g.bottom - 2 - jumpArc * g.height * 0.36;
          reachY = -10 * diveProgress;
        } else {
          kY = g.bottom + 2 * diveProgress;
        }
      } else {
        kX += Math.sin(keeperIdlePhaseRef.current) * 6.5;
        kY += Math.abs(Math.sin(keeperIdlePhaseRef.current * 2)) * -2.0;
      }

      const keeperAirHeight = Math.max(0, g.bottom - 2 - kY);
      const keeperShadowScale = Math.max(0.55, 1 - keeperAirHeight / (g.height * 0.9));
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.38 * keeperShadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        kX + reachX * 0.4,
        g.bottom + 2,
        (26 + diveProgress * (anim.keeperTargetCol === 'center' ? 2 : 16)) *
          keeperShadowScale,
        6.2 * keeperShadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      for (let i = puffsRef.current.length - 1; i >= 0; i--) {
        const pf = puffsRef.current[i];
        pf.age += dt;
        if (pf.age >= pf.maxAge) {
          puffsRef.current.splice(i, 1);
          continue;
        }
        pf.x += pf.vx * dt;
        pf.y += pf.vy * dt;
        pf.vy += 45 * dt;
        const pAlpha = (1 - pf.age / pf.maxAge) * 0.45;
        ctx.fillStyle = `rgba(220, 252, 231, ${pAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pf.x, pf.y, pf.r + pf.age * 4, 0, Math.PI * 2);
        ctx.fill();
      }

      const liveBallX = anim.active ? g.left + anim.targetNormX * g.width : g.spotX;
      const liveBallY = anim.active ? g.top + anim.targetNormY * g.height : g.spotY;
      drawPenaltyGoalkeeper({
        ctx,
        x: kX + reachX,
        y: kY + reachY,
        goalHeight: g.height,
        tilt: kTilt,
        diveProgress,
        diveCol: anim.active ? anim.keeperTargetCol : 'center',
        diveRow: anim.active ? anim.keeperTargetRow : 'low',
        idlePhase: keeperIdlePhaseRef.current,
        isPlayerKeeper: !amIShooterRef.current,
        difficulty: 'medium',
        lookDx: (liveBallX - kX) / Math.max(60, g.width * 0.45),
        lookDy: (liveBallY - (kY - 40)) / Math.max(60, g.height * 0.8),
      });

      // Metallic goalposts & crossbar
      const drawMetalBar = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        isVertical: boolean
      ) => {
        const grad = isVertical
          ? ctx.createLinearGradient(x1 - 4.5, y1, x1 + 4.5, y1)
          : ctx.createLinearGradient(x1, y1 - 4.5, x1, y1 + 4.5);
        grad.addColorStop(0, '#94a3b8');
        grad.addColorStop(0.32, '#ffffff');
        grad.addColorStop(0.65, '#f1f5f9');
        grad.addColorStop(1, '#64748b');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 8.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };
      drawMetalBar(g.left, g.bottom + 1, g.left, g.top, true);
      drawMetalBar(g.right, g.bottom + 1, g.right, g.top, true);
      drawMetalBar(g.left, g.top, g.right, g.top, false);

      // 5. Soccer ball flight & impact feedback
      let ballX = g.spotX;
      let ballY = g.spotY;
      let ballR = 17.5;
      let shadowY = g.spotY + 4;
      let shadowScale = 1;
      let ballSpin = 0;

      if (anim.active) {
        const rawT = (now - anim.startTime) / anim.durationMs;
        if (rawT >= 1 && !anim.resolvedAtImpact) {
          anim.resolvedAtImpact = true;
          anim.impactTime = now;
          const impactX = g.left + anim.targetNormX * g.width;
          const impactY = g.top + anim.targetNormY * g.height;
          if (anim.outcome === 'goal') {
            netRippleRef.current = 1;
            flashColorRef.current = anim.isMyShot ? '#22d3ee' : '#0c4a6e';
            flashAlphaRef.current = anim.isMyShot ? 0.24 : 0.16;
            addPop(
              anim.isMyShot ? 'GÒL!' : 'GÒL!',
              anim.isMyShot ? '#22d3ee' : '#cbd5e1',
              impactX,
              Math.max(g.top + 16, impactY - 16)
            );
            addRing(impactX, impactY, anim.isMyShot ? '#38bdf8' : '#94a3b8');
            playPenaltyNet(soundEnabledRef.current, !anim.isMyShot);
          } else {
            flashColorRef.current = anim.isMyShot ? '#475569' : '#22d3ee';
            flashAlphaRef.current = anim.isMyShot ? 0.14 : 0.2;
            addPop(
              anim.isMyShot ? 'BLÒKE!' : 'ARÈ PÈFÈ!',
              anim.isMyShot ? '#e2e8f0' : '#38bdf8',
              impactX,
              Math.max(g.top + 16, impactY - 16)
            );
            addRing(impactX, impactY, anim.isMyShot ? '#e2e8f0' : '#38bdf8');
            playPenaltySave(soundEnabledRef.current, !anim.isMyShot);
          }
        }

        const flightT = Math.min(1, rawT);
        const eT = easeInOutQuad(flightT);
        const targetX = g.left + anim.targetNormX * g.width;
        const targetY = g.top + anim.targetNormY * g.height;

        if (rawT <= 1) {
          const arcLift = Math.sin(flightT * Math.PI) * 32;
          ballX = g.spotX + (targetX - g.spotX) * eT;
          ballY = g.spotY + (targetY - g.spotY) * eT - arcLift;
          ballR = 17.5 - eT * 7;
          shadowY = g.spotY + (g.bottom + 2 - g.spotY) * eT;
          shadowScale = Math.max(0.28, 1 - eT * 0.42 - (arcLift / 68) * 0.36);
          ballSpin = flightT * 15;
          trailRef.current.push({ x: ballX, y: ballY, r: ballR * 0.7 });
          if (trailRef.current.length > MAX_TRAIL) trailRef.current.shift();
        } else {
          const afterT = Math.min(1, (now - anim.impactTime) / 460);
          if (anim.outcome === 'goal') {
            ballX = targetX;
            ballY =
              targetY +
              easeOutCubic(afterT) * Math.max(0, g.backBottom - 10 - targetY) * 0.55;
            ballR = 9.8;
            shadowY = g.bottom;
            shadowScale = 0.52;
          } else {
            const bX = g.left + anim.postBounceX * g.width;
            const bY = g.top + anim.postBounceY * g.height;
            ballX = targetX + (bX - targetX) * easeOutCubic(afterT);
            ballY = targetY + (bY - targetY) * easeOutCubic(afterT) + afterT * 26;
            ballR = 10.6 + afterT * 2.2;
            shadowY = g.bottom + 6;
            shadowScale = 0.58;
          }
          ballSpin = 15 + afterT * 4;
        }
      }

      for (let i = ringsRef.current.length - 1; i >= 0; i--) {
        const ring = ringsRef.current[i];
        ring.age += dt;
        if (ring.age >= ring.maxAge) {
          ringsRef.current.splice(i, 1);
          continue;
        }
        const p = ring.age / ring.maxAge;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.72;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 3 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, 12 + easeOutCubic(p) * 38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < trailRef.current.length; i++) {
        const pt = trailRef.current[i];
        const alpha = ((i + 1) / trailRef.current.length) * 0.34;
        ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * ((i + 1) / trailRef.current.length), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = `rgba(0, 0, 0, ${(0.4 * shadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(ballX, shadowY, 19 * shadowScale, 6.2 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ballX, ballY);
      ctx.rotate(ballSpin);
      const ballGrad = ctx.createRadialGradient(
        -ballR * 0.34,
        -ballR * 0.36,
        ballR * 0.08,
        0,
        0,
        ballR
      );
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.72, '#e2e8f0');
      ballGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = ballGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = Math.cos(ang) * ballR * 0.33;
        const py = Math.sin(ang) * ballR * 0.33;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (flashAlphaRef.current > 0.005) {
        ctx.fillStyle = flashColorRef.current;
        ctx.globalAlpha = flashAlphaRef.current;
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.globalAlpha = 1;
      }

      for (let i = popsRef.current.length - 1; i >= 0; i--) {
        const p = popsRef.current[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          popsRef.current.splice(i, 1);
          continue;
        }
        const progress = p.age / p.maxAge;
        const py = p.y - easeOutCubic(progress) * 32;
        const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '900 18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.strokeText(p.text, p.x, py);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, py);
        ctx.restore();
      }

      ctx.restore();
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [addPop, addRing, addTurfBurst, submitMyPick]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    savePenaltySoundEnabled(next);
  };

  // Determine final winner display from server room state when available
  const serverWin =
    roomTerminal && room.status !== 'draw' && room.winner_id === myUserId;
  const serverDraw = roomTerminal && room.status === 'draw';
  const finalResult: 'win' | 'loss' | 'draw' = forfeitReason
    ? 'loss'
    : roomTerminal
    ? serverDraw
      ? 'draw'
      : serverWin
      ? 'win'
      : 'loss'
    : myScore > oppScore
    ? 'win'
    : myScore < oppScore
    ? 'loss'
    : 'draw';

  const displayMyScore = roomTerminal && room.status !== 'forfeited'
    ? isHost
      ? room.host_score
      : room.guest_score
    : myScore;
  const displayOppScore = roomTerminal && room.status !== 'forfeited'
    ? isHost
      ? room.guest_score
      : room.host_score
    : oppScore;

  const myDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => myShots[i]);
  const oppDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => oppShots[i]);
  const canPickZone = step === 'picking' && !showEndModal;

  return (
    <div className="flex-1 flex flex-col w-full max-w-lg mx-auto px-3 pt-2.5 pb-3 overflow-hidden h-full">
      {/* Compact Electric Cyan/Blue 1v1 Scoreboard */}
      <div className="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl bg-[#07111d] border border-cyan-400/35 px-3 py-2 mb-2 shadow-lg shadow-cyan-950/50">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-bold text-cyan-300 truncate">
              {myName}
            </span>
            <span className="font-mono tabular-nums text-lg font-black text-white">
              {myScore}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1">
            {myDots.map((shot, idx) => (
              <span
                key={`me-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border transition ${renderDotColor(
                  shot
                )}`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center px-2 border-x border-cyan-400/20">
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${
              isSuddenDeath ? 'text-white' : 'text-cyan-400'
            }`}
          >
            {amIShooter ? (
              <Target className="h-3 w-3" />
            ) : (
              <Shield className="h-3 w-3" />
            )}
            <span>{isSuddenDeath ? 'SD' : amIShooter ? 'TIRÈ' : 'GADYEN'}</span>
          </span>
          <span className="mt-0.5 text-[10px] font-mono font-bold text-sky-200/80 whitespace-nowrap">
            {room.is_free ? '0 HTG' : formatHTG(room.stake)}
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-mono tabular-nums text-lg font-black text-white">
              {oppScore}
            </span>
            <span className="text-[11px] font-bold text-sky-200/80 truncate">
              {oppName}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1">
            {oppDots.map((shot, idx) => (
              <span
                key={`opp-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border transition ${renderDotColor(
                  shot
                )}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Tiny Utility Row */}
      <div className="shrink-0 flex items-center justify-between gap-2 mb-2 px-0.5">
        <span className="text-[11px] font-medium text-sky-100/75 truncate">
          {isSuddenDeath
            ? 'Sudden Death · 1 tir chak'
            : turnIndex < PENALTY_REGULATION_SHOTS
            ? `Seri ${isHost ? 'Ou' : oppName}: ${turnIndex + 1}/${PENALTY_REGULATION_SHOTS}`
            : `Seri ${isHost ? oppName : 'Ou'}: ${turnIndex - PENALTY_REGULATION_SHOTS + 1}/${PENALTY_REGULATION_SHOTS}`}
          {' · '}
          {room.is_public ? 'Defi Piblik' : `Kòd ${room.code}`}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Koupe son' : 'Limen son'}
            className="h-8 w-8 rounded-lg bg-[#07111d] border border-cyan-400/25 text-sky-100 hover:border-cyan-400/60 hover:text-cyan-300 flex items-center justify-center transition"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!showEndModal) {
                setConfirmExitOpen(true);
              } else {
                onExitToLobby();
              }
            }}
            className="h-8 px-2.5 rounded-lg bg-[#07111d] border border-cyan-400/25 hover:border-cyan-400/60 text-sky-100 text-xs font-semibold inline-flex items-center gap-1 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Kite</span>
          </button>
        </div>
      </div>

      {/* Main Clean Portrait Stadium Canvas */}
      <div className="relative flex-1 min-h-[280px] rounded-2xl overflow-hidden border border-cyan-400/35 bg-[#020612] shadow-2xl shadow-cyan-950/50">
        <canvas ref={canvasRef} className="w-full h-full block touch-none" />

        {/* Phase transition banner */}
        {step === 'phase_banner' && bannerText && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <div className="rounded-2xl bg-[#04111d]/92 border border-cyan-400/65 px-5 py-2.5 shadow-xl shadow-cyan-950/60">
              <p className="font-display text-xl sm:text-2xl font-black text-cyan-300 tracking-wide">
                {bannerText}
              </p>
            </div>
          </div>
        )}

        {/* Turn timer pill */}
        {(step === 'picking' || step === 'waiting_opponent') && !showEndModal && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#04111d]/90 border border-cyan-400/55 px-3 py-1 flex items-center gap-1.5">
            {step === 'waiting_opponent' ? (
              <Loader2 className="h-3.5 w-3.5 text-cyan-400 animate-spin" />
            ) : amIShooter ? (
              <Target className="h-3.5 w-3.5 text-cyan-400" />
            ) : (
              <Shield className="h-3.5 w-3.5 text-cyan-400" />
            )}
            <span className="font-mono text-xs font-black text-cyan-300 whitespace-nowrap">
              {step === 'waiting_opponent'
                ? 'Ap tann advèsè...'
                : `${Math.ceil(countdownDisplay)}s${opponentReady ? ' · Pare!' : ''}`}
            </span>
          </div>
        )}

        {/* Shot outcome pill */}
        {step === 'result_pause' && lastCallout && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#04111d]/90 border border-cyan-400/40 px-3.5 py-1">
            <span
              className="text-xs font-black tracking-wide"
              style={{ color: lastCallout.color }}
            >
              {lastCallout.text}
            </span>
          </div>
        )}

        {/* Forfeit exit confirm */}
        {confirmExitOpen && !showEndModal && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/78 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#07111d] border border-cyan-400/45 p-4 text-center space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                Kite match anliy lan?
              </h3>
              <p className="text-xs text-slate-300">
                Si ou kite kounye a, match la konte kòm{' '}
                <strong className="text-white">pèdi</strong> otomatikman
                {!room.is_free && room.stake > 0 && (
                  <>
                    {' '}
                    epi advèsè a ap pran{' '}
                    <strong className="text-cyan-300">
                      {formatHTG(room.winner_payout)}
                    </strong>
                  </>
                )}
                .
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(false)}
                  className="h-10 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-xs font-black transition"
                >
                  Kontinye jwe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmExitOpen(false);
                    onForfeitExit();
                  }}
                  className="h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition"
                >
                  Kite · Pèdi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* End-of-match overlay — strictly Meni Prensipal ONLY (no Nouvo Pari) */}
        {showEndModal && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#07111d] border border-cyan-400/45 p-5 text-center space-y-3 shadow-2xl">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
                <Trophy
                  className={`h-6 w-6 ${
                    finalResult === 'win'
                      ? 'text-cyan-400'
                      : finalResult === 'draw'
                      ? 'text-sky-200'
                      : 'text-slate-300'
                  }`}
                />
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/80">
                  {room.status === 'forfeited' || forfeitReason
                    ? 'Abandòn · Fin match'
                    : isSuddenDeath || room.went_to_sudden_death
                    ? 'Fin match · Sudden Death'
                    : 'Fin match · Pènalte 1v1'}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-black text-white">
                  {finalResult === 'win'
                    ? 'Ou Genyen!'
                    : finalResult === 'draw'
                    ? 'Egalite'
                    : 'Ou Pèdi'}
                </h2>
                <p className="mt-1 font-mono tabular-nums text-xl font-black text-cyan-300">
                  {displayMyScore} − {displayOppScore}
                </p>
              </div>

              {(forfeitReason || room.status === 'forfeited') && (
                <p className="text-xs text-slate-300 leading-relaxed">
                  {forfeitReason ||
                    (room.forfeited_by === myUserId
                      ? 'Ou te abandone match la.'
                      : `${oppName} kite match la. Ou genyen otomatikman!`)}
                </p>
              )}

              {!room.is_free && room.stake > 0 && (
                <div className="rounded-xl bg-[#040b14] border border-cyan-400/25 px-3 py-2.5 text-xs space-y-1">
                  <p
                    className={`font-mono font-black text-sm ${
                      finalResult === 'win'
                        ? 'text-cyan-400'
                        : finalResult === 'draw'
                        ? 'text-sky-200'
                        : 'text-slate-300'
                    }`}
                  >
                    {finalResult === 'win'
                      ? `+${formatHTG(room.winner_payout)}`
                      : finalResult === 'draw'
                      ? `Ranbouse ${formatHTG(room.stake)}`
                      : `-${formatHTG(room.stake)}`}
                  </p>
                  <p className="text-slate-300/75">
                    {isSettling
                      ? 'N ap mete balans ou ajou...'
                      : settleError
                      ? settleError
                      : 'Balans ou mete ajou otomatikman.'}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={onExitToLobby}
                className="w-full h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-sm font-black transition"
              >
                Meni Prensipal
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Exclusive 1-Tap 6-Zone Button Grid */}
      <div className="shrink-0 mt-2.5 rounded-2xl bg-[#07111d] border border-cyan-400/25 p-2.5 space-y-2">
        <p className="text-[11px] font-semibold text-center text-sky-200/85">
          {step === 'picking'
            ? amIShooter
              ? 'Chwazi zòn pou tire (sekrè)'
              : 'Chwazi zòn pou plonje (sekrè)'
            : step === 'waiting_opponent'
            ? `Chwa w anrejistre · Ap tann ${oppName}...`
            : showEndModal
            ? 'Match la fini'
            : 'Swiv aksyon an...'}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {PENALTY_ZONES.map((z) => {
            const disabled = !canPickZone;
            const isPicked = myPickedZoneId === z.id;
            return (
              <button
                key={z.id}
                type="button"
                disabled={disabled}
                onClick={() => submitMyPick(z)}
                className={`h-10 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                  isPicked
                    ? 'bg-cyan-400 text-[#04111d] border-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.5)]'
                    : disabled
                    ? 'bg-[#040b14] text-slate-600 border-cyan-400/10 cursor-not-allowed'
                    : 'bg-[#040b14] text-sky-50 border-cyan-400/25 hover:bg-cyan-500/15 hover:border-cyan-300 active:scale-[0.97]'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
