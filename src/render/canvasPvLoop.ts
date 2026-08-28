/**
 * Desenho do loop PV (VE ou VD) em Canvas 2D — ESPVR, EDPVR e o loop do
 * último ciclo sobrepostos (ARCHITECTURE.md Seção 7). Sem D3/SVG por ponto
 * — só operações de path do Canvas 2D, chamado a cada frame de
 * `requestAnimationFrame`. Fase 2: generalizado para desenhar tanto o loop
 * do VE quanto o do VD (mesma função, seletor de câmara). Fase 4: acrescenta
 * a reta de Ea (elastância arterial efetiva, só no painel do VE).
 */

import { ped, pes } from "../core/chambers.ts";
import type { SimParams } from "../core/params.ts";
import type { RingBuffer, RingSample } from "./ringBuffer.ts";

export interface ViewBox {
  vMin: number;
  vMax: number;
  pMin: number;
  pMax: number;
}

export type PvChamber = "VE" | "VD";

interface ChamberEspvrParams {
  ees: number;
  v0: number;
  p0: number;
  lambda: number;
  v0d: number;
}

function chamberParams(params: SimParams, chamber: PvChamber): ChamberEspvrParams {
  if (chamber === "VD") {
    return {
      ees: params.Ees_VD,
      v0: params.V0_VD,
      p0: params.P0_VD,
      lambda: params.lambda_VD,
      v0d: params.V0d_VD,
    };
  }
  return {
    ees: params.Ees_VE,
    v0: params.V0_VE,
    p0: params.P0_VE,
    lambda: params.lambda_VE,
    v0d: params.V0d_VE,
  };
}

function volumeOf(s: RingSample, chamber: PvChamber): number {
  return chamber === "VD" ? s.vVd : s.vVe;
}
function pressureOf(s: RingSample, chamber: PvChamber): number {
  return chamber === "VD" ? s.pVd : s.pVe;
}
/**
 * Pressão "medida" (MODEL.md 4.4): transmural + Pth. Coincide exatamente
 * com `pressureOf` quando `Pth=0` (default) — só diverge quando o usuário
 * liga ventilação espontânea ou PEEP.
 */
function measuredPressureOf(s: RingSample, chamber: PvChamber): number {
  return pressureOf(s, chamber) + s.pth;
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

  ring.forEach((s) => {
    const cycle = Math.floor(s.t / period);
    if (prevCycle !== null && cycle !== prevCycle) {
      boundaries.push(s.t);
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
  chamber: PvChamber = "VE",
): ViewBox {
  let vMin = Infinity;
  let vMax = -Infinity;
  let pMin = Infinity;
  let pMax = -Infinity;

  if (cycleRange) {
    ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookbackSamples, (s) => {
      const v = volumeOf(s, chamber);
      const p = pressureOf(s, chamber);
      const pMeasured = measuredPressureOf(s, chamber); // garante que o overlay medido também caiba na janela
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
      if (p < pMin) pMin = p;
      if (p > pMax) pMax = p;
      if (pMeasured < pMin) pMin = pMeasured;
      if (pMeasured > pMax) pMax = pMeasured;
    });
  }

  if (!Number.isFinite(vMin)) {
    // buffer ainda vazio — janela default plausível
    return chamber === "VD"
      ? { vMin: 0, vMax: 220, pMin: 0, pMax: 40 }
      : { vMin: 0, vMax: 200, pMin: 0, pMax: 160 };
  }

  // Garante que a ESPVR/EDPVR fiquem visíveis perto de onde de fato
  // encontram a alça — ESPVR perto do ESV (canto sistólico do loop, o
  // menor volume) e EDPVR perto do EDV (canto diastólico, o maior
  // volume). Usar o EXTREMO OPOSTO (ESPVR em vMax=EDV, por exemplo) foi um
  // bug real encontrado na verificação visual da Fase 4: Pes(EDV) é uma
  // extrapolação bem além da faixa fisiologicamente relevante da ESPVR
  // (a câmara nunca fica tão rígida naquele volume — ela está ejetando
  // durante toda essa faixa), então incluir esse valor no cálculo de
  // `pMax` inflava a escala vertical em 2-3× e espremia a alça real (e a
  // própria ESPVR relevante) num punhado de pixels perto da base do
  // canvas. A porção extrapolada da ESPVR (perto de vMax) e da EDPVR
  // (perto de vMin) ainda é desenhada — só sai naturalmente do topo do
  // canvas via clipping do Canvas 2D, sem afetar a escala.
  const cp = chamberParams(params, chamber);
  const pesAtVMin = pes(vMin, cp.ees, cp.v0, params.espvrNonlinearAlpha);
  const pedAtVMax = ped(vMax, cp.p0, cp.lambda, cp.v0d);
  pMax = Math.max(pMax, pesAtVMin, pedAtVMax);
  pMin = Math.min(pMin, 0);
  vMin = Math.min(vMin, cp.v0);

  const vPad = (vMax - vMin) * 0.12 || 10;
  const pPad = (pMax - pMin) * 0.12 || 10;
  return {
    vMin: Math.max(0, vMin - vPad),
    vMax: vMax + vPad,
    pMin: Math.max(0, pMin - pPad),
    pMax: pMax + pPad,
  };
}

interface EaLinePoints {
  edv: number;
  esv: number;
  pesTrue: number; // pressão do VE no instante de volume mínimo do ciclo
}

/**
 * Extrai EDV/ESV/Pes-verdadeiro do ciclo fechado atual, para desenhar a
 * reta de elastância arterial efetiva (Ea, MODEL.md Seção 6/PROMPT.md
 * Seção 6): segmento clássico de Sunagawa, de `(EDV, 0)` até `(ESV,
 * Pes)` — Ea é o módulo da inclinação desse segmento. Só faz sentido para
 * o VE (é onde o acoplamento V-A é definido nesta implementação — ver
 * `metrics.ts`/`effectiveArterialElastance`).
 */
function computeEaLinePoints(
  ring: RingBuffer,
  cycleRange: { tStart: number; tEnd: number },
  lookbackSamples: number,
): EaLinePoints | null {
  let edv = -Infinity;
  let esv = Infinity;
  let pesTrue = 0;
  ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookbackSamples, (s) => {
    if (s.vVe > edv) edv = s.vVe;
    if (s.vVe < esv) {
      esv = s.vVe;
      pesTrue = s.pVe;
    }
  });
  if (!Number.isFinite(edv) || !Number.isFinite(esv)) return null;
  return { edv, esv, pesTrue };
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
  chamber: PvChamber = "VE",
): void {
  ctx.clearRect(0, 0, width, height);

  const period = 60 / params.heartRate;
  const lookback = Math.round(samplesForOneCycle * 1.5);
  const cycleRange = findLastClosedCycle(ring, period, lookback);
  const vb = computeAutoViewBox(ring, params, cycleRange, lookback, chamber);
  const cp = chamberParams(params, chamber);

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
    const p = pes(v, cp.ees, cp.v0, params.espvrNonlinearAlpha);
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
    const p = ped(v, cp.p0, cp.lambda, cp.v0d);
    const x = toCanvasX(v, vb, width);
    const y = toCanvasY(p, vb, height);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // loop P-V medido (transmural + Pth, MODEL.md 4.4) — desenhado ANTES do
  // transmural para que o traço "principal" fique por cima quando os dois
  // coincidem (Pth=0, o caso default). Tracejado para ficar distinguível
  // mesmo quando os dois loops praticamente se sobrepõem.
  if (cycleRange) {
    ctx.strokeStyle = "#9a8cc8";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    let first = true;
    ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookback, (s) => {
      const x = toCanvasX(volumeOf(s, chamber), vb, width);
      const y = toCanvasY(measuredPressureOf(s, chamber), vb, height);
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // loop P-V transmural do último ciclo fechado (o que o solver "vê")
  if (cycleRange) {
    ctx.strokeStyle = "#f2cc8f";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let first = true;
    ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookback, (s) => {
      const x = toCanvasX(volumeOf(s, chamber), vb, width);
      const y = toCanvasY(pressureOf(s, chamber), vb, height);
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

  // reta de Ea (elastância arterial efetiva) — só para o VE (MODEL.md 6)
  if (chamber === "VE" && cycleRange) {
    const eaPoints = computeEaLinePoints(ring, cycleRange, lookback);
    if (eaPoints && eaPoints.edv > eaPoints.esv) {
      ctx.strokeStyle = "#3d5a80";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(toCanvasX(eaPoints.edv, vb, width), toCanvasY(0, vb, height));
      ctx.lineTo(toCanvasX(eaPoints.esv, vb, width), toCanvasY(eaPoints.pesTrue, vb, height));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ponto atual
  const latest = ring.latest();
  if (latest) {
    ctx.fillStyle = "#f2cc8f";
    ctx.beginPath();
    ctx.arc(
      toCanvasX(volumeOf(latest, chamber), vb, width),
      toCanvasY(pressureOf(latest, chamber), vb, height),
      4,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}
