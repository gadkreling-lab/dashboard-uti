/**
 * Vetor de estado do integrador — Fase 2 (circuito fechado completo).
 * Ver MODEL.md Seção 5.1 e ARCHITECTURE.md Seção 5.1.
 *
 * Estado: [V_VE, V_VD, V_AE, V_AD, V_ao, V_sv, V_pa, V_pv] — volumes das 4
 * câmaras cardíacas, do compartimento arterial sistêmico (nó `Ca`), do
 * compartimento venoso sistêmico (`Csv`, com volume estressado/não-
 * estressado), do compartimento arterial pulmonar (`CaPulm`) e do
 * compartimento venoso pulmonar (`Cpv`). Ordem idêntica à documentada em
 * MODEL.md 5.1. `Float64Array` puro (sem alocação de objeto por passo do
 * integrador).
 */

import type { mL } from "./units.ts";
import { initialVolumes } from "./params.ts";

export const STATE_SIZE = 8;
export const IDX_V_VE = 0;
export const IDX_V_VD = 1;
export const IDX_V_AE = 2;
export const IDX_V_AD = 3;
export const IDX_V_AO = 4;
export const IDX_V_SV = 5;
export const IDX_V_PA = 6;
export const IDX_V_PV = 7;

export type StateVector = Float64Array;

export function createInitialState(): StateVector {
  const s = new Float64Array(STATE_SIZE);
  s[IDX_V_VE] = initialVolumes.V_VE;
  s[IDX_V_VD] = initialVolumes.V_VD;
  s[IDX_V_AE] = initialVolumes.V_AE;
  s[IDX_V_AD] = initialVolumes.V_AD;
  s[IDX_V_AO] = initialVolumes.V_ao;
  s[IDX_V_SV] = initialVolumes.V_sv;
  s[IDX_V_PA] = initialVolumes.V_pa;
  s[IDX_V_PV] = initialVolumes.V_pv;
  return s;
}

export function cloneState(s: StateVector): StateVector {
  return s.slice() as StateVector;
}

export function totalVolume(s: StateVector): mL {
  let total = 0;
  for (let i = 0; i < STATE_SIZE; i++) total += s[i];
  return total as mL;
}
