/**
 * Traçados de tempo — P_VE(t), P_ao(t) (ARCHITECTURE.md Seção 7, UI mínima
 * da Fase 1). Mesmo princípio do loop PV: Canvas 2D puro, sem D3.
 */

import type { RingBuffer, RingSample } from "./ringBuffer.ts";

export function drawTraces(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ring: RingBuffer,
): void {
  ctx.clearRect(0, 0, width, height);

  if (ring.length === 0) return;

  let tMin = Infinity;
  let tMax = -Infinity;
  let pMin = Infinity;
  let pMax = -Infinity;
  ring.forEach((s) => {
    if (s.t < tMin) tMin = s.t;
    if (s.t > tMax) tMax = s.t;
    if (s.pVe < pMin) pMin = s.pVe;
    if (s.pVe > pMax) pMax = s.pVe;
    if (s.pAo < pMin) pMin = s.pAo;
    if (s.pAo > pMax) pMax = s.pAo;
  });
  const pPad = (pMax - pMin) * 0.1 || 5;
  pMin = Math.max(0, pMin - pPad);
  pMax += pPad;
  const tSpan = tMax - tMin || 1;

  const toX = (t: number) => ((t - tMin) / tSpan) * width;
  const toY = (p: number) => height - ((p - pMin) / (pMax - pMin)) * height;

  ctx.strokeStyle = "#2a2f3a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const y = (height / 4) * i;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  function drawSeries(color: string, pick: (s: RingSample) => number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let first = true;
    ring.forEach((s) => {
      const x = toX(s.t);
      const y = toY(pick(s));
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  }

  drawSeries("#f2cc8f", (s) => s.pVe); // P_VE(t)
  drawSeries("#81b29a", (s) => s.pAo); // P_ao(t)
}
