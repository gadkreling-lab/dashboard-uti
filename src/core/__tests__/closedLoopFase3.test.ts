/**
 * Requisitos específicos da Fase 3 (interdependência ventricular,
 * pericárdio, pressão intratorácica — MODEL.md Seções 4.2–4.4 e
 * PROMPT.md Seção 7):
 *
 * - Tamponamento → equalização das pressões diastólicas das quatro
 *   câmaras e queda de SV.
 * - Aumento de Pth (PEEP) → queda de SV com pressões medidas de
 *   enchimento aumentadas e pressões transmurais reduzidas.
 */

import { describe, expect, it } from "vitest";
import { steadyBeatMetrics, settledSimulation } from "./testHelpers.ts";
import { instantaneousQuantities } from "../circulation.ts";
import { advanceSimulation } from "../simulation.ts";
import { computeBeatMetrics, recordBeat } from "../metrics.ts";

describe("tamponamento pericárdico", () => {
  // Efusão de 300 mL — dentro da faixa numericamente estável verificada
  // empiricamente com boa margem (ver nota de calibração em params.ts:
  // instável a partir de ~500 mL nos defaults atuais), grande o bastante
  // para produzir um sinal fisiológico claro.
  const baseline = steadyBeatMetrics();
  const tamponade = steadyBeatMetrics({ pericardialEffusionMl: 300 });

  it("↓ SV com tamponamento", () => {
    expect(tamponade.sv).toBeLessThan(baseline.sv);
  });

  it("as 4 pressões diastólicas transmurais convergem (equalização)", () => {
    // Amostra as 4 pressões transmurais no instante final de cada regime
    // convergido (mesmo mecanismo do EDP do VE) e compara o espalhamento
    // (max-min) entre elas.
    function diastolicSpread(overrides: Parameters<typeof settledSimulation>[0]) {
      const sim = settledSimulation(overrides, 30);
      const q = instantaneousQuantities(sim.state, sim.t, sim.params);
      const pressures = [q.pVe, q.pVd, q.pAe, q.pAd];
      return Math.max(...pressures) - Math.min(...pressures);
    }

    const spreadBaseline = diastolicSpread({});
    const spreadTamponade = diastolicSpread({ pericardialEffusionMl: 300 });

    expect(spreadTamponade).toBeLessThan(spreadBaseline);
  }, 20000);
});

describe("pressão intratorácica — PEEP", () => {
  // Nota de metodologia (investigada empiricamente): aplicar PEEP a partir
  // de um estado *recém-criado* (volumes iniciais da Fase 2, não
  // convergidos) produz um transiente inicial grande o bastante para
  // derrubar o RK4 nos primeiros ~0,2s — o retorno venoso reverte
  // abruptamente (`qVenousReturn` bem negativo) antes de o AD acumular
  // volume suficiente para absorver o choque. Isso não acontece a partir de
  // um estado já em regime estável (a mudança de `Pth` ainda é um degrau,
  // mas o AD parte de um volume/pressão que já reflete um batimento
  // completo, não o "chute" inicial) — por isso o teste assenta a
  // simulação SEM PEEP primeiro e só depois aplica `pthMode="peep"`, que é
  // de qualquer forma o cenário clinicamente certo (paciente em regime
  // estável recebe PEEP, não "nasce" com PEEP já ligado).
  function applyPeepToSettled(peepLevel: number) {
    const sim = settledSimulation({}, 30);
    const beatDur = 60 / sim.params.heartRate;
    sim.params.pthMode = "peep";
    sim.params.peepLevel = peepLevel;
    const report = advanceSimulation(sim, 20 * beatDur);
    if (!report.stable) {
      throw new Error(
        `Instável ao aplicar PEEP=${peepLevel}: ${report.reason} — ${report.detail}`,
      );
    }
    return computeBeatMetrics(recordBeat(sim, beatDur), sim.params.heartRate, sim.params);
  }

  const baseline = steadyBeatMetrics();
  // PEEP=10 mmHg: alto o bastante para um sinal claro, dentro da faixa
  // verificada estável a partir de um estado assentado (ver nota acima —
  // PEEP=15 desestabiliza mesmo a partir do regime estável, registrado
  // como fragilidade conhecida em LIMITATIONS.md).
  const withPeep = applyPeepToSettled(10);

  it("↓ SV com PEEP alto", () => {
    expect(withPeep.sv).toBeLessThan(baseline.sv);
  });

  it("pressão de enchimento MEDIDA (AD) aumenta com PEEP", () => {
    expect(withPeep.raMeanMeasured).toBeGreaterThan(baseline.raMeanMeasured);
  });

  it("pressão de enchimento TRANSMURAL (AD) não sobe do mesmo jeito — cai ou sobe bem menos que a medida", () => {
    // O ponto central do teste (MODEL.md 4.4): a divergência entre as duas
    // leituras é o que prova que a separação transmural/medida está
    // implementada corretamente, não só que "alguma pressão subiu".
    const deltaMeasured = withPeep.raMeanMeasured - baseline.raMeanMeasured;
    const deltaTransmural = withPeep.raMeanTransmural - baseline.raMeanTransmural;
    expect(deltaTransmural).toBeLessThan(deltaMeasured);
  });
});
