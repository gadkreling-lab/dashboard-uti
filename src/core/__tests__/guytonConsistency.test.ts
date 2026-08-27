/**
 * Teste de consistência da varredura de PVC clampada (MODEL.md 3.5,
 * pendência registrada como fragilidade em aberto ao fim da Fase 2):
 * compara o débito cardíaco previsto por `sweepCardiacFunctionCurve` —
 * clampando `V_sv` no valor em que a simulação em malha fechada realmente
 * converge — contra o DC real medido na própria malha fechada (sem
 * nenhuma pressão clampada). Se o mecanismo de varredura for consistente,
 * "clampar exatamente no ponto em que o sistema já está" deve reproduzir
 * o DC real de perto.
 *
 * Nota de investigação (por que o teste não usa `findGuytonCrossing`):
 * uma primeira tentativa desta seção tentou reproduzir o cruzamento
 * clássico em X (curva de retorno venoso decrescente × curva de função
 * cardíaca crescente, MODEL.md 3.5) clampando o átrio direito (`V_AD`)
 * diretamente para a curva de retorno. Isso expôs um problema de
 * calibração: a EDPVR do AD é tão complacente na faixa de pressão real de
 * operação (~0–3 mmHg) que "clampar" até 1 mmHg exige um volume atrial de
 * ~340 mL — fisiologicamente implausível (o AD normal opera na faixa de
 * ~50–90 mL) — e o fluxo resultante não tem relação sensata com a
 * dinâmica real. Trocar o clamp para `V_sv` (reservatório sem contração
 * própria, sem esse problema) resolve a plausibilidade, mas aí as duas
 * curvas passam a ser varridas sobre a MESMA variável a montante — o que
 * faz as duas subirem juntas (mais pressão a montante → mais fluxo em
 * qualquer topologia resistiva) e nunca se cruzarem. Produzir o
 * cruzamento em X de verdade exigiria um mecanismo de clamp mais
 * sofisticado (ex.: um controlador que ajusta `V_sv` para manter a PVC
 * *média por batimento* — não instantânea — no alvo, preservando o
 * enchimento/esvaziamento atrial normal) — fica como trabalho futuro,
 * documentado em LIMITATIONS.md. O que este teste valida agora é o
 * pedaço que ficou solidamente correto: a curva de função cardíaca em si
 * é fiel ao comportamento real do circuito fechado.
 */

import { describe, expect, it } from "vitest";
import { defaultParams } from "../params.ts";
import { sweepCardiacFunctionCurve } from "../guyton.ts";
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
