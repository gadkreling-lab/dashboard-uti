/**
 * Todo preset clínico (Fase 4, `core/presets.ts`) deve produzir uma
 * simulação estável quando assentado a partir do estado inicial padrão —
 * é a garantia mínima de que um preset é seguro para o usuário selecionar
 * na UI sem cair imediatamente no banner de instabilidade. Presets de duas
 * etapas (`settleThenParams`/`settleThenBolusMl`, ver nota no tipo
 * `Preset`) têm a segunda etapa exercida em rampa — replicando a mesma
 * sequência que `useSimWorker.ts#loadPreset` executa ao vivo (assenta,
 * então aplica a mudança/bolus em incrementos pequenos com passos de
 * simulação entre eles, não como um salto único).
 */

import { describe, expect, it } from "vitest";
import { presets, presetParams, type Preset } from "../presets.ts";
import { createSimulation, advanceSimulation, injectVolume, type Simulation } from "../simulation.ts";
import type { SimParams } from "../params.ts";

const RAMP_STEPS = 10;

/** Espelha `rampNumericParams` de `useSimWorker.ts` — ver nota lá sobre por que a rampa existe. */
function rampNumericParams(
  from: SimParams,
  to: Partial<SimParams>,
  frac: number,
  isFinalStep: boolean,
): Partial<SimParams> {
  const out: Partial<SimParams> = {};
  for (const key of Object.keys(to) as (keyof SimParams)[]) {
    const toValue = to[key];
    const fromValue = from[key];
    if (typeof toValue === "number" && typeof fromValue === "number") {
      (out as Record<string, number>)[key] = fromValue + (toValue - fromValue) * frac;
    } else if (isFinalStep) {
      (out as Record<string, unknown>)[key] = toValue;
    }
  }
  return out;
}

function applySecondStageRamped(sim: Simulation, preset: Preset): void {
  const fromParams = { ...sim.params };
  const bolusPerStep = preset.settleThenBolusMl ? preset.settleThenBolusMl / RAMP_STEPS : 0;

  for (let step = 1; step <= RAMP_STEPS; step++) {
    const frac = step / RAMP_STEPS;
    if (preset.settleThenParams) {
      Object.assign(
        sim.params,
        rampNumericParams(fromParams, preset.settleThenParams, frac, step === RAMP_STEPS),
      );
    }
    if (bolusPerStep) injectVolume(sim, bolusPerStep);
    // pequeno intervalo de simulação entre incrementos — não é um salto instantâneo único.
    const rep = advanceSimulation(sim, 2 * (60 / sim.params.heartRate));
    if (!rep.stable) return; // deixa a asserção final capturar a falha com a mensagem completa
  }
}

describe("presets clínicos — estabilidade", () => {
  for (const preset of presets) {
    it(`"${preset.label}" assenta de forma estável a partir do estado inicial padrão`, () => {
      const params = presetParams(preset);
      const sim = createSimulation(params);
      if (preset.bolusMl) injectVolume(sim, preset.bolusMl);

      const beatDur = 60 / params.heartRate;
      const report = advanceSimulation(sim, 30 * beatDur);
      expect(report.stable).toBe(true);

      if (preset.settleThenParams || preset.settleThenBolusMl) {
        applySecondStageRamped(sim, preset);

        const beatDur2 = 60 / sim.params.heartRate;
        const report2 = advanceSimulation(sim, 30 * beatDur2);
        expect(report2.stable).toBe(true);
      }
    }, 20000);
  }
});
