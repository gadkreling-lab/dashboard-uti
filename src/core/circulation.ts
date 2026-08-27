/**
 * Circuito fechado da Fase 1: VE + válvula mitral + válvula aórtica +
 * Windkessel sistêmico de 3 elementos (Zc, Ca, Rp) + reservatório venoso
 * simplificado. Ver MODEL.md Seção 3.1.
 *
 * Topologia (conservação de volume garantida por construção — cada fluxo
 * aparece com sinais opostos em exatamente duas derivadas de estado):
 *
 *   V_ven --[válvula mitral]--> V_VE --[válvula aórtica + Zc]--> V_ao --[Rp]--> V_ven
 */

import { chamberPressure, type ActivationParams } from "./chambers.ts";
import type { SimParams } from "./params.ts";
import {
  IDX_V_AO,
  IDX_V_VE,
  IDX_V_VEN,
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

export function pArterial(vAo: number, p: SimParams): mmHg {
  return vAo / p.Ca;
}

export function pVenousReservoir(vVen: number, p: SimParams): mmHg {
  return vVen / p.CvSimplificado;
}

export interface InstantaneousQuantities {
  t: s;
  pVe: mmHg;
  pAo: mmHg;
  pVen: mmHg;
  qMitral: mL_per_s;
  qAo: mL_per_s;
  qPeripheral: mL_per_s;
}

/** Calcula pressões e fluxos instantâneos do sistema, sem alterar o estado. */
export function instantaneousQuantities(
  state: StateVector,
  t: s,
  p: SimParams,
): InstantaneousQuantities {
  const pVe = pVentricle(state[IDX_V_VE], t, p);
  const pAo = pArterial(state[IDX_V_AO], p);
  const pVen = pVenousReservoir(state[IDX_V_VEN], p);

  const qMitral = valveFlow(pVen, pVe, p.mitralRForward, p.mitralRRegurg);
  const qAo = valveFlow(
    pVe,
    pAo,
    p.aorticRForward + p.Zc,
    p.aorticRRegurg + p.Zc,
  );
  const qPeripheral = (pAo - pVen) / p.Rp;

  return { t, pVe, pAo, pVen, qMitral, qAo, qPeripheral };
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
  const pVe = pVentricle(state[IDX_V_VE], t, p);
  const pAo = pArterial(state[IDX_V_AO], p);
  const pVen = pVenousReservoir(state[IDX_V_VEN], p);

  const qMitral = valveFlow(pVen, pVe, p.mitralRForward, p.mitralRRegurg);
  const qAo = valveFlow(
    pVe,
    pAo,
    p.aorticRForward + p.Zc,
    p.aorticRRegurg + p.Zc,
  );
  const qPeripheral = (pAo - pVen) / p.Rp;

  out[IDX_V_VE] = qMitral - qAo;
  out[IDX_V_AO] = qAo - qPeripheral;
  out[IDX_V_VEN] = qPeripheral - qMitral;
}
