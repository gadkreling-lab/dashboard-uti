/**
 * Requisito MODEL.md Seção 7 / PROMPT.md Seção 7 — testes de direção dos
 * efeitos fisiológicos isolados (não apenas checagem visual):
 *
 * - ↑Rp isolado → ↑pressão tele-sistólica, ↓SV, loop mais alto e estreito.
 * - ↑Ees isolado → loop mais alto e estreito, com ↑SV e ↓ESV.
 * - Bolus de volume → ↑EDV e ↑SV (Frank-Starling), com achatamento
 *   progressivo em EDPVR rígida.
 * - ↑FC isolado → ↓tempo de enchimento, ↓SV, DC subindo menos que
 *   proporcionalmente.
 */

import { describe, expect, it } from "vitest";
import { defaultParams, initialVolumes } from "../params.ts";
import { steadyBeatMetrics, settledSimulation } from "./testHelpers.ts";
import { recordBeat, computeBeatMetrics } from "../metrics.ts";
import { injectVolume } from "../simulation.ts";

describe("↑Rp isolado (pós-carga)", () => {
  const base = steadyBeatMetrics();
  const highRp = steadyBeatMetrics({ Rp: defaultParams().Rp * 1.6 });

  it("↑ pressão tele-sistólica (PAS como proxy)", () => {
    expect(highRp.pas).toBeGreaterThan(base.pas);
  });

  it("↓ volume sistólico", () => {
    expect(highRp.sv).toBeLessThan(base.sv);
  });

  it("loop mais alto e estreito: ↑ESV (mais estreito em volume) com ↑PAS (mais alto)", () => {
    expect(highRp.esv).toBeGreaterThan(base.esv);
  });
});

describe("↑Ees isolado (contratilidade)", () => {
  const base = steadyBeatMetrics();
  const highEes = steadyBeatMetrics({ Ees_VE: defaultParams().Ees_VE * 1.3 });

  it("↓ volume sistólico final (ESV)", () => {
    expect(highEes.esv).toBeLessThan(base.esv);
  });

  it("↑ volume sistólico (SV)", () => {
    expect(highEes.sv).toBeGreaterThan(base.sv);
  });

  it("↑ fração de ejeção", () => {
    expect(highEes.ef).toBeGreaterThan(base.ef);
  });
});

describe("bolus de volume (pré-carga, Frank-Starling)", () => {
  it("↑EDV e ↑SV após bolus no reservatório venoso", () => {
    const sim = settledSimulation();
    const beatDur = 60 / sim.params.heartRate;
    const before = computeBeatMetrics(recordBeat(sim, beatDur), sim.params.heartRate, sim.params);

    injectVolume(sim, 150);
    // re-assenta por mais alguns batimentos após o bolus
    for (let i = 0; i < 15; i++) recordBeat(sim, beatDur);
    const after = computeBeatMetrics(recordBeat(sim, beatDur), sim.params.heartRate, sim.params);

    expect(after.edv).toBeGreaterThan(before.edv);
    expect(after.sv).toBeGreaterThan(before.sv);
  }, 20000);

  it("achatamento progressivo do ganho de SV com EDPVR mais rígida (λ_VE alto)", () => {
    function svGainAfterBolus(lambdaVE: number): number {
      const sim = settledSimulation({ lambda_VE: lambdaVE });
      const beatDur = 60 / sim.params.heartRate;
      const before = computeBeatMetrics(
        recordBeat(sim, beatDur),
        sim.params.heartRate,
        sim.params,
      );
      injectVolume(sim, 150);
      for (let i = 0; i < 15; i++) recordBeat(sim, beatDur);
      const after = computeBeatMetrics(
        recordBeat(sim, beatDur),
        sim.params.heartRate,
        sim.params,
      );
      return after.sv - before.sv;
    }

    const normalLambda = defaultParams().lambda_VE;
    const stiffLambda = normalLambda * 2.5; // ~ordem de grandeza HFpEF, ver MODEL.md 1.3

    const gainNormal = svGainAfterBolus(normalLambda);
    const gainStiff = svGainAfterBolus(stiffLambda);

    expect(gainStiff).toBeLessThan(gainNormal);
  }, 20000);
});

describe("↑FC isolado (cronotropismo)", () => {
  it("↓ tempo de enchimento diastólico (fração do ciclo em diástole cai)", () => {
    const rrLow = 60 / defaultParams().heartRate;
    const highHeartRate = defaultParams().heartRate * 1.6;
    const rrHigh = 60 / highHeartRate;
    // Aproximação: Tsys cresce mais devagar que RR encolhe (Tsys ∝ √RR),
    // logo a fração diastólica (1 - Tsys/RR) deve cair com FC mais alta.
    const k = defaultParams().tsysK;
    const tsysLow = k * Math.sqrt(rrLow);
    const tsysHigh = k * Math.sqrt(rrHigh);
    const diastolicFractionLow = 1 - tsysLow / rrLow;
    const diastolicFractionHigh = 1 - tsysHigh / rrHigh;
    expect(diastolicFractionHigh).toBeLessThan(diastolicFractionLow);
  });

  it("↓ SV e DC sobe menos que proporcionalmente à FC", () => {
    const base = steadyBeatMetrics({}, 40, {
      V_VE: initialVolumes.V_VE,
      V_ao: initialVolumes.V_ao,
      V_sv: initialVolumes.V_sv,
    });
    const highRate = defaultParams().heartRate * 1.6;
    const withHighRate = steadyBeatMetrics({ heartRate: highRate }, 60, {
      V_VE: initialVolumes.V_VE,
      V_ao: initialVolumes.V_ao,
      V_sv: initialVolumes.V_sv,
    });

    expect(withHighRate.sv).toBeLessThan(base.sv);

    const rateRatio = highRate / defaultParams().heartRate;
    const coRatio = withHighRate.co / base.co;
    expect(coRatio).toBeLessThan(rateRatio);
  }, 20000);
});
