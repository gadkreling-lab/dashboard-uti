/**
 * Requisito MODEL.md Seção 5.3 / 7 — detecção de instabilidade: "força
 * `R_forward→0` extremo e verifica que o sistema ou permanece estável
 * (piso mínimo aplicado) ou reporta o erro estruturado — nunca produz NaN
 * silencioso."
 *
 * A topologia da Fase 1 (MODEL.md 3.1) dava aos dois lados da válvula uma
 * proteção diferente: o lado aórtico tem `Zc` em série (nunca é
 * verdadeiramente zero mesmo com `R_forward→0`); o lado mitral não tinha
 * elemento em série análogo. Corrigido na raiz em `valves.ts`
 * (`RESISTANCE_FLOOR_MMHG_S_PER_ML`, ver a nota lá e `valves.test.ts`): o
 * piso agora vive dentro da própria `valveFlow`, não depende de um
 * elemento em série específico do circuito, então protege qualquer via
 * (mitral, tricúspide, pulmonar — nenhuma delas tem `Zc`) igualmente à
 * aórtica. Os dois testes abaixo hoje têm o mesmo desfecho (estável);
 * mantidos como dois testes porque exercitam vias diferentes do circuito.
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
  it("R_forward mitral extremo (→0): corrigido na raiz por RESISTANCE_FLOOR_MMHG_S_PER_ML em valveFlow, permanece estável", () => {
    const { report, steps } = runUntilUnstableOrLimit(
      { mitralRForward: 1e-8 },
      20_000,
    );
    expect(report.stable).toBe(true);
    expect(steps).toBe(20_000);
  });

  it("R_forward mitral literalmente zero: caso que antes produzia NaN direto (0×Infinity no cruzamento ΔP=0), agora também estável", () => {
    const { report, steps } = runUntilUnstableOrLimit(
      { mitralRForward: 0 },
      20_000,
    );
    expect(report.stable).toBe(true);
    expect(steps).toBe(20_000);
  });

  it("R_forward aórtico extremo (→0): protegido por Zc em série, permanece estável", () => {
    const { report, steps } = runUntilUnstableOrLimit(
      { aorticRForward: 1e-8 },
      20_000,
    );
    expect(report.stable).toBe(true);
    expect(steps).toBe(20_000);
  });

  it("nunca deixa NaN se propagar sem ser detectado: o primeiro passo já é estável (piso de resistência), não um NaN escondido só descoberto depois", () => {
    const params = { ...defaultParams(), mitralRForward: 1e-8 };
    const sim = createSimulation(params);
    const report = stepSimulation(sim);
    expect(report.stable).toBe(true);
  });
});
