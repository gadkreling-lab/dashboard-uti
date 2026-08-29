/**
 * Testes de consistência do diagrama de Guyton (MODEL.md 3.5) — a curva de
 * função cardíaca isolada, e o cruzamento em X das duas curvas.
 *
 * **Nota histórica (a pendência registrada ao fim da Fase 2, fechada nesta
 * sessão):** duas tentativas anteriores de reproduzir o cruzamento clássico
 * (curva de retorno venoso decrescente × curva de função cardíaca
 * crescente) esbarraram em problemas reais: clampar `V_sv` (a mesma
 * variável a montante) para as duas curvas faz as duas subirem juntas,
 * nunca se cruzando; clampar `V_AD` diretamente (a jusante, a variável
 * fisiologicamente certa) expõe uma EDPVR do AD complacente demais perto
 * de PVC=0 — "clampar" até 1 mmHg exigia ~340 mL de volume atrial,
 * fisiologicamente implausível, inflando o fluxo medido.
 *
 * A causa raiz: as duas tentativas mediam a curva de retorno
 * *dinamicamente*, com a câmara atrial de verdade participando. O
 * experimento clássico de Guyton não faz isso — ele desvia (bypassa) o
 * coração e os pulmões inteiramente (circuito extracorpóreo). Modelado
 * assim, `sweepVenousReturnCurve` deixou de ser uma simulação dinâmica e
 * passou a ser a solução em forma fechada de um circuito linear de 2 nós
 * — ver a nota completa em `guyton.ts`. `sweepCardiacFunctionCurve`
 * continua inalterada (coração batendo, clamp de `V_sv`, já validada).
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import {
  approximateVSvRangeFor,
  findGuytonCrossing,
  sweepCardiacFunctionCurve,
  sweepVenousReturnCurve,
} from "../guyton.ts";
import { settledSimulation, steadyBeatMetrics } from "./testHelpers.ts";
import { IDX_V_SV } from "../state.ts";

describe("varredura de função cardíaca — consistência com a malha fechada", () => {
  it("clampar V_sv no valor real de convergência reproduz o DC real de perto", () => {
    const sim = settledSimulation({}, 30);
    const vSvReal = sim.state[IDX_V_SV];

    const closedLoop = steadyBeatMetrics();
    const closedLoopFlowMlS = (closedLoop.co * 1000) / 60;

    const params = defaultParams();
    const [point] = sweepCardiacFunctionCurve(params, [vSvReal], 20);

    const relDiff = Math.abs(point.flow - closedLoopFlowMlS) / closedLoopFlowMlS;
    expect(relDiff).toBeLessThan(0.1);

    // A PVC medida no ponto clampado também deve bater com a PVC real —
    // confirma que a varredura não está só "acertando por acaso" no DC.
    const pvcRelDiff = Math.abs(point.pvc - closedLoop.raMeanTransmural) / closedLoop.raMeanTransmural;
    expect(pvcRelDiff).toBeLessThan(0.1);
  }, 30000);
});

describe("curva de retorno venoso — forma fechada", () => {
  it("é estritamente decrescente em PVC (propriedade algébrica exata, não aproximada)", () => {
    const params = defaultParams();
    const pvcRange = [-2, 0, 2, 4, 6, 8, 10];
    const curve = sweepVenousReturnCurve(params, pvcRange, 15);
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i].flow).toBeLessThan(curve[i - 1].flow);
    }
  }, 15000);

  it("o intercepto de fluxo zero (MSFP sistêmica) fica numa faixa fisiológica plausível", () => {
    // MSFP sistêmica (Ao+Sv apenas, MODEL.md 3.5) é uma grandeza diferente,
    // por construção, da MSFP "circulatória" de computeMsfpAlgebraic (soma
    // os 4 compartimentos) — não se espera que sejam iguais, só que ambas
    // fiquem numa faixa fisiológica razoável (literatura clássica: ~7-10
    // mmHg para MSFP; aqui a faixa é alargada por ser uma aproximação de 2
    // compartimentos).
    const params = defaultParams();
    const pvcRange = [0, 5, 10, 15, 20];
    const curve = sweepVenousReturnCurve(params, pvcRange, 15);
    // Interpola o intercepto entre os dois pontos que cercam flow=0.
    const i = curve.findIndex((p, idx) => idx > 0 && curve[idx - 1].flow > 0 && p.flow <= 0);
    expect(i).toBeGreaterThan(0);
    const p0 = curve[i - 1];
    const p1 = curve[i];
    const t = p0.flow / (p0.flow - p1.flow);
    const intercept = p0.pvc + t * (p1.pvc - p0.pvc);
    expect(intercept).toBeGreaterThan(2);
    expect(intercept).toBeLessThan(25);
  }, 15000);
});

describe("cruzamento em X do diagrama de Guyton — corrigido na raiz", () => {
  it("existe um cruzamento real (não-null) entre as duas curvas, dentro de uma faixa fisiológica de PVC", () => {
    const params = defaultParams();
    const pvcRange = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14];

    const returnCurve = sweepVenousReturnCurve(params, pvcRange, 20);
    const cardiacCurve = sweepCardiacFunctionCurve(
      params,
      approximateVSvRangeFor(params, pvcRange),
      15,
    );

    const crossing = findGuytonCrossing(returnCurve, cardiacCurve);
    expect(crossing).not.toBeNull();
    // Faixas largas de plausibilidade fisiológica — o cruzamento é uma
    // projeção simplificada em 2 curvas de um sistema de dimensão bem
    // maior (a malha fechada de verdade), não se espera bater ponto a
    // ponto com o DC/PVC reais da malha fechada (ver nota em guyton.ts).
    expect(crossing!.pvc).toBeGreaterThan(-2);
    expect(crossing!.pvc).toBeLessThan(15);
    expect(crossing!.flow).toBeGreaterThan(0);
    expect(crossing!.flow).toBeLessThan(300); // < 18 L/min, folgado
  }, 60000);

  it("venoconstrição (↑venousTone) desloca o cruzamento para PVC e fluxo mais altos — mesma direção que MSFP/DC sob noradrenalina", () => {
    const base = defaultParams();
    const constricted = { ...base, venousTone: 0.5 };
    const pvcRange = [0, 2, 4, 6, 8, 10, 12, 14, 16];

    function crossingFor(params: typeof base) {
      const returnCurve = sweepVenousReturnCurve(params, pvcRange, 20);
      const cardiacCurve = sweepCardiacFunctionCurve(
        params,
        approximateVSvRangeFor(params, pvcRange),
        15,
      );
      return findGuytonCrossing(returnCurve, cardiacCurve);
    }

    const baseline = crossingFor(base);
    const afterConstriction = crossingFor(constricted);

    expect(baseline).not.toBeNull();
    expect(afterConstriction).not.toBeNull();
    expect(afterConstriction!.pvc).toBeGreaterThan(baseline!.pvc);
    expect(afterConstriction!.flow).toBeGreaterThan(baseline!.flow);
  }, 60000);
});
