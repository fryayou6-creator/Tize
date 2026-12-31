'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crown,
  LogOut,
  RotateCcw,
  Shield,
  Target,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PENALTY_DIFFICULTIES,
  PENALTY_REGULATION_SHOTS,
  PENALTY_ZONES,
  PenaltyCol,
  PenaltyDifficulty,
  PenaltyMatchResult,
  PenaltyShotOutcome,
  PenaltyZone,
  chooseBotDiveZone,
  chooseBotShot,
  formatPenaltyDifficulty,
  resolveBotShot,
  resolvePlayerShot,
} from '@/lib/penalty';
import { drawPenaltyGoalkeeper } from '@/lib/penalty-render';
import {
  loadPenaltySoundEnabled,
  playPenaltyBuzzer,
  playPenaltyKick,
  playPenaltyNet,
  playPenaltyPost,
  playPenaltySave,
  playPenaltyWhistle,
  savePenaltySoundEnabled,
} from '@/lib/sound';
import { formatHTG } from '@/lib/types';

export interface PenaltyMatchFinishPayload {
  result: PenaltyMatchResult;
  myScore: number;
  botScore: number;
  wentToSuddenDeath: boolean;
  difficulty: PenaltyDifficulty;
}

interface PenaltyGameCanvasProps {
  difficulty: PenaltyDifficulty;
  isBetMatch?: boolean;
  betAmount?: number;
  isSettlingBet?: boolean;
  betSettleMessage?: string;
  onLiveScoreChange?: (score: {
    myScore: number;
    botScore: number;
    wentToSuddenDeath: boolean;
  }) => void;
  onMatchFinish: (payload: PenaltyMatchFinishPayload) => void;
  onExit: () => void;
  onRestartFree?: () => void;
}

type TurnPhase = 'player_shooting' | 'bot_shooting' | 'finished';
type TurnStep =
  | 'pick_zone'
  | 'pick_dive'
  | 'animating'
  | 'result_pause'
  | 'phase_banner';

interface ShotAnimState {
  active: boolean;
  isPlayerShot: boolean;
  startTime: number;
  durationMs: number;
  targetNormX: number;
  targetNormY: number;
  keeperTargetNormX: number;
  keeperTargetNormY: number;
  keeperTargetCol: PenaltyCol;
  keeperTargetRow: 'high' | 'low';
  outcome: PenaltyShotOutcome;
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

function getShotOutcomeBadge(
  outcome: PenaltyShotOutcome,
  isPlayerShot: boolean
): { text: string; color: string } {
  if (outcome === 'goal') {
    return {
      text: isPlayerShot ? 'GÒL!' : 'GÒL BOT',
      color: isPlayerShot ? '#22d3ee' : '#cbd5e1',
    };
  }
  if (outcome === 'saved') {
    return {
      text: isPlayerShot ? 'BLÒKE!' : 'ARÈ PÈFÈ!',
      color: isPlayerShot ? '#e2e8f0' : '#38bdf8',
    };
  }
  if (outcome === 'post') {
    return { text: 'POTE!', color: '#f8fafc' };
  }
  return { text: 'DEYÒ!', color: '#94a3b8' };
}

function renderDotColor(outcome: PenaltyShotOutcome): string {
  if (outcome === 'goal') return 'bg-cyan-400 border-cyan-100 shadow-[0_0_7px_rgba(34,211,238,0.75)]';
  if (outcome === 'saved') return 'bg-slate-600 border-slate-400';
  return 'bg-slate-800 border-slate-600';
}

export default function PenaltyGameCanvas({
  difficulty,
  isBetMatch = false,
  betAmount = 0,
  isSettlingBet = false,
  betSettleMessage = '',
  onLiveScoreChange,
  onMatchFinish,
  onExit,
  onRestartFree,
}: PenaltyGameCanvasProps) {
  const cfg = PENALTY_DIFFICULTIES[difficulty];

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timeoutRefs = useRef<number[]>([]);
  const finishedSentRef = useRef(false);
  const lastFrameRef = useRef<number>(0);

  // Single shared Web Audio preference
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadPenaltySoundEnabled()
  );
  const soundEnabledRef = useRef(soundEnabled);

  // Core match state (mirrored to refs for 60fps canvas rendering)
  const [turnPhase, setTurnPhase] = useState<TurnPhase>('player_shooting');
  const [turnStep, setTurnStep] = useState<TurnStep>('pick_zone');
  const [playerShots, setPlayerShots] = useState<PenaltyShotOutcome[]>([]);
  const [botShots, setBotShots] = useState<PenaltyShotOutcome[]>([]);
  const [isSuddenDeath, setIsSuddenDeath] = useState(false);
  const [lastZoneId, setLastZoneId] = useState<string | null>(null);
  const [countdownDisplay, setCountdownDisplay] = useState(cfg.saveCountdownSec);
  const [bannerText, setBannerText] = useState('');
  const [lastCallout, setLastCallout] = useState<{ text: string; color: string } | null>(null);
  const [matchResult, setMatchResult] = useState<PenaltyMatchResult | null>(null);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const playerScore = playerShots.filter((s) => s === 'goal').length;
  const botScore = botShots.filter((s) => s === 'goal').length;

  const phaseRef = useRef<TurnPhase>('player_shooting');
  const stepRef = useRef<TurnStep>('pick_zone');
  const selectedZoneRef = useRef<PenaltyZone | null>(null);
  const playerShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const botShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const isSuddenDeathRef = useRef(false);
  const playerShotZoneHistoryRef = useRef<string[]>([]);
  const playerDiveHistoryRef = useRef<PenaltyCol[]>([]);
  const playerDiveZoneHistoryRef = useRef<string[]>([]);

  // Animation refs (lightweight, bounded)
  const diveDeadlineRef = useRef(0);
  const netRippleRef = useRef(0);
  const postShakeRef = useRef(0);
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
    isPlayerShot: true,
    startTime: 0,
    durationMs: 520,
    targetNormX: 0.5,
    targetNormY: 0.5,
    keeperTargetNormX: 0.5,
    keeperTargetNormY: 0.65,
    keeperTargetCol: 'center',
    keeperTargetRow: 'low',
    outcome: 'goal',
    resolvedAtImpact: false,
    impactTime: 0,
    postBounceX: 0.5,
    postBounceY: 0.5,
  });

  const onLiveScoreChangeRef = useRef(onLiveScoreChange);
  const onMatchFinishRef = useRef(onMatchFinish);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    onLiveScoreChangeRef.current = onLiveScoreChange;
    onMatchFinishRef.current = onMatchFinish;
  }, [soundEnabled, onLiveScoreChange, onMatchFinish]);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timeoutRefs.current = timeoutRefs.current.filter((x) => x !== id);
      fn();
    }, ms);
    timeoutRefs.current.push(id);
    return id;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    for (const id of timeoutRefs.current) {
      window.clearTimeout(id);
    }
    timeoutRefs.current = [];
  }, []);

  const addPop = useCallback((text: string, color: string, x: number, y: number) => {
    popsRef.current.push({ text, color, x, y, age: 0, maxAge: 1.0 });
    if (popsRef.current.length > MAX_POPS) popsRef.current.shift();
  }, []);

  const addRing = useCallback((x: number, y: number, color: string) => {
    ringsRef.current.push({ x, y, color, age: 0, maxAge: 0.55 });
    if (ringsRef.current.length > MAX_RINGS) ringsRef.current.shift();
  }, []);

  const addTurfBurst = useCallback((x: number, y: number, dir: number) => {
    for (let i = 0; i < 4; i++) {
      if (puffsRef.current.length >= MAX_PUFFS) puffsRef.current.shift();
      puffsRef.current.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 4,
        vx: -dir * (22 + Math.random() * 28),
        vy: -(16 + Math.random() * 24),
        r: 2.8 + Math.random() * 2.4,
        age: 0,
        maxAge: 0.42 + Math.random() * 0.16,
      });
    }
  }, []);

  const finishMatch = useCallback(
    (
      finalPlayerShots: PenaltyShotOutcome[],
      finalBotShots: PenaltyShotOutcome[],
      sd: boolean
    ) => {
      if (finishedSentRef.current) return;
      finishedSentRef.current = true;
      const myS = finalPlayerShots.filter((s) => s === 'goal').length;
      const botS = finalBotShots.filter((s) => s === 'goal').length;
      const res: PenaltyMatchResult =
        myS > botS ? 'win' : myS < botS ? 'loss' : 'draw';

      phaseRef.current = 'finished';
      setTurnPhase('finished');
      setMatchResult(res);
      playPenaltyBuzzer(soundEnabledRef.current);

      onMatchFinishRef.current({
        result: res,
        myScore: myS,
        botScore: botS,
        wentToSuddenDeath: sd,
        difficulty,
      });
    },
    [difficulty]
  );

  const beginBotShotTurn = useCallback(() => {
    phaseRef.current = 'bot_shooting';
    stepRef.current = 'pick_dive';
    selectedZoneRef.current = null;
    trailRef.current = [];
    diveDeadlineRef.current = performance.now() + cfg.saveCountdownSec * 1000;
    setTurnPhase('bot_shooting');
    setTurnStep('pick_dive');
    setLastZoneId(null);
    setCountdownDisplay(cfg.saveCountdownSec);
    setLastCallout(null);
  }, [cfg.saveCountdownSec]);

  const beginPlayerShotTurn = useCallback(() => {
    phaseRef.current = 'player_shooting';
    stepRef.current = 'pick_zone';
    selectedZoneRef.current = null;
    trailRef.current = [];
    setTurnPhase('player_shooting');
    setTurnStep('pick_zone');
    setLastZoneId(null);
    setLastCallout(null);
  }, []);

  // Strictly preserve 5 shots each -> role swap -> Sudden Death
  const advanceAfterShot = useCallback(
    (
      justPlayed: 'player' | 'bot',
      updatedPlayerShots: PenaltyShotOutcome[],
      updatedBotShots: PenaltyShotOutcome[]
    ) => {
      const myS = updatedPlayerShots.filter((s) => s === 'goal').length;
      const botS = updatedBotShots.filter((s) => s === 'goal').length;

      onLiveScoreChangeRef.current?.({
        myScore: myS,
        botScore: botS,
        wentToSuddenDeath: isSuddenDeathRef.current,
      });

      if (justPlayed === 'player') {
        if (!isSuddenDeathRef.current) {
          if (updatedPlayerShots.length < PENALTY_REGULATION_SHOTS) {
            beginPlayerShotTurn();
            return;
          }
          stepRef.current = 'phase_banner';
          setTurnStep('phase_banner');
          setBannerText('OU VIN GADYEN!');
          playPenaltyWhistle(soundEnabledRef.current);
          scheduleTimeout(() => {
            setBannerText('');
            beginBotShotTurn();
          }, 1150);
          return;
        }
        beginBotShotTurn();
        return;
      }

      if (!isSuddenDeathRef.current) {
        if (updatedBotShots.length < PENALTY_REGULATION_SHOTS) {
          beginBotShotTurn();
          return;
        }
        if (myS !== botS) {
          finishMatch(updatedPlayerShots, updatedBotShots, false);
          return;
        }
        isSuddenDeathRef.current = true;
        setIsSuddenDeath(true);
        stepRef.current = 'phase_banner';
        setTurnStep('phase_banner');
        setBannerText('SUDDEN DEATH!');
        playPenaltyWhistle(soundEnabledRef.current);
        onLiveScoreChangeRef.current?.({
          myScore: myS,
          botScore: botS,
          wentToSuddenDeath: true,
        });
        scheduleTimeout(() => {
          setBannerText('');
          beginPlayerShotTurn();
        }, 1150);
        return;
      }

      if (myS !== botS) {
        finishMatch(updatedPlayerShots, updatedBotShots, true);
        return;
      }
      stepRef.current = 'phase_banner';
      setTurnStep('phase_banner');
      setBannerText('EGALITE · PWOSÈN TOU!');
      scheduleTimeout(() => {
        setBannerText('');
        beginPlayerShotTurn();
      }, 950);
    },
    [beginBotShotTurn, beginPlayerShotTurn, finishMatch, scheduleTimeout]
  );

  // Instant 1-tap player shot (no power meter, no 2nd click)
  const launchPlayerShot = useCallback(
    (target: PenaltyZone) => {
      if (phaseRef.current !== 'player_shooting' || stepRef.current !== 'pick_zone') {
        return;
      }

      selectedZoneRef.current = target;
      setLastZoneId(target.id);
      stepRef.current = 'animating';
      setTurnStep('animating');

      const botDive = chooseBotDiveZone(difficulty, playerShotZoneHistoryRef.current, target);
      const result = resolvePlayerShot({
        difficulty,
        target,
        keeperDive: botDive,
        // Clean centered strike power so 1-tap hits where aimed without unfair random misses
        power: cfg.sweetSpotCenter,
      });

      playerShotZoneHistoryRef.current.push(target.id);
      if (playerShotZoneHistoryRef.current.length > 10) {
        playerShotZoneHistoryRef.current.shift();
      }

      const animDuration = 510;
      playPenaltyKick(soundEnabledRef.current);
      trailRef.current = [];
      divePuffSpawnedRef.current = false;
      shotAnimRef.current = {
        active: true,
        isPlayerShot: true,
        startTime: performance.now(),
        durationMs: animDuration,
        targetNormX: result.finalNormX,
        targetNormY: result.finalNormY,
        keeperTargetNormX: botDive.normX,
        keeperTargetNormY: botDive.normY,
        keeperTargetCol: botDive.col,
        keeperTargetRow: botDive.row,
        outcome: result.outcome,
        resolvedAtImpact: false,
        impactTime: 0,
        postBounceX: result.finalNormX + (result.finalNormX < 0.5 ? -0.18 : 0.18),
        postBounceY: result.finalNormY + 0.14,
      };

      const nextPlayerShots = [...playerShotsRef.current, result.outcome];
      const badge = getShotOutcomeBadge(result.outcome, true);

      scheduleTimeout(() => {
        playerShotsRef.current = nextPlayerShots;
        setPlayerShots(nextPlayerShots);
        setLastCallout(badge);
        stepRef.current = 'result_pause';
        setTurnStep('result_pause');
      }, animDuration + 20);

      scheduleTimeout(() => {
        shotAnimRef.current.active = false;
        advanceAfterShot('player', nextPlayerShots, botShotsRef.current);
      }, 1360);
    },
    [advanceAfterShot, cfg.sweetSpotCenter, difficulty, scheduleTimeout]
  );

  // Instant 1-tap keeper dive
  const launchBotShot = useCallback(
    (diveZone: PenaltyZone) => {
      if (phaseRef.current !== 'bot_shooting' || stepRef.current !== 'pick_dive') {
        return;
      }

      stepRef.current = 'animating';
      selectedZoneRef.current = diveZone;
      setTurnStep('animating');
      setLastZoneId(diveZone.id);
      const botPlan = chooseBotShot(
        difficulty,
        playerDiveHistoryRef.current,
        playerDiveZoneHistoryRef.current
      );
      playerDiveHistoryRef.current.push(diveZone.col);
      if (playerDiveHistoryRef.current.length > 10) {
        playerDiveHistoryRef.current.shift();
      }
      playerDiveZoneHistoryRef.current.push(diveZone.id);
      if (playerDiveZoneHistoryRef.current.length > 10) {
        playerDiveZoneHistoryRef.current.shift();
      }
      const result = resolveBotShot({
        difficulty,
        target: botPlan.zone,
        playerDive: diveZone,
        willMiss: botPlan.willMiss,
        willHitPost: botPlan.willHitPost,
      });

      const animDuration = difficulty === 'legend' ? 470 : 540;
      playPenaltyKick(soundEnabledRef.current);
      trailRef.current = [];
      divePuffSpawnedRef.current = false;
      shotAnimRef.current = {
        active: true,
        isPlayerShot: false,
        startTime: performance.now(),
        durationMs: animDuration,
        targetNormX: result.finalNormX,
        targetNormY: result.finalNormY,
        keeperTargetNormX: diveZone.normX,
        keeperTargetNormY: diveZone.normY,
        keeperTargetCol: diveZone.col,
        keeperTargetRow: diveZone.row,
        outcome: result.outcome,
        resolvedAtImpact: false,
        impactTime: 0,
        postBounceX: result.finalNormX + (result.finalNormX < 0.5 ? 0.16 : -0.16),
        postBounceY: result.finalNormY + 0.18,
      };

      const nextBotShots = [...botShotsRef.current, result.outcome];
      const badge = getShotOutcomeBadge(result.outcome, false);

      scheduleTimeout(() => {
        botShotsRef.current = nextBotShots;
        setBotShots(nextBotShots);
        setLastCallout(badge);
        stepRef.current = 'result_pause';
        setTurnStep('result_pause');
      }, animDuration + 20);

      scheduleTimeout(() => {
        shotAnimRef.current.active = false;
        advanceAfterShot('bot', playerShotsRef.current, nextBotShots);
      }, 1390);
    },
    [advanceAfterShot, difficulty, scheduleTimeout]
  );

  const handleZonePick = useCallback(
    (zone: PenaltyZone) => {
      if (phaseRef.current === 'player_shooting' && stepRef.current === 'pick_zone') {
        launchPlayerShot(zone);
        return;
      }
      if (phaseRef.current === 'bot_shooting' && stepRef.current === 'pick_dive') {
        launchBotShot(zone);
      }
    },
    [launchBotShot, launchPlayerShot]
  );

  // Opening whistle & strict memory cleanup on unmount
  useEffect(() => {
    const startWhistle = window.setTimeout(() => {
      playPenaltyWhistle(soundEnabledRef.current);
    }, 160);
    return () => {
      window.clearTimeout(startWhistle);
      clearAllTimeouts();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      trailRef.current = [];
      popsRef.current = [];
      ringsRef.current = [];
      puffsRef.current = [];
    };
  }, [clearAllTimeouts]);

  // Main 60fps Canvas render loop (Upgraded Night Stadium + 3D Net + Metallic Frame + Detailed Keeper)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastCountdownUiSync = 0;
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
      postShakeRef.current = Math.max(0, postShakeRef.current - dt * 4.5);
      flashAlphaRef.current = Math.max(0, flashAlphaRef.current - dt * 2.2);

      // Update goalkeeper dive countdown
      if (phaseRef.current === 'bot_shooting' && stepRef.current === 'pick_dive') {
        const remainingMs = Math.max(0, diveDeadlineRef.current - now);
        const remainingSec = remainingMs / 1000;
        if (now - lastCountdownUiSync > 50) {
          lastCountdownUiSync = now;
          setCountdownDisplay(remainingSec);
        }
        if (remainingMs <= 0) {
          launchBotShot(PENALTY_ZONES[4]); // center-low default
        }
      }

      // Subtle post shake offset on woodwork impact
      const shakeX =
        postShakeRef.current > 0
          ? Math.sin(now * 0.09) * postShakeRef.current * 4.5
          : 0;
      const shakeY =
        postShakeRef.current > 0
          ? Math.cos(now * 0.11) * postShakeRef.current * 2.5
          : 0;

      // 1. Night stadium sky (deep electric blue / obsidian twilight)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, g.horizonY);
      skyGrad.addColorStop(0, '#020612');
      skyGrad.addColorStop(0.52, '#061a36');
      skyGrad.addColorStop(1, '#0c345e');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cssW, g.horizonY + 8);

      // Sweeping dramatic electric-cyan stadium floodlight beams
      const drawLightBeam = (lx: number, dir: number) => {
        const beamGrad = ctx.createLinearGradient(lx, 18, lx + dir * cssW * 0.38, g.bottom + 60);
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

      // Stadium floodlight towers, LED banks & crisp star-glint shimmer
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

        // Crisp star-glint flash rays
        ctx.save();
        ctx.strokeStyle = `rgba(224, 242, 254, ${(0.4 * twinkle).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(tx - 22, 22);
        ctx.lineTo(tx + 22, 22);
        ctx.moveTo(tx, 7);
        ctx.lineTo(tx, 37);
        ctx.stroke();
        ctx.restore();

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

      // Curved stadium stand tiers + cyan/white crowd bokeh
      const crowdTop = Math.max(42, g.top - 36);
      ctx.fillStyle = '#040c1a';
      ctx.beginPath();
      ctx.moveTo(0, crowdTop + 10);
      ctx.quadraticCurveTo(cssW * 0.5, crowdTop - 10, cssW, crowdTop + 10);
      ctx.lineTo(cssW, g.horizonY + 4);
      ctx.lineTo(0, g.horizonY + 4);
      ctx.closePath();
      ctx.fill();

      // Subtle upper tier cyan balcony ribbon
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, crowdTop + 26);
      ctx.quadraticCurveTo(cssW * 0.5, crowdTop + 13, cssW, crowdTop + 26);
      ctx.stroke();

      for (let i = 0; i < 50; i++) {
        const px = ((i * 71) % 100) * 0.01 * cssW;
        const py =
          crowdTop +
          10 +
          ((i * 29) % Math.max(12, Math.floor(g.horizonY - crowdTop - 16)));
        ctx.fillStyle =
          i % 6 === 0
            ? 'rgba(34, 211, 238, 0.42)'
            : i % 4 === 0
            ? 'rgba(186, 230, 253, 0.28)'
            : 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(px, py, 2.4, 2.4);
      }

      // Electric cyan/blue LED pitch-side perimeter boards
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

      // 2. Softer perspective mowed grass stripes with gentle blend
      const grassH = cssH - g.horizonY;
      const stripeCount = 9;
      for (let i = 0; i < stripeCount; i++) {
        const y0 = g.horizonY + Math.pow(i / stripeCount, 1.24) * grassH;
        const y1 = g.horizonY + Math.pow((i + 1) / stripeCount, 1.24) * grassH;
        const stripeGrad = ctx.createLinearGradient(0, y0, 0, y1);
        if (i % 2 === 0) {
          stripeGrad.addColorStop(0, '#0f5c2f');
          stripeGrad.addColorStop(0.5, '#116333');
          stripeGrad.addColorStop(1, '#0e582d');
        } else {
          stripeGrad.addColorStop(0, '#14723a');
          stripeGrad.addColorStop(0.5, '#167a3f');
          stripeGrad.addColorStop(1, '#136e38');
        }
        ctx.fillStyle = stripeGrad;
        ctx.fillRect(0, y0, cssW, y1 - y0 + 1);
      }

      // Soft angled mower cross-bands near goal for subtle texture
      ctx.fillStyle = 'rgba(134, 239, 172, 0.04)';
      for (let c = 0; c < 6; c += 2) {
        const x0 = (c / 6) * cssW;
        ctx.fillRect(x0, g.horizonY, cssW / 6, grassH);
      }

      // Cool stadium floodlight sheen across natural green turf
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

      // Crisp chalked pitch lines
      ctx.strokeStyle = 'rgba(240, 253, 244, 0.78)';
      ctx.lineWidth = 2.2;
      // Goal line
      ctx.beginPath();
      ctx.moveTo(0, g.bottom);
      ctx.lineTo(cssW, g.bottom);
      ctx.stroke();

      // 6-yard box perspective
      const boxTopInset = g.width * 0.08;
      const boxBottomY = g.bottom + (g.spotY - g.bottom) * 0.35;
      const boxSpread = g.width * 0.15;
      ctx.beginPath();
      ctx.moveTo(g.left - boxTopInset, g.bottom);
      ctx.lineTo(g.left - boxTopInset - boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset + boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset, g.bottom);
      ctx.stroke();

      // Penalty box outer edge
      const outerY = g.spotY + 14;
      ctx.beginPath();
      ctx.moveTo(0, outerY);
      ctx.lineTo(cssW, outerY);
      ctx.stroke();

      // Penalty spot with soft inset
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.ellipse(g.spotX, g.spotY + 2, 11, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. 3D-depth goal interior + reactive woven net
      ctx.save();
      ctx.translate(shakeX, shakeY);

      // Deeper interior shaded goal box for crisp 3D depth
      const innerGrad = ctx.createLinearGradient(0, g.top, 0, g.bottom);
      innerGrad.addColorStop(0, 'rgba(2, 8, 23, 0.68)');
      innerGrad.addColorStop(0.6, 'rgba(4, 18, 38, 0.44)');
      innerGrad.addColorStop(1, 'rgba(6, 36, 24, 0.28)');
      ctx.fillStyle = innerGrad;
      ctx.fillRect(g.left, g.top, g.width, g.height);

      // Back steel stanchions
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

      // Reactive wave + outward stretch bulge centered on ball impact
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

      // Back panel woven net
      const bw = g.backRight - g.backLeft;
      const bh = g.backBottom - g.backTop;
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.3)';
      ctx.lineWidth = 1;
      const vCols = 14;
      for (let i = 0; i <= vCols; i++) {
        const bx = g.backLeft + (i / vCols) * bw;
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) {
          const by = g.backTop + (s / 6) * bh;
          const off = rippleWave(bx, by);
          if (s === 0) ctx.moveTo(bx + off.dx, by + off.dy);
          else ctx.lineTo(bx + off.dx, by + off.dy);
        }
        ctx.stroke();
      }
      const hRows = 7;
      for (let j = 0; j <= hRows; j++) {
        const by = g.backTop + (j / hRows) * bh;
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const bx = g.backLeft + (s / 10) * bw;
          const off = rippleWave(bx, by);
          if (s === 0) ctx.moveTo(bx + off.dx, by + off.dy);
          else ctx.lineTo(bx + off.dx, by + off.dy);
        }
        ctx.stroke();
      }

      // Side & ceiling perspective mesh lines
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
      for (let s = 1; s <= 5; s++) {
        const t = s / 6;
        // Left side horizontal
        const ly = g.top + t * g.height;
        const bly = g.backTop + t * bh;
        ctx.beginPath();
        ctx.moveTo(g.left, ly);
        ctx.lineTo(g.backLeft, bly);
        // Right side horizontal
        ctx.moveTo(g.right, ly);
        ctx.lineTo(g.backRight, bly);
        ctx.stroke();
      }
      for (let c = 1; c < 8; c++) {
        const t = c / 8;
        ctx.beginPath();
        ctx.moveTo(g.left + t * g.width, g.top);
        ctx.lineTo(g.backLeft + t * bw, g.backTop);
        ctx.stroke();
      }

      // 4. Clean goal interior (target circles & GW/SW/DW/GB/SB/DB labels intentionally removed)

      // 5. Detailed articulated goalkeeper with full-stretch airborne dive kinematics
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
          // Full stretched horizontal dive angle
          kTilt =
            sign * (anim.keeperTargetRow === 'high' ? 1.26 : 1.44) * diveProgress;
          reachX = sign * 8 * diveProgress;
          reachY = anim.keeperTargetRow === 'high' ? -14 * diveProgress : -3 * diveProgress;

          if (!divePuffSpawnedRef.current && progress > 0.18) {
            divePuffSpawnedRef.current = true;
            addTurfBurst(g.left + g.width * 0.5, g.bottom, sign);
          }
        } else if (anim.keeperTargetRow === 'high') {
          // Explosive vertical leap for Sant Wo (SW)
          const jumpArc = Math.sin(Math.min(1, diveProgress) * Math.PI * 0.65);
          kY = g.bottom - 2 - jumpArc * g.height * 0.36;
          reachY = -10 * diveProgress;
        } else {
          // Low athletic crouch/parry for Sant Ba (SB)
          kY = g.bottom + 2 * diveProgress;
        }
      } else {
        kX += Math.sin(keeperIdlePhaseRef.current) * 6.5;
        kY += Math.abs(Math.sin(keeperIdlePhaseRef.current * 2)) * -2.0;
      }

      // Dynamic ground contact shadow under keeper (expands & softens as keeper stretches)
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

      // Lightweight turf dust puffs on takeoff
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

      // Eye-tracking direction toward the ball
      const liveBallX = anim.active
        ? g.left + anim.targetNormX * g.width
        : g.spotX;
      const liveBallY = anim.active
        ? g.top + anim.targetNormY * g.height
        : g.spotY;
      const eyeDx = (liveBallX - kX) / Math.max(60, g.width * 0.45);
      const eyeDy = (liveBallY - (kY - 40)) / Math.max(60, g.height * 0.8);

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
        isPlayerKeeper: phaseRef.current === 'bot_shooting',
        difficulty,
        lookDx: eyeDx,
        lookDy: eyeDy,
      });

      // 6. Metallic cylindrical goalposts & crossbar with specular gleam
      // Ground shadow bases
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(g.left, g.bottom + 3, 8, 3.2, 0, 0, Math.PI * 2);
      ctx.ellipse(g.right, g.bottom + 3, 8, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawMetalBar = (x1: number, y1: number, x2: number, y2: number, isVertical: boolean) => {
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

      // Corner metallic elbow specular glints
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(g.left - 1, g.top - 1, 2.2, 0, Math.PI * 2);
      ctx.arc(g.right + 1, g.top - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // end shake transform

      // 7. Soccer ball flight, spin, shadow & impact ring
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
          const badge = getShotOutcomeBadge(anim.outcome, anim.isPlayerShot);
          addPop(badge.text, badge.color, impactX, Math.max(g.top + 16, impactY - 16));

          if (anim.outcome === 'goal') {
            netRippleRef.current = 1;
            flashColorRef.current = anim.isPlayerShot ? '#22d3ee' : '#0c4a6e';
            flashAlphaRef.current = anim.isPlayerShot ? 0.24 : 0.16;
            addRing(impactX, impactY, anim.isPlayerShot ? '#38bdf8' : '#94a3b8');
            playPenaltyNet(soundEnabledRef.current, !anim.isPlayerShot);
          } else if (anim.outcome === 'saved') {
            flashColorRef.current = anim.isPlayerShot ? '#475569' : '#22d3ee';
            flashAlphaRef.current = anim.isPlayerShot ? 0.14 : 0.2;
            addRing(impactX, impactY, anim.isPlayerShot ? '#e2e8f0' : '#38bdf8');
            playPenaltySave(soundEnabledRef.current, !anim.isPlayerShot);
          } else if (anim.outcome === 'post') {
            postShakeRef.current = 1;
            addRing(impactX, impactY, '#f8fafc');
            playPenaltyPost(soundEnabledRef.current);
          } else {
            flashColorRef.current = '#334155';
            flashAlphaRef.current = 0.12;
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
          } else if (anim.outcome === 'saved' || anim.outcome === 'post') {
            const bX = g.left + anim.postBounceX * g.width;
            const bY = g.top + anim.postBounceY * g.height;
            ballX = targetX + (bX - targetX) * easeOutCubic(afterT);
            ballY = targetY + (bY - targetY) * easeOutCubic(afterT) + afterT * 26;
            ballR = 10.6 + afterT * 2.2;
            shadowY = g.bottom + 6;
            shadowScale = 0.58;
          } else {
            ballX = targetX + (targetX - g.spotX) * afterT * 0.16;
            ballY = targetY - afterT * 18;
            ballR = Math.max(6, 10.2 - afterT * 3.5);
            shadowScale = 0.25;
          }
          ballSpin = 15 + afterT * 4;
        }
      }

      // Draw crisp impact expansion rings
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

      // Draw ball trail
      for (let i = 0; i < trailRef.current.length; i++) {
        const pt = trailRef.current[i];
        const alpha = ((i + 1) / trailRef.current.length) * 0.34;
        ctx.fillStyle = `rgba(236, 253, 245, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * ((i + 1) / trailRef.current.length), 0, Math.PI * 2);
        ctx.fill();
      }

      // Dynamic ball shadow on grass
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.4 * shadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(ballX, shadowY, 19 * shadowScale, 6.2 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soccer ball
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

      // Classic pentagon panel pattern + seam arcs
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * ballR * 0.78, Math.sin(ang) * ballR * 0.78);
        ctx.stroke();
      }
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
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(
          Math.cos(ang) * ballR * 0.76,
          Math.sin(ang) * ballR * 0.76,
          ballR * 0.19,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();

      // 8. Soft impact flash
      if (flashAlphaRef.current > 0.005) {
        ctx.fillStyle = flashColorRef.current;
        ctx.globalAlpha = flashAlphaRef.current;
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.globalAlpha = 1;
      }

      // 9. Rising pop badges (capped at 6)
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
  }, [addPop, addRing, addTurfBurst, difficulty, launchBotShot]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    savePenaltySoundEnabled(next);
  };

  const myDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => playerShots[i]);
  const botDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => botShots[i]);
  const canPickZone =
    (turnPhase === 'player_shooting' && turnStep === 'pick_zone') ||
    (turnPhase === 'bot_shooting' && turnStep === 'pick_dive');

  return (
    <div className="flex-1 flex flex-col w-full max-w-lg mx-auto px-3 pt-2.5 pb-3 overflow-hidden h-full">
      {/* Compact Electric Cyan/Blue Scoreboard */}
      <div className="shrink-0 rounded-2xl bg-[#07111d] border border-cyan-400/25 px-3 py-2 mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-cyan-400">OU</span>
            <span className="font-mono tabular-nums text-lg font-black text-white leading-none">
              {playerScore}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1">
            {myDots.map((dot, idx) => (
              <span
                key={`p-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border ${
                  dot ? renderDotColor(dot) : 'bg-slate-900/90 border-cyan-400/25'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide uppercase inline-flex items-center gap-1 bg-cyan-500/15 text-cyan-300 border border-cyan-400/40">
            {isSuddenDeath ? (
              <span>Sudden Death</span>
            ) : turnPhase === 'player_shooting' ? (
              <>
                <Target className="h-3 w-3" />
                <span>Tirè</span>
              </>
            ) : (
              <>
                <Shield className="h-3 w-3" />
                <span>Gadyen</span>
              </>
            )}
          </div>
          {isBetMatch && (
            <span className="font-mono text-[10px] font-bold text-cyan-300 inline-flex items-center gap-0.5">
              <Crown className="h-2.5 w-2.5" />
              {formatHTG(betAmount)}
            </span>
          )}
        </div>

        <div className="min-w-0 text-right">
          <div className="flex items-center justify-end gap-1.5">
            <span className="font-mono tabular-nums text-lg font-black text-white leading-none">
              {botScore}
            </span>
            <span className="text-[11px] font-bold text-sky-200/80">
              {difficulty === 'legend' ? 'LEJAND' : 'BOT'}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1">
            {botDots.map((dot, idx) => (
              <span
                key={`b-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border ${
                  dot ? renderDotColor(dot) : 'bg-slate-900/90 border-cyan-400/25'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Tiny Utility Row */}
      <div className="shrink-0 flex items-center justify-between gap-2 mb-2 px-0.5">
        <span className="text-[11px] font-medium text-sky-100/70 truncate">
          {isSuddenDeath
            ? 'Sudden Death · 1 tir chak'
            : turnPhase === 'player_shooting'
            ? `Tir ou: ${Math.min(playerShots.length + 1, PENALTY_REGULATION_SHOTS)}/${PENALTY_REGULATION_SHOTS}`
            : `Tir Bot: ${Math.min(botShots.length + 1, PENALTY_REGULATION_SHOTS)}/${PENALTY_REGULATION_SHOTS}`}
          {' · '}
          {formatPenaltyDifficulty(difficulty)}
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

          {!isBetMatch && onRestartFree && turnPhase !== 'finished' && (
            <button
              type="button"
              onClick={onRestartFree}
              aria-label="Rekòmanse"
              className="h-8 w-8 rounded-lg bg-[#07111d] border border-cyan-400/25 text-sky-100 hover:border-cyan-400/60 hover:text-cyan-300 flex items-center justify-center transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isBetMatch && turnPhase !== 'finished') {
                setConfirmExitOpen(true);
              } else {
                onExit();
              }
            }}
            className="h-8 px-2.5 rounded-lg bg-[#07111d] border border-cyan-400/25 hover:border-cyan-400/60 text-sky-100 text-xs font-semibold inline-flex items-center gap-1 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Kite</span>
          </button>
        </div>
      </div>

      {/* Main Clean Portrait Stadium Canvas (no target circles/labels inside goal) */}
      <div className="relative flex-1 min-h-[280px] rounded-2xl overflow-hidden border border-cyan-400/35 bg-[#020612] shadow-2xl shadow-cyan-950/50">
        <canvas
          ref={canvasRef}
          className="w-full h-full block touch-none"
        />

        {/* Phase transition banner */}
        {turnStep === 'phase_banner' && bannerText && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <div className="rounded-2xl bg-[#04111d]/92 border border-cyan-400/65 px-5 py-2.5 shadow-xl shadow-cyan-950/60">
              <p className="font-display text-xl sm:text-2xl font-black text-cyan-300 tracking-wide">
                {bannerText}
              </p>
            </div>
          </div>
        )}

        {/* Shot outcome pill */}
        {turnStep === 'result_pause' && lastCallout && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#04111d]/90 border border-cyan-400/40 px-3.5 py-1">
            <span
              className="text-xs font-black tracking-wide"
              style={{ color: lastCallout.color }}
            >
              {lastCallout.text}
            </span>
          </div>
        )}

        {/* Goalkeeper countdown pill */}
        {turnPhase === 'bot_shooting' && turnStep === 'pick_dive' && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#04111d]/90 border border-cyan-400/55 px-3 py-1 flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-mono text-xs font-black text-cyan-300">
              {countdownDisplay.toFixed(1)}s
            </span>
          </div>
        )}

        {/* Exit confirmation inside active bet match */}
        {confirmExitOpen && isBetMatch && turnPhase !== 'finished' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#07111d] border border-cyan-400/40 p-4 text-center space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                Abandone pari a?
              </h3>
              <p className="text-xs text-slate-300">
                Si ou kite match la kounye a, li konte kòm{' '}
                <strong className="text-white">pèdi</strong> epi miz{' '}
                <strong className="text-cyan-300">{formatHTG(betAmount)}</strong> la pa
                retounen.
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
                    onExit();
                  }}
                  className="h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition"
                >
                  Kite · Pèdi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* End-of-match overlay */}
        {turnPhase === 'finished' && matchResult && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#07111d] border border-cyan-400/35 p-5 text-center space-y-3 shadow-2xl">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center">
                <Trophy
                  className={`h-6 w-6 ${
                    matchResult === 'win'
                      ? 'text-cyan-400'
                      : matchResult === 'draw'
                      ? 'text-sky-200'
                      : 'text-slate-300'
                  }`}
                />
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/80">
                  {isSuddenDeath ? 'Fin match · Sudden Death' : 'Fin match · Pènalte'}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-black text-white">
                  {matchResult === 'win'
                    ? 'Ou Genyen!'
                    : matchResult === 'draw'
                    ? 'Egalite'
                    : 'Ou Pèdi'}
                </h2>
                <p className="mt-1 font-mono tabular-nums text-xl font-black text-cyan-300">
                  {playerScore} − {botScore}
                </p>
              </div>

              {isBetMatch && (
                <div className="rounded-xl bg-[#040b14] border border-cyan-400/25 px-3 py-2.5 text-xs space-y-1">
                  <p
                    className={`font-mono font-black text-sm ${
                      matchResult === 'win'
                        ? 'text-cyan-400'
                        : matchResult === 'draw'
                        ? 'text-sky-200'
                        : 'text-slate-300'
                    }`}
                  >
                    {matchResult === 'win'
                      ? `+${formatHTG(betAmount * 2)}`
                      : matchResult === 'draw'
                      ? `Ranbouse ${formatHTG(betAmount)}`
                      : `-${formatHTG(betAmount)}`}
                  </p>
                  <p className="text-slate-300/75">
                    {isSettlingBet
                      ? 'N ap mete balans ou ajou...'
                      : betSettleMessage || 'Miz la regle sou kont ou.'}
                  </p>
                </div>
              )}

              {/* Bet mode strictly shows ONLY "Meni Prensipal" */}
              {isBetMatch ? (
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-sm font-black transition"
                >
                  Meni Prensipal
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {onRestartFree && (
                    <button
                      type="button"
                      onClick={onRestartFree}
                      className="h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111d] text-sm font-black transition"
                    >
                      Rejwe
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExit}
                    className={`h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-bold transition ${
                      !onRestartFree ? 'col-span-2' : ''
                    }`}
                  >
                    Meni Prensipal
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Exclusive 1-Tap 6-Zone Button Grid */}
      <div className="shrink-0 mt-2.5 rounded-2xl bg-[#07111d] border border-cyan-400/25 p-2.5 space-y-2">
        <p className="text-[11px] font-semibold text-center text-sky-200/80">
          {turnPhase === 'player_shooting' && turnStep === 'pick_zone'
            ? 'Chwazi zòn pou tire dirèkteman'
            : turnPhase === 'bot_shooting' && turnStep === 'pick_dive'
            ? 'Chwazi zòn pou plonje'
            : turnPhase === 'finished'
            ? 'Match la fini'
            : 'Swiv aksyon an...'}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {PENALTY_ZONES.map((z) => {
            const disabled = !canPickZone;
            const isLast = lastZoneId === z.id && turnStep === 'animating';
            return (
              <button
                key={z.id}
                type="button"
                disabled={disabled}
                onClick={() => handleZonePick(z)}
                className={`h-10 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                  isLast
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
