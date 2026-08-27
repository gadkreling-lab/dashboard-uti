/**
 * `CycleMetricsTracker` precisa produzir, em regime contínuo, o mesmo tipo
 * de métricas que `computeBeatMetrics` produz a partir de um batimento
 * amostrado offline — é o mecanismo que o worker usa em tempo real.
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { createSimulation, stepSimulation } from "../simulation.ts";
import { instantaneousQuantities } from "../circulation.ts";
import {
  createCycleMetricsTracker,
  updateCycleMetricsTracker,
} from "../metrics.ts";
import { IDX_V_VD, IDX_V_VE } from "../state.ts";
import { steadyBeatMetrics } from "./testHelpers.ts";

describe("CycleMetricsTracker", () => {
  it("converge para as mesmas métricas de regime estável que computeBeatMetrics", () => {
    const params = defaultParams();
    const sim = createSimulation(params);
    const period = 60 / params.heartRate;
    const tracker = createCycleMetricsTracker();

    // roda bastante além do regime transitório para o tracker acumular
    // vários batimentos completos em regime estável
    const totalSteps = Math.round((40 * period) / sim.dt);
    for (let i = 0; i < totalSteps; i++) {
      const report = stepSimulation(sim);
      expect(report.stable).toBe(true);
      const q = instantaneousQuantities(sim.state, sim.t, params);
      updateCycleMetricsTracker(
        tracker,
        sim.t,
        period,
        sim.state[IDX_V_VE],
        q.pVe,
        q.pAo,
        params.heartRate,
        sim.state[IDX_V_VD],
        q.pPa,
        q.pSv,
        q.pPv,
      );
    }

    expect(tracker.last).not.toBeNull();
    const offline = steadyBeatMetrics();

    const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
    expect(rel(tracker.last!.sv, offline.sv)).toBeLessThan(0.02);
    expect(rel(tracker.last!.ef, offline.ef)).toBeLessThan(0.02);
    expect(rel(tracker.last!.pas, offline.pas)).toBeLessThan(0.02);
    expect(rel(tracker.last!.pad, offline.pad)).toBeLessThan(0.02);
  });
});
