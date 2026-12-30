'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Home,
  RotateCcw,
} from 'lucide-react';
import {
  BASKET_DIFFICULTIES,
  BasketDifficulty,
  BasketMatchResult,
  computeArcShotVelocity,
  COURT,
  formatBasketClock,
  formatBasketDifficulty,
} from '@/lib/basket';

export interface BasketFinishedSummary {
  difficulty: BasketDifficulty;
  myScore: number;
  botScore: number;
  result: BasketMatchResult;
  wentToSuddenDeath: boolean;
  twoPointersMade: number;
  threePointersMade: number;
}

interface BasketGameCanvasProps {
  difficulty: BasketDifficulty;
  isActiveTab: boolean;
  onExitToLobby: () => void;
  onMatchFinished: (summary: BasketFinishedSummary) => void;
}

interface Actor {
  x: number;
  y: number; // bottom/feet y
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  stealCooldown: number;
  shootAnim: number;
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
  resetPause: number; // brief pause after a basket before next tip-off
  nextPossession: 'player' | 'bot' | 'center';
  botDecisionTimer: number;
  botMoveDir: -1 | 0 | 1;
  botShouldJump: boolean;
  botShouldShoot: boolean;
  elapsed: number;
  ended: boolean;
}

function createInitialSim(): GameSim {
  return {
    player: {
      x: 118,
      y: COURT.floorY,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      stealCooldown: 0,
      shootAnim: 0,
    },
    bot: {
      x: 302,
      y: COURT.floorY,
      vx: 0,
      vy: 0,
      facing: -1,
      grounded: true,
      stealCooldown: 0,
      shootAnim: 0,
    },
    ball: {
      x: COURT.centerX,
      y: 250,
      prevY: 250,
      vx: 0,
      vy: -60,
      spin: 0,
      owner: null,
      lastShooter: null,
      shotValue: 2,
      pickupCooldown: 0,
      scoredForCurrentFlight: false,
      trail: [],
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
    botDecisionTimer: 0.15,
    botMoveDir: 0,
    botShouldJump: false,
    botShouldShoot: false,
    elapsed: 0,
    ended: false,
  };
}

function resetPositionsForInbound(sim: GameSim, possession: 'player' | 'bot' | 'center') {
  sim.player.x = 112;
  sim.player.y = COURT.floorY;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.facing = 1;
  sim.player.grounded = true;
  sim.player.stealCooldown = 0.25;
  sim.player.shootAnim = 0;

  sim.bot.x = 308;
  sim.bot.y = COURT.floorY;
  sim.bot.vx = 0;
  sim.bot.vy = 0;
  sim.bot.facing = -1;
  sim.bot.grounded = true;
  sim.bot.stealCooldown = 0.25;
  sim.bot.shootAnim = 0;

  sim.ball.trail = [];
  sim.ball.scoredForCurrentFlight = false;
  sim.ball.lastShooter = null;
  sim.ball.shotValue = 2;
  sim.ball.pickupCooldown = 0.12;
  sim.ball.spin = 0;

  if (possession === 'player') {
    sim.ball.owner = 'player';
    sim.ball.x = sim.player.x + 18;
    sim.ball.y = sim.player.y - 26;
    sim.ball.prevY = sim.ball.y;
    sim.ball.vx = 0;
    sim.ball.vy = 0;
  } else if (possession === 'bot') {
    sim.ball.owner = 'bot';
    sim.ball.x = sim.bot.x - 18;
    sim.ball.y = sim.bot.y - 26;
    sim.ball.prevY = sim.ball.y;
    sim.ball.vx = 0;
    sim.ball.vy = 0;
  } else {
    sim.ball.owner = null;
    sim.ball.x = COURT.centerX;
    sim.ball.y = 240;
    sim.ball.prevY = 240;
    sim.ball.vx = 0;
    sim.ball.vy = -80;
  }
}

function playBeep(freq: number, duration: number, type: OscillatorType = 'triangle', gainPeak = 0.08) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

export default function BasketGameCanvas({
  difficulty,
  isActiveTab,
  onExitToLobby,
  onMatchFinished,
}: BasketGameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSim>(createInitialSim());
  const inputsRef = useRef({
    left: false,
    right: false,
    jumpPressed: false,
    shootPressed: false,
  });
  const onMatchFinishedRef = useRef(onMatchFinished);
  const reportedMatchRef = useRef(false);

  const [matchSeed, setMatchSeed] = useState(0);
  const [hud, setHud] = useState({
    myScore: 0,
    botScore: 0,
    clockLabel: formatBasketClock(COURT.matchDurationSec),
    timeLow: false,
    suddenDeath: false,
    possession: 'center' as 'player' | 'bot' | 'center',
  });
  const [finished, setFinished] = useState<BasketFinishedSummary | null>(null);

  useEffect(() => {
    onMatchFinishedRef.current = onMatchFinished;
  }, [onMatchFinished]);

  const handleRematch = useCallback(() => {
    simRef.current = createInitialSim();
    inputsRef.current = {
      left: false,
      right: false,
      jumpPressed: false,
      shootPressed: false,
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
    });
    setMatchSeed((s) => s + 1);
  }, []);

  // Keyboard support for desktop testing & play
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
        if (!e.repeat) inputsRef.current.shootPressed = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputsRef.current.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputsRef.current.right = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      inputsRef.current.left = false;
      inputsRef.current.right = false;
    };
  }, [isActiveTab]);

  // Main Canvas 2D loop — strictly cancelled on unmount, tab leave, or match end
  useEffect(() => {
    if (!isActiveTab || finished !== null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cfg = BASKET_DIFFICULTIES[difficulty];
    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;
    let cancelled = false;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(COURT.width * dpr);
      canvas.height = Math.round(COURT.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const finishMatch = (sim: GameSim) => {
      if (sim.ended) return;
      sim.ended = true;
      const result: BasketMatchResult =
        sim.myScore > sim.botScore
          ? 'win'
          : sim.myScore < sim.botScore
          ? 'loss'
          : 'draw';

      if (result === 'win') {
        playBeep(523, 0.14, 'triangle', 0.1);
        window.setTimeout(() => playBeep(659, 0.22, 'triangle', 0.1), 130);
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
      });
      setFinished(summary);
      if (!reportedMatchRef.current) {
        reportedMatchRef.current = true;
        onMatchFinishedRef.current(summary);
      }
    };

    const addPop = (sim: GameSim, x: number, y: number, text: string, color: string) => {
      sim.pops.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
    };

    const shootBall = (sim: GameSim, shooter: 'player' | 'bot') => {
      const actor = shooter === 'player' ? sim.player : sim.bot;
      const isPlayer = shooter === 'player';
      const targetX = isPlayer ? COURT.rightRimCenterX : COURT.leftRimCenterX;
      const targetY = COURT.rimY + 2;
      const startX = actor.x + (isPlayer ? 10 : -10);
      const startY = actor.y - COURT.playerHeight + 6;

      // Player shoots from distance <= 185 => 3 pts; Bot from >= 235 => 3 pts
      const isThree = isPlayer
        ? actor.x <= COURT.playerThreePtMaxX
        : actor.x >= COURT.botThreePtMinX;

      // Slight bonus when jumping & natural small variance for human feel
      const airBonus = !actor.grounded ? 0.65 : 1;
      const error = isPlayer ? 0.032 * airBonus : cfg.botShotError * airBonus;
      const vel = computeArcShotVelocity(
        startX,
        startY,
        targetX,
        targetY,
        COURT.gravityBall,
        error
      );

      sim.ball.owner = null;
      sim.ball.x = startX;
      sim.ball.y = startY;
      sim.ball.prevY = startY;
      sim.ball.vx = vel.vx;
      sim.ball.vy = vel.vy;
      sim.ball.lastShooter = shooter;
      sim.ball.shotValue = isThree ? 3 : 2;
      sim.ball.pickupCooldown = 0.3;
      sim.ball.scoredForCurrentFlight = false;
      sim.ball.trail = [];
      sim.ball.spin = isPlayer ? -10 : 10;
      actor.shootAnim = 0.28;
      playBeep(isPlayer ? 410 : 320, 0.09, 'sine', 0.06);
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
          const restitution = 0.62;
          ball.vx = (ball.vx - (1 + restitution) * dot * nx) * 0.92;
          ball.vy = (ball.vy - (1 + restitution) * dot * ny) * 0.92;
          ball.spin *= -0.7;
          playBeep(210, 0.06, 'square', 0.03);
        }
      }
    };

    const step = (dt: number) => {
      const sim = simRef.current;
      if (sim.ended) return;
      sim.elapsed += dt;

      // Update floating text & net sway always
      sim.netSway.left *= Math.pow(0.08, dt);
      sim.netSway.right *= Math.pow(0.08, dt);
      for (let i = sim.pops.length - 1; i >= 0; i--) {
        sim.pops[i].life -= dt;
        sim.pops[i].y -= 36 * dt;
        if (sim.pops[i].life <= 0) sim.pops.splice(i, 1);
      }

      // Brief celebration pause after scoring
      if (sim.resetPause > 0) {
        sim.resetPause -= dt;
        // Keep ball falling nicely inside the net
        sim.ball.prevY = sim.ball.y;
        sim.ball.vy += COURT.gravityBall * dt;
        sim.ball.x += sim.ball.vx * dt;
        sim.ball.y += sim.ball.vy * dt;
        if (sim.ball.y + COURT.ballRadius > COURT.floorY) {
          sim.ball.y = COURT.floorY - COURT.ballRadius;
          sim.ball.vy = -Math.abs(sim.ball.vy) * 0.45;
          sim.ball.vx *= 0.8;
        }
        if (sim.resetPause <= 0) {
          resetPositionsForInbound(sim, sim.nextPossession);
        }
        return;
      }

      // Countdown match clock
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
          addPop(sim, COURT.centerX, 170, 'SUDDEN DEATH!', '#f59e0b');
          playBeep(587, 0.16, 'triangle', 0.1);
          window.setTimeout(() => playBeep(587, 0.22, 'triangle', 0.1), 160);
        } else {
          finishMatch(sim);
          return;
        }
      }

      // Consume one-shot inputs
      const inp = inputsRef.current;
      const movePlayerDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const playerJump = inp.jumpPressed;
      const playerShoot = inp.shootPressed;
      inp.jumpPressed = false;
      inp.shootPressed = false;

      // Update Player actor
      const p = sim.player;
      p.stealCooldown = Math.max(0, p.stealCooldown - dt);
      p.shootAnim = Math.max(0, p.shootAnim - dt);
      p.vx = movePlayerDir * COURT.playerSpeed;
      if (movePlayerDir !== 0) p.facing = movePlayerDir > 0 ? 1 : -1;
      if (playerJump && p.grounded) {
        p.vy = COURT.playerJumpVy;
        p.grounded = false;
        playBeep(175, 0.06, 'sine', 0.035);
      }

      // Player Shoot OR Steal/Reach button
      if (playerShoot) {
        if (sim.ball.owner === 'player') {
          shootBall(sim, 'player');
        } else if (sim.ball.owner === 'bot' && p.stealCooldown <= 0) {
          const dist = Math.hypot(p.x - sim.bot.x, p.y - sim.bot.y);
          p.shootAnim = 0.22;
          p.stealCooldown = 0.55;
          if (dist < 44) {
            sim.ball.owner = 'player';
            sim.ball.pickupCooldown = 0.25;
            sim.bot.stealCooldown = 0.85;
            addPop(sim, p.x, p.y - 68, 'VÒLÈ!', '#fbbf24');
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
          // Bot decides whether to take a 3pt or drive closer for a 2pt shot
          const wantsThree = Math.random() < cfg.botThreePtChance;
          if (wantsThree && b.x >= 252 && b.x <= 325 && Math.random() < 0.7) {
            sim.botMoveDir = -1;
            sim.botShouldJump = Math.random() < 0.45;
            sim.botShouldShoot = true;
          } else if (b.x > 165) {
            sim.botMoveDir = -1;
            const playerClose = Math.abs(p.x - b.x) < 42;
            if (playerClose && b.x <= 280 && Math.random() < 0.65) {
              sim.botShouldJump = Math.random() < cfg.botJumpChance;
              sim.botShouldShoot = true;
            }
          } else {
            sim.botMoveDir = b.x < 105 ? 1 : 0;
            if (Math.random() < 0.75) {
              sim.botShouldJump = Math.random() < cfg.botJumpChance * 0.7;
              sim.botShouldShoot = true;
            }
          }
        } else if (sim.ball.owner === 'player') {
          // Defend between player and left/right hoops (actually player shoots at right hoop!)
          const idealX = Math.min(340, p.x + 34);
          if (Math.abs(b.x - idealX) > 10) {
            sim.botMoveDir = idealX > b.x ? 1 : -1;
          } else {
            sim.botMoveDir = 0;
          }
          // Try jumping to contest when player jumps near bot
          if (!p.grounded && Math.abs(p.x - b.x) < 62 && Math.random() < cfg.botJumpChance) {
            sim.botShouldJump = true;
          }
          // Try steal on hard/medium
          if (
            b.stealCooldown <= 0 &&
            Math.hypot(b.x - p.x, b.y - p.y) < cfg.botStealRange &&
            Math.random() < (difficulty === 'hard' ? 0.35 : difficulty === 'medium' ? 0.16 : 0.06)
          ) {
            b.stealCooldown = 1.0;
            b.shootAnim = 0.2;
            sim.ball.owner = 'bot';
            sim.ball.pickupCooldown = 0.25;
            p.stealCooldown = 0.7;
            addPop(sim, b.x, b.y - 68, 'BLÒKE!', '#cbd5e1');
            playBeep(260, 0.08, 'triangle', 0.05);
          }
        } else {
          // Chase loose ball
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
        shootBall(sim, 'bot');
        sim.botShouldShoot = false;
      }

      // Integrate actors
      for (const actor of [p, b]) {
        actor.vy += COURT.gravityPlayer * dt;
        actor.x += actor.vx * dt;
        actor.y += actor.vy * dt;

        const minX = COURT.leftWallX + COURT.playerRadius + 10;
        const maxX = COURT.rightWallX - COURT.playerRadius - 10;
        if (actor.x < minX) actor.x = minX;
        if (actor.x > maxX) actor.x = maxX;

        if (actor.y >= COURT.floorY) {
          actor.y = COURT.floorY;
          actor.vy = 0;
          actor.grounded = true;
        }
      }

      // Gentle player-bot push separation so they never fully overlap
      const sepDx = b.x - p.x;
      const minSep = COURT.playerRadius * 1.95;
      if (Math.abs(sepDx) < minSep && Math.abs(b.y - p.y) < 38) {
        const push = (minSep - Math.abs(sepDx)) * 0.5;
        const dir = sepDx >= 0 ? 1 : -1;
        p.x = Math.max(COURT.leftWallX + 26, p.x - dir * push);
        b.x = Math.min(COURT.rightWallX - 26, b.x + dir * push);
      }

      // Ball update
      const ball = sim.ball;
      ball.prevY = ball.y;
      ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);

      if (ball.owner === 'player') {
        const dribble = p.grounded ? Math.abs(Math.sin(sim.elapsed * 11)) * 10 : 0;
        ball.x = p.x + p.facing * 18;
        ball.y = p.y - 28 + dribble;
        ball.vx = p.vx;
        ball.vy = p.vy;
        ball.trail = [];
        ball.spin += p.vx * dt * 0.06;
      } else if (ball.owner === 'bot') {
        const dribble = b.grounded ? Math.abs(Math.sin(sim.elapsed * 11 + 1.5)) * 10 : 0;
        ball.x = b.x + b.facing * 18;
        ball.y = b.y - 28 + dribble;
        ball.vx = b.vx;
        ball.vy = b.vy;
        ball.trail = [];
        ball.spin += b.vx * dt * 0.06;
      } else {
        ball.vy += COURT.gravityBall * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.spin += (ball.vx * 0.03) * dt;

        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 9) ball.trail.shift();

        // Floor bounce
        if (ball.y + COURT.ballRadius > COURT.floorY) {
          ball.y = COURT.floorY - COURT.ballRadius;
          if (Math.abs(ball.vy) > 90) {
            ball.vy = -Math.abs(ball.vy) * 0.72;
            playBeep(118, 0.05, 'sine', 0.04);
          } else {
            ball.vy = 0;
          }
          ball.vx *= 0.88;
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

        // Backboards
        // Left backboard right face
        if (
          ball.y >= COURT.backboardTopY &&
          ball.y <= COURT.backboardBottomY &&
          ball.x - COURT.ballRadius < COURT.leftRimInnerX &&
          ball.x > COURT.leftBackboardX - 10 &&
          ball.vx < 0
        ) {
          ball.x = COURT.leftRimInnerX + COURT.ballRadius;
          ball.vx = Math.abs(ball.vx) * 0.68;
          playBeep(185, 0.05, 'square', 0.03);
        }
        // Right backboard left face
        if (
          ball.y >= COURT.backboardTopY &&
          ball.y <= COURT.backboardBottomY &&
          ball.x + COURT.ballRadius > COURT.rightRimInnerX &&
          ball.x < COURT.rightBackboardX + 10 &&
          ball.vx > 0
        ) {
          ball.x = COURT.rightRimInnerX - COURT.ballRadius;
          ball.vx = -Math.abs(ball.vx) * 0.68;
          playBeep(185, 0.05, 'square', 0.03);
        }

        // Rim circles (outer & inner lips for both hoops)
        collideCircleWithRim(ball, COURT.leftRimOuterX, COURT.rimY);
        collideCircleWithRim(ball, COURT.rightRimOuterX, COURT.rimY);

        // Score detection: ball crosses rim plane going downward inside the rim opening
        if (!ball.scoredForCurrentFlight && ball.vy > 0 && ball.prevY <= COURT.rimY && ball.y >= COURT.rimY) {
          // Player scores in RIGHT hoop
          if (
            ball.x > COURT.rightRimOuterX - 2 &&
            ball.x < COURT.rightRimInnerX + 2
          ) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'player' ? ball.shotValue : 2;
            sim.myScore += pts;
            if (pts === 3) {
              sim.threePointersMade += 1;
            } else {
              sim.twoPointersMade += 1;
            }
            sim.netSway.right = 1;
            addPop(sim, COURT.rightRimCenterX, COURT.rimY - 18, `+${pts}!`, pts === 3 ? '#fbbf24' : '#ffffff');
            playBeep(pts === 3 ? 660 : 523, 0.14, 'triangle', 0.1);
            if (pts === 3) window.setTimeout(() => playBeep(880, 0.18, 'triangle', 0.09), 90);
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'bot';
            sim.resetPause = 0.85;
          }
          // Bot scores in LEFT hoop
          else if (
            ball.x > COURT.leftRimInnerX - 2 &&
            ball.x < COURT.leftRimOuterX + 2
          ) {
            ball.scoredForCurrentFlight = true;
            const pts = ball.lastShooter === 'bot' ? ball.shotValue : 2;
            sim.botScore += pts;
            sim.netSway.left = 1;
            addPop(sim, COURT.leftRimCenterX, COURT.rimY - 18, `+${pts}`, '#94a3b8');
            playBeep(310, 0.14, 'sawtooth', 0.06);
            if (sim.suddenDeath) {
              finishMatch(sim);
              return;
            }
            sim.nextPossession = 'player';
            sim.resetPause = 0.85;
          }
        }

        // Jump block check while ball is rising near opponent
        if (ball.pickupCooldown <= 0.16 && ball.vy < 0 && !ball.scoredForCurrentFlight) {
          if (
            ball.lastShooter === 'player' &&
            !b.grounded &&
            Math.hypot(ball.x - b.x, ball.y - (b.y - COURT.playerHeight + 8)) < 26
          ) {
            ball.vx = 110;
            ball.vy = -120;
            ball.lastShooter = 'bot';
            addPop(sim, b.x, b.y - 68, 'BLÒKE!', '#cbd5e1');
            playBeep(240, 0.08, 'square', 0.05);
          } else if (
            ball.lastShooter === 'bot' &&
            !p.grounded &&
            Math.hypot(ball.x - p.x, ball.y - (p.y - COURT.playerHeight + 8)) < 28
          ) {
            ball.vx = -110;
            ball.vy = -120;
            ball.lastShooter = 'player';
            addPop(sim, p.x, p.y - 68, 'BLÒKE!', '#fbbf24');
            playBeep(460, 0.08, 'triangle', 0.07);
          }
        }

        // Pickup / Rebound when loose
        if (ball.pickupCooldown <= 0 && !ball.scoredForCurrentFlight) {
          const dPlayer = Math.hypot(ball.x - p.x, ball.y - (p.y - 28));
          const dBot = Math.hypot(ball.x - b.x, ball.y - (b.y - 28));
          if (dPlayer < 32 && dPlayer <= dBot) {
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

    const drawActor = (
      actor: Actor,
      jerseyColor: string,
      accentColor: string,
      numberLabel: string,
      hasBall: boolean
    ) => {
      // Soft floor shadow
      const heightRatio = Math.max(0.35, 1 - (COURT.floorY - actor.y) / 180);
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.32 * heightRatio})`;
      ctx.beginPath();
      ctx.ellipse(actor.x, COURT.floorY + 3, 20 * heightRatio, 5 * heightRatio, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyBottom = actor.y;
      const bodyTop = actor.y - 40;

      // Legs
      const stride = actor.grounded && Math.abs(actor.vx) > 10 ? Math.sin(simRef.current.elapsed * 16) * 5 : 0;
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(actor.x - 6, bodyBottom - 16);
      ctx.lineTo(actor.x - 8 + stride, bodyBottom - 2);
      ctx.moveTo(actor.x + 6, bodyBottom - 16);
      ctx.lineTo(actor.x + 8 - stride, bodyBottom - 2);
      ctx.stroke();

      // Shoes
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.ellipse(actor.x - 8 + stride + actor.facing * 2, bodyBottom - 2, 6, 3.2, 0, 0, Math.PI * 2);
      ctx.ellipse(actor.x + 8 - stride + actor.facing * 2, bodyBottom - 2, 6, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shorts
      ctx.fillStyle = '#1e1b18';
      ctx.beginPath();
      ctx.roundRect(actor.x - 13, bodyBottom - 24, 26, 11, 3);
      ctx.fill();

      // Jersey torso
      ctx.fillStyle = jerseyColor;
      ctx.beginPath();
      ctx.roundRect(actor.x - 13, bodyTop, 26, 20, 6);
      ctx.fill();

      // Trim stripe
      ctx.fillStyle = accentColor;
      ctx.fillRect(actor.x - 13, bodyTop + 16, 26, 2.5);

      // Jersey number
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numberLabel, actor.x, bodyTop + 9);

      // Head
      ctx.fillStyle = numberLabel === '1' ? '#d99b66' : '#64748b';
      ctx.beginPath();
      ctx.arc(actor.x, bodyTop - 9, 10.5, 0, Math.PI * 2);
      ctx.fill();

      // Headband
      ctx.fillStyle = accentColor;
      ctx.fillRect(actor.x - 10.2, bodyTop - 13.5, 20.4, 3.5);

      // Shooting / reaching arm
      ctx.strokeStyle = numberLabel === '1' ? '#d99b66' : '#64748b';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      if (actor.shootAnim > 0) {
        ctx.moveTo(actor.x + actor.facing * 9, bodyTop + 5);
        ctx.lineTo(actor.x + actor.facing * 15, bodyTop - 14);
      } else if (hasBall) {
        ctx.moveTo(actor.x + actor.facing * 9, bodyTop + 6);
        ctx.lineTo(actor.x + actor.facing * 17, bodyTop + 14);
      } else {
        ctx.moveTo(actor.x + actor.facing * 9, bodyTop + 6);
        ctx.lineTo(actor.x + actor.facing * 14, bodyTop + 16);
      }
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

      ctx.save();
      // Support pole
      ctx.fillStyle = '#3f3f46';
      if (isLeft) {
        ctx.fillRect(8, COURT.rimY - 18, 12, COURT.floorY - (COURT.rimY - 18));
      } else {
        ctx.fillRect(COURT.width - 20, COURT.rimY - 18, 12, COURT.floorY - (COURT.rimY - 18));
      }

      // Backboard
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(isLeft ? bbX : bbX - COURT.backboardWidth, COURT.backboardTopY, COURT.backboardWidth, COURT.backboardBottomY - COURT.backboardTopY);
      ctx.fillStyle = isLeft ? '#64748b' : '#f97316';
      ctx.fillRect(isLeft ? bbX + 2 : bbX - COURT.backboardWidth + 2, COURT.rimY - 24, 4, 24);

      // Net lines (sway gently on score)
      const swayX = sway * (isLeft ? 8 : -8);
      ctx.strokeStyle = 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 1.6;
      const netBottomY = COURT.rimY + 34;
      const cols = 4;
      for (let i = 0; i <= cols; i++) {
        const t = i / cols;
        const topX = minRim + 3 + t * (maxRim - minRim - 6);
        const botX = minRim + 10 + t * (maxRim - minRim - 20) + swayX;
        ctx.beginPath();
        ctx.moveTo(topX, COURT.rimY + 2);
        ctx.lineTo(botX, netBottomY);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(minRim + 6 + swayX * 0.4, COURT.rimY + 13);
      ctx.lineTo(maxRim - 6 + swayX * 0.4, COURT.rimY + 13);
      ctx.moveTo(minRim + 8 + swayX * 0.75, COURT.rimY + 24);
      ctx.lineTo(maxRim - 8 + swayX * 0.75, COURT.rimY + 24);
      ctx.stroke();

      // Rim bar
      ctx.strokeStyle = isLeft ? '#94a3b8' : '#f97316';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(minRim, COURT.rimY);
      ctx.lineTo(maxRim, COURT.rimY);
      ctx.stroke();

      // Rim outer knob highlight
      ctx.fillStyle = isLeft ? '#cbd5e1' : '#fb923c';
      ctx.beginPath();
      ctx.arc(rimOuter, COURT.rimY, COURT.rimRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawBall = (ball: BallState) => {
      // Motion trail
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const ratio = (i + 1) / (ball.trail.length + 1);
        ctx.fillStyle = `rgba(249,115,22,${ratio * 0.24})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, COURT.ballRadius * (0.45 + ratio * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(ball.spin);

      // Sphere gradient
      const grad = ctx.createRadialGradient(-4, -4, 2, 0, 0, COURT.ballRadius);
      grad.addColorStop(0, '#fdba74');
      grad.addColorStop(0.55, '#f97316');
      grad.addColorStop(1, '#9a3412');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, COURT.ballRadius, 0, Math.PI * 2);
      ctx.fill();

      // Ball seams
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-COURT.ballRadius, 0);
      ctx.lineTo(COURT.ballRadius, 0);
      ctx.moveTo(0, -COURT.ballRadius);
      ctx.lineTo(0, COURT.ballRadius);
      ctx.stroke();

      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, COURT.ballRadius - 0.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    };

    const render = () => {
      const sim = simRef.current;

      // Arena backdrop gradient (dark warm gym)
      const bgGrad = ctx.createLinearGradient(0, 0, 0, COURT.floorY);
      bgGrad.addColorStop(0, '#0f0e13');
      bgGrad.addColorStop(0.65, '#191418');
      bgGrad.addColorStop(1, '#261b14');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, COURT.width, COURT.floorY);

      // Subtle arena spotlights
      const spotGrad = ctx.createRadialGradient(COURT.centerX, 90, 20, COURT.centerX, 180, 240);
      spotGrad.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
      spotGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, COURT.width, COURT.floorY);

      // Subtle upper wall paneling lines
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      for (let x = 42; x < COURT.width; x += 42) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, COURT.floorY);
        ctx.stroke();
      }

      // Faint horizon crowd/bleacher bands
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      ctx.fillRect(0, COURT.floorY - 96, COURT.width, 96);
      ctx.fillStyle = 'rgba(245,158,11,0.05)';
      ctx.fillRect(0, COURT.floorY - 98, COURT.width, 2);

      // Hardwood floor
      const floorGrad = ctx.createLinearGradient(0, COURT.floorY, 0, COURT.height);
      floorGrad.addColorStop(0, '#9a5b25');
      floorGrad.addColorStop(0.45, '#7c471b');
      floorGrad.addColorStop(1, '#4f2b10');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, COURT.floorY, COURT.width, COURT.height - COURT.floorY);

      // Floor plank lines
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1;
      for (let y = COURT.floorY + 12; y < COURT.height; y += 14) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(COURT.width, y);
        ctx.stroke();
      }

      // Court baseline & center lines
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(COURT.leftWallX, COURT.floorY);
      ctx.lineTo(COURT.rightWallX, COURT.floorY);
      ctx.stroke();

      // Center court line tick
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(COURT.centerX, COURT.floorY);
      ctx.lineTo(COURT.centerX, COURT.height);
      ctx.stroke();

      // 3-pt line marker for Player (behind x=185 shoots for 3 pts toward right hoop)
      ctx.strokeStyle = 'rgba(251,191,36,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(COURT.playerThreePtMaxX, COURT.floorY);
      ctx.lineTo(COURT.playerThreePtMaxX, COURT.floorY + 26);
      ctx.stroke();

      ctx.fillStyle = 'rgba(251,191,36,0.92)';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('3 PTS ←', COURT.playerThreePtMaxX - 30, COURT.floorY + 18);

      // Active 3-pt zone glow under player when carrying ball behind the line
      if (sim.ball.owner === 'player' && sim.player.x <= COURT.playerThreePtMaxX) {
        ctx.fillStyle = 'rgba(251,191,36,0.16)';
        ctx.fillRect(COURT.leftWallX, COURT.floorY, COURT.playerThreePtMaxX - COURT.leftWallX, 10);
      }

      // Target arrow cue above the right hoop (Player scores there)
      ctx.fillStyle = 'rgba(249,115,22,0.85)';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OU ↓', COURT.rightRimCenterX, COURT.backboardTopY - 12);
      ctx.fillStyle = 'rgba(148,163,184,0.75)';
      ctx.fillText('BOT ↓', COURT.leftRimCenterX, COURT.backboardTopY - 12);

      // Side boundary posts
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(0, 0, COURT.leftWallX - 2, COURT.floorY);
      ctx.fillRect(COURT.rightWallX + 2, 0, COURT.width - COURT.rightWallX, COURT.floorY);

      // Players
      drawActor(sim.player, '#f97316', '#fbbf24', '1', sim.ball.owner === 'player');
      drawActor(sim.bot, '#334155', '#94a3b8', '2', sim.ball.owner === 'bot');

      // Ball (drawn before rims so rim overlaps front edge nicely when swishing)
      drawBall(sim.ball);

      // Hoops & nets
      drawHoop('left', sim.netSway.left);
      drawHoop('right', sim.netSway.right);

      // Sudden Death subtle banner inside top of court
      if (sim.suddenDeath) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SUDDEN DEATH · PWOCHEN PANYEN AN GENYEN', COURT.centerX, 34);
      }

      // Floating pop text
      for (const pop of sim.pops) {
        const alpha = Math.max(0, pop.life / pop.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pop.color;
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 4;
        ctx.strokeText(pop.text, pop.x, pop.y);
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
        setHud({
          myScore: s.myScore,
          botScore: s.botScore,
          clockLabel: formatBasketClock(s.timeLeft),
          timeLow: s.timeLeft <= 10 || s.suddenDeath,
          suddenDeath: s.suddenDeath,
          possession: s.ball.owner ?? 'center',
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
  }, [difficulty, isActiveTab, finished, matchSeed]);

  const setDirInput = (dir: 'left' | 'right', active: boolean) => {
    inputsRef.current[dir] = active;
  };

  const triggerJump = () => {
    inputsRef.current.jumpPressed = true;
  };

  const triggerShoot = () => {
    inputsRef.current.shootPressed = true;
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0b0b0d] overflow-hidden select-none">
      {/* Compact Scoreboard Header */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#141418] px-3 sm:px-4 py-2">
        <div className="mx-auto max-w-md flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExitToLobby}
            aria-label="Retounen nan Meni Basket"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0b0b0d] text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <Home className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-center min-w-[54px]">
              <p className="text-[11px] font-semibold text-orange-400">Ou</p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {hud.myScore}
              </p>
            </div>

            <div className="text-center px-3 py-1 rounded-lg bg-[#0b0b0d] border border-white/[0.08]">
              <p
                className={`font-mono tabular-nums text-lg font-black leading-none ${
                  hud.timeLow ? 'text-amber-400' : 'text-white'
                }`}
              >
                {hud.clockLabel}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-[#a1a1aa]">
                {hud.suddenDeath ? 'Sudden Death' : formatBasketDifficulty(difficulty)}
              </p>
            </div>

            <div className="text-center min-w-[54px]">
              <p className="text-[11px] font-semibold text-[#a1a1aa]">Bot</p>
              <p className="font-mono tabular-nums text-2xl font-black leading-none text-white">
                {hud.botScore}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRematch}
            aria-label="Rekòmanse match la"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0b0b0d] text-[#a1a1aa] hover:text-orange-400 hover:bg-white/10 transition"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Portrait Canvas Viewport */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 pt-2">
        <div className="relative h-full max-h-full aspect-[420/540] max-w-full rounded-2xl overflow-hidden border border-orange-500/20 bg-[#0f0e13] shadow-2xl">
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label="Teren Basket 1v1 kont Bot"
          />

          {/* End-of-match Overlay (NO "Nouvo Pari"!) */}
          {finished && (
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-[300px] rounded-2xl bg-[#141418] border border-orange-500/35 p-5 text-center shadow-2xl">
                <p className="text-xs font-semibold text-orange-400">
                  Basket 1v1 · {formatBasketDifficulty(finished.difficulty)}
                  {finished.wentToSuddenDeath ? ' · Sudden Death' : ''}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {finished.result === 'win'
                    ? 'Ou Genyen!'
                    : finished.result === 'loss'
                    ? 'Bot la Genyen'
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
                    <p className="text-xs text-[#a1a1aa] font-medium">Bot</p>
                    <p className="font-mono tabular-nums text-3xl font-black text-white">
                      {finished.botScore}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#a1a1aa] mb-5">
                  Panyen 2 pts: <strong className="text-white font-mono">{finished.twoPointersMade}</strong>
                  {' · '}
                  Panyen 3 pts: <strong className="text-amber-400 font-mono">{finished.threePointersMade}</strong>
                </p>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleRematch}
                    className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#0b0b0d] text-sm font-bold transition flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Rejwe kont Bot</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExitToLobby}
                    className="w-full h-11 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-white text-sm font-semibold transition flex items-center justify-center gap-2"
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

      {/* Bottom Touch Controls — Left/Right on Left, Jump/Shoot on Right */}
      <div className="shrink-0 px-3 sm:px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#0b0b0d]">
        <div className="mx-auto max-w-md flex items-center justify-between gap-3">
          {/* Movement cluster */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setDirInput('left', true);
              }}
              onPointerUp={() => setDirInput('left', false)}
              onPointerCancel={() => setDirInput('left', false)}
              onPointerLeave={() => setDirInput('left', false)}
              className="touch-none select-none h-14 w-[70px] sm:w-20 rounded-2xl border border-white/15 bg-[#141418] active:bg-orange-500/25 active:border-orange-400 text-white flex flex-col items-center justify-center gap-0.5 transition"
              aria-label="Ale a gòch"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="text-[11px] font-semibold">Gòch</span>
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
              className="touch-none select-none h-14 w-[70px] sm:w-20 rounded-2xl border border-white/15 bg-[#141418] active:bg-orange-500/25 active:border-orange-400 text-white flex flex-col items-center justify-center gap-0.5 transition"
              aria-label="Ale a dwat"
            >
              <ArrowRight className="h-5 w-5" />
              <span className="text-[11px] font-semibold">Dwat</span>
            </button>
          </div>

          {/* Jump & Shoot cluster */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                triggerJump();
              }}
              className="touch-none select-none h-14 w-[70px] sm:w-20 rounded-2xl border border-amber-500/35 bg-[#1a1510] active:bg-amber-500/30 text-amber-300 flex flex-col items-center justify-center gap-0.5 transition"
              aria-label="Sote"
            >
              <ArrowUp className="h-5 w-5" />
              <span className="text-[11px] font-semibold">Sote</span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                triggerShoot();
              }}
              className="touch-none select-none h-14 w-[76px] sm:w-24 rounded-2xl bg-orange-500 hover:bg-orange-400 active:scale-95 text-[#0b0b0d] flex flex-col items-center justify-center gap-0.5 transition shadow-lg shadow-orange-950/50"
              aria-label="Tire"
            >
              <CircleDot className="h-5 w-5" />
              <span className="text-[11px] font-black">
                {hud.possession === 'bot' ? 'Vòlè' : 'Tire'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
