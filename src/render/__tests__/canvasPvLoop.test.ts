/**
 * Testes das funções puras de `canvasPvLoop.ts` usadas pelos recursos
 * didáticos da Fase 5 (comparação antes/depois, exportação) — não testam
 * desenho em si (sem canvas real aqui), só a lógica de dados por trás
 * dele: localização do último ciclo fechado, captura de snapshot, e
 * expansão do viewbox para incluir um "fantasma".
 */

import { describe, expect, it } from "vitest";
import {
  captureLoopSnapshot,
  computeAutoViewBox,
  computeVePhaseLandmarks,
  findLastClosedCycle,
} from "../canvasPvLoop.ts";
import { RingBuffer } from "../ringBuffer.ts";
import { instantaneousQuantities } from "../../core/circulation.ts";
import { defaultParams, type SimParams } from "../../core/params.ts";
import { createSimulation, advanceSimulation, stepSimulation } from "../../core/simulation.ts";
import { IDX_V_VD, IDX_V_VE } from "../../core/state.ts";

/** Assenta uma simulação e devolve um RingBuffer com ~2 ciclos de amostras (mesmo formato que `simWorker.ts` publica). */
function settledRing(paramOverrides: Partial<SimParams> = {}): { ring: RingBuffer; period: number; lookback: number } {
  const params = { ...defaultParams(), ...paramOverrides };
  const sim = createSimulation(params);
  const period = 60 / params.heartRate;

  const settleReport = advanceSimulation(sim, 30 * period);
  if (!settleReport.stable) throw new Error("instável ao assentar");

  const ring = new RingBuffer();
  const nSteps = Math.round((4 * period) / sim.dt);
  for (let i = 0; i < nSteps; i++) {
    const report = stepSimulation(sim);
    if (!report.stable) throw new Error("instável ao amostrar");
    const q = instantaneousQuantities(sim.state, sim.t, sim.params);
    ring.push(sim.t, sim.state[IDX_V_VE], q.pVe, q.pAo, sim.state[IDX_V_VD], q.pVd, q.pth);
  }
  const lookback = Math.round((period / sim.dt) * 2.5); // ver nota em canvasPvLoop.ts#drawPvLoop
  return { ring, period, lookback };
}

describe("findLastClosedCycle", () => {
  it("encontra um intervalo de tempo com duração ≈ 1 período", () => {
    const { ring, period, lookback } = settledRing();
    const cycleRange = findLastClosedCycle(ring, period, lookback);
    expect(cycleRange).not.toBeNull();
    const duration = cycleRange!.tEnd - cycleRange!.tStart;
    expect(duration).toBeCloseTo(period, 1);
  });
});

describe("captureLoopSnapshot", () => {
  it("captura um traçado com volumes/pressões na faixa fisiológica normal", () => {
    const { ring, period, lookback } = settledRing();
    const snapshot = captureLoopSnapshot(ring, period, lookback, "VE");
    expect(snapshot).not.toBeNull();
    expect(snapshot!.v.length).toBeGreaterThan(10);
    expect(snapshot!.v.length).toBe(snapshot!.p.length);

    let vMin = Infinity, vMax = -Infinity, pMax = -Infinity;
    for (let i = 0; i < snapshot!.v.length; i++) {
      if (snapshot!.v[i] < vMin) vMin = snapshot!.v[i];
      if (snapshot!.v[i] > vMax) vMax = snapshot!.v[i];
      if (snapshot!.p[i] > pMax) pMax = snapshot!.p[i];
    }
    expect(vMin).toBeGreaterThan(30); // ESV normal do VE bem acima disso
    expect(vMax).toBeLessThan(250);
    expect(pMax).toBeGreaterThan(50); // pico sistólico normal bem acima disso
  });

  it("retorna null se o buffer não tem nenhum ciclo fechado", () => {
    const ring = new RingBuffer();
    ring.push(0, 100, 50, 80, 100, 20, 0); // 1 única amostra — sem fronteira de ciclo
    const snapshot = captureLoopSnapshot(ring, 0.8, 100, "VE");
    expect(snapshot).toBeNull();
  });
});

describe("computeAutoViewBox — expansão pelo loop fantasma", () => {
  it("expande a janela para incluir um snapshot fantasma fora da faixa atual", () => {
    const { ring, period, lookback } = settledRing();
    const cycleRange = findLastClosedCycle(ring, period, lookback);
    const params = defaultParams();

    const withoutGhost = computeAutoViewBox(ring, params, cycleRange, lookback, "VE");

    // Fantasma artificial bem fora da faixa observada — simula, por
    // exemplo, comparar contra um "antes" com volume muito maior
    // (hipervolemia extrema).
    const ghost = { v: Float32Array.from([300]), p: Float32Array.from([5]) };
    const withGhost = computeAutoViewBox(ring, params, cycleRange, lookback, "VE", ghost);

    expect(withGhost.vMax).toBeGreaterThan(withoutGhost.vMax);
  });
});

describe("computeVePhaseLandmarks — rótulo de fase sob refluxo severo", () => {
  it("preset normal: contração e relaxamento seguem rotulados como isovolumétricos", () => {
    const { ring, period, lookback } = settledRing();
    const cycleRange = findLastClosedCycle(ring, period, lookback);
    const landmarks = computeVePhaseLandmarks(ring, cycleRange!, lookback);
    const texts = landmarks.map((l) => l.text);
    expect(texts).toContain("Contração isovolumétrica");
    expect(texts).toContain("Relaxamento isovolumétrico");
  });

  it("Insuficiência mitral aguda: AMBAS as janelas isovolumétricas caem — o mesmo vazamento mitral fica ativo antes E depois do fechamento aórtico", () => {
    // Achado empírico (ver comentário extenso em `computeVePhaseLandmarks`):
    // sob insuficiência mitral, o vazamento retrógrado VE→AE não é
    // "gated" pelo fechamento da valva aórtica — continua ativo enquanto
    // pVe exceder pAe, o que abrange tanto a IVC (pVe subindo até pAo)
    // quanto o início da janela nominal de "IVR" (pVe ainda alta logo
    // após o fechamento aórtico). As duas janelas relabelam como
    // "(refluxo mitral)" — não "(refluxo aórtico)" na segunda, mesmo a
    // valva aórtica sendo competente aqui (achado corrigido depois de um
    // screenshot mostrar o rótulo errado nesta mesma configuração).
    const { ring, period, lookback } = settledRing({ mitralRRegurg: 0.1, heartRate: 100 });
    const cycleRange = findLastClosedCycle(ring, period, lookback);
    const landmarks = computeVePhaseLandmarks(ring, cycleRange!, lookback);
    const texts = landmarks.map((l) => l.text);
    expect(texts).toContain("Contração (refluxo mitral)");
    expect(texts).not.toContain("Contração isovolumétrica");
    expect(texts).toContain("Relaxamento (refluxo mitral)");
    expect(texts).not.toContain("Relaxamento isovolumétrico");
    // Ejeção e enchimento não são afetados.
    expect(texts).toContain("Ejeção");
    expect(texts).toContain("Enchimento");
  });

  it("insuficiência aórtica pura — limitação conhecida: nenhuma das duas janelas relabela, mesmo sob refluxo muito severo", () => {
    // Achado empírico (ver comentário extenso em `computeVePhaseLandmarks`):
    // diferente da mitral, a perda de caráter isovolumétrico neste modelo
    // só é detectável quando causada por insuficiência MITRAL — nunca por
    // aórtica isolada. No lado de "IVR", `mitralOpenIdx` é detectado por
    // um limiar de VOLUME (+1 mL a partir de `aoCloseIdx`), e sob IAo o
    // volume sobe de forma suave e contínua desde o fechamento aórtico
    // (sem platô — a trajetória foi inspecionada ponto a ponto), então a
    // janela sempre se fecha assim que acumula ~1 mL, o que por
    // construção mantém a excursão medida bem abaixo do limiar de 2 mL,
    // mesmo num grau de refluxo bem mais severo que o do preset de UI
    // (aorticRRegurg=0,1, mesmo valor "severo" usado em
    // `valveLesions.test.ts`; o preset de UI "Insuficiência aórtica
    // aguda" usa 0,15) — verificado até quase refluxo livre (0,01) sem
    // nunca disparar. O lado de "IVC" também não é afetado (cruzamento de
    // pressão, mas fisiologicamente só o vazamento mitral atravessa essa
    // janela). Este teste documenta esse comportamento atual — não é uma
    // regressão, é uma limitação conhecida (ver LIMITATIONS.md) que
    // exigiria publicar a pressão atrial esquerda no ring buffer para ser
    // corrigida com um cruzamento de pressão como o do lado da IVC.
    const { ring, period, lookback } = settledRing({ aorticRRegurg: 0.1, heartRate: 105 });
    const cycleRange = findLastClosedCycle(ring, period, lookback);
    const landmarks = computeVePhaseLandmarks(ring, cycleRange!, lookback);
    const texts = landmarks.map((l) => l.text);
    expect(texts).toContain("Contração isovolumétrica");
    expect(texts).toContain("Relaxamento isovolumétrico");
  });
});
