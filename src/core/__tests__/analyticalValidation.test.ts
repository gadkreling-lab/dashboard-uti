/**
 * Caso de validação analítica (MODEL.md Seção 4.1 / ARCHITECTURE.md Seção 7):
 * Sunagawa, Maughan, Burkhoff, Sagawa. Am J Physiol. 1983;245:H773-H780 —
 * validado experimentalmente pelos próprios autores (r=0,985) em 8
 * ventrículos caninos isolados.
 *
 *   Ea = (Zc + Rp) / [ts + τ·(1 − exp(−td/τ))]      (τ = Rp·Ca)
 *   SV = (V_ED − V0) / (1 + Ea/Ees)
 *
 * Compara o SV previsto por essa fórmula fechada com o SV medido no loop
 * do solver RK4 em regime estável — valida magnitude, não só direção do
 * efeito (mais forte que os testes qualitativos de
 * `physiologicalDirection.test.ts`).
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { tsys } from "../chambers.ts";
import { steadyBeatMetrics } from "./testHelpers.ts";

function predictedStrokeVolume(params: ReturnType<typeof defaultParams>, edv: number): number {
  const rr = 60 / params.heartRate;
  const ts = tsys(params.tsysK, rr);
  const td = rr - ts;
  const tau = params.Rp * params.Ca;
  const ea = (params.Zc + params.Rp) / (ts + tau * (1 - Math.exp(-td / tau)));
  return (edv - params.V0_VE) / (1 + ea / params.Ees_VE);
}

describe("validação analítica — acoplamento V-A (Sunagawa et al. 1983)", () => {
  it("SV medido pelo solver RK4 fica a menos de 10% do SV previsto pela fórmula fechada, nos defaults", () => {
    const params = defaultParams();
    const measured = steadyBeatMetrics();
    const predicted = predictedStrokeVolume(params, measured.edv);

    const errorPct = (100 * Math.abs(measured.sv - predicted)) / measured.sv;
    expect(errorPct).toBeLessThan(10);
  });

  it("mantém a mesma ordem de concordância sob afterload alterado (↑Rp)", () => {
    const overrides = { Rp: defaultParams().Rp * 1.5 };
    const params = { ...defaultParams(), ...overrides };
    const measured = steadyBeatMetrics(overrides);
    const predicted = predictedStrokeVolume(params, measured.edv);

    const errorPct = (100 * Math.abs(measured.sv - predicted)) / measured.sv;
    expect(errorPct).toBeLessThan(12);
  });

  it("mantém a mesma ordem de concordância sob contratilidade alterada (↑Ees)", () => {
    const overrides = { Ees_VE: defaultParams().Ees_VE * 1.3 };
    const params = { ...defaultParams(), ...overrides };
    const measured = steadyBeatMetrics(overrides);
    const predicted = predictedStrokeVolume(params, measured.edv);

    const errorPct = (100 * Math.abs(measured.sv - predicted)) / measured.sv;
    expect(errorPct).toBeLessThan(12);
  });
});
