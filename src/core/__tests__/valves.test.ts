/**
 * Testes de `valveFlow` isolada (sem o solver em volta) — cobre o piso de
 * resistência (`RESISTANCE_FLOOR_MMHG_S_PER_ML`) que corrige na raiz a
 * fragilidade documentada em LIMITATIONS.md "Fragilidade numérica
 * conhecida": antes desta correção, `R_forward=0` combinado com `ΔP=0`
 * (algo que acontece normalmente a cada ciclo, no cruzamento de pressões
 * que a suavização sigmoide existe para tratar) produzia `0 × Infinity =
 * NaN` direto, sem chance de o detector de instabilidade (MODEL.md 5.3)
 * sequer ver um estado divergindo — o `NaN` já nasce pronto num único
 * fluxo instantâneo. Ver `valves.ts` para a nota completa e
 * `instability.test.ts` para a mesma correção observada em malha fechada.
 */

import { describe, expect, it } from "vitest";
import { valveFlow } from "../valves.ts";

describe("valveFlow — piso de resistência", () => {
  it("R_forward=0 no exato cruzamento de pressão (ΔP=0) não produz NaN — antes da correção, 0×Infinity", () => {
    const flow = valveFlow(5, 5, 0, 1000);
    expect(Number.isFinite(flow)).toBe(true);
    expect(flow).toBe(0);
  });

  it("R_forward=0 fora do cruzamento produz fluxo finito, não Infinity", () => {
    const flow = valveFlow(10, 5, 0, 1000);
    expect(Number.isFinite(flow)).toBe(true);
    expect(flow).toBeGreaterThan(0);
  });

  it("R_regurg=0 (regurgitação patológica extrema) também não produz NaN/Infinity", () => {
    const flow = valveFlow(5, 10, 1000, 0);
    expect(Number.isFinite(flow)).toBe(true);
  });

  it("R negativo (entrada inválida, defensivo) ainda produz um fluxo finito", () => {
    const flow = valveFlow(10, 5, -1, 1000);
    expect(Number.isFinite(flow)).toBe(true);
  });

  it("inerte em toda a faixa documentada dos sliders (params.ts, min=0.001): resultado idêntico ao cálculo sem piso", () => {
    const cases: Array<[number, number, number, number]> = [
      [10, 5, 0.001, 1000], // extremo inferior do slider (mínimo em params.ts)
      [10, 5, 0.004, 1000], // default mitral/tricúspide
      [10, 5, 0.006, 1000], // default aórtico/pulmonar
      [10, 5, 5.0, 1000], // extremo superior do slider (estenose severa)
      [5, 10, 0.004, 0.05], // regurgitação, R_regurg no mínimo do slider
    ];
    for (const [pUp, pDown, rf, rr] of cases) {
      const withFloor = valveFlow(pUp, pDown, rf, rr);
      const dp = pUp - pDown;
      const gForward = 1 / rf;
      const gRegurg = 1 / rr;
      const blend = 1 / (1 + Math.exp(-dp / 0.1));
      const unfloor = dp * (gRegurg + (gForward - gRegurg) * blend);
      expect(withFloor).toBeCloseTo(unfloor, 9);
    }
  });
});
