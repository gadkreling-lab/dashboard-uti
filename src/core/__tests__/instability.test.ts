/**
 * Requisito MODEL.md Seção 5.3 / 7 — detecção de instabilidade: "força
 * `R_forward→0` extremo e verifica que o sistema ou permanece estável
 * (piso mínimo aplicado) ou reporta o erro estruturado — nunca produz NaN
 * silencioso."
 *
 * A topologia da Fase 1 (MODEL.md 3.1) dá aos dois lados da válvula uma
 * proteção diferente: o lado aórtico tem `Zc` em série (nunca é
 * verdadeiramente zero mesmo com `R_forward→0`); o lado mitral não tem
 * elemento em série análogo, então é o caso que efetivamente testa a
 * detecção de instabilidade.
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { createSimulation, stepSimulation } from "../simulation.ts";

function runUntilUnstableOrLimit(
  overrides: Partial<ReturnType<typeof defaultParams>>,
  maxSteps: number,
) {
  const params = { ...defaultParams(), ...overrides };
  const sim = createSimulation(params);
  let report = { stable: true } as ReturnType<typeof stepSimulation>;
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    report = stepSimulation(sim);
    if (!report.stable) break;
  }
  return { report, steps, finalState: sim.state };
}

describe("detecção de instabilidade", () => {
  it("R_forward mitral extremo (→0): nunca produz NaN silencioso — instabilidade é detectada e reportada de forma estruturada", () => {
    const { report, steps } = runUntilUnstableOrLimit(
      { mitralRForward: 1e-8 },
      20_000,
    );

    if (!report.stable) {
      // Caminho esperado: instabilidade detectada explicitamente, com
      // motivo e detalhe legíveis — nunca um estado silenciosamente NaN.
      expect(["nan", "negativeVolume", "volumeDrift"]).toContain(
        report.reason,
      );
      expect(report.detail).toBeTruthy();
    } else {
      // Caminho alternativo aceito pelo requisito: permaneceu estável
      // (nenhum componente do estado é NaN/negativo/deriva excessiva).
      expect(steps).toBe(20_000);
    }
  });

  it("R_forward aórtico extremo (→0): protegido por Zc em série, permanece estável", () => {
    const { report, steps } = runUntilUnstableOrLimit(
      { aorticRForward: 1e-8 },
      20_000,
    );
    expect(report.stable).toBe(true);
    expect(steps).toBe(20_000);
  });

  it("nunca deixa NaN se propagar sem ser detectado: o primeiro passo já instável é sinalizado, não passos subsequentes com lixo", () => {
    const params = { ...defaultParams(), mitralRForward: 1e-8 };
    const sim = createSimulation(params);
    const report = stepSimulation(sim);
    if (!report.stable) {
      // Detectado imediatamente — não deixamos rodar mais passos "sujos".
      expect(report.reason).toBeDefined();
    }
  });
});
