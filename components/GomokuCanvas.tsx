'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { BOARD_SIZE, MoveRecord, NotebookTheme, Player } from '@/lib/types';

interface GomokuCanvasProps {
  board: Int8Array;
  lastMove: MoveRecord | null;
  winLine: Array<{ row: number; col: number }>;
  currentPlayer: Player;
  disabled: boolean;
  notebookTheme: NotebookTheme;
  onToggleNotebookTheme: () => void;
  onPlacePiece: (row: number, col: number) => void;
  resetSignal: number;
}

const MIN_CELL = 14;
const MAX_CELL = 62;
const DEFAULT_CELL_DESKTOP = 36;
const DEFAULT_CELL_MOBILE = 38;
const PAPER_PAD = 44; // Notebook margin padding around the 50×50 grid (for numbers & binder holes)

interface CameraState {
  x: number; // world coordinate at viewport center
  y: number;
  cellSize: number;
}

export default function GomokuCanvas({
  board,
  lastMove,
  winLine,
  currentPlayer,
  disabled,
  notebookTheme,
  onToggleNotebookTheme,
  onPlacePiece,
  resetSignal,
}: GomokuCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const worldCenter = (BOARD_SIZE * 1) / 2;
  const cameraRef = useRef<CameraState>({
    x: worldCenter,
    y: worldCenter,
    cellSize: DEFAULT_CELL_DESKTOP,
  });

  const [zoomPercent, setZoomPercent] = useState(100);
  const hoverCellRef = useRef<{ row: number; col: number } | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Pointer & gesture tracking refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{
    x: number;
    y: number;
    camX: number;
    camY: number;
    moved: boolean;
    multiTouchUsed: boolean;
  } | null>(null);
  const pinchRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    cellSize: number;
    worldX: number;
    worldY: number;
  } | null>(null);

  // Keep latest props in refs so event handlers & RAF never stale-close
  const boardRef = useRef(board);
  const lastMoveRef = useRef(lastMove);
  const winLineRef = useRef(winLine);
  const currentPlayerRef = useRef(currentPlayer);
  const disabledRef = useRef(disabled);
  const themeRef = useRef(notebookTheme);

  useEffect(() => {
    boardRef.current = board;
    lastMoveRef.current = lastMove;
    winLineRef.current = winLine;
    currentPlayerRef.current = currentPlayer;
    disabledRef.current = disabled;
    themeRef.current = notebookTheme;
  }, [board, lastMove, winLine, currentPlayer, disabled, notebookTheme]);

  const clampCamera = useCallback((cam: CameraState) => {
    const padCells = 3.5;
    cam.cellSize = Math.max(MIN_CELL, Math.min(MAX_CELL, cam.cellSize));
    cam.x = Math.max(-padCells, Math.min(BOARD_SIZE + padCells, cam.x));
    cam.y = Math.max(-padCells, Math.min(BOARD_SIZE + padCells, cam.y));
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const vw = rect.width;
    const vh = rect.height;
    const cam = cameraRef.current;
    const cs = cam.cellSize;
    const isPaper = themeRef.current === 'paper';

    // 1. Backdrop around notebook sheet
    ctx.fillStyle = isPaper ? '#0b0b0d' : '#070709';
    ctx.fillRect(0, 0, vw, vh);

    const originX = vw / 2 - cam.x * cs;
    const originY = vh / 2 - cam.y * cs;
    const gridPx = BOARD_SIZE * cs;

    // 2. Notebook page sheet
    const paperLeft = originX - PAPER_PAD;
    const paperTop = originY - PAPER_PAD;
    const paperWidth = gridPx + PAPER_PAD * 2;
    const paperHeight = gridPx + PAPER_PAD * 2;

    // Soft page shadow
    ctx.save();
    ctx.shadowColor = isPaper ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = isPaper ? '#f6f2e9' : '#111116';
    ctx.beginPath();
    ctx.roundRect(paperLeft, paperTop, paperWidth, paperHeight, 10);
    ctx.fill();
    ctx.restore();

    // Subtle paper grain / horizontal notebook tint edge
    ctx.strokeStyle = isPaper ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(paperLeft + 0.5, paperTop + 0.5, paperWidth - 1, paperHeight - 1, 10);
    ctx.stroke();

    // Visible cell range culling for blazing 60fps on 50×50
    const startCol = Math.max(0, Math.floor((0 - originX) / cs) - 1);
    const endCol = Math.min(BOARD_SIZE, Math.ceil((vw - originX) / cs) + 1);
    const startRow = Math.max(0, Math.floor((0 - originY) / cs) - 1);
    const endRow = Math.min(BOARD_SIZE, Math.ceil((vh - originY) / cs) + 1);

    // 3. Notebook binder punch holes along left margin
    const holeX = paperLeft + 18;
    if (holeX > -20 && holeX < vw + 20) {
      const holeSpacing = Math.max(cs * 3, 96);
      const firstHoleIdx = Math.max(0, Math.floor((0 - paperTop) / holeSpacing) - 1);
      const lastHoleIdx = Math.min(
        Math.floor(paperHeight / holeSpacing),
        Math.ceil((vh - paperTop) / holeSpacing) + 1
      );
      for (let i = firstHoleIdx; i <= lastHoleIdx; i++) {
        const hy = paperTop + 42 + i * holeSpacing;
        if (hy > paperTop + paperHeight - 24) break;
        ctx.fillStyle = isPaper ? '#0b0b0d' : '#060608';
        ctx.beginPath();
        ctx.arc(holeX, hy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isPaper ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 4. Grid lines (minor + major 5x5)
    ctx.save();
    // Minor lines
    ctx.beginPath();
    ctx.strokeStyle = isPaper
      ? 'rgba(54, 88, 140, 0.22)'
      : 'rgba(255, 255, 255, 0.075)';
    ctx.lineWidth = 1;

    for (let c = startCol; c <= endCol; c++) {
      if (c % 5 === 0) continue;
      const x = Math.round(originX + c * cs) + 0.5;
      ctx.moveTo(x, originY + startRow * cs);
      ctx.lineTo(x, originY + endRow * cs);
    }
    for (let r = startRow; r <= endRow; r++) {
      if (r % 5 === 0) continue;
      const y = Math.round(originY + r * cs) + 0.5;
      ctx.moveTo(originX + startCol * cs, y);
      ctx.lineTo(originX + endCol * cs, y);
    }
    ctx.stroke();

    // Major 5x5 lines
    ctx.beginPath();
    ctx.strokeStyle = isPaper
      ? 'rgba(54, 88, 140, 0.44)'
      : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.1;

    for (let c = startCol; c <= endCol; c++) {
      if (c % 5 !== 0) continue;
      const x = Math.round(originX + c * cs) + 0.5;
      ctx.moveTo(x, originY + startRow * cs);
      ctx.lineTo(x, originY + endRow * cs);
    }
    for (let r = startRow; r <= endRow; r++) {
      if (r % 5 !== 0) continue;
      const y = Math.round(originY + r * cs) + 0.5;
      ctx.moveTo(originX + startCol * cs, y);
      ctx.lineTo(originX + endCol * cs, y);
    }
    ctx.stroke();

    // Classic Red vertical notebook margin line at left border
    const marginLineX = Math.round(originX - 10) + 0.5;
    if (marginLineX > -10 && marginLineX < vw + 10) {
      ctx.beginPath();
      ctx.strokeStyle = isPaper
        ? 'rgba(229, 9, 20, 0.36)'
        : 'rgba(229, 9, 20, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.moveTo(marginLineX, Math.max(paperTop + 8, originY - 12));
      ctx.lineTo(marginLineX, Math.min(paperTop + paperHeight - 8, originY + gridPx + 12));
      ctx.stroke();
    }

    // Center star point (25, 25) subtle marker
    const centerMarkerX = originX + 25.5 * cs;
    const centerMarkerY = originY + 25.5 * cs;
    if (
      centerMarkerX > -20 &&
      centerMarkerX < vw + 20 &&
      centerMarkerY > -20 &&
      centerMarkerY < vh + 20
    ) {
      ctx.fillStyle = isPaper ? 'rgba(229, 9, 20, 0.4)' : 'rgba(229, 9, 20, 0.55)';
      ctx.beginPath();
      ctx.arc(centerMarkerX, centerMarkerY, Math.max(2.5, cs * 0.095), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Row & column edge indices (1..50) when readable
    if (cs >= 20) {
      ctx.font = `600 ${Math.min(11, Math.max(9, Math.floor(cs * 0.28)))}px ui-monospace, monospace`;
      ctx.fillStyle = isPaper
        ? 'rgba(54, 72, 102, 0.65)'
        : 'rgba(161, 161, 170, 0.55)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const step = cs >= 26 ? 1 : 5;
      const topLabelY = originY - 16;
      if (topLabelY > -15 && topLabelY < vh + 15) {
        for (let c = startCol; c < endCol; c++) {
          if (c % step !== 0 && c !== 0 && c !== BOARD_SIZE - 1) continue;
          ctx.fillText(String(c + 1), originX + (c + 0.5) * cs, topLabelY);
        }
      }

      const leftLabelX = originX - 24;
      if (leftLabelX > -20 && leftLabelX < vw + 20) {
        ctx.textAlign = 'right';
        for (let r = startRow; r < endRow; r++) {
          if (r % step !== 0 && r !== 0 && r !== BOARD_SIZE - 1) continue;
          ctx.fillText(String(r + 1), originX - 16, originY + (r + 0.5) * cs);
        }
      }
    }

    // 6. Subtle hover / ghost piece preview (desktop)
    const hover = hoverCellRef.current;
    const currentBoard = boardRef.current;
    if (
      hover &&
      !disabledRef.current &&
      hover.row >= 0 &&
      hover.row < BOARD_SIZE &&
      hover.col >= 0 &&
      hover.col < BOARD_SIZE &&
      currentBoard[hover.row * BOARD_SIZE + hover.col] === 0
    ) {
      const hx = originX + (hover.col + 0.5) * cs;
      const hy = originY + (hover.row + 0.5) * cs;
      const radius = cs * 0.37;

      ctx.save();
      ctx.globalAlpha = isPaper ? 0.35 : 0.4;
      ctx.fillStyle = currentPlayerRef.current === 1 ? '#121216' : '#e50914';
      ctx.beginPath();
      ctx.arc(hx, hy, radius, 0, Math.PI * 2);
      ctx.fill();
      if (currentPlayerRef.current === 1 && !isPaper) {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Placed pieces (Black & Red stones)
    const lm = lastMoveRef.current;
    const stoneRadius = cs * 0.39;
    const rowEnd = Math.min(BOARD_SIZE - 1, endRow);
    const colEnd = Math.min(BOARD_SIZE - 1, endCol);

    for (let r = startRow; r <= rowEnd; r++) {
      const rowOffset = r * BOARD_SIZE;
      const cy = originY + (r + 0.5) * cs;
      for (let c = startCol; c <= colEnd; c++) {
        const val = currentBoard[rowOffset + c];
        if (val === 0) continue;

        const cx = originX + (c + 0.5) * cs;

        // Soft drop shadow
        ctx.fillStyle = isPaper ? 'rgba(0, 0, 0, 0.22)' : 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy + Math.max(1, cs * 0.045), stoneRadius, 0, Math.PI * 2);
        ctx.fill();

        // Stone gradient fill
        const grad = ctx.createRadialGradient(
          cx - stoneRadius * 0.28,
          cy - stoneRadius * 0.32,
          stoneRadius * 0.1,
          cx,
          cy,
          stoneRadius
        );

        if (val === 1) {
          // Nwa (Black stone)
          if (isPaper) {
            grad.addColorStop(0, '#44444f');
            grad.addColorStop(0.55, '#18181d');
            grad.addColorStop(1, '#060608');
          } else {
            grad.addColorStop(0, '#5a5a68');
            grad.addColorStop(0.55, '#1d1d24');
            grad.addColorStop(1, '#0a0a0d');
          }
        } else {
          // Wouj (Red stone)
          grad.addColorStop(0, '#ff5c63');
          grad.addColorStop(0.5, '#e50914');
          grad.addColorStop(1, '#9c060d');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, stoneRadius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp border for dark-mode black pieces so visibility is 100% sharp
        if (val === 1 && !isPaper) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = Math.max(1, cs * 0.04);
          ctx.stroke();
        } else if (val === 2) {
          ctx.strokeStyle = isPaper
            ? 'rgba(130, 0, 8, 0.45)'
            : 'rgba(255, 160, 165, 0.35)';
          ctx.lineWidth = Math.max(0.75, cs * 0.025);
          ctx.stroke();
        }

        // Last move highlight marker
        if (lm && lm.row === r && lm.col === c) {
          // Corner reticle around the cell
          const x0 = originX + c * cs + 2;
          const y0 = originY + r * cs + 2;
          const box = cs - 4;
          const arm = Math.max(4, box * 0.26);

          ctx.strokeStyle = val === 1 ? '#e50914' : isPaper ? '#111114' : '#ffffff';
          ctx.lineWidth = Math.max(1.5, cs * 0.055);
          ctx.beginPath();
          // Top-left
          ctx.moveTo(x0, y0 + arm);
          ctx.lineTo(x0, y0);
          ctx.lineTo(x0 + arm, y0);
          // Top-right
          ctx.moveTo(x0 + box - arm, y0);
          ctx.lineTo(x0 + box, y0);
          ctx.lineTo(x0 + box, y0 + arm);
          // Bottom-left
          ctx.moveTo(x0, y0 + box - arm);
          ctx.lineTo(x0, y0 + box);
          ctx.lineTo(x0 + arm, y0 + box);
          // Bottom-right
          ctx.moveTo(x0 + box - arm, y0 + box);
          ctx.lineTo(x0 + box, y0 + box);
          ctx.lineTo(x0 + box, y0 + box - arm);
          ctx.stroke();

          // Center pin dot
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(2.2, stoneRadius * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 8. Clear Winning Line across 5-in-a-row pieces
    const wl = winLineRef.current;
    if (wl && wl.length >= 2) {
      const first = wl[0];
      const last = wl[wl.length - 1];
      const x1 = originX + (first.col + 0.5) * cs;
      const y1 = originY + (first.row + 0.5) * cs;
      const x2 = originX + (last.col + 0.5) * cs;
      const y2 = originY + (last.row + 0.5) * cs;

      // Halo rings around each winning piece
      for (const cell of wl) {
        const cx = originX + (cell.col + 0.5) * cs;
        const cy = originY + (cell.row + 0.5) * cs;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(2.2, cs * 0.08);
        ctx.beginPath();
        ctx.arc(cx, cy, stoneRadius * 1.08, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Outer strike glow
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(229, 9, 20, 0.45)';
      ctx.lineWidth = Math.max(9, cs * 0.34);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Core crisp winning bar
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(3.2, cs * 0.12);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, []);

  const scheduleDraw = useCallback(() => {
    if (animFrameRef.current !== null) return;
    animFrameRef.current = window.requestAnimationFrame(() => {
      animFrameRef.current = null;
      draw();
    });
  }, [draw]);

  const syncZoomDisplay = useCallback(() => {
    const base = window.innerWidth < 768 ? DEFAULT_CELL_MOBILE : DEFAULT_CELL_DESKTOP;
    setZoomPercent(Math.round((cameraRef.current.cellSize / base) * 100));
  }, []);

  const centerOnCell = useCallback(
    (row: number, col: number, nextCellSize?: number) => {
      if (nextCellSize !== undefined) {
        cameraRef.current.cellSize = nextCellSize;
      }
      cameraRef.current.x = col + 0.5;
      cameraRef.current.y = row + 0.5;
      clampCamera(cameraRef.current);
      syncZoomDisplay();
      scheduleDraw();
    },
    [clampCamera, scheduleDraw, syncZoomDisplay]
  );

  // Initialize default camera size & reset on signal
  useEffect(() => {
    const defaultSize =
      typeof window !== 'undefined' && window.innerWidth < 768
        ? DEFAULT_CELL_MOBILE
        : DEFAULT_CELL_DESKTOP;
    centerOnCell(25, 25, defaultSize);
  }, [resetSignal, centerOnCell]);

  // Redraw when game state props change
  useEffect(() => {
    scheduleDraw();
  }, [board, lastMove, winLine, currentPlayer, disabled, notebookTheme, scheduleDraw]);

  // Auto-pan gently if the last move falls outside the viewport
  useEffect(() => {
    if (!lastMove || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const cam = cameraRef.current;
    const sx = rect.width / 2 + (lastMove.col + 0.5 - cam.x) * cam.cellSize;
    const sy = rect.height / 2 + (lastMove.row + 0.5 - cam.y) * cam.cellSize;
    const margin = Math.max(48, cam.cellSize * 1.6);

    if (sx < margin || sx > rect.width - margin || sy < margin || sy > rect.height - margin) {
      centerOnCell(lastMove.row, lastMove.col);
    }
  }, [lastMove, centerOnCell]);

  // ResizeObserver for responsive full-bleed canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => scheduleDraw());
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [scheduleDraw]);

  const zoomBy = useCallback(
    (factor: number, focusClientX?: number, focusClientY?: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const cam = cameraRef.current;

      const fx = focusClientX !== undefined ? focusClientX - rect.left : rect.width / 2;
      const fy = focusClientY !== undefined ? focusClientY - rect.top : rect.height / 2;

      const worldBeforeX = cam.x + (fx - rect.width / 2) / cam.cellSize;
      const worldBeforeY = cam.y + (fy - rect.height / 2) / cam.cellSize;

      const nextSize = Math.max(MIN_CELL, Math.min(MAX_CELL, cam.cellSize * factor));
      cam.cellSize = nextSize;
      cam.x = worldBeforeX - (fx - rect.width / 2) / nextSize;
      cam.y = worldBeforeY - (fy - rect.height / 2) / nextSize;

      clampCamera(cam);
      syncZoomDisplay();
      scheduleDraw();
    },
    [clampCamera, scheduleDraw, syncZoomDisplay]
  );

  // Wheel zoom listener (non-passive so we can prevent browser scroll)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomBy(factor, e.clientX, e.clientY);
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [zoomBy]);

  const getCellFromClientPoint = (clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const cam = cameraRef.current;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const col = Math.floor(cam.x + (localX - rect.width / 2) / cam.cellSize);
    const row = Math.floor(cam.y + (localY - rect.height / 2) / cam.cellSize);
    if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
    return { row, col };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
        moved: false,
        multiTouchUsed: false,
      };
      pinchRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const cam = cameraRef.current;
        pinchRef.current = {
          dist: Math.max(10, dist),
          midX,
          midY,
          cellSize: cam.cellSize,
          worldX: cam.x + (midX - rect.left - rect.width / 2) / cam.cellSize,
          worldY: cam.y + (midY - rect.top - rect.height / 2) / cam.cellSize,
        };
      }
      if (dragStartRef.current) {
        dragStartRef.current.multiTouchUsed = true;
        dragStartRef.current.moved = true;
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchRef.current && containerRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = containerRef.current.getBoundingClientRect();
      const pinch = pinchRef.current;

      const scale = dist / pinch.dist;
      const nextSize = Math.max(MIN_CELL, Math.min(MAX_CELL, pinch.cellSize * scale));
      cameraRef.current.cellSize = nextSize;
      cameraRef.current.x = pinch.worldX - (midX - rect.left - rect.width / 2) / nextSize;
      cameraRef.current.y = pinch.worldY - (midY - rect.top - rect.height / 2) / nextSize;

      clampCamera(cameraRef.current);
      syncZoomDisplay();
      scheduleDraw();
      return;
    }

    if (activePointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 7) {
        dragStartRef.current.moved = true;
      }
      if (dragStartRef.current.moved) {
        cameraRef.current.x = dragStartRef.current.camX - dx / cameraRef.current.cellSize;
        cameraRef.current.y = dragStartRef.current.camY - dy / cameraRef.current.cellSize;
        clampCamera(cameraRef.current);
        hoverCellRef.current = null;
        scheduleDraw();
        return;
      }
    }

    // Mouse hover ghost preview
    if (e.pointerType === 'mouse') {
      const nextHover = getCellFromClientPoint(e.clientX, e.clientY);
      const prev = hoverCellRef.current;
      if (
        (nextHover?.row ?? -1) !== (prev?.row ?? -1) ||
        (nextHover?.col ?? -1) !== (prev?.col ?? -1)
      ) {
        hoverCellRef.current = nextHover;
        scheduleDraw();
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = dragStartRef.current;
    activePointersRef.current.delete(e.pointerId);

    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (
      activePointersRef.current.size === 0 &&
      start &&
      !start.moved &&
      !start.multiTouchUsed &&
      !disabledRef.current
    ) {
      const cell = getCellFromClientPoint(e.clientX, e.clientY);
      if (cell && boardRef.current[cell.row * BOARD_SIZE + cell.col] === 0) {
        onPlacePiece(cell.row, cell.col);
      }
    }

    if (activePointersRef.current.size === 0) {
      dragStartRef.current = null;
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;
    if (activePointersRef.current.size === 0) dragStartRef.current = null;
  };

  const handlePointerLeave = () => {
    if (hoverCellRef.current) {
      hoverCellRef.current = null;
      scheduleDraw();
    }
  };

  const handleResetView = () => {
    const defaultSize =
      typeof window !== 'undefined' && window.innerWidth < 768
        ? DEFAULT_CELL_MOBILE
        : DEFAULT_CELL_DESKTOP;
    if (lastMove) {
      centerOnCell(lastMove.row, lastMove.col, defaultSize);
    } else {
      centerOnCell(25, 25, defaultSize);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full overflow-hidden bg-[#0b0b0d]"
    >
      <canvas
        ref={canvasRef}
        className={`tize-canvas block w-full h-full ${
          disabled ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* Compact Floating Zoom & Notebook Controls */}
      <div className="pointer-events-none fixed sm:absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl bg-[#141418]/92 backdrop-blur-md border border-white/10 p-1 shadow-xl shadow-black/50">
          <button
            type="button"
            onClick={() => zoomBy(0.84)}
            title="Retresi (Zoom -)"
            aria-label="Retresi"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white/90 hover:bg-white/10 active:scale-95 transition"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-xs tabular-nums text-[#a1a1aa] select-none">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(1.19)}
            title="Agrandisman (Zoom +)"
            aria-label="Agrandisman"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white/90 hover:bg-white/10 active:scale-95 transition"
          >
            <Plus className="h-4 w-4" />
          </button>
          <div className="mx-0.5 h-5 w-px bg-white/10" />
          {lastMove && (
            <button
              type="button"
              onClick={() => centerOnCell(lastMove.row, lastMove.col)}
              title="Ale sou dènye kou a"
              aria-label="Ale sou dènye kou a"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#e50914] hover:bg-[#e50914]/15 active:scale-95 transition"
            >
              <Crosshair className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleResetView}
            title="Santre tablo a"
            aria-label="Santre"
            className="flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-white hover:bg-white/10 active:scale-95 transition whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Santre</span>
          </button>
          <button
            type="button"
            onClick={onToggleNotebookTheme}
            title={notebookTheme === 'paper' ? 'Kaye Nwa' : 'Kaye Blan'}
            aria-label={notebookTheme === 'paper' ? 'Chanje an kaye nwa' : 'Chanje an kaye blan'}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 active:scale-95 transition"
          >
            {notebookTheme === 'paper' ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Subtle Coordinate Hint (Bottom Left, unboxed quiet text) */}
      {lastMove && (
        <div className="pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-4 left-4 rounded-lg bg-[#141418]/85 backdrop-blur-sm border border-white/10 px-2.5 py-1.5 text-xs text-[#a1a1aa] font-mono tabular-nums">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              lastMove.player === 1
                ? 'bg-[#18181d] border border-white/60'
                : 'bg-[#e50914]'
            }`}
          />
          <span>
            Dènye kou: ({lastMove.row + 1}, {lastMove.col + 1})
          </span>
        </div>
      )}
    </div>
  );
}
