/**
 * Validação numérica de SW/PVA contra casos analíticos simples (Fase 4,
 * MODEL.md Seção 6 — "valide numericamente contra um caso analítico
 * simples"). Dois casos independentes:
 *
 * 1. `shoelaceArea` (SW) contra um retângulo sintético em (V,P): área
 *    conhecida em forma fechada (base × altura), sem depender de nenhuma
 *    física do simulador.
 * 2. `potentialEnergy` (PE) contra integração numérica (regra de Simpson)
 *    de Pes(V)−Ped(V) usando as mesmas `pes`/`ped` de `chambers.ts` — cruza
 *    a fórmula fechada usada em produção contra quadratura numérica
 *    independente.
 */

import { describe, expect, it } from "vitest";
import { shoelaceArea, potentialEnergy, type PvaParams } from "../metrics.ts";
import { pes, ped } from "../chambers.ts";
import { defaultParams } from "../params.ts";

describe("SW — shoelaceArea contra formas sintéticas simples", () => {
  it("retângulo: área = base × altura, independente do ponto de partida ao longo do perímetro", () => {
    const v0 = 50;
    const v1 = 120;
    const p0 = 5;
    const p1 = 90;
    const expectedArea = (v1 - v0) * (p1 - p0);

    // Amostra o perímetro do retângulo com vários pontos por lado (não só
    // os 4 vértices) — mais realista em relação ao traçado denso do RK4.
    const nPerSide = 25;
    const vs: number[] = [];
    const ps: number[] = [];
    function pushSide(vFrom: number, vTo: number, pFrom: number, pTo: number) {
      for (let i = 0; i < nPerSide; i++) {
        const f = i / nPerSide;
        vs.push(vFrom + (vTo - vFrom) * f);
        ps.push(pFrom + (pTo - pFrom) * f);
      }
    }
    pushSide(v0, v1, p0, p0); // base inferior
    pushSide(v1, v1, p0, p1); // lado direito
    pushSide(v1, v0, p1, p1); // topo
    pushSide(v0, v0, p1, p0); // lado esquerdo

    const area = shoelaceArea(new Float64Array(vs), new Float64Array(ps));
    expect(area).toBeCloseTo(expectedArea, 6);
  });

  it("triângulo: área = base × altura / 2", () => {
    // (0,0) → (100,0) → (50,40) → fecha
    const vs = new Float64Array([0, 100, 50]);
    const ps = new Float64Array([0, 0, 40]);
    const expectedArea = (100 * 40) / 2;
    expect(shoelaceArea(vs, ps)).toBeCloseTo(expectedArea, 6);
  });
});

describe("PE — potentialEnergy contra quadratura numérica (Simpson)", () => {
  function simpsonIntegral(
    f: (v: number) => number,
    a: number,
    b: number,
    n = 2000, // par, malha fina
  ): number {
    const h = (b - a) / n;
    let sum = f(a) + f(b);
    for (let i = 1; i < n; i++) {
      const x = a + i * h;
      sum += (i % 2 === 0 ? 2 : 4) * f(x);
    }
    return (sum * h) / 3;
  }

  const params = defaultParams();
  const pvaParams: PvaParams = params;

  it("PE fechado (analítico) casa com Simpson(Pes−Ped) em ESV normal", () => {
    const esv = 45; // dentro da faixa fisiológica normal do VE
    const closedForm = potentialEnergy(esv, pvaParams);
    const numeric = simpsonIntegral(
      (v) =>
        pes(v, params.Ees_VE, params.V0_VE, params.espvrNonlinearAlpha) -
        ped(v, params.P0_VE, params.lambda_VE, params.V0d_VE),
      params.V0_VE,
      esv,
    );
    expect(closedForm).toBeCloseTo(numeric, 3);
  });

  it("PE fechado casa com Simpson sob ESPVR não-linear (alpha > 0)", () => {
    const nonlinearParams = { ...params, espvrNonlinearAlpha: 0.02 };
    const esv = 40;
    const closedForm = potentialEnergy(esv, nonlinearParams);
    const numeric = simpsonIntegral(
      (v) =>
        pes(v, nonlinearParams.Ees_VE, nonlinearParams.V0_VE, nonlinearParams.espvrNonlinearAlpha) -
        ped(v, nonlinearParams.P0_VE, nonlinearParams.lambda_VE, nonlinearParams.V0d_VE),
      nonlinearParams.V0_VE,
      esv,
    );
    expect(closedForm).toBeCloseTo(numeric, 3);
  });

  it("PE é clampada em 0 quando ESV < V0 (câmara não 'carrega' a ESPVR)", () => {
    const esv = params.V0_VE - 5; // abaixo do intercepto da ESPVR
    expect(potentialEnergy(esv, pvaParams)).toBe(0);
  });
});
