/**
 * Métricas derivadas — Fase 2 (circuito fechado, ambos os lados) + Fase 4
 * (PVA/MVO2/eficiência/Ea/Ea-Ees/τ, MODEL.md Seção 6).
 *
 * SW (trabalho sistólico) é a área do polígono da alça P-V do VE, via
 * fórmula do shoelace — válida sobre qualquer curva fechada, com qualquer
 * ponto de partida ao longo do ciclo (a soma do shoelace já "fecha" o
 * polígono ligando a última amostra à primeira). Isso é o que torna seguro
 * usar tanto `recordBeat` com `beatDuration` = 1 período exato (a amostra
 * final coincide com a inicial em regime periódico estável, sem precisar
 * alinhar à fronteira de ciclo) quanto o acumulador streaming O(1) do
 * `CycleMetricsTracker` usado pelo worker em tempo real (que fecha o
 * polígono explicitamente contra a primeira amostra do ciclo corrente).
 *
 * PE (energia potencial no fim da sístole) é a integral analítica fechada
 * de Pes(V)−Ped(V) entre V0 (intercepto da ESPVR) e ESV, usando as mesmas
 * Pes/Ped de `chambers.ts` — ver `potentialEnergy` abaixo.
 */

import type { Simulation } from "./simulation.ts";
import { stepSimulation } from "./simulation.ts";
import { instantaneousQuantities } from "./circulation.ts";
import { IDX_V_VD, IDX_V_VE } from "./state.ts";
import type { mL, mmHg, mmHg_per_mL, per_mL, s } from "./units.ts";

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
  // PVA/MVO2/Ea/τ (Fase 4, MODEL.md Seção 6) — todas do VE.
  sw: number; // mmHg·mL — trabalho sistólico (área da alça P-V, shoelace)
  pe: number; // mmHg·mL — energia potencial armazenada no fim da sístole
  pva: number; // mmHg·mL — SW + PE
  mvo2: number; // mL O2/batimento — regressão a·PVA+b (constantes caninas, ver params.ts)
  efficiency: number; // SW/PVA, adimensional
  ea: number; // mmHg/mL — elastância arterial efetiva, Pes verdadeiro/SV
  eaOverEes: number; // razão de acoplamento ventrículo-arterial
  tau: s; // constante de relaxamento isovolumétrico (Weiss, assíntota-zero simplificada)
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
function argminOf(arr: Float64Array): number {
  let m = Infinity;
  let idx = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] < m) {
      m = arr[i];
      idx = i;
    }
  }
  return idx;
}

/**
 * Índice do fim VERDADEIRO da sístole (fechamento da valva de saída —
 * aórtica para o VE, pulmonar para o VD) — não o mínimo global de volume
 * do ciclo. Achado investigando um bug relatado pelo usuário (reta de Ea
 * "sumida" e EF implausível sob "Insuficiência mitral aguda"): sob lesão
 * regurgitante severa (`mitralRRegurg`/`aorticRRegurg` baixos), o volume
 * continua caindo bem depois do fechamento da valva de saída, enquanto o
 * refluxo continua drenando a câmara — o mínimo global de volume do ciclo
 * então marca um ponto tardio, de baixíssima pressão, não o verdadeiro
 * "fim da sístole" (ponto de elastância máxima, canto superior-esquerdo
 * do loop). `valveLesions.test.ts` já documentava essa ressalva desde a
 * Fase 4 (`findAorticValveWindow`, usado só ali) — nunca tinha sido
 * propagada para o código de produção que o usuário realmente vê
 * (`computeBeatMetrics`, `updateCycleMetricsTracker`, a reta de Ea em
 * `canvasPvLoop.ts`). Mesmo algoritmo generalizado para as duas câmaras:
 * a partir do fim da diástole (volume máximo), acha a primeira amostra
 * em que a câmara "abre" (`pChamber ≥ pDownstream`), depois a primeira
 * em que "fecha" de novo (`pChamber < pDownstream`) — esse é o fim
 * verdadeiro da sístole. Cai de volta no mínimo global se a valva nunca
 * "abrir" segundo esse critério (não deveria acontecer em regime normal,
 * mas defensivo contra um ciclo degenerado).
 *
 * Para valvas competentes (a maioria dos presets), o mínimo global já
 * coincide com esse ponto — a diferença só aparece sob refluxo severo, o
 * que mantém essa correção inerte para os presets já validados.
 */
export function findTrueEndSystoleIdx(
  volume: Float64Array,
  pChamber: Float64Array,
  pDownstream: Float64Array,
): number {
  const n = volume.length;
  const edIdx = argmaxOf(volume);
  let openIdx = -1;
  for (let k = 1; k < n; k++) {
    const idx = (edIdx + k) % n;
    if (pChamber[idx] >= pDownstream[idx]) {
      openIdx = idx;
      break;
    }
  }
  if (openIdx === -1) return argminOf(volume);
  let closeIdx = -1;
  for (let k = 1; k < n; k++) {
    const idx = (openIdx + k) % n;
    if (pChamber[idx] < pDownstream[idx]) {
      closeIdx = idx;
      break;
    }
  }
  if (closeIdx === -1) return argminOf(volume);
  return closeIdx;
}

/**
 * Área do polígono da alça P-V pela fórmula do shoelace (mmHg·mL) — ver
 * nota no topo do arquivo. Exportada (além de usada internamente por
 * `computeBeatMetrics`) para validação direta contra casos sintéticos
 * simples em teste — ver `pvaValidation.test.ts`.
 */
export function shoelaceArea(v: Float64Array, p: Float64Array): number {
  let area = 0;
  const n = v.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += v[i] * p[j] - v[j] * p[i];
  }
  return Math.abs(area) / 2;
}

/** Subconjunto de SimParams necessário para PE/PVA/MVO2 (câmara VE apenas — MODEL.md 6). */
export interface PvaParams {
  Ees_VE: mmHg_per_mL;
  V0_VE: mL;
  espvrNonlinearAlpha: number;
  P0_VE: mmHg;
  lambda_VE: per_mL;
  V0d_VE: mL;
  mvo2A: number;
  mvo2B: number;
}

/**
 * Energia potencial (PE) armazenada no fim da sístole — área entre a ESPVR
 * e a EDPVR do VE, de V0 (intercepto da ESPVR) até ESV, integrada
 * analiticamente das mesmas Pes/Ped de `chambers.ts` (MODEL.md 6):
 *
 *   ∫[V0,ESV] Pes(V) dV = Ees/2·(ESV−V0)² + alpha/3·(ESV−V0)³
 *   ∫[V0,ESV] Ped(V) dV = P0/λ·[exp(λ(ESV−V0d)) − exp(λ(V0−V0d))] − P0·(ESV−V0)
 *   PE = ∫Pes − ∫Ped
 *
 * Clampada em 0 se ESV < V0: fisiologicamente a câmara não deveria esvaziar
 * abaixo do intercepto da ESPVR em regime estável, mas sob pré-carga muito
 * baixa/transitórios isso pode ocorrer numericamente — PE negativo não tem
 * sentido físico (seria "energia potencial armazenada negativa").
 */
export function potentialEnergy(esv: mL, p: PvaParams): number {
  const v0 = p.V0_VE;
  const upper = Math.max(esv, v0);
  const dv = upper - v0;
  const intPes = (p.Ees_VE / 2) * dv * dv + (p.espvrNonlinearAlpha / 3) * dv * dv * dv;
  const intPed =
    (p.P0_VE / p.lambda_VE) *
      (Math.exp(p.lambda_VE * (upper - p.V0d_VE)) - Math.exp(p.lambda_VE * (v0 - p.V0d_VE))) -
    p.P0_VE * (upper - v0);
  return Math.max(0, intPes - intPed);
}

/** Converte os acumuladores de uma regressão linear ln(P) vs t em τ = −1/inclinação (ou NaN se mal-condicionada). */
function weissRegressionToTau(
  sumT: number,
  sumLnP: number,
  sumTT: number,
  sumTLnP: number,
  count: number,
): number {
  if (count < 2) return Number.NaN;
  const meanT = sumT / count;
  const meanLnP = sumLnP / count;
  const den = sumTT - count * meanT * meanT;
  if (den === 0) return Number.NaN;
  const slope = (sumTLnP - count * meanT * meanLnP) / den;
  if (slope >= 0) return Number.NaN; // não decrescente — τ indefinido
  return -1 / slope;
}

/** Tolerância de volume (mL) para detectar "o volume voltou a subir" — fim da janela de relaxamento. */
const WEISS_VOL_EPS_ML = 0.5;

/**
 * Constante de tempo de relaxamento isovolumétrico (τ, método de Weiss),
 * simplificação log-linear assumindo assíntota de pressão zero — o método
 * clássico ajusta um terceiro parâmetro de assíntota não-nula (MODEL.md 6
 * documenta essa simplificação). Janela: do índice de volume mínimo do VE
 * (fim da sístole) até a primeira amostra em que o volume volta a subir mais
 * que `WEISS_VOL_EPS_ML` acima do mínimo (abertura da valva mitral) —
 * regressão linear de ln(P_VE) vs t nessa janela.
 *
 * Versão offline (usa o traçado completo de `recordBeat`/`BeatSamples`) —
 * mais fiel que a versão streaming do `CycleMetricsTracker` (que, por não
 * poder "olhar para trás", usa o pico de pressão sistólica como início da
 * janela em vez do volume mínimo, incluindo parte da ejeção tardia; ver
 * `updateCycleMetricsTracker` abaixo).
 */
export function tauWeiss(samples: BeatSamples): number {
  const n = samples.t.length;
  if (n < 3) return Number.NaN;
  const esvIdx = findTrueEndSystoleIdx(samples.vVe, samples.pVe, samples.pAo);
  const esv = samples.vVe[esvIdx];

  let endOffset = -1;
  for (let k = 1; k < n; k++) {
    const idx = (esvIdx + k) % n;
    if (samples.vVe[idx] > esv + WEISS_VOL_EPS_ML) {
      endOffset = k;
      break;
    }
  }
  if (endOffset < 2) return Number.NaN;

  let sumT = 0;
  let sumLnP = 0;
  let sumTT = 0;
  let sumTLnP = 0;
  let count = 0;
  for (let k = 0; k < endOffset; k++) {
    const idx = (esvIdx + k) % n;
    const p = samples.pVe[idx];
    if (p <= 0) continue; // ln indefinido — pula amostras não-positivas
    const t = samples.t[idx];
    const lnP = Math.log(p);
    sumT += t;
    sumLnP += lnP;
    sumTT += t * t;
    sumTLnP += t * lnP;
    count++;
  }
  return weissRegressionToTau(sumT, sumLnP, sumTT, sumTLnP, count);
}

export function computeBeatMetrics(
  samples: BeatSamples,
  heartRate: number,
  pvaParams: PvaParams,
): BeatMetrics {
  const edv = maxOf(samples.vVe);
  const esIdx = findTrueEndSystoleIdx(samples.vVe, samples.pVe, samples.pAo);
  const esv = samples.vVe[esIdx];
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
  const esvVd = samples.vVd[findTrueEndSystoleIdx(samples.vVd, samples.pVd, samples.pPa)];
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

  // PVA/MVO2/Ea/τ (Fase 4, MODEL.md 6) — ver notas em `potentialEnergy`/`tauWeiss`.
  const sw = shoelaceArea(samples.vVe, samples.pVe);
  const pe = potentialEnergy(esv, pvaParams);
  const pva = sw + pe;
  const mvo2 = pvaParams.mvo2A * pva + pvaParams.mvo2B;
  const efficiency = pva > 0 ? sw / pva : Number.NaN;
  const pesTrue = samples.pVe[esIdx]; // mesmo índice de fim de sístole já usado para `esv` acima
  const ea = effectiveArterialElastance(pesTrue, sv);
  const eaOverEes = pvaParams.Ees_VE > 0 ? ea / pvaParams.Ees_VE : Number.NaN;
  const tau = tauWeiss(samples);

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
    sw,
    pe,
    pva,
    mvo2,
    efficiency,
    ea,
    eaOverEes,
    tau,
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
  // PVA/MVO2/Ea/τ (Fase 4) — acumuladores O(1) streaming.
  // Shoelace: soma incremental sobre pares de amostras consecutivas do
  // ciclo corrente + fechamento contra a primeira amostra do ciclo na hora
  // de fechar o batimento (ver nota no topo do arquivo).
  hasCycleFirst: boolean;
  firstVVeCycle: number;
  firstPVeCycle: number;
  prevVVeCycle: number;
  prevPVeCycle: number;
  shoelaceSum: number;
  // Fim VERDADEIRO da sístole (fechamento da valva de saída — aórtica
  // para o VE, pulmonar para o VD), não o mínimo global de volume do
  // ciclo (`minVVe`/`minVVd`, mantidos como fallback abaixo) — mesma
  // correção de `findTrueEndSystoleIdx` (ver a nota lá), versão O(1) por
  // amostra: `esOpenVe`/`esCloseVe` rearmam a cada novo máximo de volume
  // (fim da diástole) e travam ao detectar a valva "abrindo" e depois
  // "fechando" de novo. `esPVe` = Pes verdadeiro nesse instante (Ea usa
  // isso, não uma PAS-proxy).
  esOpenVe: boolean;
  esCloseVe: boolean;
  trueEsv: number;
  esPVe: number;
  esOpenVd: boolean;
  esCloseVd: boolean;
  trueEsvVd: number;
  // Janela de regressão do τ de Weiss (simplificação streaming: começa no
  // pico de pVe do ciclo — detectável em tempo real — em vez do volume
  // mínimo, o que inclui parte da ejeção tardia além do relaxamento
  // isovolumétrico estrito; ver nota em `tauWeiss`/MODEL.md 6).
  maxPVeCycle: number;
  relaxActive: boolean;
  relaxSumT: number;
  relaxSumLnP: number;
  relaxSumTT: number;
  relaxSumTLnP: number;
  relaxCount: number;
  tau: number;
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
    hasCycleFirst: false,
    firstVVeCycle: Number.NaN,
    firstPVeCycle: Number.NaN,
    prevVVeCycle: Number.NaN,
    prevPVeCycle: Number.NaN,
    shoelaceSum: 0,
    esOpenVe: false,
    esCloseVe: false,
    trueEsv: Number.NaN,
    esPVe: Number.NaN,
    esOpenVd: false,
    esCloseVd: false,
    trueEsvVd: Number.NaN,
    maxPVeCycle: -Infinity,
    relaxActive: false,
    relaxSumT: 0,
    relaxSumLnP: 0,
    relaxSumTT: 0,
    relaxSumTLnP: 0,
    relaxCount: 0,
    tau: Number.NaN,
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
  pVd: mmHg,
  pPa: mmHg,
  pSv: mmHg,
  pPv: mmHg,
  pVeMeasured: mmHg,
  pAd: mmHg,
  pAdMeasured: mmHg,
  pvaParams: PvaParams,
): void {
  const cycleIndex = Math.floor(t / period);
  if (tr.cycleIndex === -1) {
    tr.cycleIndex = cycleIndex;
  } else if (cycleIndex !== tr.cycleIndex) {
    // Fronteira de ciclo cruzada: fecha o batimento anterior. `esv`/`esvVd`
    // preferem o fim VERDADEIRO da sístole (fechamento da valva de saída,
    // `esCloseVe`/`esCloseVd`) sobre o mínimo global de volume do ciclo
    // (`minVVe`/`minVVd`) — ver a nota completa em `findTrueEndSystoleIdx`.
    // O mínimo global só entra como fallback se a valva nunca "fechar"
    // segundo esse critério dentro do ciclo (não deveria acontecer em
    // regime normal).
    const edv = tr.maxVVe;
    const esv = tr.esCloseVe ? tr.trueEsv : tr.minVVe;
    const sv = edv - esv;
    const edvVd = tr.maxVVd;
    const esvVd = tr.esCloseVd ? tr.trueEsvVd : tr.minVVd;
    const svVd = edvVd - esvVd;

    // Fecha o polígono do shoelace ligando a última amostra do ciclo à
    // primeira (ver nota no topo do arquivo) e deriva PVA/MVO2/eficiência/Ea.
    const closingSum = tr.hasCycleFirst
      ? tr.shoelaceSum + tr.prevVVeCycle * tr.firstPVeCycle - tr.firstVVeCycle * tr.prevPVeCycle
      : Number.NaN;
    const sw = Math.abs(closingSum) / 2;
    const pe = potentialEnergy(esv, pvaParams);
    const pva = sw + pe;
    const mvo2 = pvaParams.mvo2A * pva + pvaParams.mvo2B;
    const efficiency = pva > 0 ? sw / pva : Number.NaN;
    const ea = effectiveArterialElastance(tr.esPVe, sv);
    const eaOverEes = pvaParams.Ees_VE > 0 ? ea / pvaParams.Ees_VE : Number.NaN;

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
      sw,
      pe,
      pva,
      mvo2,
      efficiency,
      ea,
      eaOverEes,
      tau: tr.tau,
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
    tr.hasCycleFirst = false;
    tr.shoelaceSum = 0;
    tr.esOpenVe = false;
    tr.esCloseVe = false;
    tr.trueEsv = Number.NaN;
    tr.esPVe = Number.NaN;
    tr.esOpenVd = false;
    tr.esCloseVd = false;
    tr.trueEsvVd = Number.NaN;
    tr.maxPVeCycle = -Infinity;
    tr.relaxActive = false;
    tr.relaxSumT = 0;
    tr.relaxSumLnP = 0;
    tr.relaxSumTT = 0;
    tr.relaxSumTLnP = 0;
    tr.relaxCount = 0;
    tr.tau = Number.NaN;
  }

  if (vVe > tr.maxVVe) {
    tr.maxVVe = vVe;
    tr.edpVeTransmural = pVe;
    tr.edpVeMeasured = pVeMeasured;
    // Novo máximo de volume = ainda no fim da diástole (ou antes) — rearma
    // a detecção de abertura/fechamento da valva aórtica para o ciclo
    // corrente (ver nota em `findTrueEndSystoleIdx`).
    tr.esOpenVe = false;
    tr.esCloseVe = false;
  }
  if (!tr.esCloseVe) {
    if (!tr.esOpenVe) {
      if (pVe >= pAo) tr.esOpenVe = true;
    } else if (pVe < pAo) {
      tr.esCloseVe = true;
      tr.trueEsv = vVe;
      tr.esPVe = pVe;
    }
  }
  if (vVe < tr.minVVe) tr.minVVe = vVe;
  if (pAo > tr.maxPAo) tr.maxPAo = pAo;
  if (pAo < tr.minPAo) tr.minPAo = pAo;
  tr.sumPAo += pAo;
  tr.countPAo += 1;

  if (vVd > tr.maxVVd) {
    tr.maxVVd = vVd;
    tr.esOpenVd = false;
    tr.esCloseVd = false;
  }
  if (!tr.esCloseVd) {
    if (!tr.esOpenVd) {
      if (pVd >= pPa) tr.esOpenVd = true;
    } else if (pVd < pPa) {
      tr.esCloseVd = true;
      tr.trueEsvVd = vVd;
    }
  }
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

  // Shoelace incremental (SW) — ver nota no topo do arquivo.
  if (!tr.hasCycleFirst) {
    tr.firstVVeCycle = vVe;
    tr.firstPVeCycle = pVe;
    tr.prevVVeCycle = vVe;
    tr.prevPVeCycle = pVe;
    tr.shoelaceSum = 0;
    tr.hasCycleFirst = true;
  } else {
    tr.shoelaceSum += tr.prevVVeCycle * pVe - vVe * tr.prevPVeCycle;
    tr.prevVVeCycle = vVe;
    tr.prevPVeCycle = pVe;
  }

  // Janela de regressão do τ de Weiss streaming (ver nota em `tauWeiss`).
  if (pVe > tr.maxPVeCycle) {
    tr.maxPVeCycle = pVe;
    tr.relaxSumT = 0;
    tr.relaxSumLnP = 0;
    tr.relaxSumTT = 0;
    tr.relaxSumTLnP = 0;
    tr.relaxCount = 0;
    tr.relaxActive = true;
  }
  if (tr.relaxActive) {
    if (vVe > tr.minVVe + WEISS_VOL_EPS_ML) {
      tr.relaxActive = false;
      tr.tau = weissRegressionToTau(
        tr.relaxSumT,
        tr.relaxSumLnP,
        tr.relaxSumTT,
        tr.relaxSumTLnP,
        tr.relaxCount,
      );
    } else if (pVe > 0) {
      const lnP = Math.log(pVe);
      tr.relaxSumT += t;
      tr.relaxSumLnP += lnP;
      tr.relaxSumTT += t * t;
      tr.relaxSumTLnP += t * lnP;
      tr.relaxCount++;
    }
  }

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
 * 4.1). Dois usos no código: (1) o teste de validação analítica (Sunagawa
 * et al. 1983) chama esta função diretamente com PAS (pico de `P_ao`) como
 * aproximação de `Pes`, consistente com a simplificação `ESP ≈ 0,9×PAS`
 * documentada em Chantler 2008 e Kelly 1992; (2) `computeBeatMetrics`/
 * `updateCycleMetricsTracker` (Fase 4) chamam com o `Pes` *verdadeiro* — a
 * pressão do VE no instante de volume mínimo do ciclo — mais fiel que a
 * PAS-proxy para o painel de métricas em tempo real.
 */
export function effectiveArterialElastance(pes: mmHg, sv: mL): number {
  return pes / sv;
}
