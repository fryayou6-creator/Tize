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
  | 'charge_power'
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
  keeperStartCol: PenaltyCol;
  keeperTargetNormX: number;
  keeperTargetNormY: number;
  keeperTargetCol: PenaltyCol;
  keeperTargetRow: 'high' | 'low';
  outcome: PenaltyShotOutcome;
  quality?: 'perfect' | 'weak' | 'over';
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

interface TrailPoint {
  x: number;
  y: number;
  r: number;
}

interface GoalGeometry {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  horizonY: number;
  spotX: number;
  spotY: number;
}

const MAX_POPS = 6;
const MAX_TRAIL = 10;

function computeGoalGeometry(w: number, h: number): GoalGeometry {
  const goalWidth = Math.min(w * 0.78, 360);
  const goalHeight = Math.min(h * 0.31, goalWidth * 0.44);
  const left = (w - goalWidth) / 2;
  const right = left + goalWidth;
  const top = Math.max(46, h * 0.21);
  const bottom = top + goalHeight;
  return {
    left,
    right,
    top,
    bottom,
    width: goalWidth,
    height: goalHeight,
    horizonY: bottom - goalHeight * 0.14,
    spotX: w * 0.5,
    spotY: Math.min(h - 36, h * 0.85),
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

function getShotOutcomeBadge(outcome: PenaltyShotOutcome, isPlayerShot: boolean): {
  text: string;
  color: string;
} {
  if (outcome === 'goal') {
    return {
      text: isPlayerShot ? 'GÒL!' : 'GÒL BOT',
      color: isPlayerShot ? '#4ade80' : '#f87171',
    };
  }
  if (outcome === 'saved') {
    return {
      text: isPlayerShot ? 'BLÒKE!' : 'ARÈ PÈFÈ!',
      color: isPlayerShot ? '#fbbf24' : '#4ade80',
    };
  }
  if (outcome === 'post') {
    return { text: 'POTE!', color: '#fb923c' };
  }
  return { text: 'DEYÒ!', color: '#94a3b8' };
}

function renderDotColor(outcome: PenaltyShotOutcome): string {
  if (outcome === 'goal') return 'bg-emerald-400 border-emerald-200';
  if (outcome === 'saved') return 'bg-amber-500 border-amber-300';
  return 'bg-rose-500 border-rose-300';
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

  // Sound preference (shared AudioContext in lib/sound.ts)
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
  const [selectedZone, setSelectedZone] = useState<PenaltyZone | null>(null);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);
  const [powerDisplay, setPowerDisplay] = useState(0.15);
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
  const hoveredZoneIdRef = useRef<string | null>(null);
  const playerShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const botShotsRef = useRef<PenaltyShotOutcome[]>([]);
  const isSuddenDeathRef = useRef(false);
  const playerShotZoneHistoryRef = useRef<string[]>([]);
  const playerDiveHistoryRef = useRef<PenaltyCol[]>([]);

  // Animation refs (zero allocations per frame where possible)
  const powerValRef = useRef(0.15);
  const powerDirRef = useRef(1);
  const powerStartAtRef = useRef(0);
  const diveDeadlineRef = useRef(0);
  const netRippleRef = useRef(0);
  const flashAlphaRef = useRef(0);
  const flashColorRef = useRef('#22c55e');
  const keeperIdlePhaseRef = useRef(0);
  const trailRef = useRef<TrailPoint[]>([]);
  const popsRef = useRef<PopBadge[]>([]);
  const shotAnimRef = useRef<ShotAnimState>({
    active: false,
    isPlayerShot: true,
    startTime: 0,
    durationMs: 560,
    targetNormX: 0.5,
    targetNormY: 0.5,
    keeperStartCol: 'center',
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

  // Sync callback refs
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
    popsRef.current.push({ text, color, x, y, age: 0, maxAge: 1.05 });
    if (popsRef.current.length > MAX_POPS) {
      popsRef.current.shift();
    }
  }, []);

  const finishMatch = useCallback(
    (finalPlayerShots: PenaltyShotOutcome[], finalBotShots: PenaltyShotOutcome[], sd: boolean) => {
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

  // Trigger Bot shot countdown cleanly
  const beginBotShotTurn = useCallback(() => {
    phaseRef.current = 'bot_shooting';
    stepRef.current = 'pick_dive';
    selectedZoneRef.current = null;
    trailRef.current = [];
    diveDeadlineRef.current = performance.now() + cfg.saveCountdownSec * 1000;
    setTurnPhase('bot_shooting');
    setTurnStep('pick_dive');
    setSelectedZone(null);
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
    setSelectedZone(null);
    setLastCallout(null);
  }, []);

  // Resolve next turn strictly following 5 shots each -> role swap -> Sudden Death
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
          // Completed all 5 player shots -> swap roles!
          stepRef.current = 'phase_banner';
          setTurnStep('phase_banner');
          setBannerText('OU VIN GADYEN!');
          playPenaltyWhistle(soundEnabledRef.current);
          scheduleTimeout(() => {
            setBannerText('');
            beginBotShotTurn();
          }, 1250);
          return;
        }
        // In Sudden Death: Bot takes its matching shot
        beginBotShotTurn();
        return;
      }

      // justPlayed === 'bot'
      if (!isSuddenDeathRef.current) {
        if (updatedBotShots.length < PENALTY_REGULATION_SHOTS) {
          beginBotShotTurn();
          return;
        }
        // 5 vs 5 completed!
        if (myS !== botS) {
          finishMatch(updatedPlayerShots, updatedBotShots, false);
          return;
        }
        // Tied 5-5 -> enter Sudden Death!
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
        }, 1250);
        return;
      }

      // Sudden Death round completed (1 player + 1 bot shot)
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
      }, 1050);
    },
    [beginBotShotTurn, beginPlayerShotTurn, finishMatch, scheduleTimeout]
  );

  const launchBotShot = useCallback(
    (diveZone: PenaltyZone) => {
      if (phaseRef.current !== 'bot_shooting' || stepRef.current !== 'pick_dive') {
        return;
      }

      stepRef.current = 'animating';
      selectedZoneRef.current = diveZone;
      setTurnStep('animating');
      setSelectedZone(diveZone);
      playerDiveHistoryRef.current.push(diveZone.col);
      if (playerDiveHistoryRef.current.length > 10) {
        playerDiveHistoryRef.current.shift();
      }

      const botPlan = chooseBotShot(difficulty, playerDiveHistoryRef.current);
      const result = resolveBotShot({
        difficulty,
        target: botPlan.zone,
        playerDive: diveZone,
        willMiss: botPlan.willMiss,
        willHitPost: botPlan.willHitPost,
      });

      playPenaltyKick(soundEnabledRef.current);
      trailRef.current = [];
      shotAnimRef.current = {
        active: true,
        isPlayerShot: false,
        startTime: performance.now(),
        durationMs: difficulty === 'legend' ? 500 : 580,
        targetNormX: result.finalNormX,
        targetNormY: result.finalNormY,
        keeperStartCol: 'center',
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
      }, difficulty === 'legend' ? 520 : 600);

      scheduleTimeout(() => {
        shotAnimRef.current.active = false;
        advanceAfterShot('bot', playerShotsRef.current, nextBotShots);
      }, 1550);
    },
    [advanceAfterShot, difficulty, scheduleTimeout]
  );

  const launchPlayerShot = useCallback(() => {
    const target = selectedZoneRef.current;
    if (
      phaseRef.current !== 'player_shooting' ||
      stepRef.current !== 'charge_power' ||
      !target
    ) {
      return;
    }

    const power = powerValRef.current;
    stepRef.current = 'animating';
    setTurnStep('animating');

    const botDive = chooseBotDiveZone(difficulty, playerShotZoneHistoryRef.current);
    const result = resolvePlayerShot({
      difficulty,
      target,
      keeperDive: botDive,
      power,
    });

    playerShotZoneHistoryRef.current.push(target.id);
    if (playerShotZoneHistoryRef.current.length > 10) {
      playerShotZoneHistoryRef.current.shift();
    }

    playPenaltyKick(soundEnabledRef.current);
    trailRef.current = [];
    shotAnimRef.current = {
      active: true,
      isPlayerShot: true,
      startTime: performance.now(),
      durationMs: 560,
      targetNormX: result.finalNormX,
      targetNormY: result.finalNormY,
      keeperStartCol: 'center',
      keeperTargetNormX: botDive.normX,
      keeperTargetNormY: botDive.normY,
      keeperTargetCol: botDive.col,
      keeperTargetRow: botDive.row,
      outcome: result.outcome,
      quality: result.quality,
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
    }, 580);

    scheduleTimeout(() => {
      shotAnimRef.current.active = false;
      advanceAfterShot('player', nextPlayerShots, botShotsRef.current);
    }, 1520);
  }, [advanceAfterShot, difficulty, scheduleTimeout]);

  const handleZonePick = useCallback(
    (zone: PenaltyZone) => {
      if (phaseRef.current === 'player_shooting' && stepRef.current === 'pick_zone') {
        selectedZoneRef.current = zone;
        setSelectedZone(zone);
        powerValRef.current = 0.12;
        powerDirRef.current = 1;
        powerStartAtRef.current = performance.now();
        stepRef.current = 'charge_power';
        setTurnStep('charge_power');
        setPowerDisplay(0.12);
        return;
      }
      if (phaseRef.current === 'player_shooting' && stepRef.current === 'charge_power') {
        selectedZoneRef.current = zone;
        setSelectedZone(zone);
        return;
      }
      if (phaseRef.current === 'bot_shooting' && stepRef.current === 'pick_dive') {
        launchBotShot(zone);
      }
    },
    [launchBotShot]
  );

  // Opening whistle once on mount + cleanup all timers on unmount
  useEffect(() => {
    const startWhistle = window.setTimeout(() => {
      playPenaltyWhistle(soundEnabledRef.current);
    }, 180);
    return () => {
      window.clearTimeout(startWhistle);
      clearAllTimeouts();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      trailRef.current = [];
      popsRef.current = [];
    };
  }, [clearAllTimeouts]);

  // Keyboard support (Space / Enter to shoot)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        if (phaseRef.current === 'player_shooting' && stepRef.current === 'charge_power') {
          e.preventDefault();
          launchPlayerShot();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [launchPlayerShot]);

  // Canvas zone hit testing
  const findZoneFromPointer = useCallback((clientX: number, clientY: number): PenaltyZone | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const g = computeGoalGeometry(rect.width, rect.height);

    // Allow slightly generous margin around posts/crossbar
    if (x < g.left - 18 || x > g.right + 18 || y < g.top - 18 || y > g.bottom + 24) {
      return null;
    }

    const relX = (x - g.left) / g.width;
    const relY = (y - g.top) / g.height;
    const col: PenaltyCol = relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';
    const row: 'high' | 'low' = relY < 0.5 ? 'high' : 'low';
    return PENALTY_ZONES.find((z) => z.col === col && z.row === row) ?? null;
  }, []);

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const zone = findZoneFromPointer(e.clientX, e.clientY);
      const id = zone?.id ?? null;
      if (hoveredZoneIdRef.current !== id) {
        hoveredZoneIdRef.current = id;
        setHoveredZoneId(id);
      }
    },
    [findZoneFromPointer]
  );

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (phaseRef.current === 'player_shooting' && stepRef.current === 'charge_power') {
        const zone = findZoneFromPointer(e.clientX, e.clientY);
        if (zone && zone.id !== selectedZoneRef.current?.id) {
          selectedZoneRef.current = zone;
          setSelectedZone(zone);
          return;
        }
        launchPlayerShot();
        return;
      }
      const zone = findZoneFromPointer(e.clientX, e.clientY);
      if (zone) handleZonePick(zone);
    },
    [findZoneFromPointer, handleZonePick, launchPlayerShot]
  );

  // Main 60fps Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastPowerUiSync = 0;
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
      keeperIdlePhaseRef.current += dt * 3.1;
      netRippleRef.current = Math.max(0, netRippleRef.current - dt * 1.45);
      flashAlphaRef.current = Math.max(0, flashAlphaRef.current - dt * 2.2);

      // Update power meter sweep during charge_power
      if (phaseRef.current === 'player_shooting' && stepRef.current === 'charge_power') {
        powerValRef.current += powerDirRef.current * cfg.meterSpeed * dt;
        if (powerValRef.current >= 1) {
          powerValRef.current = 1;
          powerDirRef.current = -1;
        } else if (powerValRef.current <= 0.04) {
          powerValRef.current = 0.04;
          powerDirRef.current = 1;
        }
        if (now - lastPowerUiSync > 32) {
          lastPowerUiSync = now;
          setPowerDisplay(powerValRef.current);
        }
      }

      // Update keeper dive countdown during pick_dive
      if (phaseRef.current === 'bot_shooting' && stepRef.current === 'pick_dive') {
        const remainingMs = Math.max(0, diveDeadlineRef.current - now);
        const remainingSec = remainingMs / 1000;
        if (now - lastCountdownUiSync > 50) {
          lastCountdownUiSync = now;
          setCountdownDisplay(remainingSec);
        }
        if (remainingMs <= 0) {
          const fallback = PENALTY_ZONES[4]; // center-low
          launchBotShot(fallback);
        }
      }

      // 1. Stadium twilight sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, g.horizonY);
      skyGrad.addColorStop(0, '#070e1c');
      skyGrad.addColorStop(0.58, '#0f2340');
      skyGrad.addColorStop(1, '#1a385c');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cssW, g.horizonY + 8);

      // Soft floodlight glow left & right
      const drawFloodlight = (lx: number, ly: number) => {
        const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, cssW * 0.34);
        glow.addColorStop(0, 'rgba(226,232,240,0.48)');
        glow.addColorStop(0.35, 'rgba(186,230,253,0.12)');
        glow.addColorStop(1, 'rgba(15,23,42,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, ly, cssW * 0.34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e2e8f0';
        drawRoundedRect(ctx, lx - 12, ly - 5, 24, 9, 3);
        ctx.fill();
      };
      drawFloodlight(cssW * 0.14, 24);
      drawFloodlight(cssW * 0.86, 24);

      // Stadium tiers & crowd silhouette
      const crowdTop = Math.max(40, g.top - 34);
      ctx.fillStyle = '#091221';
      ctx.fillRect(0, crowdTop, cssW, g.horizonY - crowdTop + 6);
      // Subtle crowd lights
      for (let i = 0; i < 42; i++) {
        const px = ((i * 73) % 100) * 0.01 * cssW;
        const py = crowdTop + 6 + ((i * 31) % Math.max(12, Math.floor(g.horizonY - crowdTop - 10)));
        ctx.fillStyle =
          i % 7 === 0
            ? 'rgba(250,204,21,0.38)'
            : i % 5 === 0
            ? 'rgba(163,230,53,0.28)'
            : 'rgba(148,163,184,0.18)';
        ctx.fillRect(px, py, 2.2, 2.2);
      }

      // Advertising board strip behind goal line
      const adH = 14;
      const adY = g.horizonY - adH;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, adY, cssW, adH);
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(cssW * 0.08, adY + 2, cssW * 0.24, adH - 4);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(cssW * 0.38, adY + 2, cssW * 0.24, adH - 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cssW * 0.68, adY + 2, cssW * 0.24, adH - 4);

      // 2. Striped turf grass
      const grassH = cssH - g.horizonY;
      const stripeCount = 8;
      for (let i = 0; i < stripeCount; i++) {
        const y0 = g.horizonY + (i / stripeCount) * grassH;
        const y1 = g.horizonY + ((i + 1) / stripeCount) * grassH;
        ctx.fillStyle = i % 2 === 0 ? '#166534' : '#15803d';
        ctx.fillRect(0, y0, cssW, y1 - y0 + 1);
      }

      // Soft pitch vignette for depth
      const pitchShade = ctx.createLinearGradient(0, g.horizonY, 0, cssH);
      pitchShade.addColorStop(0, 'rgba(0,0,0,0.28)');
      pitchShade.addColorStop(0.25, 'rgba(0,0,0,0)');
      pitchShade.addColorStop(1, 'rgba(0,0,0,0.26)');
      ctx.fillStyle = pitchShade;
      ctx.fillRect(0, g.horizonY, cssW, grassH);

      // Crisp white pitch markings
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 2;
      // Goal line
      ctx.beginPath();
      ctx.moveTo(0, g.bottom);
      ctx.lineTo(cssW, g.bottom);
      ctx.stroke();

      // 6-yard box perspective
      const boxTopInset = g.width * 0.08;
      const boxBottomY = g.bottom + (g.spotY - g.bottom) * 0.36;
      const boxSpread = g.width * 0.14;
      ctx.beginPath();
      ctx.moveTo(g.left - boxTopInset, g.bottom);
      ctx.lineTo(g.left - boxTopInset - boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset + boxSpread, boxBottomY);
      ctx.lineTo(g.right + boxTopInset, g.bottom);
      ctx.stroke();

      // Outer penalty box perspective line
      const outerY = g.spotY + 12;
      ctx.beginPath();
      ctx.moveTo(0, outerY);
      ctx.lineTo(cssW, outerY);
      ctx.stroke();

      // Penalty spot
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.ellipse(g.spotX, g.spotY + 2, 10, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. Goal interior net with dynamic ripple
      const netDepth = 16;
      ctx.fillStyle = 'rgba(5, 10, 18, 0.38)';
      ctx.fillRect(g.left, g.top, g.width, g.height);

      const ripple = netRippleRef.current;
      const rippleWave = (x: number, y: number) => {
        if (ripple <= 0.01) return 0;
        const anim = shotAnimRef.current;
        const ix = g.left + anim.targetNormX * g.width;
        const iy = g.top + anim.targetNormY * g.height;
        const dist = Math.hypot(x - ix, y - iy);
        return Math.sin(dist * 0.08 - now * 0.03) * Math.exp(-dist * 0.014) * ripple * 11;
      };

      ctx.strokeStyle = 'rgba(241, 245, 249, 0.32)';
      ctx.lineWidth = 1;
      const vCols = 14;
      for (let i = 0; i <= vCols; i++) {
        const bx = g.left + (i / vCols) * g.width;
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) {
          const by = g.top + (s / 6) * g.height;
          const dx = rippleWave(bx, by) * 0.65;
          const dy = rippleWave(bx, by) * 0.4;
          if (s === 0) ctx.moveTo(bx + dx, by + dy);
          else ctx.lineTo(bx + dx, by + dy);
        }
        ctx.stroke();
      }
      const hRows = 7;
      for (let j = 0; j <= hRows; j++) {
        const by = g.top + (j / hRows) * g.height;
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const bx = g.left + (s / 10) * g.width;
          const dx = rippleWave(bx, by) * 0.55;
          const dy = rippleWave(bx, by) * 0.65;
          if (s === 0) ctx.moveTo(bx + dx, by + dy);
          else ctx.lineTo(bx + dx, by + dy);
        }
        ctx.stroke();
      }

      // Side net depth diagonals
      ctx.strokeStyle = 'rgba(226,232,240,0.4)';
      ctx.beginPath();
      ctx.moveTo(g.left, g.top);
      ctx.lineTo(g.left + netDepth, g.top + netDepth * 0.65);
      ctx.lineTo(g.left + netDepth, g.bottom - 2);
      ctx.moveTo(g.right, g.top);
      ctx.lineTo(g.right - netDepth, g.top + netDepth * 0.65);
      ctx.lineTo(g.right - netDepth, g.bottom - 2);
      ctx.stroke();

      // 4. Interactive 6-zone goal overlay (subtle & readable)
      const showZoneTargets =
        (phaseRef.current === 'player_shooting' &&
          (stepRef.current === 'pick_zone' || stepRef.current === 'charge_power')) ||
        (phaseRef.current === 'bot_shooting' && stepRef.current === 'pick_dive');

      if (showZoneTargets) {
        const isDefending = phaseRef.current === 'bot_shooting';
        for (const z of PENALTY_ZONES) {
          const zx = g.left + z.normX * g.width;
          const zy = g.top + z.normY * g.height;
          const isSelected = selectedZoneRef.current?.id === z.id;
          const isHovered = hoveredZoneIdRef.current === z.id;
          const r = isSelected ? 22 : isHovered ? 20 : 16;

          ctx.save();
          ctx.beginPath();
          ctx.arc(zx, zy, r, 0, Math.PI * 2);
          if (isSelected) {
            ctx.fillStyle = isDefending ? 'rgba(56,189,248,0.34)' : 'rgba(132,204,22,0.38)';
            ctx.strokeStyle = isDefending ? '#38bdf8' : '#a3e635';
            ctx.lineWidth = 3;
          } else if (isHovered) {
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 2;
          } else {
            ctx.fillStyle = 'rgba(15,23,42,0.38)';
            ctx.strokeStyle = isDefending
              ? 'rgba(56,189,248,0.55)'
              : 'rgba(163,230,53,0.55)';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 3]);
          }
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          if (isSelected) {
            // Crosshair inner dot
            ctx.fillStyle = isDefending ? '#e0f2fe' : '#ecfccb';
            ctx.beginPath();
            ctx.arc(zx, zy, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 5. Goalkeeper rendering
      const anim = shotAnimRef.current;
      let kX = g.left + g.width * 0.5;
      let kY = g.bottom - 3;
      let kTilt = 0; // radians
      let reachX = 0;
      let reachY = 0;

      if (anim.active) {
        const progress = Math.min(1, (now - anim.startTime) / anim.durationMs);
        const diveE = easeOutCubic(Math.min(1, progress * 1.15));
        const targetKX = g.left + anim.keeperTargetNormX * g.width;
        const diveOffsetX =
          anim.keeperTargetCol === 'left'
            ? -22
            : anim.keeperTargetCol === 'right'
            ? 22
            : 0;
        kX = g.left + g.width * 0.5 + (targetKX - (g.left + g.width * 0.5)) * diveE;
        const jumpHeight = anim.keeperTargetRow === 'high' ? g.height * 0.34 : g.height * 0.1;
        kY = g.bottom - 3 - Math.sin(diveE * Math.PI * 0.65) * jumpHeight;
        kTilt =
          anim.keeperTargetCol === 'left'
            ? -0.92 * diveE
            : anim.keeperTargetCol === 'right'
            ? 0.92 * diveE
            : 0;
        reachX = diveOffsetX * diveE * 0.25;
        reachY = anim.keeperTargetRow === 'high' ? -12 * diveE : -4 * diveE;
      } else {
        // Gentle idle keeper sway
        kX += Math.sin(keeperIdlePhaseRef.current) * 6;
        kY += Math.abs(Math.sin(keeperIdlePhaseRef.current * 2)) * -2;
      }

      // Keeper ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(kX, g.bottom + 2, 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      const isPlayerKeeper = phaseRef.current === 'bot_shooting';
      const jerseyColor = isPlayerKeeper
        ? '#84cc16'
        : difficulty === 'legend'
        ? '#f59e0b'
        : '#ef4444';
      const shortsColor = isPlayerKeeper ? '#0f172a' : '#18181b';

      ctx.save();
      ctx.translate(kX + reachX, kY - 34 + reachY);
      ctx.rotate(kTilt);

      // Legs
      ctx.strokeStyle = shortsColor;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, 14);
      ctx.lineTo(-10, 32);
      ctx.moveTo(7, 14);
      ctx.lineTo(10, 32);
      ctx.stroke();

      // Torso / Jersey
      ctx.fillStyle = jerseyColor;
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, -14, -10, 28, 28, 6);
      ctx.fill();
      ctx.stroke();

      // Arms + gloves
      ctx.strokeStyle = jerseyColor;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-13, -3);
      ctx.lineTo(-27, anim.active ? -18 : -10);
      ctx.moveTo(13, -3);
      ctx.lineTo(27, anim.active ? -18 : -10);
      ctx.stroke();

      // Gloves
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-28, anim.active ? -19 : -11, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(28, anim.active ? -19 : -11, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head
      ctx.fillStyle = '#9a6642';
      ctx.beginPath();
      ctx.arc(0, -21, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hair / cap highlight
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(0, -24, 9, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 6. Goal posts & crossbar drawn over keeper inside frame
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(g.left, g.bottom + 2);
      ctx.lineTo(g.left, g.top);
      ctx.lineTo(g.right, g.top);
      ctx.lineTo(g.right, g.bottom + 2);
      ctx.stroke();

      // Subtle post inner sheen
      ctx.strokeStyle = 'rgba(148,163,184,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(g.left + 2, g.bottom + 1);
      ctx.lineTo(g.left + 2, g.top + 2);
      ctx.lineTo(g.right - 2, g.top + 2);
      ctx.lineTo(g.right - 2, g.bottom + 1);
      ctx.stroke();

      // 7. Ball position, shadow, spin & trail
      let ballX = g.spotX;
      let ballY = g.spotY;
      let ballR = 17;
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
          addPop(badge.text, badge.color, impactX, Math.max(g.top + 16, impactY - 14));

          if (anim.outcome === 'goal') {
            netRippleRef.current = 1;
            flashColorRef.current = anim.isPlayerShot ? '#4ade80' : '#ef4444';
            flashAlphaRef.current = 0.28;
            playPenaltyNet(soundEnabledRef.current, !anim.isPlayerShot);
          } else if (anim.outcome === 'saved') {
            flashColorRef.current = anim.isPlayerShot ? '#f59e0b' : '#4ade80';
            flashAlphaRef.current = 0.2;
            playPenaltySave(soundEnabledRef.current, !anim.isPlayerShot);
          } else if (anim.outcome === 'post') {
            playPenaltyPost(soundEnabledRef.current);
          } else {
            flashColorRef.current = '#64748b';
            flashAlphaRef.current = 0.14;
          }
        }

        const flightT = Math.min(1, rawT);
        const eT = easeInOutQuad(flightT);
        const targetX = g.left + anim.targetNormX * g.width;
        const targetY = g.top + anim.targetNormY * g.height;

        if (rawT <= 1) {
          const arcLift = Math.sin(flightT * Math.PI) * 34;
          ballX = g.spotX + (targetX - g.spotX) * eT;
          ballY = g.spotY + (targetY - g.spotY) * eT - arcLift;
          ballR = 17 - eT * 6.5;
          shadowY = g.spotY + (g.bottom + 2 - g.spotY) * eT;
          shadowScale = 1 - eT * 0.45;
          ballSpin = flightT * 14;

          trailRef.current.push({ x: ballX, y: ballY, r: ballR * 0.72 });
          if (trailRef.current.length > MAX_TRAIL) trailRef.current.shift();
        } else {
          // Short post-impact rebound / settle inside net
          const afterT = Math.min(1, (now - anim.impactTime) / 480);
          if (anim.outcome === 'goal') {
            ballX = targetX;
            ballY = targetY + easeOutCubic(afterT) * Math.max(0, g.bottom - 10 - targetY) * 0.5;
            ballR = 10.2;
            shadowY = g.bottom;
            shadowScale = 0.55;
          } else if (anim.outcome === 'saved' || anim.outcome === 'post') {
            const bX = g.left + anim.postBounceX * g.width;
            const bY = g.top + anim.postBounceY * g.height;
            ballX = targetX + (bX - targetX) * easeOutCubic(afterT);
            ballY = targetY + (bY - targetY) * easeOutCubic(afterT) + afterT * 24;
            ballR = 10.5 + afterT * 2.2;
            shadowY = g.bottom + 6;
            shadowScale = 0.6;
          } else {
            ballX = targetX + (targetX - g.spotX) * afterT * 0.18;
            ballY = targetY - afterT * 18;
            ballR = Math.max(6, 10.5 - afterT * 3.5);
            shadowScale = 0.3;
          }
          ballSpin = 14 + afterT * 4;
        }
      }

      // Draw ball trail
      for (let i = 0; i < trailRef.current.length; i++) {
        const pt = trailRef.current[i];
        const alpha = ((i + 1) / trailRef.current.length) * 0.32;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * ((i + 1) / trailRef.current.length), 0, Math.PI * 2);
        ctx.fill();
      }

      // Dynamic ball ground shadow
      ctx.fillStyle = `rgba(0,0,0,${(0.38 * shadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(ballX, shadowY, 18 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soccer ball body
      ctx.save();
      ctx.translate(ballX, ballY);
      ctx.rotate(ballSpin);
      const ballGrad = ctx.createRadialGradient(
        -ballR * 0.35,
        -ballR * 0.35,
        ballR * 0.1,
        0,
        0,
        ballR
      );
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.75, '#e2e8f0');
      ballGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = ballGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Simple classic pentagon patches
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, ballR * 0.31, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + 0.35;
        ctx.beginPath();
        ctx.arc(
          Math.cos(ang) * ballR * 0.68,
          Math.sin(ang) * ballR * 0.68,
          ballR * 0.2,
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
        const py = p.y - easeOutCubic(progress) * 34;
        const alpha = progress < 0.72 ? 1 : 1 - (progress - 0.72) / 0.28;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '900 18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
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
  }, [addPop, cfg.meterSpeed, cfg.saveCountdownSec, difficulty, launchBotShot]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    savePenaltySoundEnabled(next);
  };

  // Sweet-spot bar geometry
  const sweetLeftPct = Math.max(0, (cfg.sweetSpotCenter - cfg.sweetSpotHalfWidth) * 100);
  const sweetWidthPct = Math.min(100 - sweetLeftPct, cfg.sweetSpotHalfWidth * 2 * 100);
  const isPowerInSweet =
    Math.abs(powerDisplay - cfg.sweetSpotCenter) <= cfg.sweetSpotHalfWidth;

  const myDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => playerShots[i]);
  const botDots = Array.from({ length: PENALTY_REGULATION_SHOTS }, (_, i) => botShots[i]);

  return (
    <div className="flex-1 flex flex-col w-full max-w-lg mx-auto px-3 pt-2.5 pb-3 overflow-hidden h-full">
      {/* Compact Top HUD */}
      <div className="shrink-0 rounded-2xl bg-[#141418] border border-white/[0.08] px-3 py-2 mb-2 flex items-center justify-between gap-2">
        {/* Player side */}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-lime-400">OU</span>
            <span className="font-mono tabular-nums text-lg font-black text-white leading-none">
              {playerScore}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1">
            {myDots.map((dot, idx) => (
              <span
                key={`p-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border ${
                  dot ? renderDotColor(dot) : 'bg-white/10 border-white/20'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Center Phase Badge + Controls */}
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide uppercase inline-flex items-center gap-1 ${
              isSuddenDeath
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : turnPhase === 'player_shooting'
                ? 'bg-lime-500/20 text-lime-300 border border-lime-500/40'
                : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
            }`}
          >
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
            <span className="font-mono text-[10px] font-bold text-amber-300 inline-flex items-center gap-0.5">
              <Crown className="h-2.5 w-2.5" />
              {formatHTG(betAmount)}
            </span>
          )}
        </div>

        {/* Bot side */}
        <div className="min-w-0 text-right">
          <div className="flex items-center justify-end gap-1.5">
            <span className="font-mono tabular-nums text-lg font-black text-white leading-none">
              {botScore}
            </span>
            <span
              className={`text-[11px] font-bold ${
                difficulty === 'legend' ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {difficulty === 'legend' ? 'LEJAND' : 'BOT'}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1">
            {botDots.map((dot, idx) => (
              <span
                key={`b-${idx}`}
                className={`h-2.5 w-2.5 rounded-full border ${
                  dot ? renderDotColor(dot) : 'bg-white/10 border-white/20'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Tiny Utility Row */}
      <div className="shrink-0 flex items-center justify-between gap-2 mb-2 px-0.5">
        <span className="text-[11px] font-medium text-[#a1a1aa] truncate">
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
            className="h-8 w-8 rounded-lg bg-[#141418] border border-white/10 text-[#d4d4d8] hover:text-white flex items-center justify-center transition"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-rose-400" />}
          </button>

          {!isBetMatch && onRestartFree && turnPhase !== 'finished' && (
            <button
              type="button"
              onClick={onRestartFree}
              aria-label="Rekòmanse"
              className="h-8 w-8 rounded-lg bg-[#141418] border border-white/10 text-[#d4d4d8] hover:text-white flex items-center justify-center transition"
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
            className="h-8 px-2.5 rounded-lg bg-[#141418] border border-white/10 hover:border-rose-500/50 text-[#d4d4d8] hover:text-rose-300 text-xs font-semibold inline-flex items-center gap-1 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Kite</span>
          </button>
        </div>
      </div>

      {/* Main Portrait Pitch Canvas */}
      <div className="relative flex-1 min-h-[260px] rounded-2xl overflow-hidden border border-white/10 bg-[#070e1c] shadow-2xl">
        <canvas
          ref={canvasRef}
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          className="w-full h-full block touch-none cursor-crosshair"
        />

        {/* Phase transition banner */}
        {turnStep === 'phase_banner' && bannerText && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <div className="rounded-2xl bg-[#0b0b0d]/90 border border-lime-400/50 px-5 py-2.5 shadow-xl">
              <p className="font-display text-xl sm:text-2xl font-black text-lime-300 tracking-wide">
                {bannerText}
              </p>
            </div>
          </div>
        )}

        {/* Shot outcome pill */}
        {turnStep === 'result_pause' && lastCallout && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#0b0b0d]/85 border border-white/15 px-3.5 py-1">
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
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#0b0b0d]/85 border border-sky-400/50 px-3 py-1 flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-mono text-xs font-black text-sky-300">
              {countdownDisplay.toFixed(1)}s
            </span>
          </div>
        )}

        {/* Exit confirmation inside active bet match */}
        {confirmExitOpen && isBetMatch && turnPhase !== 'finished' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#141418] border border-rose-500/45 p-4 text-center space-y-3">
              <h3 className="font-display text-lg font-bold text-white">
                Abandone pari a?
              </h3>
              <p className="text-xs text-[#a1a1aa]">
                Si ou kite match la kounye a, li konte kòm <strong className="text-rose-400">pèdi</strong> epi miz{' '}
                <strong className="text-white">{formatHTG(betAmount)}</strong> la pa retounen.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(false)}
                  className="h-10 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
                >
                  Kontinye jwe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmExitOpen(false);
                    onExit();
                  }}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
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
            <div className="w-full max-w-xs rounded-2xl bg-[#141418] border border-white/15 p-5 text-center space-y-3 shadow-2xl">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center">
                <Trophy
                  className={`h-6 w-6 ${
                    matchResult === 'win'
                      ? 'text-lime-400'
                      : matchResult === 'draw'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                />
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#a1a1aa]">
                  {isSuddenDeath ? 'Fin match · Sudden Death' : 'Fin match · Pènalte'}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-black text-white">
                  {matchResult === 'win'
                    ? 'Ou Genyen!'
                    : matchResult === 'draw'
                    ? 'Egalite'
                    : 'Ou Pèdi'}
                </h2>
                <p className="mt-1 font-mono tabular-nums text-xl font-black text-lime-300">
                  {playerScore} − {botScore}
                </p>
              </div>

              {isBetMatch && (
                <div className="rounded-xl bg-[#0b0b0d] border border-white/10 px-3 py-2.5 text-xs space-y-1">
                  <p
                    className={`font-mono font-black text-sm ${
                      matchResult === 'win'
                        ? 'text-emerald-400'
                        : matchResult === 'draw'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {matchResult === 'win'
                      ? `+${formatHTG(betAmount * 2)}`
                      : matchResult === 'draw'
                      ? `Ranbouse ${formatHTG(betAmount)}`
                      : `-${formatHTG(betAmount)}`}
                  </p>
                  <p className="text-[#a1a1aa]">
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
                  className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b0b0d] text-sm font-black transition"
                >
                  Meni Prensipal
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {onRestartFree && (
                    <button
                      type="button"
                      onClick={onRestartFree}
                      className="h-11 rounded-xl bg-lime-500 hover:bg-lime-400 text-[#0b0b0d] text-sm font-black transition"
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

      {/* Bottom Interactive Controls (Power Bar OR 6-Zone Tap Grid) */}
      <div className="shrink-0 mt-2.5 rounded-2xl bg-[#141418] border border-white/[0.08] p-2.5 space-y-2">
        {turnPhase === 'player_shooting' && turnStep === 'charge_power' ? (
          <>
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-[#a1a1aa]">
                Zòn: <strong className="text-lime-300">{selectedZone?.label}</strong>
              </span>
              <span className={isPowerInSweet ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                {isPowerInSweet ? 'PÈFÈ!' : 'Vize zòn vèt la'}
              </span>
            </div>

            <div className="relative h-6 rounded-full bg-[#0b0b0d] border border-white/15 overflow-hidden">
              {/* Green sweet spot */}
              <div
                className="absolute inset-y-0 bg-emerald-500/40 border-x-2 border-emerald-400"
                style={{ left: `${sweetLeftPct}%`, width: `${sweetWidthPct}%` }}
              />
              {/* Overpower warning right tail */}
              <div
                className="absolute inset-y-0 right-0 bg-rose-500/20"
                style={{ left: `${Math.min(100, sweetLeftPct + sweetWidthPct)}%` }}
              />
              {/* Sweeping cursor */}
              <div
                className="absolute inset-y-0 w-1.5 -ml-[3px] rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                style={{ left: `${powerDisplay * 100}%` }}
              />
            </div>

            <div className="grid grid-cols-[auto_1fr] gap-2">
              <button
                type="button"
                onClick={() => {
                  stepRef.current = 'pick_zone';
                  setTurnStep('pick_zone');
                }}
                className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#d4d4d8] transition"
              >
                Chanje zòn
              </button>
              <button
                type="button"
                onClick={launchPlayerShot}
                className="h-10 rounded-xl bg-lime-500 hover:bg-lime-400 text-[#0b0b0d] text-sm font-black tracking-wide transition active:scale-[0.98]"
              >
                TIRE!
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[11px] font-semibold text-center text-[#a1a1aa]">
              {turnPhase === 'player_shooting'
                ? 'Chwazi ki kote ou vle tire a (sou gòl la oswa anba)'
                : turnPhase === 'bot_shooting' && turnStep === 'pick_dive'
                ? 'Chwazi ki kote ou vle plonje pou blòke tir la!'
                : turnPhase === 'finished'
                ? 'Match la fini'
                : 'Swiv aksyon an...'}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {PENALTY_ZONES.map((z) => {
                const disabled =
                  !(turnPhase === 'player_shooting' && turnStep === 'pick_zone') &&
                  !(turnPhase === 'bot_shooting' && turnStep === 'pick_dive');
                const isPicked = selectedZone?.id === z.id;
                const isDefend = turnPhase === 'bot_shooting';
                return (
                  <button
                    key={z.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleZonePick(z)}
                    className={`h-9 rounded-lg text-[11px] font-bold border transition whitespace-nowrap ${
                      isPicked
                        ? isDefend
                          ? 'bg-sky-500 text-[#0b0b0d] border-sky-300'
                          : 'bg-lime-500 text-[#0b0b0d] border-lime-300'
                        : disabled
                        ? 'bg-[#0b0b0d] text-[#52525b] border-white/[0.06] cursor-not-allowed'
                        : 'bg-[#0b0b0d] text-white border-white/10 hover:border-lime-400/60 active:scale-[0.97]'
                    }`}
                  >
                    {z.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
