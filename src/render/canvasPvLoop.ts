/**
 * Desenho do loop PV (VE ou VD) em Canvas 2D — ESPVR, EDPVR e o loop do
 * último ciclo sobrepostos (ARCHITECTURE.md Seção 7). Sem D3/SVG por ponto
 * — só operações de path do Canvas 2D, chamado a cada frame de
 * `requestAnimationFrame`. Fase 2: generalizado para desenhar tanto o loop
 * do VE quanto o do VD (mesma função, seletor de câmara). Fase 4: acrescenta
 * a reta de Ea (elastância arterial efetiva, só no painel do VE). Fase 5:
 * acrescenta o overlay "fantasma" de comparação antes/depois e anotações
 * das 4 fases do ciclo (só VE — ver nota em `computeVePhaseLandmarks`).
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
  ghost?: LoopSnapshot | null,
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

  // Garante que o loop "fantasma" (Fase 5, comparação antes/depois) também
  // caiba na janela — as duas alças precisam estar na mesma escala para a
  // comparação visual fazer sentido.
  if (ghost) {
    for (let i = 0; i < ghost.v.length; i++) {
      if (ghost.v[i] < vMin) vMin = ghost.v[i];
      if (ghost.v[i] > vMax) vMax = ghost.v[i];
      if (ghost.p[i] < pMin) pMin = ghost.p[i];
      if (ghost.p[i] > pMax) pMax = ghost.p[i];
    }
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
  // Fim VERDADEIRO da sístole (fechamento da valva aórtica), não o
  // mínimo global de volume do ciclo — mesma correção e mesma nota
  // completa de `findTrueEndSystoleIdx` em `core/metrics.ts`. Sem isso, a
  // reta de Ea ficava praticamente invisível (achatada perto de p=0 nos
  // dois extremos) sob lesões regurgitantes severas, onde o refluxo
  // continua drenando o VE bem depois do fim real da ejeção.
  let esOpen = false;
  let esClose = false;
  let trueEsv = Infinity;
  let pesTrue = 0;
  // fallback: mínimo global, só usado se a valva nunca "fechar" segundo o
  // critério acima dentro da janela (não deveria acontecer em regime normal).
  let fallbackEsv = Infinity;
  let fallbackPesTrue = 0;
  ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookbackSamples, (s) => {
    if (s.vVe > edv) {
      edv = s.vVe;
      esOpen = false;
      esClose = false;
    }
    if (!esClose) {
      if (!esOpen) {
        if (s.pVe >= s.pAo) esOpen = true;
      } else if (s.pVe < s.pAo) {
        esClose = true;
        trueEsv = s.vVe;
        pesTrue = s.pVe;
      }
    }
    if (s.vVe < fallbackEsv) {
      fallbackEsv = s.vVe;
      fallbackPesTrue = s.pVe;
    }
  });
  if (!Number.isFinite(edv)) return null;
  const esv = esClose ? trueEsv : fallbackEsv;
  const finalPesTrue = esClose ? pesTrue : fallbackPesTrue;
  if (!Number.isFinite(esv)) return null;
  return { edv, esv, pesTrue: finalPesTrue };
}

export interface LoopSnapshot {
  v: Float32Array;
  p: Float32Array;
}

/**
 * Captura o traçado do último ciclo fechado atual (transmural) — usado
 * pelo overlay "fantasma" de comparação antes/depois (Fase 5, PROMPT.md 6:
 * "loop anterior em fantasma para comparação antes/depois"). Chamado sob
 * demanda (botão "marcar como referência"), não a cada frame.
 */
export function captureLoopSnapshot(
  ring: RingBuffer,
  period: number,
  lookbackSamples: number,
  chamber: PvChamber,
): LoopSnapshot | null {
  const cycleRange = findLastClosedCycle(ring, period, lookbackSamples);
  if (!cycleRange) return null;
  const vArr: number[] = [];
  const pArr: number[] = [];
  ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookbackSamples, (s) => {
    vArr.push(volumeOf(s, chamber));
    pArr.push(pressureOf(s, chamber));
  });
  if (vArr.length === 0) return null;
  return { v: Float32Array.from(vArr), p: Float32Array.from(pArr) };
}

export interface PhaseLandmark {
  v: number;
  p: number;
  text: string;
}

/**
 * Localiza os 4 pontos médios das fases do ciclo do VE (Fase 5, PROMPT.md
 * 6: "anotações nas fases do loop") — contração isovolumétrica, ejeção,
 * relaxamento isovolumétrico, enchimento — pelos mesmos cruzamentos de
 * pressão/volume já usados em `valveLesions.test.ts` (fim da diástole =
 * pico de volume; abertura/fechamento da valva aórtica = cruzamento
 * `P_VE`/`P_ao`; abertura da mitral = volume voltando a subir acima do
 * mínimo do ciclo). Só para o VE: a via aórtica é a única com `P_ao`
 * disponível no ring buffer para localizar o cruzamento da valva — o VD
 * precisaria de `P_pa`, que não é publicado por amostra (só métricas
 * agregadas por ciclo, ver `protocol.ts`).
 */
export function computeVePhaseLandmarks(
  ring: RingBuffer,
  cycleRange: { tStart: number; tEnd: number },
  lookbackSamples: number,
): PhaseLandmark[] {
  const vs: number[] = [];
  const pVes: number[] = [];
  const pAos: number[] = [];
  ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookbackSamples, (s) => {
    vs.push(s.vVe);
    pVes.push(s.pVe);
    pAos.push(s.pAo);
  });
  const n = vs.length;
  if (n < 8) return [];

  function argmax(arr: number[]): number {
    let m = -Infinity;
    let idx = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > m) { m = arr[i]; idx = i; }
    return idx;
  }
  function firstAfter(start: number, pred: (i: number) => boolean): number {
    for (let k = 1; k < n; k++) {
      const idx = (start + k) % n;
      if (pred(idx)) return idx;
    }
    return -1;
  }
  function midpoint(fromIdx: number, toIdx: number): { v: number; p: number } {
    let offset = toIdx - fromIdx;
    if (offset <= 0) offset += n;
    const idx = (fromIdx + Math.floor(offset / 2)) % n;
    return { v: vs[idx], p: pVes[idx] };
  }
  /**
   * Maior variação de volume dentro da janela — não a diferença entre os
   * dois extremos (`vs[toIdx]-vs[fromIdx]`), que pode ficar pequena por
   * coincidência mesmo quando o volume percorreu uma excursão grande no
   * meio do caminho (achado com "Insuficiência mitral aguda": o volume
   * cai de ~64 até ~13 mL e volta a subir até ~65 mL dentro da mesma
   * janela nominal de "relaxamento isovolumétrico" — os dois extremos
   * ficam parecidos, mas o percurso no meio é de ~52 mL, claramente não
   * isovolumétrico).
   */
  function windowExcursion(fromIdx: number, toIdx: number): number {
    let offset = toIdx - fromIdx;
    if (offset <= 0) offset += n;
    let mn = Infinity;
    let mx = -Infinity;
    for (let k = 0; k <= offset; k++) {
      const idx = (fromIdx + k) % n;
      if (vs[idx] < mn) mn = vs[idx];
      if (vs[idx] > mx) mx = vs[idx];
    }
    return mx - mn;
  }

  const edIdx = argmax(vs);
  const aoOpenIdx = firstAfter(edIdx, (i) => pVes[i] >= pAos[i]);
  if (aoOpenIdx === -1) return [];
  const aoCloseIdx = firstAfter(aoOpenIdx, (i) => pVes[i] < pAos[i]);
  if (aoCloseIdx === -1) return [];
  const esv = vs[aoCloseIdx];
  const mitralOpenIdx = firstAfter(aoCloseIdx, (i) => vs[i] > esv + 1);
  if (mitralOpenIdx === -1) return [];

  // Um refluxo mitral severo o bastante pode abolir a fase isovolumétrica
  // correspondente — nesse caso, rotular o trecho de "isovolumétrica/o" é
  // enganoso: o volume não fica constante ali, o próprio refluxo o
  // movimenta continuamente. Rótulo cai para só "Contração"/"Relaxamento"
  // quando a excursão de volume na janela passa de um limiar bem acima do
  // ruído numérico residual de uma valva competente (~1 mL de referência,
  // o mesmo usado em `valveLesions.test.ts`/`metrics.ts`).
  //
  // **As duas janelas, verificado empiricamente, só são afetadas por
  // insuficiência MITRAL — nunca por insuficiência aórtica isolada, mesmo
  // em graus extremos (testado até quase refluxo livre).** O motivo é
  // fisiológico E estrutural:
  //   - A janela de IVC (`edIdx`→`aoOpenIdx`, cruzamento de PRESSÃO
  //     `pVe>=pAo`): sob insuficiência mitral, o vazamento retrógrado
  //     (VE→AE) continua ativo enquanto `pVe` sobe da diástole final até
  //     igualar `pAo` — daí a rotulagem "(refluxo mitral)".
  //   - A janela nominal de "IVR" (`aoCloseIdx`→`mitralOpenIdx`): o MESMO
  //     vazamento mitral (VE→AE) segue ativo logo após o fechamento
  //     aórtico, enquanto `pVe` ainda excede `pAe` — ou seja, a perda de
  //     caráter isovolumétrico aqui também é causada pela válvula MITRAL,
  //     não pela aórtica, apesar do nome da fase. Sob insuficiência
  //     aórtica pura, em contraste, essa janela nunca relabela: seu limite
  //     de fechamento (`mitralOpenIdx`) é detectado por um limiar de
  //     VOLUME (`vs[i] > esv+1`, não há pressão atrial no ring buffer para
  //     um cruzamento de pressão como no lado da IVC — ver comentário no
  //     topo da função), e sob IAo o volume sobe de forma suave e contínua
  //     a partir de `aoCloseIdx` (sem platô, verificado por inspeção
  //     direta da trajetória amostra-a-amostra), então a janela sempre se
  //     fecha assim que acumula ~1 mL de subida — por construção, a
  //     excursão medida nunca passa muito disso, não importa quão severo
  //     seja o refluxo aórtico. Rótulo deste ramo usa "(refluxo mitral)"
  //     por ser a única causa que de fato dispara — ver MODEL.md D15 e
  //     LIMITATIONS.md para a limitação conhecida do lado aórtico.
  const ISOVOLUMIC_EXCURSION_THRESHOLD_ML = 2;
  const ivcIsovolumic = windowExcursion(edIdx, aoOpenIdx) <= ISOVOLUMIC_EXCURSION_THRESHOLD_ML;
  const ivrIsovolumic = windowExcursion(aoCloseIdx, mitralOpenIdx) <= ISOVOLUMIC_EXCURSION_THRESHOLD_ML;

  return [
    { ...midpoint(edIdx, aoOpenIdx), text: ivcIsovolumic ? "Contração isovolumétrica" : "Contração (refluxo mitral)" },
    { ...midpoint(aoOpenIdx, aoCloseIdx), text: "Ejeção" },
    { ...midpoint(aoCloseIdx, mitralOpenIdx), text: ivrIsovolumic ? "Relaxamento isovolumétrico" : "Relaxamento (refluxo mitral)" },
    { ...midpoint(mitralOpenIdx, edIdx), text: "Enchimento" },
  ];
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
  ghost?: LoopSnapshot | null,
  showPhaseLabels?: boolean,
): void {
  ctx.clearRect(0, 0, width, height);

  const period = 60 / params.heartRate;
  // 2.5x, não 1.5x: uma janela de exatamente 1,5 período pode conter só 1
  // fronteira de ciclo dependendo da fase exata em que cai (fronteiras são
  // espaçadas por exatamente 1 período) — descoberto escrevendo o teste de
  // `findLastClosedCycle` na Fase 5. Qualquer janela ≥2 períodos sempre
  // contém pelo menos 2 fronteiras; 2,5x dá margem confortável para
  // arredondamento.
  const lookback = Math.round(samplesForOneCycle * 2.5);
  const cycleRange = findLastClosedCycle(ring, period, lookback);
  const vb = computeAutoViewBox(ring, params, cycleRange, lookback, chamber, ghost);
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

  // loop "fantasma" (Fase 5) — snapshot de referência, desenhado por baixo
  // de tudo (grade já ok, mas antes da ESPVR/EDPVR/loop atual).
  if (ghost && ghost.v.length > 0) {
    ctx.strokeStyle = "rgba(201, 209, 217, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (let i = 0; i < ghost.v.length; i++) {
      const x = toCanvasX(ghost.v[i], vb, width);
      const y = toCanvasY(ghost.p[i], vb, height);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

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

  // reta de Ea (elastância arterial efetiva) — só para o VE (MODEL.md 6).
  // Cor/espessura recalibradas (achado investigando feedback do usuário: a
  // reta original, #3d5a80 a 1,5px, tinha contraste baixo demais contra o
  // fundo escuro do canvas para ser notada, mesmo desenhada corretamente
  // todo frame) — `#6ea8dc` (mais clara) a 2px, ainda distinta das outras
  // cores usadas no painel (loop, medida, ESPVR, EDPVR, fantasma).
  if (chamber === "VE" && cycleRange) {
    const eaPoints = computeEaLinePoints(ring, cycleRange, lookback);
    if (eaPoints && eaPoints.edv > eaPoints.esv) {
      ctx.strokeStyle = "#6ea8dc";
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(toCanvasX(eaPoints.edv, vb, width), toCanvasY(0, vb, height));
      ctx.lineTo(toCanvasX(eaPoints.esv, vb, width), toCanvasY(eaPoints.pesTrue, vb, height));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // anotações das 4 fases do ciclo (Fase 5) — só VE, ver nota em
  // `computeVePhaseLandmarks`.
  if (chamber === "VE" && cycleRange && showPhaseLabels) {
    const landmarks = computeVePhaseLandmarks(ring, cycleRange, lookback);
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillStyle = "#c9d1d9";
    ctx.textAlign = "center";
    for (const lm of landmarks) {
      const x = toCanvasX(lm.v, vb, width);
      const y = toCanvasY(lm.p, vb, height);
      ctx.fillText(lm.text, x, y - 8);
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
