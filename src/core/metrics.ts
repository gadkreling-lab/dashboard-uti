/**
 * Métricas derivadas — Fase 2 (circuito fechado completo, ambos os lados).
 * Ver MODEL.md Seção 6. PVA/MVO2/Ea completos ficam para fases seguintes
 * (painel de métricas completo é escopo da Fase 4 — ARCHITECTURE.md Seção 7),
 * mas `effectiveArterialElastance` já é exposta aqui porque é necessária
 * para o teste de validação analítica (Sunagawa et al. 1983, MODEL.md 4.1).
 */

import type { Simulation } from "./simulation.ts";
import { stepSimulation } from "./simulation.ts";
import { instantaneousQuantities } from "./circulation.ts";
import { IDX_V_VD, IDX_V_VE } from "./state.ts";
import type { mL, mmHg, s } from "./units.ts";

export interface BeatSamples {
  t: Float64Array;
  vVe: Float64Array;
  pVe: Float64Array;
  pVeMeasured: Float64Array;
  pAo: Float64Array;
  vVd: Float64Array;
  pVd: Float64Array;
  pAd: Float64Array;
  pAdMeasured: Float64Array;
  pPa: Float64Array;
  pSv: Float64Array;
  pPv: Float64Array;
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
  const pVeMeasured = new Float64Array(n);
  const pAo = new Float64Array(n);
  const vVd = new Float64Array(n);
  const pVd = new Float64Array(n);
  const pAd = new Float64Array(n);
  const pAdMeasured = new Float64Array(n);
  const pPa = new Float64Array(n);
  const pSv = new Float64Array(n);
  const pPv = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const report = stepSimulation(sim);
    if (!report.stable) {
      throw new Error(
        `Instabilidade detectada durante recordBeat: ${report.reason} — ${report.detail}`,
      );
    }
    const q = instantaneousQuantities(sim.state, sim.t, sim.params);
    t[i] = sim.t;
    vVe[i] = sim.state[IDX_V_VE];
    pVe[i] = q.pVe;
    pVeMeasured[i] = q.pVeMeasured;
    pAo[i] = q.pAo;
    vVd[i] = sim.state[IDX_V_VD];
    pVd[i] = q.pVd;
    pAd[i] = q.pAd;
    pAdMeasured[i] = q.pAdMeasured;
    pPa[i] = q.pPa;
    pSv[i] = q.pSv;
    pPv[i] = q.pPv;
  }

  return { t, vVe, pVe, pVeMeasured, pAo, vVd, pVd, pAd, pAdMeasured, pPa, pSv, pPv };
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
  // Lado direito / circulação pulmonar (Fase 2).
  edvVd: mL;
  esvVd: mL;
  svVd: mL;
  efVd: number;
  coVd: number; // L/min — deve convergir para ≈co em regime estável
  pasP: mmHg; // PAP sistólica
  padP: mmHg; // PAP diastólica
  pamP: mmHg; // PAP média
  pvc: mmHg; // pressão média do compartimento venoso sistêmico
  pcp: mmHg; // pressão média do compartimento venoso pulmonar (proxy de PCP/wedge)
  // Interdependência/pericárdio/Pth (Fase 3, MODEL.md 4.2-4.4).
  edpVeTransmural: mmHg; // pressão do VE no fim da diástole — transmural (o que o solver usa)
  edpVeMeasured: mmHg; // idem, + Pth — o que um cateter zerado à atmosfera leria
  raMeanTransmural: mmHg; // pressão média do AD (aproximação de "PVC") — transmural
  raMeanMeasured: mmHg; // idem, + Pth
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
function argmaxOf(arr: Float64Array): number {
  let m = -Infinity;
  let idx = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] > m) {
      m = arr[i];
      idx = i;
    }
  }
  return idx;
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

  const edvVd = maxOf(samples.vVd);
  const esvVd = minOf(samples.vVd);
  const svVd = edvVd - esvVd;
  const efVd = svVd / edvVd;
  const coVd = (svVd * heartRate) / 1000;

  const pasP = maxOf(samples.pPa);
  const padP = minOf(samples.pPa);
  const pamP = meanOf(samples.pPa);
  const pvc = meanOf(samples.pSv);
  const pcp = meanOf(samples.pPv);

  const edIdx = argmaxOf(samples.vVe);
  const edpVeTransmural = samples.pVe[edIdx];
  const edpVeMeasured = samples.pVeMeasured[edIdx];
  const raMeanTransmural = meanOf(samples.pAd);
  const raMeanMeasured = meanOf(samples.pAdMeasured);

  return {
    edv,
    esv,
    sv,
    ef,
    co,
    pas,
    pad,
    pam,
    dPdtMax,
    dPdtMin,
    edvVd,
    esvVd,
    svVd,
    efVd,
    coVd,
    pasP,
    padP,
    pamP,
    pvc,
    pcp,
    edpVeTransmural,
    edpVeMeasured,
    raMeanTransmural,
    raMeanMeasured,
  };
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
  maxVVd: number;
  minVVd: number;
  maxPPa: number;
  minPPa: number;
  sumPPa: number;
  countPPa: number;
  sumPSv: number;
  countPSv: number;
  sumPPv: number;
  countPPv: number;
  // Interdependência/pericárdio/Pth (Fase 3): "edp" = valor de pVe/pVeMeasured
  // no instante em que vVe atinge seu máximo do ciclo corrente (fim da
  // diástole) — atualizado junto com maxVVe para não precisar reprocessar.
  edpVeTransmural: number;
  edpVeMeasured: number;
  sumPAd: number;
  sumPAdMeasured: number;
  countPAd: number;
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
    maxVVd: -Infinity,
    minVVd: Infinity,
    maxPPa: -Infinity,
    minPPa: Infinity,
    sumPPa: 0,
    countPPa: 0,
    sumPSv: 0,
    countPSv: 0,
    sumPPv: 0,
    countPPv: 0,
    edpVeTransmural: Number.NaN,
    edpVeMeasured: Number.NaN,
    sumPAd: 0,
    sumPAdMeasured: 0,
    countPAd: 0,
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
  vVd: mL,
  pPa: mmHg,
  pSv: mmHg,
  pPv: mmHg,
  pVeMeasured: mmHg,
  pAd: mmHg,
  pAdMeasured: mmHg,
): void {
  const cycleIndex = Math.floor(t / period);
  if (tr.cycleIndex === -1) {
    tr.cycleIndex = cycleIndex;
  } else if (cycleIndex !== tr.cycleIndex) {
    // Fronteira de ciclo cruzada: fecha o batimento anterior.
    const edv = tr.maxVVe;
    const esv = tr.minVVe;
    const sv = edv - esv;
    const edvVd = tr.maxVVd;
    const esvVd = tr.minVVd;
    const svVd = edvVd - esvVd;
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
      edvVd,
      esvVd,
      svVd,
      efVd: svVd / edvVd,
      coVd: (svVd * heartRate) / 1000,
      pasP: tr.maxPPa,
      padP: tr.minPPa,
      pamP: tr.countPPa > 0 ? tr.sumPPa / tr.countPPa : Number.NaN,
      pvc: tr.countPSv > 0 ? tr.sumPSv / tr.countPSv : Number.NaN,
      pcp: tr.countPPv > 0 ? tr.sumPPv / tr.countPPv : Number.NaN,
      edpVeTransmural: tr.edpVeTransmural,
      edpVeMeasured: tr.edpVeMeasured,
      raMeanTransmural: tr.countPAd > 0 ? tr.sumPAd / tr.countPAd : Number.NaN,
      raMeanMeasured: tr.countPAd > 0 ? tr.sumPAdMeasured / tr.countPAd : Number.NaN,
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
    tr.maxVVd = -Infinity;
    tr.minVVd = Infinity;
    tr.maxPPa = -Infinity;
    tr.minPPa = Infinity;
    tr.sumPPa = 0;
    tr.countPPa = 0;
    tr.sumPSv = 0;
    tr.countPSv = 0;
    tr.sumPPv = 0;
    tr.countPPv = 0;
    tr.edpVeTransmural = Number.NaN;
    tr.edpVeMeasured = Number.NaN;
    tr.sumPAd = 0;
    tr.sumPAdMeasured = 0;
    tr.countPAd = 0;
  }

  if (vVe > tr.maxVVe) {
    tr.maxVVe = vVe;
    tr.edpVeTransmural = pVe;
    tr.edpVeMeasured = pVeMeasured;
  }
  if (vVe < tr.minVVe) tr.minVVe = vVe;
  if (pAo > tr.maxPAo) tr.maxPAo = pAo;
  if (pAo < tr.minPAo) tr.minPAo = pAo;
  tr.sumPAo += pAo;
  tr.countPAo += 1;

  if (vVd > tr.maxVVd) tr.maxVVd = vVd;
  if (vVd < tr.minVVd) tr.minVVd = vVd;
  if (pPa > tr.maxPPa) tr.maxPPa = pPa;
  if (pPa < tr.minPPa) tr.minPPa = pPa;
  tr.sumPPa += pPa;
  tr.countPPa += 1;
  tr.sumPSv += pSv;
  tr.countPSv += 1;
  tr.sumPPv += pPv;
  tr.countPPv += 1;
  tr.sumPAd += pAd;
  tr.sumPAdMeasured += pAdMeasured;
  tr.countPAd += 1;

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
