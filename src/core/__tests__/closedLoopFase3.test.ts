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
import { advanceSimulation, createSimulation } from "../simulation.ts";
import { computeBeatMetrics, recordBeat } from "../metrics.ts";
import { defaultParams } from "../params.ts";

describe("tamponamento pericárdico", () => {
  // Efusão de 300 mL — dentro da faixa do slider (0-500 mL), grande o
  // bastante para produzir um sinal fisiológico claro. A instabilidade
  // acima de ~500 mL documentada nas Fases 2/3 foi corrigida na raiz por
  // `guardFlow` (MODEL.md 6/D10) — ver teste de regressão abaixo; o slider
  // continua limitado a 500 mL por ser já um derrame clinicamente extremo,
  // não por limite numérico.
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

  it("permanece estável bem além do antigo limite documentado (efusão=1000 mL + venousTone=1,0, regressão de guardFlow)", () => {
    const params = { ...defaultParams(), pericardialEffusionMl: 1000, venousTone: 1.0 };
    const sim = createSimulation(params);
    const report = advanceSimulation(sim, 30 * (60 / sim.params.heartRate));
    expect(report.stable).toBe(true);
  }, 20000);
});

describe("pressão intratorácica — PEEP", () => {
  // Nota de metodologia: o teste ainda assenta a simulação SEM PEEP
  // primeiro e só depois aplica `pthMode="peep"` porque é o cenário
  // clinicamente certo (paciente em regime estável recebe PEEP, não "nasce"
  // com PEEP já ligado) — não porque seja mais necessário para estabilidade
  // numérica. Aplicar PEEP a partir de um estado recém-criado costumava
  // derrubar o RK4 (retorno venoso revertendo abruptamente antes do AD
  // acumular volume suficiente para absorver o choque) — corrigido na raiz
  // por `guardFlow` (`circulation.ts`, MODEL.md 6/D10): nenhum fluxo pode
  // mais drenar um compartimento abaixo de zero, então mesmo PEEP=15 a
  // partir de um estado recém-criado agora é estável — ver
  // `"PEEP mesmo em cenários antes fragilizados"` abaixo.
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
  // PEEP=10 mmHg: alto o bastante para um sinal claro.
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

  it("PEEP mesmo em cenários antes fragilizados: PEEP=15 a partir de um estado recém-criado (regressão de guardFlow)", () => {
    // Antes de guardFlow (MODEL.md 6/D10), isto desestabilizava mesmo a
    // partir do regime estável — agora é estável até a partir do estado
    // recém-criado (não assentado), o pior caso.
    const params = { ...defaultParams(), pthMode: "peep" as const, peepLevel: 15 };
    const sim = createSimulation(params);
    const report = advanceSimulation(sim, 20 * (60 / sim.params.heartRate));
    expect(report.stable).toBe(true);
  });
});
