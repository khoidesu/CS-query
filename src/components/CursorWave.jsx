import { useEffect, useRef } from 'react';

function hashCell(col, row) {
  let h = (col * 374761393 + row * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function drawShape(ctx, shape, size) {
  const half = size / 2;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(0, 0, half, 0, Math.PI * 2);
  } else if (shape === 'square') {
    const r = Math.min(half * 0.35, 3);
    ctx.roundRect(-half, -half, size, size, r);
  } else if (shape === 'triangle') {
    const h = size * 0.866;
    ctx.moveTo(0, -h * 0.58);
    ctx.lineTo(half, h * 0.42);
    ctx.lineTo(-half, h * 0.42);
    ctx.closePath();
  }
  ctx.fill();
}

export default function CursorWave({
  className = '',
  cellSize = 40,
  influenceRadiusVmin = 28,
  attackTime = 0.22,
  releaseTime = 0.55,
  idleScale = 0.14,
  minPeakScale = 0.85,
  maxPeakScale = 2.2,
  burstSpeed = 1050,
  burstThickness = 170,
  backgroundColor = 'transparent',
  shapes = ['circle', 'square', 'triangle'],
  colors = ['#a88bfa', '#818cf8', '#c084fc', '#38bdf8', '#6366f1'],
  opacity = 0.72,
  dpr,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let cells = [];
    let rafId = 0;
    let lastTime = performance.now();

    const pointer = { x: -9999, y: -9999, active: false };
    const bursts = [];

    const buildGrid = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const ratio = dpr || Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      cols = Math.ceil(width / cellSize) + 1;
      rows = Math.ceil(height / cellSize) + 1;
      const offsetX = (width - (cols - 1) * cellSize) / 2;
      const offsetY = (height - (rows - 1) * cellSize) / 2;

      const nextCells = new Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const h1 = hashCell(c, r);
          const h2 = hashCell(c + 101, r + 313);
          const h3 = hashCell(c + 509, r + 911);
          const shape = shapes[Math.floor(h1 * shapes.length)] || 'circle';
          const color = colors[Math.floor(h2 * colors.length)] || '#a88bfa';
          const peakScale = minPeakScale + h3 * (maxPeakScale - minPeakScale);
          nextCells[r * cols + c] = {
            x: offsetX + c * cellSize,
            y: offsetY + r * cellSize,
            shape,
            color,
            peakScale,
            energy: 0,
            baseAngle: (h1 - 0.5) * 0.5,
          };
        }
      }
      cells = nextCells;
    };

    buildGrid();

    const resizeObserver = new ResizeObserver(() => buildGrid());
    resizeObserver.observe(canvas);

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const onPointerDown = (e) => {
      if (prefersReducedMotion) return;
      const rect = canvas.getBoundingClientRect();
      bursts.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        radius: 0,
        maxRadius: Math.hypot(width, height) + burstThickness,
      });
      if (bursts.length > 5) bursts.shift();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    const baseShapeSize = cellSize * 0.42;

    const render = (now) => {
      rafId = requestAnimationFrame(render);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (backgroundColor && backgroundColor !== 'transparent') {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }

      // Advance click bursts
      for (let i = bursts.length - 1; i >= 0; i--) {
        bursts[i].radius += burstSpeed * dt;
        if (bursts[i].radius > bursts[i].maxRadius) {
          bursts.splice(i, 1);
        }
      }

      const influenceRadius = (Math.min(width, height) * influenceRadiusVmin) / 100;
      const attackAlpha = 1 - Math.exp(-dt / Math.max(0.02, attackTime));
      const releaseAlpha = 1 - Math.exp(-dt / Math.max(0.02, releaseTime));

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        let target = 0;

        if (!prefersReducedMotion && pointer.active && influenceRadius > 0) {
          const dx = cell.x - pointer.x;
          const dy = cell.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < influenceRadius) {
            const norm = 1 - dist / influenceRadius;
            // Smooth cosine bell wave
            target = Math.max(target, 0.5 - 0.5 * Math.cos(norm * Math.PI));
          }
        }

        if (!prefersReducedMotion && bursts.length > 0) {
          for (let b = 0; b < bursts.length; b++) {
            const burst = bursts[b];
            const dist = Math.hypot(cell.x - burst.x, cell.y - burst.y);
            const ringDiff = Math.abs(dist - burst.radius);
            if (ringDiff < burstThickness) {
              const ringNorm = 1 - ringDiff / burstThickness;
              const fade = 1 - burst.radius / burst.maxRadius;
              target = Math.max(target, ringNorm * ringNorm * fade * 0.95);
            }
          }
        }

        const ease = target > cell.energy ? attackAlpha : releaseAlpha;
        cell.energy += (target - cell.energy) * ease;
        if (cell.energy < 0.001) cell.energy = 0;

        const scale = idleScale + cell.energy * (cell.peakScale - idleScale);
        const drawSize = baseShapeSize * scale;
        if (drawSize < 0.6) continue;

        const cellAlpha = (0.14 + cell.energy * 0.78) * opacity;

        ctx.save();
        ctx.translate(cell.x, cell.y);
        if (cell.shape !== 'circle') {
          ctx.rotate(cell.baseAngle + cell.energy * 0.65);
        }
        ctx.globalAlpha = Math.min(1, Math.max(0, cellAlpha));
        ctx.fillStyle = cell.color;
        drawShape(ctx, cell.shape, drawSize);
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [
    cellSize,
    influenceRadiusVmin,
    attackTime,
    releaseTime,
    idleScale,
    minPeakScale,
    maxPeakScale,
    burstSpeed,
    burstThickness,
    backgroundColor,
    shapes,
    colors,
    opacity,
    dpr,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block w-full h-full pointer-events-none ${className}`}
    />
  );
}
