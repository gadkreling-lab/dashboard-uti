/**
 * Todo preset clínico (Fase 4, `core/presets.ts`) deve produzir uma
 * simulação estável quando assentado a partir do estado inicial padrão —
 * é a garantia mínima de que um preset é seguro para o usuário selecionar
 * na UI sem cair imediatamente no banner de instabilidade. Aplicado de uma
 * vez (não em rampa) — ver `guardFlow` (`circulation.ts`, MODEL.md 6/D10)
 * para a correção de causa raiz que tornou isso seguro para todos os 18
 * presets, incluindo os 3 que antes precisavam de aplicação em duas etapas
 * (ver nota histórica em `presets.ts`).
 */

import { describe, expect, it } from "vitest";
import { presets, presetParams } from "../presets.ts";
import { createSimulation, advanceSimulation, injectVolume } from "../simulation.ts";

describe("presets clínicos — estabilidade", () => {
  for (const preset of presets) {
    it(`"${preset.label}" assenta de forma estável a partir do estado inicial padrão`, () => {
      const params = presetParams(preset);
      const sim = createSimulation(params);
      if (preset.bolusMl) injectVolume(sim, preset.bolusMl);

      const beatDur = 60 / params.heartRate;
      const report = advanceSimulation(sim, 30 * beatDur);
      expect(report.stable).toBe(true);
    }, 20000);
  }
});
