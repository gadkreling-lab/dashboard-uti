/**
 * Desenho do loop PV do VE em Canvas 2D — ESPVR, EDPVR e o loop do último
 * ciclo sobrepostos (ARCHITECTURE.md Seção 7, UI da Fase 1). Sem D3/SVG por
 * ponto — só operações de path do Canvas 2D, chamado a cada frame de
 * `requestAnimationFrame`.
 */

import { ped, pes } from "../core/chambers.ts";
import type { SimParams } from "../core/params.ts";
import type { RingBuffer } from "./ringBuffer.ts";

export interface ViewBox {
  vMin: number;
  vMax: number;
  pMin: number;
  pMax: number;
}

/**
 * Encontra o intervalo `[tStart, tEnd]` do último ciclo *completo e
 * fechado* no buffer — não uma janela deslizante de N amostras (que não
 * fica alinhada às fronteiras reais do ciclo e faz o loop desenhado não
 * fechar visualmente). Fronteira de ciclo = mesma lógica de
 * `updateCycleMetricsTracker` (`floor(t/period)` muda).
 */
export function findLastClosedCycle(
  ring: RingBuffer,
  period: number,
  lookbackSamples: number,
): { tStart: number; tEnd: number } | null {
  let prevCycle: number | null = null;
  const boundaries: number[] = [];

  ring.forEach((t) => {
    const cycle = Math.floor(t / period);
    if (prevCycle !== null && cycle !== prevCycle) {
      boundaries.push(t);
    }
    prevCycle = cycle;
  }, lookbackSamples);

  if (boundaries.length < 2) return null;
  return {
    tStart: boundaries[boundaries.length - 2],
    tEnd: boundaries[boundaries.length - 1],
  };
}

/**
 * Estima uma janela de exibição a partir do último ciclo fechado e das
 * curvas ESPVR/EDPVR, com margem. Recalculado a cada frame — é um laço
 * O(N) sobre poucas centenas/milhares de amostras, barato o bastante para
 * não pesar no orçamento de frame (medir fps confirma isso).
 */
export function computeAutoViewBox(
  ring: RingBuffer,
  params: SimParams,
  cycleRange: { tStart: number; tEnd: number } | null,
  lookbackSamples: number,
): ViewBox {
  let vMin = Infinity;
  let vMax = -Infinity;
  let pMin = Infinity;
  let pMax = -Infinity;

  if (cycleRange) {
    ring.forEachInTimeRange(
      cycleRange.tStart,
      cycleRange.tEnd,
      lookbackSamples,
      (_t, vVe, pVe) => {
        if (vVe < vMin) vMin = vVe;
        if (vVe > vMax) vMax = vVe;
        if (pVe < pMin) pMin = pVe;
        if (pVe > pMax) pMax = pVe;
      },
    );
  }

  if (!Number.isFinite(vMin)) {
    // buffer ainda vazio — janela default plausível
    return { vMin: 0, vMax: 200, pMin: 0, pMax: 160 };
  }

  // garante que a ESPVR e a EDPVR fiquem visíveis na janela
  const pesAtVMax = pes(vMax, params.Ees_VE, params.V0_VE, params.espvrNonlinearAlpha);
  const pedAtVMin = ped(vMin, params.P0_VE, params.lambda_VE, params.V0d_VE);
  pMax = Math.max(pMax, pesAtVMax);
  pMin = Math.min(pMin, pedAtVMin, 0);
  vMin = Math.min(vMin, params.V0_VE);

  const vPad = (vMax - vMin) * 0.12 || 10;
  const pPad = (pMax - pMin) * 0.12 || 10;
  return {
    vMin: Math.max(0, vMin - vPad),
    vMax: vMax + vPad,
    pMin: Math.max(0, pMin - pPad),
    pMax: pMax + pPad,
  };
}

function toCanvasX(v: number, vb: ViewBox, width: number): number {
  return ((v - vb.vMin) / (vb.vMax - vb.vMin)) * width;
}
function toCanvasY(p: number, vb: ViewBox, height: number): number {
  return height - ((p - vb.pMin) / (vb.pMax - vb.pMin)) * height;
}

export function drawPvLoop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ring: RingBuffer,
  params: SimParams,
  samplesForOneCycle: number,
): void {
  ctx.clearRect(0, 0, width, height);

  const period = 60 / params.heartRate;
  const lookback = Math.round(samplesForOneCycle * 1.5);
  const cycleRange = findLastClosedCycle(ring, period, lookback);
  const vb = computeAutoViewBox(ring, params, cycleRange, lookback);

  // grade de fundo
  ctx.strokeStyle = "#2a2f3a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const x = (width / 4) * i;
    const y = (height / 4) * i;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // ESPVR (reta) — Pes(V) = Ees(V-V0)
  ctx.strokeStyle = "#e07a5f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const espvrSteps = 40;
  for (let i = 0; i <= espvrSteps; i++) {
    const v = vb.vMin + ((vb.vMax - vb.vMin) * i) / espvrSteps;
    const p = pes(v, params.Ees_VE, params.V0_VE, params.espvrNonlinearAlpha);
    const x = toCanvasX(v, vb, width);
    const y = toCanvasY(p, vb, height);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // EDPVR (exponencial)
  ctx.strokeStyle = "#81b29a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const edpvrSteps = 60;
  for (let i = 0; i <= edpvrSteps; i++) {
    const v = vb.vMin + ((vb.vMax - vb.vMin) * i) / edpvrSteps;
    const p = ped(v, params.P0_VE, params.lambda_VE, params.V0d_VE);
    const x = toCanvasX(v, vb, width);
    const y = toCanvasY(p, vb, height);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // loop P-V do último ciclo fechado
  if (cycleRange) {
    ctx.strokeStyle = "#f2cc8f";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let first = true;
    ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookback, (_t, vVe, pVe) => {
      const x = toCanvasX(vVe, vb, width);
      const y = toCanvasY(pVe, vb, height);
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.stroke();
  }

  // ponto atual
  const latest = ring.latest();
  if (latest) {
    ctx.fillStyle = "#f2cc8f";
    ctx.beginPath();
    ctx.arc(toCanvasX(latest.vVe, vb, width), toCanvasY(latest.pVe, vb, height), 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
