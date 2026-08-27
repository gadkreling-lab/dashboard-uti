/**
 * Métricas derivadas — subconjunto ativo na Fase 1 (VE isolado).
 * Ver MODEL.md Seção 6. PVA/MVO2/Ea completos ficam para fases seguintes
 * (painel de métricas completo é escopo da Fase 4 — ARCHITECTURE.md Seção 7),
 * mas `effectiveArterialElastance` já é exposta aqui porque é necessária
 * para o teste de validação analítica (Sunagawa et al. 1983, MODEL.md 4.1).
 */

import type { Simulation } from "./simulation.ts";
import { stepSimulation } from "./simulation.ts";
import { instantaneousQuantities } from "./circulation.ts";
import type { mL, mmHg, s } from "./units.ts";

export interface BeatSamples {
  t: Float64Array;
  vVe: Float64Array;
  pVe: Float64Array;
  pAo: Float64Array;
}

/**
 * Avança a simulação por `beatDuration` segundos, amostrando o estado a
 * cada passo do integrador. Uso: testes e análise offline — não é o
 * caminho do worker em tempo real (que usa buffers circulares throttled).
 */
export function recordBeat(sim: Simulation, beatDuration: s): BeatSamples {
  const n = Math.round(beatDuration / sim.dt);
  const t = new Float64Array(n);
  const vVe = new Float64Array(n);
  const pVe = new Float64Array(n);
  const pAo = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const report = stepSimulation(sim);
    if (!report.stable) {
      throw new Error(
        `Instabilidade detectada durante recordBeat: ${report.reason} — ${report.detail}`,
      );
    }
    const q = instantaneousQuantities(sim.state, sim.t, sim.params);
    t[i] = sim.t;
    vVe[i] = sim.state[0];
    pVe[i] = q.pVe;
    pAo[i] = q.pAo;
  }

  return { t, vVe, pVe, pAo };
}

export interface BeatMetrics {
  edv: mL;
  esv: mL;
  sv: mL;
  ef: number;
  co: number; // L/min
  pas: mmHg;
  pad: mmHg;
  pam: mmHg;
  dPdtMax: number; // mmHg/s
  dPdtMin: number; // mmHg/s
}

function maxOf(arr: Float64Array): number {
  let m = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
  return m;
}
function minOf(arr: Float64Array): number {
  let m = Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] < m) m = arr[i];
  return m;
}
function meanOf(arr: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

export function computeBeatMetrics(
  samples: BeatSamples,
  heartRate: number,
): BeatMetrics {
  const edv = maxOf(samples.vVe);
  const esv = minOf(samples.vVe);
  const sv = edv - esv;
  const ef = sv / edv;
  const co = (sv * heartRate) / 1000; // mL/batimento × bpm / 1000 = L/min

  const pas = maxOf(samples.pAo);
  const pad = minOf(samples.pAo);
  const pam = meanOf(samples.pAo);

  let dPdtMax = -Infinity;
  let dPdtMin = Infinity;
  for (let i = 1; i < samples.t.length; i++) {
    const dt = samples.t[i] - samples.t[i - 1];
    const dpdt = (samples.pVe[i] - samples.pVe[i - 1]) / dt;
    if (dpdt > dPdtMax) dPdtMax = dpdt;
    if (dpdt < dPdtMin) dPdtMin = dpdt;
  }

  return { edv, esv, sv, ef, co, pas, pad, pam, dPdtMax, dPdtMin };
}

/**
 * Rastreador de métricas por ciclo, para uso em contextos de simulação
 * contínua (o Web Worker) onde não faz sentido manter um buffer longo só
 * para recalcular métricas — em vez disso, mantemos acumuladores O(1) por
 * passo (max/min/soma) e "fechamos" o batimento quando o tempo absoluto
 * cruza uma fronteira de ciclo (`floor(t/T)` muda). Ver `recordBeat` acima
 * para a alternativa offline usada nos testes (que amostra um batimento
 * inteiro de uma vez).
 */
export interface CycleMetricsTracker {
  cycleIndex: number;
  maxVVe: number;
  minVVe: number;
  maxPAo: number;
  minPAo: number;
  sumPAo: number;
  countPAo: number;
  maxDPdt: number;
  minDPdt: number;
  prevPVe: number | null;
  prevT: number | null;
  last: BeatMetrics | null;
}

export function createCycleMetricsTracker(): CycleMetricsTracker {
  return {
    cycleIndex: -1,
    maxVVe: -Infinity,
    minVVe: Infinity,
    maxPAo: -Infinity,
    minPAo: Infinity,
    sumPAo: 0,
    countPAo: 0,
    maxDPdt: -Infinity,
    minDPdt: Infinity,
    prevPVe: null,
    prevT: null,
    last: null,
  };
}

/**
 * Atualiza o rastreador com uma nova amostra. `period` é a duração do
 * ciclo corrente (60/FC, em s) — recalculada a cada chamada porque a FC
 * pode mudar via slider a qualquer momento (aproximação: usamos o período
 * vigente no instante da amostra para decidir a fronteira de ciclo, não
 * um período fixo do início do batimento).
 */
export function updateCycleMetricsTracker(
  tr: CycleMetricsTracker,
  t: s,
  period: s,
  vVe: mL,
  pVe: mmHg,
  pAo: mmHg,
  heartRate: number,
): void {
  const cycleIndex = Math.floor(t / period);
  if (tr.cycleIndex === -1) {
    tr.cycleIndex = cycleIndex;
  } else if (cycleIndex !== tr.cycleIndex) {
    // Fronteira de ciclo cruzada: fecha o batimento anterior.
    const edv = tr.maxVVe;
    const esv = tr.minVVe;
    const sv = edv - esv;
    tr.last = {
      edv,
      esv,
      sv,
      ef: sv / edv,
      co: (sv * heartRate) / 1000,
      pas: tr.maxPAo,
      pad: tr.minPAo,
      pam: tr.countPAo > 0 ? tr.sumPAo / tr.countPAo : Number.NaN,
      dPdtMax: tr.maxDPdt,
      dPdtMin: tr.minDPdt,
    };
    tr.cycleIndex = cycleIndex;
    tr.maxVVe = -Infinity;
    tr.minVVe = Infinity;
    tr.maxPAo = -Infinity;
    tr.minPAo = Infinity;
    tr.sumPAo = 0;
    tr.countPAo = 0;
    tr.maxDPdt = -Infinity;
    tr.minDPdt = Infinity;
  }

  if (vVe > tr.maxVVe) tr.maxVVe = vVe;
  if (vVe < tr.minVVe) tr.minVVe = vVe;
  if (pAo > tr.maxPAo) tr.maxPAo = pAo;
  if (pAo < tr.minPAo) tr.minPAo = pAo;
  tr.sumPAo += pAo;
  tr.countPAo += 1;

  if (tr.prevPVe !== null && tr.prevT !== null) {
    const dt = t - tr.prevT;
    if (dt > 0) {
      const dpdt = (pVe - tr.prevPVe) / dt;
      if (dpdt > tr.maxDPdt) tr.maxDPdt = dpdt;
      if (dpdt < tr.minDPdt) tr.minDPdt = dpdt;
    }
  }
  tr.prevPVe = pVe;
  tr.prevT = t;
}

/**
 * Elastância arterial efetiva, definição operacional Ea = Pes/SV (MODEL.md
 * 4.1). `pes` aqui é aproximada pela pressão aórtica no fim da ejeção —
 * para a Fase 1, usamos PAS (pico de `P_ao`) como aproximação de `Pes`,
 * consistente com a simplificação `ESP ≈ 0,9×PAS`/`Pes` documentada em
 * Chantler 2008 e Kelly 1992 (uma aproximação adicional sobre a já
 * documentada, mas suficiente para o teste de validação analítica).
 */
export function effectiveArterialElastance(pes: mmHg, sv: mL): number {
  return pes / sv;
}
