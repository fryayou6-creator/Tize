import { COURT } from '@/lib/basket';

export interface RenderPopText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface BasketBackdropOptions {
  highlightLeftThree?: boolean;
  highlightRightThree?: boolean;
  showRightThreeLine?: boolean;
  showLeftThreeLine?: boolean;
  leftKeyTint?: string;
  rightKeyTint?: string;
  elapsed: number;
}

function drawCloud(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 250, 240, 0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, 16 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 15 * scale, cy - 6 * scale, 20 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 34 * scale, cy - 2 * scale, 15 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 20 * scale, cy + 4 * scale, 14 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(254, 243, 199, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cx + 18 * scale, cy + 6 * scale, 24 * scale, 5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPalmTree(
  ctx: CanvasRenderingContext2D,
  tx: number,
  baseY: number,
  height: number,
  lean: number,
  sway: number
) {
  ctx.save();
  const topX = tx + lean + sway;
  const topY = baseY - height;
  ctx.strokeStyle = 'rgba(67, 41, 31, 0.5)';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx, baseY);
  ctx.quadraticCurveTo(tx + lean * 0.3, baseY - height * 0.55, topX, topY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(22, 101, 52, 0.52)';
  ctx.lineWidth = 4.2;
  const angles = [-2.6, -2.0, -1.2, -0.5, 0.25, 0.9];
  for (const a of angles) {
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(a) * 18,
      topY + Math.sin(a) * 12 - 6,
      topX + Math.cos(a) * 33,
      topY + Math.sin(a) * 20 + 8
    );
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBasketCourtBackdrop(
  ctx: CanvasRenderingContext2D,
  opts: BasketBackdropOptions
) {
  const {
    highlightLeftThree = false,
    highlightRightThree = false,
    showLeftThreeLine = true,
    showRightThreeLine = false,
    leftKeyTint = 'rgba(37, 99, 235, 0.34)',
    rightKeyTint = 'rgba(234, 88, 12, 0.36)',
    elapsed,
  } = opts;

  // Bright golden-hour outdoor streetball sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, COURT.floorY);
  skyGrad.addColorStop(0, '#0284c7');
  skyGrad.addColorStop(0.45, '#38bdf8');
  skyGrad.addColorStop(0.75, '#bae6fd');
  skyGrad.addColorStop(0.91, '#fed7aa');
  skyGrad.addColorStop(1, '#fdba74');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, COURT.width, COURT.floorY);

  // Soft warm sun disc & halo
  const sunGrad = ctx.createRadialGradient(315, 92, 10, 315, 92, 92);
  sunGrad.addColorStop(0, 'rgba(255, 251, 235, 0.98)');
  sunGrad.addColorStop(0.32, 'rgba(253, 224, 71, 0.5)');
  sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(218, 0, 195, 190);

  // Gentle drifting cartoon clouds
  const cloudDrift = (elapsed * 4) % (COURT.width + 120);
  drawCloud(ctx, ((72 + cloudDrift * 0.4) % (COURT.width + 80)) - 40, 82, 0.9);
  drawCloud(ctx, ((192 + cloudDrift * 0.25) % (COURT.width + 80)) - 40, 118, 0.72);
  drawCloud(ctx, ((320 + cloudDrift * 0.18) % (COURT.width + 80)) - 40, 152, 0.65);

  // Distant atmospheric city skyline silhouette
  ctx.fillStyle = 'rgba(30, 58, 95, 0.2)';
  const buildings = [
    [16, 355, 44, 117],
    [64, 328, 38, 144],
    [106, 366, 48, 106],
    [160, 342, 44, 130],
    [216, 318, 54, 154],
    [274, 350, 44, 122],
    [322, 334, 40, 138],
    [366, 360, 44, 112],
  ];
  for (const [bx, by, bw, bh] of buildings) {
    ctx.fillRect(bx, by, bw, bh);
  }

  // Subtle lit window dots on skyline for visual depth
  ctx.fillStyle = 'rgba(254, 240, 138, 0.26)';
  for (let i = 0; i < buildings.length; i++) {
    const [bx, by, bw] = buildings[i];
    for (let wy = by + 12; wy < COURT.floorY - 76; wy += 16) {
      if ((i + wy) % 2 === 0) {
        ctx.fillRect(bx + 7, wy, 4, 5);
        if (bw > 40) ctx.fillRect(bx + bw - 13, wy + 4, 4, 5);
      }
    }
  }

  // Stylized palm trees with subtle breeze sway
  const breeze = Math.sin(elapsed * 0.9) * 2.2;
  drawPalmTree(ctx, 44, COURT.floorY - 38, 118, 16, breeze);
  drawPalmTree(ctx, 380, COURT.floorY - 38, 126, -18, -breeze * 0.8);

  // Park chain-link fence with depth shadow
  const fenceTop = COURT.floorY - 62;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0, fenceTop, COURT.width, 62);
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < COURT.width; x += 14) {
    ctx.moveTo(x, fenceTop);
    ctx.lineTo(x + 14, COURT.floorY);
    ctx.moveTo(x + 14, fenceTop);
    ctx.lineTo(x, COURT.floorY);
  }
  ctx.stroke();

  // Crisp top fence rail with metallic highlight
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, fenceTop - 2, COURT.width, 4);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.fillRect(0, fenceTop - 2, COURT.width, 1.5);

  // Hardwood parquet deck with multi-stop depth gradient
  const floorH = COURT.height - COURT.floorY;
  const floorGrad = ctx.createLinearGradient(0, COURT.floorY, 0, COURT.height);
  floorGrad.addColorStop(0, '#d9914c');
  floorGrad.addColorStop(0.22, '#c87c35');
  floorGrad.addColorStop(0.62, '#a85d22');
  floorGrad.addColorStop(1, '#6f3812');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, COURT.floorY, COURT.width, floorH);

  // Alternating horizontal maple parquet plank tones
  const plankH = 11.5;
  for (let row = 0; row * plankH < floorH; row++) {
    const py = COURT.floorY + row * plankH;
    ctx.fillStyle = row % 2 === 0 ? 'rgba(255, 237, 213, 0.08)' : 'rgba(67, 20, 7, 0.08)';
    ctx.fillRect(0, py, COURT.width, plankH);

    // Subtle wood plank seam line
    ctx.strokeStyle = 'rgba(67, 20, 7, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(COURT.width, py);
    ctx.stroke();

    // Staggered vertical plank joints
    const offset = (row % 3) * 24;
    ctx.beginPath();
    for (let px = offset; px < COURT.width; px += 72) {
      ctx.moveTo(px, py);
      ctx.lineTo(px, py + plankH);
    }
    ctx.stroke();
  }

  // Painted key lanes on left & right with subtle border lines
  ctx.fillStyle = leftKeyTint;
  ctx.fillRect(COURT.leftWallX, COURT.floorY, 82, floorH);
  ctx.fillStyle = rightKeyTint;
  ctx.fillRect(COURT.rightWallX - 82, COURT.floorY, 82, floorH);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(COURT.leftWallX + 1, COURT.floorY + 1, 80, floorH - 2);
  ctx.strokeRect(COURT.rightWallX - 81, COURT.floorY + 1, 80, floorH - 2);

  // Soft glossy light sheen diagonal reflections across hardwood deck
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, COURT.floorY, COURT.width, floorH);
  ctx.clip();
  const sheenA = ctx.createLinearGradient(60, COURT.floorY, 175, COURT.height);
  sheenA.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheenA.addColorStop(0.5, 'rgba(255, 251, 235, 0.14)');
  sheenA.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenA;
  ctx.fillRect(0, COURT.floorY, COURT.width, floorH);

  const sheenB = ctx.createLinearGradient(255, COURT.floorY, 345, COURT.height);
  sheenB.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheenB.addColorStop(0.5, 'rgba(254, 243, 199, 0.18)');
  sheenB.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenB;
  ctx.fillRect(0, COURT.floorY, COURT.width, floorH);
  ctx.restore();

  // Midcourt emblem & crisp white court lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(COURT.centerX, COURT.floorY);
  ctx.lineTo(COURT.centerX, COURT.height);
  ctx.stroke();

  // Subtle center-court flattened oval (perspective cue)
  ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(COURT.centerX, COURT.floorY + 32, 34, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.font = '900 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TIZÈ', COURT.centerX, COURT.floorY + 35);

  // Subtle baseline contact shadow strip where wall/fence meets parquet
  const edgeShadow = ctx.createLinearGradient(0, COURT.floorY, 0, COURT.floorY + 10);
  edgeShadow.addColorStop(0, 'rgba(28, 25, 23, 0.25)');
  edgeShadow.addColorStop(1, 'rgba(28, 25, 23, 0)');
  ctx.fillStyle = edgeShadow;
  ctx.fillRect(0, COURT.floorY, COURT.width, 10);

  // Crisp top court baseline white stripe
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(COURT.leftWallX, COURT.floorY + 1);
  ctx.lineTo(COURT.rightWallX, COURT.floorY + 1);
  ctx.stroke();

  // Painted 3-point zone lines & subtle perspective arcs
  if (showLeftThreeLine) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(COURT.playerThreePtMaxX, COURT.floorY);
    ctx.lineTo(COURT.playerThreePtMaxX, COURT.floorY + 42);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(COURT.playerThreePtMaxX, COURT.floorY);
    ctx.lineTo(COURT.playerThreePtMaxX, COURT.floorY + 42);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.font = '900 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText('3 PTS ←', COURT.playerThreePtMaxX - 30, COURT.floorY + 28);
    ctx.fillText('3 PTS ←', COURT.playerThreePtMaxX - 30, COURT.floorY + 28);

    if (highlightLeftThree) {
      const pulse = 0.28 + Math.sin(elapsed * 10) * 0.12;
      ctx.fillStyle = `rgba(253, 224, 71, ${pulse})`;
      ctx.fillRect(
        COURT.leftWallX,
        COURT.floorY,
        COURT.playerThreePtMaxX - COURT.leftWallX,
        11
      );
    }
  }

  if (showRightThreeLine) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(COURT.botThreePtMinX, COURT.floorY);
    ctx.lineTo(COURT.botThreePtMinX, COURT.floorY + 42);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(COURT.botThreePtMinX, COURT.floorY);
    ctx.lineTo(COURT.botThreePtMinX, COURT.floorY + 42);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.font = '900 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText('→ 3 PTS', COURT.botThreePtMinX + 30, COURT.floorY + 28);
    ctx.fillText('→ 3 PTS', COURT.botThreePtMinX + 30, COURT.floorY + 28);

    if (highlightRightThree) {
      const pulse = 0.28 + Math.sin(elapsed * 10) * 0.12;
      ctx.fillStyle = `rgba(253, 224, 71, ${pulse})`;
      ctx.fillRect(
        COURT.botThreePtMinX,
        COURT.floorY,
        COURT.rightWallX - COURT.botThreePtMinX,
        11
      );
    }
  }
}

export function drawBasketBallShadow(
  ctx: CanvasRenderingContext2D,
  ballX: number,
  ballY: number
) {
  const heightAboveFloor = Math.max(0, COURT.floorY - ballY - COURT.ballRadius);
  const scale = Math.max(0.28, 1 - heightAboveFloor / 260);
  const alpha = Math.max(0.08, 0.34 * scale);
  ctx.save();
  ctx.fillStyle = `rgba(28, 25, 23, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(ballX, COURT.floorY + 4, 15 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawBasketHoopDetailed(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  sway: number
) {
  const isLeft = side === 'left';
  const bbX = isLeft ? COURT.leftBackboardX : COURT.rightBackboardX;
  const rimInner = isLeft ? COURT.leftRimInnerX : COURT.rightRimInnerX;
  const rimOuter = isLeft ? COURT.leftRimOuterX : COURT.rightRimOuterX;
  const minRim = Math.min(rimInner, rimOuter);
  const maxRim = Math.max(rimInner, rimOuter);
  const rimColor = isLeft ? '#3b82f6' : '#ef4444';

  ctx.save();
  // Stanchion pole & safety pad
  const poleX = isLeft ? 8 : COURT.width - 18;
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.fillRect(poleX, COURT.backboardTopY + 12, 10, COURT.floorY - (COURT.backboardTopY + 12));
  ctx.strokeRect(poleX, COURT.backboardTopY + 12, 10, COURT.floorY - (COURT.backboardTopY + 12));

  // Pole safety pad with crisp accent band
  ctx.fillStyle = isLeft ? '#1d4ed8' : '#ea580c';
  ctx.beginPath();
  ctx.roundRect(poleX - 2, COURT.floorY - 94, 14, 94, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(poleX, COURT.floorY - 76, 10, 8);
  ctx.fillRect(poleX, COURT.floorY - 58, 10, 4);

  // Steel support arm
  ctx.fillStyle = '#475569';
  ctx.fillRect(
    isLeft ? 16 : COURT.rightBackboardX,
    COURT.rimY - 12,
    isLeft ? COURT.leftBackboardX - 16 + 2 : COURT.width - 18 - COURT.rightBackboardX + 2,
    8
  );

  // Backboard with tinted glass sheen + crisp border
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
  ctx.fillRect(isLeft ? boardLeft + 3 : boardLeft + 1, COURT.rimY - 26, 4, 24);

  // Reactive diamond woven mesh net
  const swayX = sway * (isLeft ? 11 : -11);
  const netStretch = Math.abs(sway) * 5.5;
  const netBottomY = COURT.rimY + 34 + netStretch;
  const w = maxRim - minRim;
  const cols = 4;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let i = 0; i <= cols; i++) {
    const t = i / cols;
    const tx = minRim + 3 + t * (w - 6);
    const bx = minRim + 10 + t * (w - 20) + swayX;
    ctx.moveTo(tx, COURT.rimY + 2);
    ctx.quadraticCurveTo(tx + swayX * 0.4, COURT.rimY + 18, bx, netBottomY);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  for (let i = 0; i <= cols; i++) {
    const t = i / cols;
    const tx = minRim + 3 + t * (w - 6);
    const bx = minRim + 10 + t * (w - 20) + swayX;
    ctx.moveTo(tx, COURT.rimY + 2);
    ctx.quadraticCurveTo(tx + swayX * 0.4, COURT.rimY + 18, bx, netBottomY);
  }
  // Woven cross-rings
  for (let r = 1; r <= 2; r++) {
    const frac = r / 3;
    const ly = COURT.rimY + 2 + frac * (32 + netStretch);
    const leftX = minRim + 3 + frac * 7 + swayX * frac * 0.9;
    const rightX = maxRim - 3 - frac * 7 + swayX * frac * 0.9;
    ctx.moveTo(leftX, ly);
    ctx.lineTo(rightX, ly);
  }
  ctx.stroke();

  // Metallic rim bar (slight reactive dip when swished)
  const rimDip = Math.min(2.2, Math.abs(sway) * 1.4);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(minRim, COURT.rimY + rimDip * 0.35);
  ctx.lineTo(maxRim, COURT.rimY + rimDip);
  ctx.stroke();

  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(minRim, COURT.rimY + rimDip * 0.35);
  ctx.lineTo(maxRim, COURT.rimY + rimDip);
  ctx.stroke();

  // Metallic rim top sheen
  ctx.strokeStyle = isLeft ? '#93c5fd' : '#fde047';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(minRim + 4, COURT.rimY - 1.5 + rimDip * 0.4);
  ctx.lineTo(maxRim - 4, COURT.rimY - 1.5 + rimDip * 0.9);
  ctx.stroke();

  // Outer rim bolt circle
  ctx.fillStyle = rimColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(rimOuter, COURT.rimY + (isLeft ? rimDip : rimDip * 0.35), COURT.rimRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function drawBasketBallDetailed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spin: number,
  trail: Array<{ x: number; y: number }>,
  shotValue: 2 | 3,
  isAirborne: boolean
) {
  // Dotted parabolic trail behind flying ball (golden tint for 3-pt shots)
  for (let i = 0; i < trail.length; i++) {
    const pt = trail[i];
    const ratio = (i + 1) / (trail.length + 1);
    ctx.fillStyle =
      shotValue === 3 && isAirborne
        ? `rgba(253, 224, 71, ${ratio * 0.62})`
        : `rgba(255, 255, 255, ${ratio * 0.52})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5 + ratio * 3.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);

  const grad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, COURT.ballRadius);
  grad.addColorStop(0, '#ffedd5');
  grad.addColorStop(0.45, '#f97316');
  grad.addColorStop(1, '#c2410c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, COURT.ballRadius, 0, Math.PI * 2);
  ctx.fill();

  // Crisp basketball seams
  ctx.strokeStyle = '#271409';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-COURT.ballRadius, 0);
  ctx.lineTo(COURT.ballRadius, 0);
  ctx.moveTo(0, -COURT.ballRadius);
  ctx.lineTo(0, COURT.ballRadius);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-COURT.ballRadius * 0.72, 0, COURT.ballRadius * 0.65, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(COURT.ballRadius * 0.72, 0, COURT.ballRadius * 0.65, Math.PI * 0.58, Math.PI * 1.42);
  ctx.stroke();

  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(0, 0, COURT.ballRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export function drawBasketScoreFlash(
  ctx: CanvasRenderingContext2D,
  flashAlpha: number,
  flashColor: string
) {
  if (flashAlpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.min(0.28, flashAlpha);
  ctx.fillStyle = flashColor;
  ctx.fillRect(0, 0, COURT.width, COURT.height);
  ctx.restore();
}

export function drawBasketPopBadges(
  ctx: CanvasRenderingContext2D,
  pops: RenderPopText[]
) {
  for (const pop of pops) {
    const progress = 1 - Math.max(0, pop.life / pop.maxLife);
    const alpha = Math.max(0, pop.life / pop.maxLife);
    const scale = progress < 0.14 ? 0.78 + (progress / 0.14) * 0.34 : 1.0 + Math.sin(progress * Math.PI) * 0.08;
    ctx.save();
    ctx.translate(pop.x, pop.y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.font = '900 19px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeText(pop.text, 0, 0);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, 0, 0);
    ctx.restore();
  }
}
