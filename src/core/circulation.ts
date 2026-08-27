/**
 * Circuito fechado da Fase 2: 4 câmaras (VE, VD, AE, AD), 4 válvulas
 * (mitral, aórtica, tricúspide, pulmonar), Windkessel sistêmico de 3
 * elementos (Zc, Ca, Rp), Windkessel pulmonar de 2 elementos (RpPulm,
 * CaPulm — sem Zc próprio documentado, MODEL.md 3.3), e compartimentos
 * venosos sistêmico/pulmonar com volume estressado/não-estressado
 * (MODEL.md 3.2–3.4).
 *
 * Topologia (conservação de volume garantida por construção — cada fluxo
 * aparece com sinais opostos em exatamente duas derivadas de estado):
 *
 *   V_pv --[Rpv]--> AE --[mitral]--> VE --[aórtica+Zc]--> V_ao --[Rp]-->
 *   V_sv --[Rv]--> AD --[tricúspide]--> VD --[pulmonar]--> V_pa --[RpPulm]--> V_pv
 */

import {
  activation,
  chamberPressure,
  type ActivationParams,
} from "./chambers.ts";
import type { SimParams } from "./params.ts";
import {
  IDX_V_AD,
  IDX_V_AE,
  IDX_V_AO,
  IDX_V_PA,
  IDX_V_PV,
  IDX_V_SV,
  IDX_V_VD,
  IDX_V_VE,
  type StateVector,
} from "./state.ts";
import type { mL_per_s, mmHg, s } from "./units.ts";
import { valveFlow } from "./valves.ts";

export function activationParamsFrom(p: SimParams): ActivationParams {
  return {
    shape: p.activationShape,
    heartRate: p.heartRate,
    tsysK: p.tsysK,
    m1: p.doubleHillM1,
    m2: p.doubleHillM2,
  };
}

export function activationParamsAtrialFrom(p: SimParams): ActivationParams {
  return { ...activationParamsFrom(p), phaseAdvance: p.avDelay };
}

/** Reexportado para quem só precisa de e(t) (ex.: UI mostrando a fase do ciclo). */
export { activation };

export function pVentricle(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsFrom(p),
    p.Ees_VE,
    p.V0_VE,
    p.espvrNonlinearAlpha,
    p.P0_VE,
    p.lambda_VE,
    p.V0d_VE,
  );
}

export function pRightVentricle(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsFrom(p),
    p.Ees_VD,
    p.V0_VD,
    p.espvrNonlinearAlpha,
    p.P0_VD,
    p.lambda_VD,
    p.V0d_VD,
  );
}

export function pLeftAtrium(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsAtrialFrom(p),
    p.Ees_AE,
    p.V0_AE,
    0,
    p.P0_AE,
    p.lambda_AE,
    p.V0d_AE,
  );
}

export function pRightAtrium(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsAtrialFrom(p),
    p.Ees_AD,
    p.V0_AD,
    0,
    p.P0_AD,
    p.lambda_AD,
    p.V0d_AD,
  );
}

export function pArterial(vAo: number, p: SimParams): mmHg {
  return (vAo - p.aoUnstressed) / p.Ca;
}

export function pPulmonaryArterial(vPa: number, p: SimParams): mmHg {
  return (vPa - p.paUnstressed) / p.CaPulm;
}

/** Volume não-estressado efetivo de um compartimento venoso, dado o tônus (MODEL.md 3.4). */
export function unstressedEffective(base: number, venousTone: number): number {
  return base * (1 - venousTone);
}

export function pSystemicVenous(vSv: number, p: SimParams): mmHg {
  return (vSv - unstressedEffective(p.svUnstressedBase, p.venousTone)) / p.Csv;
}

export function pPulmonaryVenous(vPv: number, p: SimParams): mmHg {
  return (vPv - unstressedEffective(p.pvUnstressedBase, p.venousTone)) / p.Cpv;
}

export interface InstantaneousQuantities {
  t: s;
  pVe: mmHg;
  pVd: mmHg;
  pAe: mmHg;
  pAd: mmHg;
  pAo: mmHg;
  pSv: mmHg;
  pPa: mmHg;
  pPv: mmHg;
  qMitral: mL_per_s;
  qAo: mL_per_s;
  qSystemic: mL_per_s;
  qVenousReturn: mL_per_s;
  qTricuspid: mL_per_s;
  qPulmonic: mL_per_s;
  qPulmPeripheral: mL_per_s;
  qPulmVenous: mL_per_s;
}

/** Calcula pressões e fluxos instantâneos do sistema, sem alterar o estado. */
export function instantaneousQuantities(
  state: StateVector,
  t: s,
  p: SimParams,
): InstantaneousQuantities {
  const pVe = pVentricle(state[IDX_V_VE], t, p);
  const pVd = pRightVentricle(state[IDX_V_VD], t, p);
  const pAe = pLeftAtrium(state[IDX_V_AE], t, p);
  const pAd = pRightAtrium(state[IDX_V_AD], t, p);
  const pAo = pArterial(state[IDX_V_AO], p);
  const pSv = pSystemicVenous(state[IDX_V_SV], p);
  const pPa = pPulmonaryArterial(state[IDX_V_PA], p);
  const pPv = pPulmonaryVenous(state[IDX_V_PV], p);

  const qMitral = valveFlow(pAe, pVe, p.mitralRForward, p.mitralRRegurg);
  const qAo = valveFlow(
    pVe,
    pAo,
    p.aorticRForward + p.Zc,
    p.aorticRRegurg + p.Zc,
  );
  const qSystemic = (pAo - pSv) / p.Rp;
  const qVenousReturn = (pSv - pAd) / p.Rv;
  const qTricuspid = valveFlow(pAd, pVd, p.tricuspidRForward, p.tricuspidRRegurg);
  const qPulmonic = valveFlow(
    pVd,
    pPa,
    p.pulmonicRForward,
    p.pulmonicRRegurg,
  );
  const qPulmPeripheral = (pPa - pPv) / p.RpPulm;
  const qPulmVenous = (pPv - pAe) / p.Rpv;

  return {
    t,
    pVe,
    pVd,
    pAe,
    pAd,
    pAo,
    pSv,
    pPa,
    pPv,
    qMitral,
    qAo,
    qSystemic,
    qVenousReturn,
    qTricuspid,
    qPulmonic,
    qPulmPeripheral,
    qPulmVenous,
  };
}

/**
 * Derivada do vetor de estado no instante `t`. Escreve em `out` (mesmo
 * tamanho de `state`) para não alocar dentro do laço quente do RK4.
 */
export function derivatives(
  state: StateVector,
  t: s,
  p: SimParams,
  out: StateVector,
): void {
  const q = instantaneousQuantities(state, t, p);

  out[IDX_V_VE] = q.qMitral - q.qAo;
  out[IDX_V_VD] = q.qTricuspid - q.qPulmonic;
  out[IDX_V_AE] = q.qPulmVenous - q.qMitral;
  out[IDX_V_AD] = q.qVenousReturn - q.qTricuspid;
  out[IDX_V_AO] = q.qAo - q.qSystemic;
  out[IDX_V_SV] = q.qSystemic - q.qVenousReturn;
  out[IDX_V_PA] = q.qPulmonic - q.qPulmPeripheral;
  out[IDX_V_PV] = q.qPulmPeripheral - q.qPulmVenous;
}
