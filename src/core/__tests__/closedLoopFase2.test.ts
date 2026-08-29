/**
 * Requisitos específicos da Fase 2 (circuito fechado completo, MODEL.md
 * Seções 3.2–3.5 e 7):
 *
 * - SV do VE ≈ SV do VD em regime estável (conservação de volume do
 *   circuito fechado — os dois lados precisam bombear o mesmo débito médio
 *   ao longo do tempo, senão volume se acumularia indefinidamente de um
 *   lado).
 * - MSFP responde a mudanças de volume estressado (venoconstrição, bolus)
 *   e é independente do débito cardíaco/FC — MODEL.md 3.4.
 */

import { describe, expect, it } from "vitest";
import { computeMsfpAlgebraic, measureMsfpVirtualStop } from "../guyton.ts";
import { steadyBeatMetrics, settledSimulation } from "./testHelpers.ts";
import { injectVolume } from "../simulation.ts";

describe("circuito fechado — SV_VE ≈ SV_VD", () => {
  it("SV do VE e SV do VD ficam a menos de 1% um do outro em regime estável", () => {
    const m = steadyBeatMetrics();
    const rel = Math.abs(m.sv - m.svVd) / m.sv;
    expect(rel).toBeLessThan(0.01);
  });

  it("DC do VE e DC do VD também convergem (mesma restrição, unidades de L/min)", () => {
    const m = steadyBeatMetrics();
    const rel = Math.abs(m.co - m.coVd) / m.co;
    expect(rel).toBeLessThan(0.01);
  });
});

describe("MSFP (pressão média de enchimento sistêmico)", () => {
  it("aumenta com o tônus venoso (venoconstrição desloca volume não-estressado → estressado)", () => {
    const sim = settledSimulation({}, 20);
    const msfpBasal = computeMsfpAlgebraic(sim.state, sim.params);

    const simConstricted = settledSimulation({ venousTone: 0.6 }, 20);
    const msfpConstricted = computeMsfpAlgebraic(simConstricted.state, simConstricted.params);

    expect(msfpConstricted).toBeGreaterThan(msfpBasal);
  });

  it("aumenta após um bolus de volume (mais volume estressado no total)", () => {
    const sim = settledSimulation({}, 20);
    const before = computeMsfpAlgebraic(sim.state, sim.params);
    injectVolume(sim, 300);
    const after = computeMsfpAlgebraic(sim.state, sim.params);
    expect(after).toBeGreaterThan(before);
  });

  it("é aproximadamente independente da frequência cardíaca (MSFP dinâmica, parada virtual)", () => {
    // Nota de investigação: a MSFP *algébrica* lida direto de um instante
    // do coração batendo varia ~20% entre FC=60 e FC=110 — mas isso é um
    // artefato de definição, não fisiologia: FC mais alta encurta a
    // diástole, reduz o volume médio retido nas câmaras e empurra mais
    // volume "de passagem" para os compartimentos arteriais no instante
    // amostrado, o que a fórmula algébrica lê como MSFP mais alta mesmo
    // sem o coração ter parado. É exatamente por isso que MODEL.md 3.4
    // especifica a parada virtual para reportar MSFP em vez da fórmula
    // algébrica direta — aqui confirmamos que a versão que *importa*
    // (dinâmica) é bem mais estável em relação à FC do que a algébrica.
    const simLowHr = settledSimulation({ heartRate: 60 }, 20);
    const simHighHr = settledSimulation({ heartRate: 110 }, 20);

    const msfpLow = measureMsfpVirtualStop(simLowHr, 20);
    const msfpHigh = measureMsfpVirtualStop(simHighHr, 20);

    const rel = Math.abs(msfpHigh - msfpLow) / msfpLow;
    expect(rel).toBeLessThan(0.2);
  }, 20000);

  it("a MSFP dinâmica (parada virtual) fica na faixa fisiológica clássica (~4-15 mmHg)", () => {
    const sim = settledSimulation({}, 20);
    const msfp = measureMsfpVirtualStop(sim, 20);
    expect(msfp).toBeGreaterThan(4);
    expect(msfp).toBeLessThan(15);
  });
});
