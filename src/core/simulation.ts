/**
 * Driver de simulação: junta estado + workspace RK4 + parâmetros numa
 * "sessão" que pode ser avançada passo a passo. Usado pelos testes
 * (Node puro) e pelo Web Worker (Fase 1 em diante) — nenhuma dependência de
 * DOM/React aqui (ARCHITECTURE.md Seção 2).
 */

import {
  createRk4Workspace,
  checkStability,
  rk4Step,
  type InstabilityReport,
  type Rk4Workspace,
} from "./integrator.ts";
import { dtIntegration, volumeDriftThreshold, type SimParams } from "./params.ts";
import {
  cloneState,
  createInitialState,
  IDX_V_VEN,
  totalVolume,
  type StateVector,
} from "./state.ts";
import type { mL, s } from "./units.ts";

export interface Simulation {
  state: StateVector;
  t: s;
  params: SimParams;
  ws: Rk4Workspace;
  /**
   * Volume total de referência para a checagem de deriva (não é
   * necessariamente o volume inicial da simulação — `injectVolume` o
   * atualiza, porque um bolus é uma mudança deliberada de volume, não uma
   * deriva numérica a ser detectada como instabilidade).
   */
  initialTotalVolume: mL;
  readonly dt: s;
}

export function createSimulation(
  params: SimParams,
  dt: s = dtIntegration.default,
  initialState?: StateVector,
): Simulation {
  const state = initialState ? cloneState(initialState) : createInitialState();
  return {
    state,
    t: 0,
    params,
    ws: createRk4Workspace(),
    initialTotalVolume: totalVolume(state),
    dt,
  };
}

/** Avança um único passo de integração. Retorna o relatório de estabilidade. */
export function stepSimulation(sim: Simulation): InstabilityReport {
  rk4Step(sim.state, sim.t, sim.dt, sim.params, sim.ws);
  sim.t += sim.dt;
  return checkStability(sim.state, sim.initialTotalVolume, volumeDriftThreshold);
}

/**
 * Avança a simulação por `duration` segundos, parando cedo se detectar
 * instabilidade. Retorna o último relatório de estabilidade (sempre
 * `{stable: true}` se completou a duração inteira sem problemas).
 */
export function advanceSimulation(
  sim: Simulation,
  duration: s,
): InstabilityReport {
  const steps = Math.round(duration / sim.dt);
  for (let i = 0; i < steps; i++) {
    const report = stepSimulation(sim);
    if (!report.stable) return report;
  }
  return { stable: true };
}

/** Injeta volume instantaneamente no reservatório venoso simplificado (bolus de fluido). */
export function injectVolume(sim: Simulation, mlAmount: mL): void {
  sim.state[IDX_V_VEN] += mlAmount;
  sim.initialTotalVolume += mlAmount;
}
