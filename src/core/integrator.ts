/**
 * Integração numérica — RK4 de passo fixo (MODEL.md Seção 5.2) e detecção
 * de instabilidade (MODEL.md Seção 5.3): o solver nunca falha em silêncio.
 *
 * Sem alocação dentro do laço de integração: os buffers de trabalho do RK4
 * são criados uma vez (`createRk4Workspace`) e reutilizados a cada passo.
 */

import { derivatives } from "./circulation.ts";
import type { SimParams } from "./params.ts";
import { STATE_SIZE, totalVolume, type StateVector } from "./state.ts";
import type { mL, s } from "./units.ts";

export interface Rk4Workspace {
  k1: StateVector;
  k2: StateVector;
  k3: StateVector;
  k4: StateVector;
  temp: StateVector;
}

export function createRk4Workspace(): Rk4Workspace {
  return {
    k1: new Float64Array(STATE_SIZE),
    k2: new Float64Array(STATE_SIZE),
    k3: new Float64Array(STATE_SIZE),
    k4: new Float64Array(STATE_SIZE),
    temp: new Float64Array(STATE_SIZE),
  };
}

/**
 * Avança `state` de `t` para `t+dt` por RK4 clássico de 4 estágios,
 * mutando `state` in-place. `t` é o tempo absoluto de simulação (não o
 * tempo dentro do ciclo — `chambers.ts` faz o módulo internamente).
 */
export function rk4Step(
  state: StateVector,
  t: s,
  dt: s,
  params: SimParams,
  ws: Rk4Workspace,
): void {
  const { k1, k2, k3, k4, temp } = ws;
  const halfDt = dt / 2;

  derivatives(state, t, params, k1);

  for (let i = 0; i < STATE_SIZE; i++) temp[i] = state[i] + halfDt * k1[i];
  derivatives(temp, t + halfDt, params, k2);

  for (let i = 0; i < STATE_SIZE; i++) temp[i] = state[i] + halfDt * k2[i];
  derivatives(temp, t + halfDt, params, k3);

  for (let i = 0; i < STATE_SIZE; i++) temp[i] = state[i] + dt * k3[i];
  derivatives(temp, t + dt, params, k4);

  const dtOver6 = dt / 6;
  for (let i = 0; i < STATE_SIZE; i++) {
    state[i] += dtOver6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
}

export type InstabilityReason = "nan" | "negativeVolume" | "volumeDrift";

export interface InstabilityReport {
  stable: boolean;
  reason?: InstabilityReason;
  detail?: string;
}

/**
 * Verifica NaN/Infinity, volume negativo em qualquer compartimento, e
 * deriva de volume total acima do limiar. Chamar a cada passo (ou a cada N
 * passos, throttled) — nunca deixar o solver continuar computando lixo em
 * silêncio (MODEL.md 5.3).
 */
export function checkStability(
  state: StateVector,
  initialTotalVolume: mL,
  driftThreshold: mL,
): InstabilityReport {
  for (let i = 0; i < STATE_SIZE; i++) {
    const v = state[i];
    if (!Number.isFinite(v)) {
      return {
        stable: false,
        reason: "nan",
        detail: `Componente ${i} do estado não é finito (${v}).`,
      };
    }
    if (v < 0) {
      return {
        stable: false,
        reason: "negativeVolume",
        detail: `Componente ${i} do estado ficou negativo (${v.toFixed(3)} mL).`,
      };
    }
  }

  const drift = Math.abs(totalVolume(state) - initialTotalVolume);
  if (drift > driftThreshold) {
    return {
      stable: false,
      reason: "volumeDrift",
      detail: `Deriva de volume total de ${drift.toFixed(4)} mL excede o limiar de ${driftThreshold} mL.`,
    };
  }

  return { stable: true };
}
