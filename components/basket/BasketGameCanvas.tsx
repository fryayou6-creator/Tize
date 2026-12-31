'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Crown,
  Home,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  BASKET_DIFFICULTIES,
  BasketDifficulty,
  BasketMatchResult,
  computeBallisticShotFromCharge,
  computeShotSweetSpot,
  COURT,
  formatBasketClock,
  formatBasketDifficulty,
} from '@/lib/basket';

import { playSharedTone } from '@/lib/sound';
import { formatHTG } from '@/lib/types';

export interface BasketFinishedSummary {
  difficulty: BasketDifficulty;
  myScore: number;
  botScore: number;
  result: BasketMatchResult;
  wentToSuddenDeath: boolean;
  twoPointersMade: number;
  threePointersMade: number;
}

export interface BasketForfeitInfo {
  reason: string;
}

export interface BasketSettleInfo {
  payout: number;
  error?: string;
}

interface BasketGameCanvasProps {
  difficulty: BasketDifficulty;
  isActiveTab: boolean;
  isBetMatch?: boolean;
  betAmount?: number;
  isSettling?: boolean;
  settleInfo?: BasketSettleInfo | null;
  forfeitInfo?: BasketForfeitInfo | null;
  onExitToLobby: () => void;
  onForfeitExit?: () => void;
  onMatchFinished: (summary: BasketFinishedSummary) => void;
  onScoreSnapshot?: (myScore: number, botScore: number, wentToSuddenDeath: boolean) => void;
}

interface Actor {
  x: number;
  y: number; // feet y
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  stealCooldown: number;
  shootAnim: number;
  charging: boolean;
  chargePower: number; // 0..1 ping-pong meter while holding Tire
  chargeDir: 1 | -1;
}

interface BallState {
  x: number;
  y: number;
  prevY: number;
  vx: number;
  vy: number;
  spin: number;
  owner: 'player' | 'bot' | null;
  lastShooter: 'player' | 'bot' | null;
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

interface NetSway {
  left: number;
  right: number;
}

interface GameSim {
  player: Actor;
  bot: Actor;
  ball: BallState;
  pops: PopText[];
  netSway: NetSway;
  myScore: number;
  botScore: number;
  twoPointersMade: number;
  threePointersMade: number;
  timeLeft: number;
  suddenDeath: boolean;
  resetPause: number;
  nextPossession: 'player' | 'bot' | 'center';
  botDecisionTimer: number;
  botMoveDir: -1 | 0 | 1;
  botShouldJump: boolean;
  botShouldShoot: boolean;
  botChargeTarget: number;
  contactContestTimer: number;
  contactContestToggle: boolean;
  elapsed: number;
  ended: boolean;
}

function createInitialSim(): GameSim {
  return {
    player: {
      x: 120,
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
    bot: {
      x: 300,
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
    myScore: 0,
    botScore: 0,
    twoPointersMade: 0,
    threePointersMade: 0,
    timeLeft: COURT.matchDurationSec,
    suddenDeath: false,
    resetPause: 0,
    nextPossession: 'center',
    botDecisionTimer: 0.2,
    botMoveDir: 0,
    botShouldJump: false,
    botShouldShoot: false,
    botChargeTarget: 0.55,
    contactContestTimer: 0,
    contactContestToggle: false,
    elapsed: 0,
    ended: false,
  };
}

function resetPositionsForInbound(sim: GameSim, possession: 'player' | 'bot' | 'center') {
  sim.player.x = 114;
  sim.player.y = COURT.floorY;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.facing = 1;
  sim.player.grounded = true;
  sim.player.stealCooldown = 0.25;
  sim.player.shootAnim = 0;
  sim.player.charging = false;
  sim.player.chargePower = 0;
  sim.player.chargeDir = 1;

  sim.bot.x = 306;
  sim.bot.y = COURT.floorY;
  sim.bot.vx = 0;
  sim.bot.vy = 0;
  sim.bot.facing = -1;
  sim.bot.grounded = true;
  sim.bot.stealCooldown = 0.25;
  sim.bot.shootAnim = 0;
  sim.bot.charging = false;
  sim.bot.chargePower = 0;
  sim.bot.chargeDir = 1;

  sim.ball.trail = [];
  sim.ball.scoredForCurrentFlight = false;
  sim.ball.lastShooter = null;
  sim.ball.shotValue = 2;
  sim.ball.pickupCooldown = 0.14;
  sim.ball.spin = 0;
  sim.ball.rimTouches = 0;
  sim.contactContestTimer = 0;

  if (possession === 'player') {
    sim.ball.owner = 'player';
    sim.ball.x = sim.player.x + 19;
    sim.ball.y = sim.player.y - 30;
    sim.ball.prevY = sim.ball.y;
    sim.ball.vx = 0;
    sim.ball.vy = 0;
  } else if (possession === 'bot') {
    sim.ball.owner = 'bot';
    sim.ball.x = sim.bot.x - 19;
    sim.ball.y = sim.bot.y - 30;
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

const MAX_BASKET_POPS = 10;

function playBeep(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.08
) {
  playSharedTone(freq, duration, type, gainPeak);
}

export default function BasketGameCanvas({
  difficulty,
  isActiveTab,
  isBetMatch = false,
  betAmount = 0,
  isSettling = false,
  settleInfo = null,
  forfeitInfo = null,
  onExitToLobby,
  onForfeitExit,
  onMatchFinished,
  onScoreSnapshot,
}: BasketGameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSim>(createInitialSim());
  const inputsRef = useRef({
    left: false,
    right: false,
    jumpPressed: false,
    shootHeld: false,
    shootReleased: false,
    shootActionTap: false, // steal attempt when not holding ball
  });
  const onMatchFinishedRef = useRef(onMatchFinished);
  const onScoreSnapshotRef = useRef(onScoreSnapshot);
  const reportedMatchRef = useRef(false);

  const [matchSeed, setMatchSeed] = useState(0);
  const [hud, setHud] = useState({
    myScore: 0,
    botScore: 0,
    clockLabel: formatBasketClock(COURT.matchDurationSec),
    timeLow: false,
    suddenDeath: false,
    possession: 'center' as 'player' | 'bot' | 'center',
    isCharging: false,
  });
  const [finished, setFinished] = useState<BasketFinishedSummary | null>(null);
  const isLegend = difficulty === 'legend' || isBetMatch;
  const isMatchOver = finished !== null || forfeitInfo !== null;

  useEffect(() => {
    onScoreSnapshotRef.current = onScoreSnapshot;
  }, [onScoreSnapshot]);

  useEffect(() => {
    onMatchFinishedRef.current = onMatchFinished;
  }, [onMatchFinished]);

  const handleRematch = useCallback(() => {
    simRef.current = createInitialSim();
    inputsRef.current = {
      left: false,
      right: false,
      jumpPressed: false,
      shootHeld: false,
      shootReleased: false,
      shootActionTap: false,
    };
    reportedMatchRef.current = false;
    setFinished(null);
    setHud({
      myScore: 0,
      botScore: 0,
      clockLabel: formatBasketClock(COURT.matchDurationSec),
      timeLow: false,
      suddenDeath: false,
      possession: 'center',
      isCharging: false,
    });
    setMatchSeed((s) => s + 1);
  }, []);

  // Keyboard support (Hold & release Space/Enter to charge shots!)
  useEffect(() => {
    if (!isActiveTab) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        inputsRef.current.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        inputsRef.current.right = true;
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) inputsRef.current.jumpPressed = true;
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) {
          inputsRef.current.shootHeld = true;
          inputsRef.current.shootActionTap = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputsRef.current.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputsRef.current.right = false;
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (inputsRef.current.shootHeld) {
          inputsRef.current.shootHeld = false;
          inputsRef.current.shootReleased = true;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      inputsRef.current.left = false;
      inputsRef.current.right = false;
      inputsRef.current.shootHeld = false;
    };
  }, [isActiveTab]);

  // Main Canvas 2D loop — strictly cancelled on unmount, tab leave, match end, or forfeit
  useEffect(() => {
    if (!isActiveTab || isMatchOver) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cfg = BASKET_DIFFICULTIES[difficulty];
    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;
    let cancelled = false;
    const pendingTimers = new Set<number>();

    const scheduleBeep = (
      freq: number,
      duration: number,
      type: OscillatorType,
      gainPeak: number,
      delayMs: number
    ) => {
      const id = window.setTimeout(() => {
        pendingTimers.delete(id);
        if (!cancelled) playBeep(freq, duration, type, gainPeak);
      }, delayMs);
      pendingTimers.add(id);
    };

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(COURT.width * dpr);
      const targetH = Math.round(COURT.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const finishMatch = (sim: GameSim) => {
      if (sim.ended) return;
      sim.ended = true;
      sim.pops = [];
      sim.ball.trail = [];
      const result: BasketMatchResult =
        sim.myScore > sim.botScore
          ? 'win'
          : sim.myScore < sim.botScore
          ? 'loss'
          : 'draw';

      if (result === 'win') {
        playBeep(523, 0.14, 'triangle', 0.1);
        scheduleBeep(659, 0.22, 'triangle', 0.1, 130);
      } else if (result === 'loss') {
        playBeep(260, 0.22, 'sawtooth', 0.06);
      } else {
        playBeep(392, 0.2, 'triangle', 0.08);
      }

      const summary: BasketFinishedSummary = {
        difficulty,
        myScore: sim.myScore,
        botScore: sim.botScore,
        result,
        wentToSuddenDeath: sim.suddenDeath,
        twoPointersMade: sim.twoPointersMade,
        threePointersMade: sim.threePointersMade,
      };

      setHud({
        myScore: sim.myScore,
        botScore: sim.botScore,
        clockLabel: formatBasketClock(0),
        timeLow: true,
        suddenDeath: sim.suddenDeath,
        possession: 'center',
        isCharging: false,
      });
      setFinished(summary);
      if (!reportedMatchRef.current) {
        reportedMatchRef.current = true;
        onMatchFinishedRef.current(summary);
      }
    };

    const addPop = (sim: GameSim, x: number, y: number, text: string, color: string) => {
      if (sim.pops.length >= MAX_BASKET_POPS) {
        sim.pops.shift();
      }
      sim.pops.push({ x, y, text, color, life: 1.1, maxLife: 1.1 });
    };

    const releaseShot = (sim: GameSim, shooter: 'player' | 'bot', power: number) => {
      const actor = shooter === 'player' ? sim.player : sim.bot;
      const isPlayer = shooter === 'player';
      const targetX = isPlayer ? COURT.rightRimCenterX : COURT.leftRimCenterX;
      const targetY = COURT.rimY + 2;
      const startX = actor.x + (isPlayer ? 11 : -11);
      const startY = actor.y - COURT.playerHeight + 2;

      const isThree = isPlayer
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

      // Give brief feedback if player nailed sweet spot vs under/over-charged
      if (isPlayer) {
        const diff = power - spec.sweetSpot;
        if (Math.abs(diff) <= spec.sweetSpotHalfWidth * 0.65) {
          addPop(sim, actor.x, actor.y - 78, 'PÈFÈ!', '#4ade80');
        } else if (diff < -spec.sweetSpotHalfWidth * 1.45) {
          addPop(sim, actor.x, actor.y - 78, 'TWÒ FÈB', '#fca5a5');
        } else if (diff > spec.sweetSpotHalfWidth * 1.45) {
          addPop(sim, actor.x, actor.y - 78, 'TWÒ FÒ', '#fde047');
        }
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
      sim.ball.spin = isPlayer ? -11 : 11;

      actor.charging = false;
      actor.chargePower = 0;
      actor.chargeDir = 1;
      actor.shootAnim = 0.3;
      playBeep(isPlayer ? 410 : 320, 0.08, 'sine', 0.055);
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
          ball.spin = -ball.spin * 0.65 + (ball.vx * 0.015);
          ball.rimTouches += 1;
          playBeep(195 + Math.random() * 40, 0.06, 'square', 0.035);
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
      // Closest point on backboard rectangle to ball center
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
          playBeep(175, 0.055, 'triangle', 0.04);
        }
      }
    };

    const step = (dt: number) => {
      const sim = simRef.current;
      if (sim.ended) return;
      sim.elapsed += dt;

      // Update floating popups & net sway
      sim.netSway.left *= Math.pow(0.09, dt);
      sim.netSway.right *= Math.pow(0.09, dt);
      for (let i = sim.pops.length - 1; i >= 0; i--) {
        sim.pops[i].life -= dt;
        sim.pops[i].y -= 34 * dt;
        if (sim.pops[i].life <= 0) sim.pops.splice(i, 1);
      }

      // Brief celebration pause after basket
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
          resetPositionsForInbound(sim, sim.nextPossession);
        }
        return;
      }

      // Countdown clock
      sim.timeLeft -= dt;
      if (sim.timeLeft <= 0) {
        sim.timeLeft = 0;
        if (sim.myScore !== sim.botScore) {
          finishMatch(sim);
          return;
        }
        if (!sim.suddenDeath) {
          sim.suddenDeath = true;
          sim.timeLeft = COURT.suddenDeathSec;
          addPop(sim, COURT.centerX, 155, 'SUDDEN DEATH!', '#f59e0b');
          playBeep(587, 0.16, 'triangle', 0.1);
          scheduleBeep(587, 0.22, 'triangle', 0.1, 160);
        } else {
          finishMatch(sim);
          return;
        }
      }

      // Consume player inputs
      const inp = inputsRef.current;
      const movePlayerDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const playerJump = inp.jumpPressed;
      const playerReleased = inp.shootReleased;
      const playerTap = inp.shootActionTap;
      inp.jumpPressed = false;
      inp.shootReleased = false;
      inp.shootActionTap = false;

      const p = sim.player;
      p.stealCooldown = Math.max(0, p.stealCooldown - dt);
      p.shootAnim = Math.max(0, p.shootAnim - dt);

      // Slow horizontal footwork slightly while actively aiming a shot
      const speedMul = p.charging ? 0.55 : 1;
      p.vx = movePlayerDir * COURT.playerSpeed * speedMul;
      if (p.charging) {
        p.facing = 1; // always face target hoop while aiming
      } else if (movePlayerDir !== 0) {
        p.facing = movePlayerDir > 0 ? 1 : -1;
      }
      if (playerJump && p.grounded) {
        p.vy = COURT.playerJumpVy;
        p.grounded = false;
        playBeep(175, 0.055, 'sine', 0.032);
      }

      // Player Hold-to-Charge Shot OR Steal
      if (sim.ball.owner === 'player') {
        if (inp.shootHeld) {
          if (!p.charging) {
            p.charging = true;
            p.chargePower = 0.12;
            p.chargeDir = 1;
          } else {
            // Smooth ping-pong charge meter (takes ~0.72s from 0.12 to 1.0)
            p.chargePower += p.chargeDir * dt * 1.18;
            if (p.chargePower >= 1) {
              p.chargePower = 1;
              p.chargeDir = -1;
            } else if (p.chargePower <= 0.1) {
              p.chargePower = 0.1;
              p.chargeDir = 1;
            }
          }
        } else if (p.charging || playerReleased) {
          releaseShot(sim, 'player', Math.max(0.14, p.chargePower || 0.2));
        }
      } else {
        p.charging = false;
        p.chargePower = 0;
        p.chargeDir = 1;
        if (playerTap && sim.ball.owner === 'bot' && p.stealCooldown <= 0) {
          const dist = Math.hypot(p.x - sim.bot.x, p.y - sim.bot.y);
          p.shootAnim = 0.22;
          p.stealCooldown = 0.55;
          if (dist < 46) {
            sim.ball.owner = 'player';
            sim.ball.pickupCooldown = 0.24;
            sim.bot.stealCooldown = 0.85;
            addPop(sim, p.x, p.y - 74, 'VÒLÈ!', '#fbbf24');
            playBeep(490, 0.08, 'triangle', 0.07);
          }
        }
      }

      // Bot AI decision loop
      const b = sim.bot;
      b.stealCooldown = Math.max(0, b.stealCooldown - dt);
      b.shootAnim = Math.max(0, b.shootAnim - dt);
      sim.botDecisionTimer -= dt;
      if (sim.botDecisionTimer <= 0) {
        sim.botDecisionTimer = cfg.botReactionSec;
        sim.botShouldJump = false;
        sim.botShouldShoot = false;

        if (sim.ball.owner === 'bot') {
          const wantsThree = Math.random() < cfg.botThreePtChance;
          if (wantsThree && b.x >= 254 && b.x <= 332 && Math.random() < 0.65) {
            sim.botMoveDir = -1;
            sim.botShouldJump = Math.random() < 0.5;
            sim.botShouldShoot = true;
          } else if (b.x > 160) {
            sim.botMoveDir = -1;
            const playerClose = Math.abs(p.x - b.x) < 42;
            if (playerClose && b.x <= 285 && Math.random() < 0.62) {
              sim.botShouldJump = Math.random() < cfg.botJumpChance;
              sim.botShouldShoot = true;
            }
          } else {
            sim.botMoveDir = b.x < 105 ? 1 : 0;
            if (Math.random() < 0.72) {
              sim.botShouldJump = Math.random() < cfg.botJumpChance * 0.75;
              sim.botShouldShoot = true;
            }
          }
        } else if (sim.ball.owner === 'player') {
          const idealX = Math.min(342, p.x + 36);
          if (Math.abs(b.x - idealX) > 10) {
            sim.botMoveDir = idealX > b.x ? 1 : -1;
          } else {
            sim.botMoveDir = 0;
          }
          if ((!p.grounded || p.charging) && Math.abs(p.x - b.x) < 62 && Math.random() < cfg.botJumpChance) {
            sim.botShouldJump = true;
          }
          if (
            b.stealCooldown <= 0 &&
            Math.hypot(b.x - p.x, b.y - p.y) < cfg.botStealRange &&
            Math.random() <
              (difficulty === 'legend'
                ? 0.38
                : difficulty === 'hard'
                ? 0.3
                : difficulty === 'medium'
                ? 0.14
                : 0.05)
          ) {
            b.stealCooldown = 1.05;
            b.shootAnim = 0.2;
            p.charging = false;
            p.chargePower = 0;
            sim.ball.owner = 'bot';
            sim.ball.pickupCooldown = 0.24;
            p.stealCooldown = 0.7;
            addPop(sim, b.x, b.y - 74, 'BLÒKE!', '#93c5fd');
            playBeep(260, 0.08, 'triangle', 0.05);
          }
        } else {
          if (Math.abs(sim.ball.x - b.x) > 12) {
            sim.botMoveDir = sim.ball.x > b.x ? 1 : -1;
          } else {
            sim.botMoveDir = 0;
          }
          if (
            sim.ball.y < COURT.floorY - 68 &&
            Math.abs(sim.ball.x - b.x) < 55 &&
            Math.random() < cfg.botJumpChance
          ) {
            sim.botShouldJump = true;
          }
        }
      }

      b.vx = sim.botMoveDir * cfg.botSpeed;
      if (sim.botMoveDir !== 0) b.facing = sim.botMoveDir > 0 ? 1 : -1;
      if (sim.botShouldJump && b.grounded) {
        b.vy = COURT.playerJumpVy * 0.96;
        b.grounded = false;
        sim.botShouldJump = false;
      }
      if (sim.botShouldShoot && sim.ball.owner === 'bot') {
        // Real ballistic shot with difficulty-scaled timing error (no magic auto-bucket!)
        const startX = b.x - 11;
        const isThree = b.x >= COURT.botThreePtMinX;
        const { sweetSpot } = computeShotSweetSpot(
          startX,
          COURT.leftRimCenterX,
          isThree,
          !b.grounded
        );
        const error = (Math.random() * 2 - 1) * cfg.botPowerError;
        const power = Math.max(0.18, Math.min(0.95, sweetSpot + error));
        releaseShot(sim, 'bot', power);
        sim.botShouldShoot = false;
      }

      // Integrate actors
      for (const actor of [p, b]) {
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

      // Player-bot push separation + anti-stuck ball contest/steal
      const sepDx = b.x - p.x;
      const minSep = COURT.playerRadius * 2.15;
      const inCloseContact = Math.abs(sepDx) < 48 && Math.abs(b.y - p.y) < 44;
      if (Math.abs(sepDx) < minSep && Math.abs(b.y - p.y) < 42) {
        const push = (minSep - Math.abs(sepDx)) * 0.55;
        const dir = sepDx >= 0 ? 1 : -1;
        p.x = Math.max(COURT.leftWallX + 30, p.x - dir * push);
        b.x = Math.min(COURT.rightWallX - 30, b.x + dir * push);
      }

      if (inCloseContact && sim.ball.owner !== null) {
        const holder = sim.ball.owner;
        const defender = holder === 'player' ? b : p;
        const holderActor = holder === 'player' ? p : b;
        if (defender.stealCooldown <= 0) {
          sim.contactContestTimer += dt;
          if (sim.contactContestTimer >= 0.58) {
            sim.contactContestTimer = 0;
            const pushDir = sepDx >= 0 ? 1 : -1;
            // Separate both bodies crisply so nobody stays glued together
            p.x = Math.max(COURT.leftWallX + 30, p.x - pushDir * 18);
            b.x = Math.min(COURT.rightWallX - 30, b.x + pushDir * 18);
            p.charging = false;
            p.chargePower = 0;

            if (sim.contactContestToggle) {
              // Alternate: clean steal to the defender
              const newOwner: 'player' | 'bot' = holder === 'player' ? 'bot' : 'player';
              sim.ball.owner = newOwner;
              sim.ball.pickupCooldown = 0.25;
              holderActor.stealCooldown = 0.95;
              defender.stealCooldown = 0.55;
              defender.shootAnim = 0.22;
              addPop(
                sim,
                defender.x,
                defender.y - 76,
                'VÒLÈ!',
                newOwner === 'player' ? '#fbbf24' : '#93c5fd'
              );
              playBeep(newOwner === 'player' ? 490 : 270, 0.08, 'triangle', 0.07);
            } else {
              // Alternate: knock ball loose upward so action keeps flowing
              sim.ball.owner = null;
              sim.ball.x = (p.x + b.x) * 0.5;
              sim.ball.y = Math.min(p.y, b.y) - 52;
              sim.ball.prevY = sim.ball.y;
              sim.ball.vx = (holder === 'player' ? -1 : 1) * pushDir * 115;
              sim.ball.vy = -255;
              sim.ball.pickupCooldown = 0.28;
              sim.ball.scoredForCurrentFlight = false;
              sim.ball.trail = [];
              holderActor.stealCooldown = 0.75;
              defender.stealCooldown = 0.75;
              addPop(sim, sim.ball.x, sim.ball.y - 16, 'DEGAJE!', '#fde047');
              playBeep(360, 0.08, 'triangle', 0.06);
            }
            sim.contactContestToggle = !sim.contactContestToggle;
          }
        }
      } else {
        sim.contactContestTimer = Math.max(0, sim.contactContestTimer - dt * 2.2);
      }

      // Ball physics
      const ball = sim.ball;
      ball.prevY = ball.y;
      ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);

      if (ball.owner === 'player') {
        if (p.charging) {
          // Hold ball tucked up ready to release
          ball.x = p.x + 12;
          ball.y = p.y - COURT.playerHeight + 8;
        } else {
          const dribble = p.grounded ? Math.abs(Math.sin(sim.elapsed * 11)) * 12 : 0;
          ball.x = p.x + p.facing * 19;
          ball.y = p.y - 30 + dribble;
        }
        ball.vx = p.vx;
        ball.vy = p.vy;
        ball.trail = [];
        ball.spin += p.vx * dt * 0.06;
      } else if (ball.owner === 'bot') {
        const dribble = b.grounded ? Math.abs(Math.sin(sim.elapsed * 11 + 1.5)) * 12 : 0;
        ball.x = b.x + b.facing * 19;
        ball.y = b.y - 30 + dribble;
        ball.vx = b.vx;
        ball.vy = b.vy;
        ball.trail = [];
        ball.spin += b.vx * dt * 0.06;
      } else {
        ball.vy += COURT.gravityBall * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.spin += ball.vx * 0.028 * dt;

        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 14) ball.trail.shift();

        // Floor bounce
        if (ball.y + COURT.ballRadius > COURT.floorY) {
          ball.y = COURT.floorY - COURT.ballRadius;
          if (Math.abs(ball.vy) > 90) {
            ball.vy = -Math.abs(ball.vy) * 0.72;
            playBeep(118, 0.045, 'sine', 0.04);
          } else {
            ball.vy = 0;
          }
          ball.vx *= 0.87;
        }

        // Ceiling & side walls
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

        // Full backboard rectangle collisions (front face + top/bottom edges)
        collideWithBackboard(
          ball,
          COURT.leftBackboardX,
          COURT.leftBackboardX + COURT.backboardWidth,
          COURT.backboardTopY,
          COURT.backboardBottomY
        );
        collideWithBackboard(
          ball,
          COURT.rightBackboardX - COURT.backboardWidth,
          COURT.rightBackboardX,
          COURT.backboardTopY,
          COURT.backboardBottomY
        );

        // REAL rim collisions on BOTH outer & inner lips of BOTH hoops!
        collideCircleWithRim(ball, COURT.leftRimOuterX, COURT.rimY);
        collideCircleWithRim(ball, COURT.leftRimInnerX, COURT.rimY);
        collideCircleWithRim(ball, COURT.rightRimOuterX, COURT.rimY);
        collideCircleWithRim(ball, COURT.rightRimInnerX, COURT.rimY);

        // Score detection: downward crossing through the rim opening
        if (
          !ball.scoredForCurrentFlight &&
          ball.vy > 0 &&
          ball.prevY <= COURT.rimY &&
          ball.y >= COURT.rimY
        ) {
          // Player scores in RIGHT hoop
          if (
            ball.x > COURT.rightRimOuterX + 2 &&
            ball.x < COURT.rightRimInnerX - 2
          ) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'player' ? ball.shotValue : 2;
            const swish = ball.rimTouches === 0;
            sim.myScore += pts;
            if (pts === 3) {
              sim.threePointersMade += 1;
            } else {
              sim.twoPointersMade += 1;
            }
            sim.netSway.right = 1.25;
            addPop(
              sim,
              COURT.rightRimCenterX,
              COURT.rimY - 24,
              swish ? `SWISH +${pts}!` : `+${pts}!`,
              pts === 3 ? '#fbbf24' : '#ffffff'
            );
            playBeep(pts === 3 ? 660 : 523, 0.14, 'triangle', 0.1);
            if (pts === 3 || swish) {
              scheduleBeep(880, 0.18, 'triangle', 0.09, 90);
            }
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'bot';
            sim.resetPause = 0.9;
          }
          // Bot scores in LEFT hoop
          else if (
            ball.x > COURT.leftRimInnerX + 2 &&
            ball.x < COURT.leftRimOuterX - 2
          ) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'bot' ? ball.shotValue : 2;
            sim.botScore += pts;
            sim.netSway.left = 1.25;
            addPop(sim, COURT.leftRimCenterX, COURT.rimY - 24, `+${pts}`, '#93c5fd');
            playBeep(300, 0.14, 'sawtooth', 0.06);
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'player';
            sim.resetPause = 0.9;
          }
        }

        // Jump block check while rising
        if (ball.pickupCooldown <= 0.16 && ball.vy < 0 && !ball.scoredForCurrentFlight) {
          if (
            ball.lastShooter === 'player' &&
            !b.grounded &&
            Math.hypot(ball.x - b.x, ball.y - (b.y - COURT.playerHeight + 10)) < 26
          ) {
            ball.vx = -120;
            ball.vy = -120;
            ball.lastShooter = 'bot';
            addPop(sim, b.x, b.y - 74, 'BLÒKE!', '#93c5fd');
            playBeep(240, 0.08, 'square', 0.05);
          } else if (
            ball.lastShooter === 'bot' &&
            !p.grounded &&
            Math.hypot(ball.x - p.x, ball.y - (p.y - COURT.playerHeight + 10)) < 28
          ) {
            ball.vx = 120;
            ball.vy = -120;
            ball.lastShooter = 'player';
            addPop(sim, p.x, p.y - 74, 'BLÒKE!', '#fbbf24');
            playBeep(460, 0.08, 'triangle', 0.07);
          }
        }

        // Pickup / Rebound when loose
        if (ball.pickupCooldown <= 0 && !ball.scoredForCurrentFlight) {
          const dPlayer = Math.hypot(ball.x - p.x, ball.y - (p.y - 30));
          const dBot = Math.hypot(ball.x - b.x, ball.y - (b.y - 30));
          if (dPlayer < 31 && dPlayer <= dBot) {
            ball.owner = 'player';
            ball.pickupCooldown = 0.16;
            ball.trail = [];
          } else if (dBot < 30) {
            ball.owner = 'bot';
            ball.pickupCooldown = 0.16;
            ball.trail = [];
          }
        }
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
      const angles = [-2.6, -2.0, -1.2, -0.5, 0.25, 0.9];
      for (const a of angles) {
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

    const drawCartoonActor = (
      actor: Actor,
      isPlayer: boolean,
      hasBall: boolean
    ) => {
      const botIsLegend = !isPlayer && difficulty === 'legend';
      const jerseyMain = isPlayer ? '#f97316' : botIsLegend ? '#991b1b' : '#2563eb';
      const jerseyShade = isPlayer ? '#c2410c' : botIsLegend ? '#7f1d1d' : '#1d4ed8';
      const shortsColor = isPlayer ? '#1c1917' : botIsLegend ? '#18181b' : '#0f172a';
      const accent = isPlayer ? '#fde047' : botIsLegend ? '#fbbf24' : '#67e8f9';
      const skin = isPlayer ? '#c98856' : botIsLegend ? '#94a3b8' : '#a8b3c2';
      const skinShade = isPlayer ? '#a56739' : botIsLegend ? '#64748b' : '#7c8a9e';
      const ink = '#18181b';

      // Soft floor shadow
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

      // Subtle bounce when running
      const bob = running ? -Math.abs(Math.cos(simRef.current.elapsed * 16)) * 2.8 : 0;

      // Back arm
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(actor.x - actor.facing * 9, torsoTop + 7 + bob);
      ctx.lineTo(
        actor.x - actor.facing * (actor.charging ? 4 : 15),
        torsoTop + (actor.charging ? -10 : 18) + bob
      );
      ctx.stroke();
      ctx.strokeStyle = skinShade;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Back & front legs
      const legs = [
        { hipX: actor.x - 5, footX: actor.x - 7 - stride, footY: bodyBottom - 4 - legLift, shade: true },
        { hipX: actor.x + 5, footX: actor.x + 7 + stride, footY: bodyBottom - 4 - (legLift * 0.4), shade: false },
      ];
      for (const leg of legs) {
        // Leg outline
        ctx.strokeStyle = ink;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(leg.hipX, bodyBottom - 19 + bob);
        ctx.lineTo(leg.footX, leg.footY);
        ctx.stroke();
        // Leg skin
        ctx.strokeStyle = leg.shade ? skinShade : skin;
        ctx.lineWidth = 5.2;
        ctx.stroke();

        // Sock
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5.2;
        ctx.beginPath();
        ctx.moveTo(
          leg.hipX + (leg.footX - leg.hipX) * 0.65,
          bodyBottom - 19 + bob + (leg.footY - (bodyBottom - 19 + bob)) * 0.65
        );
        ctx.lineTo(leg.footX, leg.footY);
        ctx.stroke();

        // Cartoon high-top sneaker
        ctx.fillStyle = isPlayer ? '#f97316' : '#0284c7';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(
          leg.footX - 6 + actor.facing * 2,
          leg.footY - 3,
          14,
          7.5,
          3.5
        );
        ctx.fill();
        ctx.stroke();
        // White sole
        ctx.fillStyle = '#fafafa';
        ctx.fillRect(leg.footX - 5 + actor.facing * 2, leg.footY + 2.5, 12, 2);
      }

      // Shorts
      ctx.fillStyle = shortsColor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(actor.x - 13, bodyBottom - 26 + bob, 26, 13, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(actor.x - 12, bodyBottom - 16 + bob, 24, 2.5);

      // Jersey torso with comic outline + shading stripe
      ctx.fillStyle = jerseyMain;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(actor.x - 13.5, torsoTop + bob, 27, 22, 7);
      ctx.fill();
      ctx.stroke();

      // Side shadow on jersey
      ctx.fillStyle = jerseyShade;
      ctx.beginPath();
      ctx.roundRect(actor.x - actor.facing * 12, torsoTop + 2 + bob, 6, 18, 3);
      ctx.fill();

      // Jersey collar trim
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(actor.x, torsoTop + 2 + bob, 6.5, 0, Math.PI);
      ctx.stroke();

      // Small chest number
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isPlayer ? '10' : '24', actor.x, torsoTop + 13 + bob);

      // Cartoon head
      const headX = actor.x;
      const headY = torsoTop - 12 + bob;
      ctx.fillStyle = skin;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(headX, headY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Stylized hair (Player: short curly top; Bot: sleek angled mohawk/visor cap)
      ctx.fillStyle = isPlayer ? '#27272a' : '#0f172a';
      ctx.beginPath();
      if (isPlayer) {
        ctx.arc(headX - 3, headY - 10, 6, 0, Math.PI * 2);
        ctx.arc(headX + 3, headY - 11, 6, 0, Math.PI * 2);
        ctx.arc(headX - 8, headY - 7, 4.5, 0, Math.PI * 2);
        ctx.arc(headX + 8, headY - 7, 4.5, 0, Math.PI * 2);
      } else {
        ctx.arc(headX, headY - 4, 13.2, Math.PI, 0);
      }
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Athletic headband
      ctx.fillStyle = isPlayer ? '#f97316' : difficulty === 'legend' ? '#fbbf24' : '#38bdf8';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(headX - 13, headY - 7.5, 26, 5, 2.5);
      ctx.fill();
      ctx.stroke();

      // Tiny golden crown on Legend Bot
      if (!isPlayer && difficulty === 'legend') {
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(headX - 8, headY - 12);
        ctx.lineTo(headX - 9, headY - 21);
        ctx.lineTo(headX - 3, headY - 16);
        ctx.lineTo(headX, headY - 23);
        ctx.lineTo(headX + 3, headY - 16);
        ctx.lineTo(headX + 9, headY - 21);
        ctx.lineTo(headX + 8, headY - 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Expressive cartoon eyes facing direction
      const eyeBaseX = headX + actor.facing * 4.5;
      if (isPlayer) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(eyeBaseX - 2.5, headY + 1, 3.2, 3.8, 0, 0, Math.PI * 2);
        ctx.ellipse(eyeBaseX + 4.5, headY + 1, 2.8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(eyeBaseX - 1.5 + actor.facing * 1.1, headY + 1.2, 1.5, 0, Math.PI * 2);
        ctx.arc(eyeBaseX + 5.2 + actor.facing * 0.9, headY + 1.2, 1.4, 0, Math.PI * 2);
        ctx.fill();
        // Determined grin
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(eyeBaseX + actor.facing * 0.8, headY + 6.5, 3.8, 0.15, Math.PI - 0.15);
        ctx.stroke();
      } else {
        // Cool Bot glowing visor eyes (gold/red for Legend, cyan for standard)
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(eyeBaseX - 5, headY - 1.5, 11, 5.2, 2);
        ctx.fill();
        ctx.fillStyle = difficulty === 'legend' ? '#fbbf24' : '#38bdf8';
        ctx.fillRect(eyeBaseX - 3.5, headY + 0.1, 3.2, 2.2);
        ctx.fillRect(eyeBaseX + 1.2, headY + 0.1, 3.2, 2.2);
      }

      // Front animated arm
      const handX =
        actor.charging || actor.shootAnim > 0
          ? actor.x + actor.facing * (actor.shootAnim > 0 ? 15 : 11)
          : hasBall
          ? actor.x + actor.facing * 18
          : actor.x + actor.facing * 15;
      const handY =
        actor.charging
          ? torsoTop - 16 + bob
          : actor.shootAnim > 0
          ? torsoTop - 22 + bob
          : hasBall
          ? torsoTop + 14 + bob
          : torsoTop + 18 + bob;

      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(actor.x + actor.facing * 9, torsoTop + 6 + bob);
      ctx.lineTo(handX, handY);
      ctx.stroke();
      ctx.strokeStyle = skin;
      ctx.lineWidth = 5.4;
      ctx.stroke();

      // Wristband
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(handX, handY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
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
      // Sturdy streetball stanchion pole + safety padding
      const poleX = isLeft ? 8 : COURT.width - 18;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.fillRect(poleX, COURT.backboardTopY + 12, 10, COURT.floorY - (COURT.backboardTopY + 12));
      ctx.strokeRect(poleX, COURT.backboardTopY + 12, 10, COURT.floorY - (COURT.backboardTopY + 12));

      // Lower pole safety pad
      ctx.fillStyle = isLeft ? '#1d4ed8' : '#ea580c';
      ctx.beginPath();
      ctx.roundRect(poleX - 2, COURT.floorY - 92, 14, 92, 3);
      ctx.fill();
      ctx.stroke();

      // Steel support arm connecting pole to backboard
      ctx.fillStyle = '#475569';
      ctx.fillRect(
        isLeft ? 16 : COURT.rightBackboardX,
        COURT.rimY - 12,
        isLeft ? COURT.leftBackboardX - 16 + 2 : COURT.width - 18 - COURT.rightBackboardX + 2,
        8
      );

      // White cartoon backboard with dark crisp outline + red/orange shooter's square
      const boardLeft = isLeft ? bbX : bbX - COURT.backboardWidth;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(
        boardLeft,
        COURT.backboardTopY,
        COURT.backboardWidth,
        COURT.backboardBottomY - COURT.backboardTopY,
        3
      );
      ctx.fill();
      ctx.stroke();

      // Shooter's inner square accent stripe
      ctx.fillStyle = rimColor;
      ctx.fillRect(
        isLeft ? boardLeft + 3 : boardLeft + 1,
        COURT.rimY - 26,
        4,
        24
      );

      // Diamond mesh net with smooth sway physics
      const swayX = sway * (isLeft ? 9 : -9);
      const netBottomY = COURT.rimY + 34;
      const w = maxRim - minRim;
      const cols = 4;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= cols; i++) {
        const t = i / cols;
        const tx = minRim + 3 + t * (w - 6);
        const bx = minRim + 10 + t * (w - 20) + swayX;
        ctx.beginPath();
        ctx.moveTo(tx, COURT.rimY + 2);
        ctx.lineTo(bx, netBottomY);
        ctx.stroke();
      }
      // Cross diamonds
      for (let r = 1; r <= 2; r++) {
        const frac = r / 3;
        const ly = COURT.rimY + 2 + frac * 32;
        const leftX = minRim + 3 + frac * 7 + swayX * frac;
        const rightX = maxRim - 3 - frac * 7 + swayX * frac;
        ctx.beginPath();
        ctx.moveTo(leftX, ly);
        ctx.lineTo(rightX, ly);
        ctx.stroke();
      }

      // Metallic rim bar (twin-tone with crisp dark outline)
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(minRim, COURT.rimY);
      ctx.lineTo(maxRim, COURT.rimY);
      ctx.stroke();

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(minRim, COURT.rimY);
      ctx.lineTo(maxRim, COURT.rimY);
      ctx.stroke();

      // Highlight sheen on rim
      ctx.strokeStyle = isLeft ? '#93c5fd' : '#fde047';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(minRim + 4, COURT.rimY - 1.5);
      ctx.lineTo(maxRim - 4, COURT.rimY - 1.5);
      ctx.stroke();

      // Outer rim bolt circle
      ctx.fillStyle = rimColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rimOuter, COURT.rimY, COURT.rimRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const drawBall = (ball: BallState) => {
      // Dotted parabolic trail behind flying ball
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const ratio = (i + 1) / (ball.trail.length + 1);
        ctx.fillStyle = `rgba(255, 255, 255, ${ratio * 0.55})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.5 + ratio * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(ball.spin);

      // Vibrant orange basketball with crisp ink outline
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
      ctx.beginPath();
      ctx.moveTo(-COURT.ballRadius, 0);
      ctx.lineTo(COURT.ballRadius, 0);
      ctx.moveTo(0, -COURT.ballRadius);
      ctx.lineTo(0, COURT.ballRadius);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, COURT.ballRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    };

    const drawShotChargeOverlay = (sim: GameSim) => {
      const p = sim.player;
      if (!p.charging || sim.ball.owner !== 'player') return;

      const startX = p.x + 11;
      const startY = p.y - COURT.playerHeight + 2;
      const isThree = p.x <= COURT.playerThreePtMaxX;
      const spec = computeBallisticShotFromCharge(
        startX,
        startY,
        COURT.rightRimCenterX,
        COURT.rimY + 2,
        p.chargePower,
        COURT.gravityBall,
        isThree,
        !p.grounded
      );

      // Draw partial dotted aiming trajectory (first ~0.48s only — skill-based aiming, NOT a full magnet path!)
      ctx.save();
      const dots = 9;
      for (let i = 1; i <= dots; i++) {
        const t = i * 0.055;
        const px = startX + spec.vx * t;
        const py = startY + spec.vy * t + 0.5 * COURT.gravityBall * t * t;
        if (py > COURT.floorY - 6 || px > COURT.rightWallX) break;
        const alpha = 1 - i / (dots + 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.85})`;
        ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.5})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, 3.6 - i * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Crisp vertical charge meter beside player with green/gold sweet spot band
      const barW = 11;
      const barH = 74;
      const barX = Math.max(COURT.leftWallX + 8, p.x - 36);
      const barY = Math.max(36, p.y - 102);

      // Bar frame
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 6);
      ctx.fill();
      ctx.stroke();

      // Sweet-spot target zone
      const swTopFrac = Math.min(1, spec.sweetSpot + spec.sweetSpotHalfWidth);
      const swBotFrac = Math.max(0, spec.sweetSpot - spec.sweetSpotHalfWidth);
      const swTopY = barY + barH * (1 - swTopFrac);
      const swHeight = Math.max(6, barH * (swTopFrac - swBotFrac));
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(barX + 2, swTopY, barW - 4, swHeight);

      // Current live power needle
      const markerY = barY + barH * (1 - Math.max(0, Math.min(1, p.chargePower)));
      const inSweet =
        Math.abs(p.chargePower - spec.sweetSpot) <= spec.sweetSpotHalfWidth;
      ctx.fillStyle = inSweet ? '#fde047' : '#f97316';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(barX - 3, markerY - 3, barW + 6, 6, 3);
      ctx.fill();
      ctx.stroke();

      // Compact label above bar ("3 PT" vs "2 PT")
      ctx.fillStyle = isThree ? '#fde047' : '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText(isThree ? '3 PT' : '2 PT', barX + barW / 2, barY - 7);
      ctx.fillText(isThree ? '3 PT' : '2 PT', barX + barW / 2, barY - 7);

      ctx.restore();
    };

    const render = () => {
      const sim = simRef.current;

      // Bright daylight / golden-hour outdoor streetball sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, COURT.floorY);
      skyGrad.addColorStop(0, '#0ea5e9');
      skyGrad.addColorStop(0.55, '#7dd3fc');
      skyGrad.addColorStop(0.84, '#fed7aa');
      skyGrad.addColorStop(1, '#fdba74');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, COURT.width, COURT.floorY);

      // Warm sun disc with soft glow
      const sunGrad = ctx.createRadialGradient(315, 92, 10, 315, 92, 74);
      sunGrad.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
      sunGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.45)');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(230, 10, 175, 170);

      // Fluffy cartoon clouds
      drawCloud(72, 82, 0.9);
      drawCloud(192, 118, 0.72);
      drawCloud(320, 152, 0.65);

      // Distant city silhouette skyline
      ctx.fillStyle = 'rgba(51, 65, 85, 0.24)';
      const buildings = [
        [20, 355, 42, 117],
        [66, 330, 36, 142],
        [106, 368, 48, 104],
        [162, 344, 42, 128],
        [218, 322, 52, 150],
        [274, 354, 44, 118],
        [324, 336, 38, 136],
        [366, 362, 42, 110],
      ];
      for (const [bx, by, bw, bh] of buildings) {
        ctx.fillRect(bx, by, bw, bh);
      }

      // Stylized palm trees flanking the streetball park
      drawPalmTree(44, COURT.floorY - 38, 118, 16);
      drawPalmTree(380, COURT.floorY - 38, 126, -18);

      // Low background park fence / chain-link court wall
      const fenceTop = COURT.floorY - 62;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.fillRect(0, fenceTop, COURT.width, 62);
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.22)';
      ctx.lineWidth = 1;
      for (let x = 0; x < COURT.width; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, fenceTop);
        ctx.lineTo(x + 14, COURT.floorY);
        ctx.moveTo(x + 14, fenceTop);
        ctx.lineTo(x, COURT.floorY);
        ctx.stroke();
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, fenceTop);
      ctx.lineTo(COURT.width, fenceTop);
      ctx.stroke();

      // Streetball painted asphalt/hardwood court deck
      const floorGrad = ctx.createLinearGradient(0, COURT.floorY, 0, COURT.height);
      floorGrad.addColorStop(0, '#c27a3a');
      floorGrad.addColorStop(0.35, '#a85f25');
      floorGrad.addColorStop(1, '#6f3812');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, COURT.floorY, COURT.width, COURT.height - COURT.floorY);

      // Subtle painted key lanes on left & right
      ctx.fillStyle = 'rgba(37, 99, 235, 0.35)';
      ctx.fillRect(COURT.leftWallX, COURT.floorY, 82, COURT.height - COURT.floorY);
      ctx.fillStyle = 'rgba(234, 88, 12, 0.38)';
      ctx.fillRect(COURT.rightWallX - 82, COURT.floorY, 82, COURT.height - COURT.floorY);

      // Crisp wood grain stripes
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      for (let y = COURT.floorY + 12; y < COURT.height; y += 13) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(COURT.width, y);
        ctx.stroke();
      }

      // Crisp white court boundary & midcourt line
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

      // Clear painted 3-point line & zone cue for Player
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(COURT.playerThreePtMaxX, COURT.floorY);
      ctx.lineTo(COURT.playerThreePtMaxX, COURT.floorY + 38);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.8;
      ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('3 PTS ←', COURT.playerThreePtMaxX - 32, COURT.floorY + 26);
      ctx.fillText('3 PTS ←', COURT.playerThreePtMaxX - 32, COURT.floorY + 26);

      // Highlight 3-pt floor edge when player is behind the line with ball
      if (sim.ball.owner === 'player' && sim.player.x <= COURT.playerThreePtMaxX) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.36)';
        ctx.fillRect(
          COURT.leftWallX,
          COURT.floorY,
          COURT.playerThreePtMaxX - COURT.leftWallX,
          9
        );
      }

      // Target labels above hoops
      ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.lineWidth = 3;
      ctx.strokeText('OU ↓', COURT.rightRimCenterX, COURT.backboardTopY - 12);
      ctx.fillStyle = '#fde047';
      ctx.fillText('OU ↓', COURT.rightRimCenterX, COURT.backboardTopY - 12);
      ctx.strokeText('BOT ↓', COURT.leftRimCenterX, COURT.backboardTopY - 12);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText('BOT ↓', COURT.leftRimCenterX, COURT.backboardTopY - 12);

      // Cartoon Players
      drawCartoonActor(sim.player, true, sim.ball.owner === 'player');
      drawCartoonActor(sim.bot, false, sim.ball.owner === 'bot');

      // Ball & aiming trajectory preview
      drawShotChargeOverlay(sim);
      drawBall(sim.ball);

      // Hoops & swaying diamond nets
      drawHoop('left', sim.netSway.left);
      drawHoop('right', sim.netSway.right);

      // Sudden Death top callout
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

      // Floating comic pop texts (+2, +3, SWISH, PÈFÈ, TWÒ FÈB, TWÒ FÒ, VÒLÈ, BLÒKE)
      for (const pop of sim.pops) {
        const alpha = Math.max(0, pop.life / pop.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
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

      step(dt);
      render();

      hudTimer += dt;
      if (hudTimer >= 0.08 && !simRef.current.ended) {
        hudTimer = 0;
        const s = simRef.current;
        onScoreSnapshotRef.current?.(s.myScore, s.botScore, s.suddenDeath);
        setHud({
          myScore: s.myScore,
          botScore: s.botScore,
          clockLabel: formatBasketClock(s.timeLeft),
          timeLow: s.timeLeft <= 10 || s.suddenDeath,
          suddenDeath: s.suddenDeath,
          possession: s.ball.owner ?? 'center',
          isCharging: s.player.charging,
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
      pendingTimers.forEach((id) => window.clearTimeout(id));
      pendingTimers.clear();
      simRef.current.pops = [];
      simRef.current.ball.trail = [];
    };
  }, [difficulty, isActiveTab, isMatchOver, matchSeed]);

  const setDirInput = (dir: 'left' | 'right', active: boolean) => {
    inputsRef.current[dir] = active;
  };

  const triggerJump = () => {
    inputsRef.current.jumpPressed = true;
  };

  const handleShootDown = () => {
    inputsRef.current.shootHeld = true;
    inputsRef.current.shootActionTap = true;
  };

  const handleShootUp = () => {
    if (inputsRef.current.shootHeld) {
      inputsRef.current.shootHeld = false;
      inputsRef.current.shootReleased = true;
    }
  };

  const handleHeaderExit = () => {
    if (isBetMatch && !isMatchOver && onForfeitExit) {
      onForfeitExit();
      return;
    }
    onExitToLobby();
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0b0b0d] overflow-hidden select-none">
      {/* Compact Scoreboard Header */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#141418] px-3 sm:px-4 py-2">
        <div className="mx-auto max-w-md flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleHeaderExit}
            title={isBetMatch && !isMatchOver ? 'Kite match la (miz la ap pèdi)' : 'Meni Prensipal'}
            aria-label={isBetMatch && !isMatchOver ? 'Kite match la' : 'Retounen nan Meni Basket'}
            className={`flex h-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold transition ${
              isBetMatch && !isMatchOver
                ? 'px-2.5 gap-1 border-[#e50914]/40 bg-[#e50914]/10 text-[#ff6b72] hover:bg-[#e50914]/20'
                : 'w-10 border-white/10 bg-[#0b0b0d] text-[#a1a1aa] hover:text-white hover:bg-white/10'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" />
            {isBetMatch && !isMatchOver && <span className="hidden sm:inline">Kite</span>}
          </button>

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-center min-w-[46px]">
              <p className="text-[11px] font-semibold text-orange-400">Ou</p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {hud.myScore}
              </p>
            </div>

            <div
              className={`text-center px-3 py-1 rounded-lg bg-[#0b0b0d] border ${
                isLegend ? 'border-amber-500/45' : 'border-white/[0.08]'
              }`}
            >
              <p
                className={`font-mono tabular-nums text-lg font-black leading-none ${
                  hud.timeLow ? 'text-amber-400' : 'text-white'
                }`}
              >
                {hud.clockLabel}
              </p>
              <p
                className={`mt-0.5 text-[10px] font-bold whitespace-nowrap flex items-center justify-center gap-1 ${
                  isLegend ? 'text-amber-400' : 'text-[#a1a1aa]'
                }`}
              >
                {isLegend && <Crown className="h-2.5 w-2.5 shrink-0" />}
                <span>
                  {hud.suddenDeath
                    ? 'Sudden Death'
                    : isLegend
                    ? `LEJAND · ${formatHTG(betAmount)}`
                    : formatBasketDifficulty(difficulty)}
                </span>
              </p>
            </div>

            <div className="text-center min-w-[46px]">
              <p
                className={`text-[11px] font-semibold ${
                  isLegend ? 'text-amber-400' : 'text-sky-400'
                }`}
              >
                {isLegend ? 'Lejand' : 'Bot'}
              </p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {hud.botScore}
              </p>
            </div>
          </div>

          {!isBetMatch ? (
            <button
              type="button"
              onClick={handleRematch}
              aria-label="Rekòmanse match la"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0b0b0d] text-[#a1a1aa] hover:text-orange-400 hover:bg-white/10 transition"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          ) : (
            <div className="w-10 shrink-0" aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Portrait Canvas Viewport */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 pt-2">
        <div
          className={`relative h-full max-h-full aspect-[420/540] max-w-full rounded-2xl overflow-hidden border bg-[#0ea5e9] shadow-2xl ${
            isLegend ? 'border-amber-400/60' : 'border-orange-500/30'
          }`}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label="Teren Basket 1v1 kont Bot"
          />

          {/* Compact hint below top edge when holding ball */}
          {!isMatchOver && hud.possession === 'player' && !hud.isCharging && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-lg bg-[#0f172a]/75 px-2.5 py-1 text-[10px] font-bold text-white whitespace-nowrap backdrop-blur-sm">
              Kenbe &laquo;Tire&raquo; epi lage nan zòn vèt la
            </div>
          )}

          {/* Forfeit Overlay (Bet Mode Only — instant loss, no refund) */}
          {forfeitInfo && (
            <div className="absolute inset-0 bg-black/82 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-[304px] rounded-2xl bg-[#141418] border border-[#e50914]/45 p-5 text-center shadow-2xl">
                <p className="text-xs font-bold text-amber-400 flex items-center justify-center gap-1">
                  <Crown className="h-3.5 w-3.5" />
                  <span>Pari Basket · Bot Lejand</span>
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  Pèdi pa Abandòn
                </h2>
                <p className="mt-2 text-xs text-[#d4d4d8] leading-relaxed">
                  {forfeitInfo.reason}
                </p>

                <div className="my-4 py-3 px-4 rounded-xl bg-[#0b0b0d] border border-[#e50914]/25">
                  <p className="text-[11px] text-[#a1a1aa]">Miz pèdi</p>
                  <p className="font-mono tabular-nums text-2xl font-black text-[#ff5c63]">
                    −{formatHTG(betAmount)}
                  </p>
                </div>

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

          {/* End-of-match Overlay (NO "Nouvo Pari" anywhere!) */}
          {finished && !forfeitInfo && (
            <div className="absolute inset-0 bg-black/78 backdrop-blur-sm flex items-center justify-center p-4">
              <div
                className={`w-full max-w-[304px] rounded-2xl bg-[#141418] border p-5 text-center shadow-2xl ${
                  isLegend ? 'border-amber-400/50' : 'border-orange-500/35'
                }`}
              >
                <p
                  className={`text-xs font-semibold flex items-center justify-center gap-1 ${
                    isLegend ? 'text-amber-400' : 'text-orange-400'
                  }`}
                >
                  {isLegend && <Crown className="h-3.5 w-3.5" />}
                  <span>
                    {isBetMatch
                      ? 'Pari Basket · Lejand'
                      : `Basket 1v1 · ${formatBasketDifficulty(finished.difficulty)}`}
                    {finished.wentToSuddenDeath ? ' · Sudden Death' : ''}
                  </span>
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {finished.result === 'win'
                    ? 'Ou Genyen!'
                    : finished.result === 'loss'
                    ? isLegend
                      ? 'Lejand lan Genyen'
                      : 'Bot la Genyen'
                    : 'Egalite!'}
                </h2>

                <div className="my-4 py-3 px-4 rounded-xl bg-[#0b0b0d] border border-white/[0.08] flex items-center justify-center gap-6">
                  <div>
                    <p className="text-xs text-orange-400 font-medium">Ou</p>
                    <p className="font-mono tabular-nums text-3xl font-black text-white">
                      {finished.myScore}
                    </p>
                  </div>
                  <span className="text-[#52525b] font-bold">−</span>
                  <div>
                    <p
                      className={`text-xs font-medium ${
                        isLegend ? 'text-amber-400' : 'text-sky-400'
                      }`}
                    >
                      {isLegend ? 'Lejand' : 'Bot'}
                    </p>
                    <p className="font-mono tabular-nums text-3xl font-black text-white">
                      {finished.botScore}
                    </p>
                  </div>
                </div>

                {isBetMatch && (
                  <div className="mb-4 py-2.5 px-3 rounded-xl bg-[#0b0b0d] border border-white/[0.08]">
                    {isSettling ? (
                      <p className="text-xs text-amber-300 flex items-center justify-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>N ap mete balans ou ajou...</span>
                      </p>
                    ) : settleInfo?.error ? (
                      <p className="text-xs text-[#ff6b72]">{settleInfo.error}</p>
                    ) : finished.result === 'win' ? (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Peman 2× kredite (0% frè)</p>
                        <p className="font-mono tabular-nums text-xl font-black text-emerald-400">
                          +{formatHTG(betAmount * 2)}
                        </p>
                      </>
                    ) : finished.result === 'draw' ? (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Egalite — miz ranbouse</p>
                        <p className="font-mono tabular-nums text-lg font-bold text-amber-400">
                          {formatHTG(betAmount)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-[11px] text-[#a1a1aa]">Miz pèdi</p>
                        <p className="font-mono tabular-nums text-xl font-black text-[#ff5c63]">
                          −{formatHTG(betAmount)}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <p className="text-xs text-[#a1a1aa] mb-5">
                  Panyen 2 pts: <strong className="text-white font-mono">{finished.twoPointersMade}</strong>
                  {' · '}
                  Panyen 3 pts: <strong className="text-amber-400 font-mono">{finished.threePointersMade}</strong>
                </p>

                <div className="space-y-2.5">
                  {!isBetMatch && (
                    <button
                      type="button"
                      onClick={handleRematch}
                      className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-bold transition flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Rejwe kont Bot</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExitToLobby}
                    className={`w-full h-12 rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 ${
                      isBetMatch
                        ? 'bg-orange-500 hover:bg-orange-400 text-[#0b0b0d]'
                        : 'h-11 border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-white font-semibold'
                    }`}
                  >
                    <Home className="h-4 w-4" />
                    <span>Meni Prensipal</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Touch Controls — Raised comfortably above bottom screen edge / safe area */}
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
              {hud.possession === 'bot' ? 'Vòlè' : hud.isCharging ? 'Lage!' : 'Tire'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
