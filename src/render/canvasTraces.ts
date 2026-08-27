/**
 * Traçados de tempo — P_VE(t), P_ao(t) (ARCHITECTURE.md Seção 7, UI mínima
 * da Fase 1). Mesmo princípio do loop PV: Canvas 2D puro, sem D3.
 */

import type { RingBuffer } from "./ringBuffer.ts";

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
  ring.forEach((t, _vVe, pVe, pAo) => {
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
    if (pVe < pMin) pMin = pVe;
    if (pVe > pMax) pMax = pVe;
    if (pAo < pMin) pMin = pAo;
    if (pAo > pMax) pMax = pAo;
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

  function drawSeries(color: string, pick: (pVe: number, pAo: number) => number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let first = true;
    ring.forEach((t, _vVe, pVe, pAo) => {
      const x = toX(t);
      const y = toY(pick(pVe, pAo));
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  }

  drawSeries("#f2cc8f", (pVe) => pVe); // P_VE(t)
  drawSeries("#81b29a", (_pVe, pAo) => pAo); // P_ao(t)
}
