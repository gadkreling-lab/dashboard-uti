/** Utilitários compartilhados pelos testes do núcleo de simulação. */

import { defaultParams, initialVolumes, type SimParams } from "../params.ts";
import {
  advanceSimulation,
  createSimulation,
  type Simulation,
} from "../simulation.ts";
import { computeBeatMetrics, recordBeat, type BeatMetrics } from "../metrics.ts";

export function paramsWith(overrides: Partial<SimParams>): SimParams {
  return { ...defaultParams(), ...overrides };
}

/**
 * Cria uma simulação, avança `settleBeats` batimentos (regime transitório
 * inicial) e retorna a simulação já em (ou perto de) regime estável.
 */
export function settledSimulation(
  overrides: Partial<SimParams> = {},
  settleBeats = 30,
  volOverrides?: Partial<typeof initialVolumes>,
): Simulation {
  const params = paramsWith(overrides);
  const state = volOverrides
    ? new Float64Array([
        volOverrides.V_VE ?? initialVolumes.V_VE,
        volOverrides.V_VD ?? initialVolumes.V_VD,
        volOverrides.V_AE ?? initialVolumes.V_AE,
        volOverrides.V_AD ?? initialVolumes.V_AD,
        volOverrides.V_ao ?? initialVolumes.V_ao,
        volOverrides.V_sv ?? initialVolumes.V_sv,
        volOverrides.V_pa ?? initialVolumes.V_pa,
        volOverrides.V_pv ?? initialVolumes.V_pv,
      ])
    : undefined;
  const sim = createSimulation(params, undefined, state);
  const beatDur = 60 / params.heartRate;
  const report = advanceSimulation(sim, settleBeats * beatDur);
  if (!report.stable) {
    throw new Error(
      `Simulação instável durante o assentamento: ${report.reason} — ${report.detail}`,
    );
  }
  return sim;
}

/** Assenta a simulação e mede as métricas de um batimento em regime estável. */
export function steadyBeatMetrics(
  overrides: Partial<SimParams> = {},
  settleBeats = 30,
  volOverrides?: Partial<typeof initialVolumes>,
): BeatMetrics {
  const sim = settledSimulation(overrides, settleBeats, volOverrides);
  const beatDur = 60 / sim.params.heartRate;
  const samples = recordBeat(sim, beatDur);
  return computeBeatMetrics(samples, sim.params.heartRate, sim.params);
}
