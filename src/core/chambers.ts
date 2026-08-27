/**
 * Câmara cardíaca — elastância variável no tempo. Ver MODEL.md Seção 1.
 *
 * P(V, t) = e(t) · Pes(V) + [1 − e(t)] · Ped(V)
 *
 * Premissa fisiológica: a câmara oscila, ciclo a ciclo, entre a relação
 * sistólica final (ESPVR, rigidez máxima) e a relação diastólica final
 * (EDPVR, câmara relaxada) — Suga & Sagawa 1973/1974 (MODEL.md 1.1).
 */

import type { ActivationShape } from "./params.ts";
import type { mL, mmHg, mmHg_per_mL, per_mL, s } from "./units.ts";

/**
 * ESPVR — relação sistólica final.
 * Pes(V) = Ees·(V − V0) [+ alpha·(V − V0)² se a flag não-linear estiver ligada]
 * Ver MODEL.md 1.2, decisão D2. `alpha = 0` (default) → forma linear pura.
 */
export function pes(
  v: mL,
  ees: mmHg_per_mL,
  v0: mL,
  alpha: number,
): mmHg {
  const dv = v - v0;
  return ees * dv + alpha * dv * dv;
}

/**
 * EDPVR — relação diastólica final, exponencial.
 * Ped(V) = P0 · (exp[λ·(V − V0d)] − 1)
 * Ver MODEL.md 1.3 (decisão D6: exponencial, não sigmoidal).
 */
export function ped(
  v: mL,
  p0: mmHg,
  lambda: per_mL,
  v0d: mL,
): mmHg {
  return p0 * (Math.exp(lambda * (v - v0d)) - 1);
}

/** dPes/dV — usada pelo solver de interdependência ventricular (MODEL.md 4.2, Fase 3). */
export function pesDerivative(
  v: mL,
  ees: mmHg_per_mL,
  v0: mL,
  alpha: number,
): number {
  return ees + 2 * alpha * (v - v0);
}

/** dPed/dV — usada pelo solver de interdependência ventricular (MODEL.md 4.2, Fase 3). */
export function pedDerivative(v: mL, p0: mmHg, lambda: per_mL, v0d: mL): number {
  return p0 * lambda * Math.exp(lambda * (v - v0d));
}

/**
 * Duração sistólica Tsys = k·√(RR) (decisão D3, MODEL.md 1.4).
 * `rr` é o intervalo RR em segundos (60/FC).
 */
export function tsys(k: number, rr: s): s {
  return k * Math.sqrt(rr);
}

/**
 * Função de ativação double-Hill (Stergiopulos), normalizada para pico 1.
 * e(t) ∝ [(t/τ1)^m1 / (1+(t/τ1)^m1)] · [1 / (1+(t/τ2)^m2)]
 *
 * `t` é o tempo absoluto de simulação (não precisa estar em [0,T) — a
 * função faz `t mod T` internamente, o que mantém o RK4 simples: cada
 * estágio do integrador pode avaliar e(t) em qualquer t absoluto).
 */
export function activationDoubleHill(
  t: s,
  period: s,
  tau1: s,
  tau2: s,
  m1: number,
  m2: number,
): number {
  const tc = t - period * Math.floor(t / period); // t mod period, sempre ≥ 0
  const r1 = Math.pow(tc / tau1, m1);
  const g1 = r1 / (1 + r1);
  const r2 = Math.pow(tc / tau2, m2);
  const g2 = 1 / (1 + r2);
  const raw = g1 * g2;
  return raw / doubleHillPeak(tau1, tau2, m1, m2);
}

/**
 * Pico da forma double-Hill não-normalizada, calculado uma vez por conjunto
 * de parâmetros (busca em grade fina — a forma não tem máximo em fórmula
 * fechada simples). Memoizado por chave textual dos parâmetros para não
 * recalcular a cada passo do integrador (seria uma alocação/busca cara
 * dentro do laço quente).
 */
const peakCache = new Map<string, number>();
function doubleHillPeak(
  tau1: s,
  tau2: s,
  m1: number,
  m2: number,
): number {
  const key = `${tau1}|${tau2}|${m1}|${m2}`;
  const cached = peakCache.get(key);
  if (cached !== undefined) return cached;

  const tMax = Math.max(tau1, tau2) * 3;
  const steps = 2000;
  let peak = 0;
  for (let i = 1; i <= steps; i++) {
    const tc = (i / steps) * tMax;
    const r1 = Math.pow(tc / tau1, m1);
    const g1 = r1 / (1 + r1);
    const r2 = Math.pow(tc / tau2, m2);
    const g2 = 1 / (1 + r2);
    const val = g1 * g2;
    if (val > peak) peak = val;
  }
  peakCache.set(key, peak);
  return peak;
}

/**
 * Função de ativação em seno elevado (modo de depuração, MODEL.md 1.4b).
 * Simétrica, sobe e desce em `tsysValue` segundos.
 */
export function activationSine(t: s, period: s, tsysValue: s): number {
  const tc = t - period * Math.floor(t / period);
  if (tc >= tsysValue) return 0;
  return 0.5 * (1 - Math.cos((2 * Math.PI * tc) / tsysValue));
}

export interface ActivationParams {
  shape: ActivationShape;
  heartRate: number; // bpm
  tsysK: number; // s^0.5
  m1: number;
  m2: number;
  /**
   * Adiantamento de fase, em segundos, aplicado ao mesmo gerador e(t)
   * (MODEL.md 1.5) — usado para os átrios, cuja contração antecede a
   * ventricular em `avDelay` segundos. 0 para as câmaras ventriculares.
   */
  phaseAdvance?: s;
}

/** Calcula e(t) ∈ [0,1] no instante `t` (tempo absoluto de simulação, s). */
export function activation(t: s, p: ActivationParams): number {
  const rr = 60 / p.heartRate;
  const tsysValue = tsys(p.tsysK, rr);
  const tShifted = t + (p.phaseAdvance ?? 0);
  if (p.shape === "sine") {
    return activationSine(tShifted, rr, tsysValue);
  }
  // Double-Hill: τ1 = 0,6·Tsys, τ2 = 1,0·Tsys (decisão D3, MODEL.md 1.4).
  const tau1 = 0.6 * tsysValue;
  const tau2 = 1.0 * tsysValue;
  return activationDoubleHill(tShifted, rr, tau1, tau2, p.m1, p.m2);
}

/** Pressão instantânea da câmara: P(V,t) = e(t)·Pes(V) + [1-e(t)]·Ped(V). */
export function chamberPressure(
  v: mL,
  t: s,
  activationParams: ActivationParams,
  ees: mmHg_per_mL,
  v0: mL,
  espvrAlpha: number,
  p0: mmHg,
  lambda: per_mL,
  v0d: mL,
): mmHg {
  const e = activation(t, activationParams);
  const pSys = pes(v, ees, v0, espvrAlpha);
  const pDia = ped(v, p0, lambda, v0d);
  return e * pSys + (1 - e) * pDia;
}

/**
 * dP/dV da câmara no instante `t` — usada pelo Newton-Raphson do solver de
 * interdependência ventricular (MODEL.md 4.2, Fase 3): a função de pressão
 * da câmara é estritamente crescente em `V` (ambas `Pes`/`Ped` crescentes),
 * o que garante unicidade da raiz do balanço septal.
 */
export function chamberPressureDerivative(
  v: mL,
  t: s,
  activationParams: ActivationParams,
  ees: mmHg_per_mL,
  v0: mL,
  espvrAlpha: number,
  p0: mmHg,
  lambda: per_mL,
  v0d: mL,
): number {
  const e = activation(t, activationParams);
  const dPSys = pesDerivative(v, ees, v0, espvrAlpha);
  const dPDia = pedDerivative(v, p0, lambda, v0d);
  return e * dPSys + (1 - e) * dPDia;
}
