/**
 * Vetor de estado do integrador — Fase 1 (VE isolado + Windkessel local).
 * Ver ARCHITECTURE.md Seção 5.1.
 *
 * Estado: [V_VE, V_ao, V_ven] — volumes do VE, do compartimento arterial
 * sistêmico (nó de complacência `Ca`) e do reservatório venoso simplificado.
 * `Float64Array` puro (sem alocação de objeto por passo do integrador).
 */

import type { mL } from "./units.ts";
import { initialVolumes } from "./params.ts";

export const STATE_SIZE = 3;
export const IDX_V_VE = 0;
export const IDX_V_AO = 1;
export const IDX_V_VEN = 2;

export type StateVector = Float64Array;

export function createInitialState(): StateVector {
  const s = new Float64Array(STATE_SIZE);
  s[IDX_V_VE] = initialVolumes.V_VE;
  s[IDX_V_AO] = initialVolumes.V_ao;
  s[IDX_V_VEN] = initialVolumes.V_ven;
  return s;
}

export function cloneState(s: StateVector): StateVector {
  return s.slice() as StateVector;
}

export function totalVolume(s: StateVector): mL {
  return s[IDX_V_VE] + s[IDX_V_AO] + s[IDX_V_VEN];
}
