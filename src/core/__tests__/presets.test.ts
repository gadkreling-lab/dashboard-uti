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
import { recordBeat, computeBeatMetrics } from "../metrics.ts";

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

/**
 * "Estável" (acima) não é a mesma coisa que "fisiologicamente plausível" —
 * `report.stable` só detecta NaN/volume negativo/deriva excessiva
 * (MODEL.md 5.3), nada nele pega um preset que converge de forma limpa e
 * numericamente estável para um equilíbrio patológico (ventrículo quase
 * vazio, débito quase nulo). Achado investigando um bug relatado pelo
 * usuário: "Choque séptico" com `svUnstressedBase=3400` (antes desta
 * correção) convergia estavelmente para SV≈2 mL / PAM≈1 mmHg — sem
 * NaN nem volume negativo, mas clinicamente equivalente a ausência de
 * débito, não "choque séptico". `SV_FLOOR_ML=15` é uma faixa generosa
 * (bem abaixo de qualquer preset patológico legítimo, incluindo estenose
 * mitral/tamponamento que já reduzem SV deliberadamente) — não valida
 * nenhum valor específico "correto" por preset, só pega o caso claramente
 * degenerado (o mesmo padrão que só apareceu neste choque séptico entre
 * os 18 presets ao investigar cada um).
 */
describe("presets clínicos — plausibilidade fisiológica (não só estabilidade)", () => {
  const SV_FLOOR_ML = 15;
  for (const preset of presets) {
    it(`"${preset.label}" não colapsa para um equilíbrio patológico (SV > ${SV_FLOOR_ML} mL)`, () => {
      const params = presetParams(preset);
      const sim = createSimulation(params);
      if (preset.bolusMl) injectVolume(sim, preset.bolusMl);

      const beatDur = 60 / params.heartRate;
      const report = advanceSimulation(sim, 30 * beatDur);
      expect(report.stable).toBe(true);

      const samples = recordBeat(sim, beatDur);
      const m = computeBeatMetrics(samples, params.heartRate, params);
      expect(m.sv).toBeGreaterThan(SV_FLOOR_ML);
    }, 20000);
  }
});
