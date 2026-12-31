import { PenaltyCol, PenaltyDifficulty, PenaltyRow } from './penalty';

export interface KeeperRenderParams {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number; // ground contact Y (feet baseline when standing)
  goalHeight: number;
  tilt: number; // radians
  diveProgress: number; // 0 = idle crouch, 1 = full airborne stretch
  diveCol: PenaltyCol;
  diveRow: PenaltyRow;
  idlePhase: number;
  isPlayerKeeper: boolean;
  difficulty: PenaltyDifficulty;
  lookDx: number; // normalized -1..1 toward ball
  lookDy: number; // normalized -1..1 toward ball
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

/**
 * Draws a padded, multi-finger goalkeeper glove oriented along `angle`.
 */
function drawGoalkeeperGlove(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  angle: number,
  mirrorX: boolean,
  palmColor: string,
  trimColor: string
) {
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(angle);
  if (mirrorX) ctx.scale(-1, 1);

  // Wrist Velcro strap cuff
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.1;
  drawRoundedRect(ctx, -4.6, -2.5, 9.2, 4.4, 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = trimColor;
  ctx.fillRect(-3.6, -1.3, 7.2, 1.8);

  // Thick palm body
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.25;
  drawRoundedRect(ctx, -5.2, -9.2, 10.4, 7.6, 3.2);
  ctx.fill();
  ctx.stroke();

  // Padded latex grip zone on palm
  ctx.fillStyle = palmColor;
  drawRoundedRect(ctx, -3.7, -8.1, 7.4, 5.4, 2.1);
  ctx.fill();

  // Grip horizontal stitching lines
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-2.6, -6.2);
  ctx.lineTo(2.6, -6.2);
  ctx.moveTo(-2.6, -4.6);
  ctx.lineTo(2.6, -4.6);
  ctx.stroke();

  // 4 individually rounded fingers (slightly splayed to catch)
  const fingerOffsets = [-3.9, -1.4, 1.1, 3.4];
  const fingerLens = [4.0, 4.8, 4.5, 3.6];
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 0.95;
  for (let i = 0; i < 4; i++) {
    const fx = fingerOffsets[i];
    const fl = fingerLens[i];
    ctx.beginPath();
    ctx.moveTo(fx - 1.15, -8.5);
    ctx.lineTo(fx - 1.1, -8.5 - fl);
    ctx.arc(fx, -8.5 - fl, 1.12, Math.PI, 0, false);
    ctx.lineTo(fx + 1.15, -8.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Opposable thumb with white/emerald backhand pad
  ctx.beginPath();
  ctx.moveTo(4.6, -5.2);
  ctx.quadraticCurveTo(8.1, -6.4, 7.5, -8.8);
  ctx.quadraticCurveTo(6.1, -9.3, 4.4, -7.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a detailed football boot with soleplate & metallic studs.
 */
function drawBoot(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  angle: number,
  dir: number,
  accentColor: string
) {
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(angle);
  ctx.scale(dir, 1);

  // Soleplate
  ctx.fillStyle = '#09090b';
  drawRoundedRect(ctx, -4.5, -0.5, 11.2, 3.2, 1.4);
  ctx.fill();

  // Metallic studs underneath sole
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-3.4, 2.3, 1.6, 1.9);
  ctx.fillRect(0.2, 2.3, 1.5, 1.9);
  ctx.fillRect(3.6, 2.3, 1.6, 1.9);

  // Contoured boot upper
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4.4, -0.5);
  ctx.lineTo(-4.2, -4.4);
  ctx.quadraticCurveTo(-0.2, -4.8, 2.6, -2.5);
  ctx.quadraticCurveTo(6.8, -1.8, 7.0, 0.8);
  ctx.lineTo(-4.4, 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Emerald speed stripe & heel tab
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2.8, -1.3);
  ctx.quadraticCurveTo(1.2, -1.8, 4.4, -0.6);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-4.1, -3.9, 1.4, 2.2);

  ctx.restore();
}

/**
 * Renders the pro goalkeeper with full kit, thick padded gloves, shorts, high socks,
 * boots with studs, sweatband, expressive eyes tracking the ball, and full-stretch dive pose.
 */
export function drawPenaltyGoalkeeper(params: KeeperRenderParams): void {
  const {
    ctx,
    x,
    y,
    goalHeight,
    tilt,
    diveProgress,
    diveCol,
    diveRow,
    idlePhase,
    isPlayerKeeper,
    difficulty,
    lookDx,
    lookDy,
  } = params;

  // Electric cyan/blue kit palette (distinct from Domino green)
  const jerseyBase = isPlayerKeeper
    ? '#0b4a7d'
    : difficulty === 'legend'
    ? '#061529'
    : '#0d2642';
  const jerseyBright = isPlayerKeeper
    ? '#22d3ee'
    : difficulty === 'legend'
    ? '#38bdf8'
    : '#0ea5e9';
  const sleeveColor = isPlayerKeeper
    ? '#083358'
    : difficulty === 'legend'
    ? '#040f1d'
    : '#082038';
  const shortsColor = '#050b14';
  const sockMain = isPlayerKeeper ? '#0284c7' : '#0f172a';
  const glovePalm = '#06b6d4';
  const trimWhite = '#f0f9ff';

  // Scale slightly with goal height so proportions always feel athletic
  const scale = Math.max(0.88, Math.min(1.18, goalHeight / 128));
  const crouchIdle = diveProgress < 0.08 ? Math.abs(Math.sin(idlePhase)) * 2.2 : 0;

  ctx.save();
  ctx.translate(x, y - (38 * scale) + crouchIdle);
  ctx.scale(scale, scale);
  ctx.rotate(tilt);

  // Subtle stretch multiplier when diving fully
  const isSideDive = diveProgress > 0.12 && diveCol !== 'center';
  const isHighCenterJump = diveProgress > 0.12 && diveCol === 'center' && diveRow === 'high';
  const isLowCenterBlock = diveProgress > 0.12 && diveCol === 'center' && diveRow === 'low';
  const diveSign = diveCol === 'left' ? -1 : 1;

  // ----- 1. Legs, shorts, high socks & boots -----
  // Slight athletic split while diving for dramatic horizontal stretch
  const leftKneeX = isSideDive
    ? -8 - diveSign * 4 * diveProgress
    : isLowCenterBlock
    ? -15
    : -10;
  const leftKneeY = isSideDive
    ? 23 + (diveSign < 0 ? -3 : 2) * diveProgress
    : isLowCenterBlock
    ? 23
    : 22;
  const leftAnkleX = isSideDive
    ? -10 - diveSign * 8 * diveProgress
    : isLowCenterBlock
    ? -18
    : -12;
  const leftAnkleY = isSideDive
    ? 34 + (diveSign < 0 ? -2 : 4) * diveProgress
    : isLowCenterBlock
    ? 33
    : 34;

  const rightKneeX = isSideDive
    ? 8 - diveSign * 3 * diveProgress
    : isLowCenterBlock
    ? 15
    : 10;
  const rightKneeY = isSideDive
    ? 23 + (diveSign > 0 ? -3 : 2) * diveProgress
    : isLowCenterBlock
    ? 23
    : 22;
  const rightAnkleX = isSideDive
    ? 10 - diveSign * 8 * diveProgress
    : isLowCenterBlock
    ? 18
    : 12;
  const rightAnkleY = isSideDive
    ? 34 + (diveSign > 0 ? -2 : 4) * diveProgress
    : isLowCenterBlock
    ? 33
    : 34;

  // Skin knees / thighs below shorts
  ctx.strokeStyle = '#8b5a3c';
  ctx.lineWidth = 7.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-6.5, 16);
  ctx.lineTo(leftKneeX, leftKneeY);
  ctx.moveTo(6.5, 16);
  ctx.lineTo(rightKneeX, rightKneeY);
  ctx.stroke();

  // High goalkeeper socks
  const drawSock = (kx: number, ky: number, ax: number, ay: number) => {
    ctx.strokeStyle = sockMain;
    ctx.lineWidth = 6.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    // Top bright sock band
    const bx = kx + (ax - kx) * 0.16;
    const by = ky + (ay - ky) * 0.16;
    ctx.strokeStyle = jerseyBright;
    ctx.lineWidth = 6.8;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Thin white shin-guard contour stripe
    ctx.strokeStyle = 'rgba(236, 253, 245, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(kx + (ax - kx) * 0.28, ky + (ay - ky) * 0.28);
    ctx.lineTo(kx + (ax - kx) * 0.78, ky + (ay - ky) * 0.78);
    ctx.stroke();
  };
  drawSock(leftKneeX, leftKneeY, leftAnkleX, leftAnkleY);
  drawSock(rightKneeX, rightKneeY, rightAnkleX, rightAnkleY);

  // Football boots with metallic studs
  drawBoot(
    ctx,
    leftAnkleX,
    leftAnkleY + 1.5,
    isSideDive ? diveSign * 0.45 * diveProgress : -0.1,
    -1,
    jerseyBright
  );
  drawBoot(
    ctx,
    rightAnkleX,
    rightAnkleY + 1.5,
    isSideDive ? diveSign * 0.45 * diveProgress : 0.1,
    1,
    jerseyBright
  );

  // Athletic shorts with emerald side stripes
  ctx.fillStyle = shortsColor;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-12, 9);
  ctx.lineTo(12, 9);
  ctx.lineTo(14.2, 20.5);
  ctx.lineTo(2.4, 20.5);
  ctx.lineTo(0, 16.5);
  ctx.lineTo(-2.4, 20.5);
  ctx.lineTo(-14.2, 20.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White/emerald shorts side stripes
  ctx.fillStyle = jerseyBright;
  ctx.fillRect(-12.6, 10.5, 2.2, 9.2);
  ctx.fillRect(10.4, 10.5, 2.2, 9.2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(-10.1, 10.5, 0.9, 9.2);
  ctx.fillRect(9.2, 10.5, 0.9, 9.2);

  // ----- 2. Tapered pro jersey with V-neck, chevron contrast, badge & #1 -----
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-17, -11.5);
  ctx.quadraticCurveTo(0, -15, 17, -11.5);
  ctx.lineTo(12.2, 10.5);
  ctx.lineTo(-12.2, 10.5);
  ctx.closePath();
  const jerseyGrad = ctx.createLinearGradient(-15, -13, 15, 11);
  jerseyGrad.addColorStop(0, jerseyBase);
  jerseyGrad.addColorStop(0.5, jerseyBright);
  jerseyGrad.addColorStop(1, jerseyBase);
  ctx.fillStyle = jerseyGrad;
  ctx.fill();

  // Clip interior patterns cleanly inside torso
  ctx.clip();

  // Contrasting chest chevron panel
  ctx.fillStyle = sleeveColor;
  ctx.beginPath();
  ctx.moveTo(-18, -14);
  ctx.lineTo(0, -1);
  ctx.lineTo(18, -14);
  ctx.lineTo(18, -16);
  ctx.lineTo(-18, -16);
  ctx.closePath();
  ctx.fill();

  // Crisp thin white V-accent line
  ctx.strokeStyle = 'rgba(236, 253, 245, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(-16, -9.8);
  ctx.lineTo(0, 1.4);
  ctx.lineTo(16, -9.8);
  ctx.stroke();

  // Subtle fabric fold shadows along waist & flanks
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(-17, -12, 5.2, 24);
  ctx.fillRect(11.8, -12, 5.2, 24);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-7, 5);
  ctx.quadraticCurveTo(0, 6.8, 7, 5);
  ctx.moveTo(-5, 8.2);
  ctx.quadraticCurveTo(0, 9.4, 5, 8.2);
  ctx.stroke();
  ctx.restore();

  // Outer torso outline
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(-17, -11.5);
  ctx.quadraticCurveTo(0, -15, 17, -11.5);
  ctx.lineTo(12.2, 10.5);
  ctx.lineTo(-12.2, 10.5);
  ctx.closePath();
  ctx.stroke();

  // V-neck collar with white piping
  ctx.fillStyle = '#8b5a3c';
  ctx.beginPath();
  ctx.moveTo(-5.2, -13.2);
  ctx.lineTo(0, -7.8);
  ctx.lineTo(5.2, -13.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trimWhite;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-5.6, -13);
  ctx.lineTo(0, -7.4);
  ctx.lineTo(5.6, -13);
  ctx.stroke();

  // Mini shield crest badge on chest
  ctx.fillStyle = '#040d1a';
  ctx.strokeStyle = trimWhite;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(6.2, -6.5);
  ctx.lineTo(9.8, -6.5);
  ctx.lineTo(9.8, -3.6);
  ctx.quadraticCurveTo(8, -1.8, 6.2, -3.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(7.2, -5.4, 1.6, 1.8);

  // Crisp #1 goalkeeper number
  ctx.fillStyle = trimWhite;
  ctx.font = '900 10.5px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1', -0.4, 3.2);

  // ----- 3. Articulated sleeves, cuffs & thick padded goalkeeper gloves -----
  const drawArmWithGlove = (side: -1 | 1) => {
    const shX = side * 15.2;
    const shY = -9.5;
    let elbowX = side * 22;
    let elbowY = -3 + Math.sin(idlePhase * 1.8 + side * 0.4) * 1.8;
    let handX = side * 26.5;
    let handY = -10.5 + Math.sin(idlePhase * 2 + side * 0.3) * 2.1;

    if (isSideDive) {
      const isLeadingArm = side === diveSign;
      if (isLeadingArm) {
        // Leading arm shoots fully upward/outward toward corner
        elbowX = side * (22 + 5 * diveProgress);
        elbowY = -10 - 11 * diveProgress;
        handX = side * (26 + 9 * diveProgress);
        handY = -12 - 22 * diveProgress;
      } else {
        // Trailing arm extends across to create a double-hand barrier
        elbowX = side * (16 - 4 * diveProgress);
        elbowY = -9 - 10 * diveProgress;
        handX = side * (13 - 13 * diveProgress);
        handY = -11 - 22 * diveProgress;
      }
    } else if (isHighCenterJump) {
      elbowX = side * 18;
      elbowY = -19;
      handX = side * 12;
      handY = -33;
    } else if (isLowCenterBlock) {
      elbowX = side * 23;
      elbowY = 1;
      handX = side * 16;
      handY = 11;
    }

    // Long contrasting sleeve with white forearm stripe
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 9.2;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.strokeStyle = sleeveColor;
    ctx.lineWidth = 6.9;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Bright emerald shoulder-to-elbow piping stripe
    ctx.strokeStyle = jerseyBright;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(shX, shY - 1.2);
    ctx.lineTo(elbowX, elbowY - 1.0);
    ctx.stroke();

    // Compute glove angle aligned with forearm vector
    const armAngle = Math.atan2(handY - elbowY, handX - elbowX) + Math.PI / 2;
    drawGoalkeeperGlove(
      ctx,
      handX,
      handY,
      armAngle,
      side === -1,
      glovePalm,
      jerseyBright
    );
  };

  drawArmWithGlove(-1);
  drawArmWithGlove(1);

  // ----- 4. Neck, sculpted head, sweatband, hair & ball-tracking eyes -----
  // Neck with jaw shadow
  ctx.fillStyle = '#7c4d32';
  ctx.fillRect(-3.6, -16.8, 7.2, 5.2);

  // Ears
  ctx.fillStyle = '#8b5a3c';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(-9.2, -23.5, 2.2, 0, Math.PI * 2);
  ctx.arc(9.2, -23.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = '#946242';
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -24.2, 9.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sporty textured hair cap
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(0, -26.2, 9.7, Math.PI * 0.94, Math.PI * 2.06);
  ctx.quadraticCurveTo(8, -28.6, 0, -29.2);
  ctx.quadraticCurveTo(-8, -28.6, -9.6, -25.4);
  ctx.closePath();
  ctx.fill();

  // Athletic emerald/white sweatband across forehead
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, -24.2, 9.7, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = jerseyBright;
  ctx.fillRect(-10.5, -28.6, 21, 3.0);
  ctx.fillStyle = trimWhite;
  ctx.fillRect(-10.5, -27.4, 21, 0.85);
  ctx.restore();

  // Expressive ball-tracking eyes
  const pxOff = Math.max(-1.05, Math.min(1.05, lookDx * 1.1));
  const pyOff = Math.max(-0.85, Math.min(0.85, lookDy * 0.9));

  const drawEye = (ex: number, ey: number) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 2.05, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex + pxOff, ey + pyOff, 0.95, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(-3.3, -23.0);
  drawEye(3.3, -23.0);

  // Focused eyebrows (slightly angled inward for intensity)
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.4, -25.1);
  ctx.lineTo(-1.8, diveProgress > 0.2 ? -24.6 : -24.8);
  ctx.moveTo(5.4, -25.1);
  ctx.lineTo(1.8, diveProgress > 0.2 ? -24.6 : -24.8);
  ctx.stroke();

  // Nose bridge highlight
  ctx.strokeStyle = 'rgba(255, 224, 198, 0.35)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(0, -22.6);
  ctx.lineTo(0, -20.5);
  ctx.stroke();

  // Determined mouth expression
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  if (diveProgress > 0.2) {
    ctx.fillStyle = '#431407';
    ctx.ellipse(0, -18.5, 2.2, 1.35, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(-2.5, -18.6);
    ctx.quadraticCurveTo(0, -18.0, 2.5, -18.6);
    ctx.stroke();
  }

  ctx.restore();
}
