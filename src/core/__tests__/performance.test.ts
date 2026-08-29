/**
 * Instrumentação de desempenho do solver (MODEL.md Seção 3 / ARCHITECTURE.md
 * Seção 8): mede e reporta o tempo médio por passo do RK4. Não é um gate
 * duro de CI — CPU de CI não reflete o MacBook Air alvo (ARCHITECTURE.md
 * Seção 6) — mas serve para pegar regressões grosseiras de performance e
 * documentar a medição, em vez de só afirmar que "deve ser rápido o
 * suficiente".
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { createSimulation, stepSimulation } from "../simulation.ts";

describe("desempenho do solver", () => {
  it("mede o tempo médio por passo do RK4 e reporta no console", () => {
    const params = defaultParams();
    const sim = createSimulation(params);

    // aquecimento (JIT)
    for (let i = 0; i < 2000; i++) stepSimulation(sim);

    const nSteps = 50_000;
    const start = performance.now();
    for (let i = 0; i < nSteps; i++) stepSimulation(sim);
    const elapsedMs = performance.now() - start;
    const avgUsPerStep = (elapsedMs * 1000) / nSteps;

    console.log(
      `[perf] ${nSteps} passos RK4 em ${elapsedMs.toFixed(1)} ms — ` +
        `média ${avgUsPerStep.toFixed(2)} µs/passo`,
    );

    // Meta de desempenho (ARCHITECTURE.md Seção 8): 2 ciclos/s de simulação
    // a dt=0,3ms exige ~1667 passos/s no pior caso realista de uso
    // interativo; isso corresponde a ~600 µs/passo de orçamento total,
    // incluindo overhead do worker. O núcleo puro isolado, em Node, deve
    // ficar bem abaixo disso — limiar generoso (100 µs/passo) só para
    // pegar uma regressão grosseira, não para validar o alvo de hardware
    // real (isso é medido na UI, com fps, no navegador de destino).
    expect(avgUsPerStep).toBeLessThan(100);
  }, 20_000);
});
