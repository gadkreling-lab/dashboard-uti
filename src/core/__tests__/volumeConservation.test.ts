/**
 * Requisito MODEL.md Seção 7 / PROMPT.md Seção 7: "Conservação de volume:
 * deriva < 0,1 mL em 200 batimentos."
 *
 * A conservação é garantida por construção em `circulation.ts` — cada
 * fluxo aparece com sinais opostos em exatamente duas derivadas de
 * estado — então este teste valida que o *erro de integração numérica*
 * (não um erro de modelagem) fica dentro do limiar ao longo de uma
 * simulação longa.
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { advanceSimulation, createSimulation } from "../simulation.ts";
import { totalVolume } from "../state.ts";

describe("conservação de volume", () => {
  it("deriva menos de 0,1 mL ao longo de 200 batimentos", () => {
    const params = defaultParams();
    const sim = createSimulation(params);
    const beatDur = 60 / params.heartRate;

    const report = advanceSimulation(sim, 200 * beatDur);

    expect(report.stable).toBe(true);
    const drift = Math.abs(totalVolume(sim.state) - sim.initialTotalVolume);
    expect(drift).toBeLessThan(0.1);
  }, 20_000);
});
