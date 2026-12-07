"use client";

import { useEffect, useRef } from "react";

const CELL_STEP = 10;
const BLOCK_SIZE = 7;
const TRAIL_RADIUS = 24;
const DECAY = 0.92;

interface CellState {
  baseLine: number;
  hoverIntensity: number;
  dither: boolean;
}

// Normalized (0=top..1=bottom) y-values stepping from bottom-left to top-right
const GRAPH_STEPS = [0.86, 0.86, 0.74, 0.74, 0.6, 0.6, 0.46, 0.46, 0.32, 0.32, 0.18, 0.14];

function sampleStepRow(col: number, cols: number, rows: number): number {
  const t = cols > 1 ? col / (cols - 1) : 0;
  const idx = Math.min(GRAPH_STEPS.length - 1, Math.floor(t * GRAPH_STEPS.length));
  return Math.round(GRAPH_STEPS[idx] * Math.max(1, rows - 1));
}

export default function AnalyticsEmptyGrid() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let grid: CellState[] = [];
    let rafId = 0;
    let isAnimating = false;
    let lastX: number | null = null;
    let lastY: number | null = null;

    const rebuildGrid = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      cols = Math.ceil(width / CELL_STEP);
      rows = Math.ceil(height / CELL_STEP);
      const stepRows = Array.from({ length: cols }, (_, c) => sampleStepRow(c, cols, rows));

      grid = Array.from({ length: cols * rows }, (_, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const targetRow = stepRows[c];
        const prevRow = c > 0 ? stepRows[c - 1] : targetRow;
        const minR = Math.min(targetRow, prevRow);
        const maxR = Math.max(targetRow, prevRow);

        let baseLine = 0;
        if (r >= minR && r <= maxR) {
          baseLine = 1;
        } else if (r > targetRow && r - targetRow <= 3 && (c + r) % 2 === 0) {
          baseLine = 0.25;
        }

        return { baseLine, hoverIntensity: 0, dither: (c + r) % 2 === 0 };
      });
    };

    const stampPoint = (px: number, py: number) => {
      const minCol = Math.max(0, Math.floor((px - TRAIL_RADIUS) / CELL_STEP));
      const maxCol = Math.min(cols - 1, Math.ceil((px + TRAIL_RADIUS) / CELL_STEP));
      const minRow = Math.max(0, Math.floor((py - TRAIL_RADIUS) / CELL_STEP));
      const maxRow = Math.min(rows - 1, Math.ceil((py + TRAIL_RADIUS) / CELL_STEP));

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          const cx = c * CELL_STEP + BLOCK_SIZE / 2;
          const cy = r * CELL_STEP + BLOCK_SIZE / 2;
          const dist = Math.hypot(cx - px, cy - py);
          if (dist > TRAIL_RADIUS) continue;

          const falloff = 1 - dist / TRAIL_RADIUS;
          const cell = grid[r * cols + c];
          const weight = falloff < 0.45 && !cell.dither ? falloff * 0.45 : falloff;
          if (weight > cell.hoverIntensity) {
            cell.hoverIntensity = weight;
          }
        }
      }
    };

    const stampSegment = (x0: number, y0: number, x1: number, y1: number) => {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / 4));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        stampPoint(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      let hasActive = false;

      for (let r = 0; r < rows; r++) {
        const y = r * CELL_STEP;
        for (let c = 0; c < cols; c++) {
          const x = c * CELL_STEP;
          const cell = grid[r * cols + c];

          if (cell.hoverIntensity > 0.01) {
            hasActive = true;
            const alpha = Math.min(0.8, 0.16 + cell.hoverIntensity * 0.62 + cell.baseLine * 0.12);
            ctx.fillStyle = `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
            ctx.fillRect(x, y, BLOCK_SIZE, BLOCK_SIZE);
            cell.hoverIntensity *= DECAY;
          } else {
            cell.hoverIntensity = 0;
            if (cell.baseLine > 0) {
              const alpha = 0.08 + cell.baseLine * 0.2;
              ctx.fillStyle = `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
            } else {
              ctx.fillStyle = "rgba(156, 163, 175, 0.18)";
            }
            ctx.fillRect(x, y, BLOCK_SIZE, BLOCK_SIZE);
          }
        }
      }

      if (hasActive && !reducedMotion) {
        rafId = requestAnimationFrame(draw);
      } else {
        isAnimating = false;
      }
    };

    const startLoop = () => {
      if (reducedMotion) {
        draw();
        return;
      }
      if (!isAnimating) {
        isAnimating = true;
        rafId = requestAnimationFrame(draw);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (lastX !== null && lastY !== null) {
        stampSegment(lastX, lastY, x, y);
      } else {
        stampPoint(x, y);
      }
      lastX = x;
      lastY = y;
      startLoop();
    };

    const handlePointerLeave = () => {
      lastX = null;
      lastY = null;
    };

    rebuildGrid();
    draw();

    const ro = new ResizeObserver(() => {
      rebuildGrid();
      draw();
    });
    ro.observe(container);

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerleave", handlePointerLeave);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="z-10 relative h-60 w-full rounded-xl overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-full block"
      />
      <span className="sr-only">
        No execution analytics yet. Create workflow to see analytics.
      </span>
    </div>
  );
}
