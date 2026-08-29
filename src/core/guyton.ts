/**
 * Pressão média de enchimento sistêmico (MSFP) e diagrama de Guyton
 * derivados da simulação — MODEL.md Seções 3.4/3.5. `computeMsfpAlgebraic`
 * é uma leitura direta de volume estressado/complacência instantâneos, e
 * `measureMsfpVirtualStop` roda a "parada virtual" (zera a elastância
 * ventricular e deixa o sistema relaxar) para confirmar que o número
 * realmente emerge da dinâmica. `sweepCardiacFunctionCurve` (coração
 * batendo) e `sweepVenousReturnCurve` (coração bypassado, forma fechada —
 * ver a nota detalhada na própria função para a correção de causa raiz do
 * cruzamento em X) produzem as duas curvas cujo cruzamento
 * (`findGuytonCrossing`) é o diagrama clássico completo.
 *
 * Fonte: Guyton AC, Coleman TG, Granger HJ — MSFP e retorno venoso; Guyton
 * AC. Physiol Rev. 1955 (diagrama clássico, reproduzido aqui por simulação).
 */

import { unstressedEffective } from "./circulation.ts";
import type { SimParams } from "./params.ts";
import {
  cloneState,
  IDX_V_AO,
  IDX_V_PA,
  IDX_V_PV,
  IDX_V_SV,
  totalVolume,
  type StateVector,
} from "./state.ts";
import type { Simulation } from "./simulation.ts";
import { advanceSimulation, createSimulation } from "./simulation.ts";
import { recordBeat, computeBeatMetrics } from "./metrics.ts";
import type { mL, mmHg, s } from "./units.ts";

/**
 * MSFP algébrica instantânea: soma do volume estressado de todos os
 * compartimentos vasculares não-cardíacos (ao, pa, sv, pv) dividida pela
 * soma das suas complacências (MODEL.md 3.4, fórmula
 * `MSFP ≈ V_stressed,total / C_total`). Não depende de fluxo/FC/DC por
 * construção — só de volumes e complacências instantâneos — o que é
 * exatamente a propriedade que o teste `guyton.test.ts` verifica (MSFP
 * responde a mudanças de volume estressado, não a mudanças de débito).
 * Câmaras cardíacas ficam de fora: sua "complacência" (dP/dV) varia com
 * e(t) e não tem uma única complacência linear como os compartimentos
 * vasculares — incluí-las exigiria uma definição adicional fora do escopo
 * desta aproximação.
 */
export function computeMsfpAlgebraic(state: StateVector, p: SimParams): mmHg {
  const vSvUnstressed = unstressedEffective(p.svUnstressedBase, p.venousTone);
  const vPvUnstressed = unstressedEffective(p.pvUnstressedBase, p.venousTone);

  const stressedTotal =
    (state[IDX_V_AO] - p.aoUnstressed) +
    (state[IDX_V_PA] - p.paUnstressed) +
    (state[IDX_V_SV] - vSvUnstressed) +
    (state[IDX_V_PV] - vPvUnstressed);

  const cTotal = p.Ca + p.CaPulm + p.Csv + p.Cpv;
  return stressedTotal / cTotal;
}

/**
 * "Parada virtual" (MODEL.md 3.4): zera a elastância dos dois ventrículos
 * (mantém os átrios batendo — MODEL.md descreve a parada como dos
 * ventrículos, não do sistema inteiro) e deixa a simulação relaxar por
 * `durationS` segundos antes de ler a MSFP algébrica do estado final.
 *
 * Ressalva conhecida (documentada em LIMITATIONS.md): como as válvulas são
 * diodos, uma vez que o gradiente de pressão através de uma válvula se
 * inverte ela praticamente trava (R_regurg alto) — diferente de uma valva
 * real, que não opõe resistência significativa a um coração parado sem
 * gradiente de pressão. Isso significa que a leitura pode ficar
 * ligeiramente presa longe do verdadeiro equilíbrio de circuito único se a
 * parada for curta demais; `durationS` generoso (dezenas de segundos)
 * mitiga isso o bastante para o teste de consistência, mas não é uma
 * medida "exata" no sentido de um circuito puramente resistivo.
 */
export function measureMsfpVirtualStop(sim: Simulation, durationS: s = 20): mmHg {
  const stoppedParams: SimParams = { ...sim.params, Ees_VE: 0, Ees_VD: 0 };
  const stoppedSim = createSimulation(stoppedParams, sim.dt, cloneState(sim.state));
  advanceSimulation(stoppedSim, durationS);
  return computeMsfpAlgebraic(stoppedSim.state, stoppedParams);
}

export interface GuytonPoint {
  pvc: mmHg;
  flow: number; // mL/s
}

/**
 * Converte uma faixa aproximada de PVC-alvo (mmHg) numa faixa de `V_sv` a
 * clampar em `sweepCardiacFunctionCurve` — conveniência para quem só tem um
 * "range" de pressão em mente (testes, UI) e não quer lidar com volumes
 * diretamente. A PVC de cada ponto retornado por `sweepCardiacFunctionCurve`
 * é *medida*, não necessariamente igual ao valor de entrada aqui (ver nota
 * de decisão da função) — esta função só dá um ponto de partida razoável
 * para a varredura cobrir a faixa de interesse.
 */
export function approximateVSvRangeFor(params: SimParams, pvcApprox: mmHg[]): mL[] {
  return pvcApprox.map(
    (pvc) => pvc * params.Csv + unstressedEffective(params.svUnstressedBase, params.venousTone),
  );
}

/**
 * Curva de retorno venoso — MODEL.md 3.5, correção de causa raiz do
 * cruzamento em X (a pendência registrada em `LIMITATIONS.md`).
 *
 * **Duas tentativas anteriores, ambas com problema real (não só de
 * engenharia):**
 * 1. Clampar `V_sv` (mesma variável que `sweepCardiacFunctionCurve` usa)
 *    para as duas curvas: fisiologicamente plausível, mas as duas curvas
 *    sobem juntas com a pressão a montante — nunca se cruzam.
 * 2. Clampar `V_AD` diretamente, invertendo a EDPVR do próprio AD para
 *    achar o volume-alvo: dá a direção certa (decrescente), mas a EDPVR
 *    do AD é calibrada para o enchimento fisiológico (~50–90 mL) e é
 *    complacente demais perto de PVC=0 — "clampar" até 1 mmHg exigia
 *    ~340 mL, inflando o fluxo medido sem relação sensata com a dinâmica
 *    real.
 *
 * **Causa raiz identificada:** ambas as tentativas tentam medir a curva
 * *dinamicamente*, com a câmara atrial de verdade participando do clamp.
 * Mas o experimento clássico de Guyton não faz isso — ele **desvia**
 * (bypassa) o coração e os pulmões inteiramente: um circuito extracorpóreo
 * drena a veia cava para um reservatório de altura (pressão) controlada, e
 * uma bomba externa devolve esse mesmo fluxo direto na aorta. A
 * complacência do átrio direito nunca entra na conta — o "PVC" é a pressão
 * do reservatório, imposta de fora, não a pressão de uma câmara cardíaca
 * real. Modelado assim, o sistema deixa de ser uma simulação dinâmica
 * carente de assentamento: é um circuito resistivo-capacitivo **linear**
 * de 2 nós (`V_ao`, `V_sv`, ligados por `Rp`) mais uma fonte de pressão
 * externa (`PVC`, ligada a `V_sv` por `Rv`, e reinjetada em `V_ao` pela
 * bomba) — resolvível em forma fechada, sem precisar de nenhum clamp
 * físico implausível:
 *
 * ```
 * Q = (P_sv − PVC)/Rv   (Sv → reservatório)
 * Q = (P_ao − P_sv)/Rp  (Ao → Sv, fluxo sistêmico normal)
 * V_ao + V_sv = V_total (conservado — a bomba só redistribui, nunca
 *                         adiciona/remove volume do laço Ao-Sv)
 * ```
 * Resolvendo o sistema linear (3 equações, 3 incógnitas — `P_ao`, `P_sv`,
 * `Q` — dado `PVC` e `V_total`):
 * ```
 * Q(PVC) = [V_total − aoUnstressed − svUnstressed − PVC·(Ca+Csv)]
 *          / [Ca·(Rv+Rp) + Csv·Rv]
 * ```
 * Estritamente decrescente em `PVC` (coeficiente negativo) — reproduz a
 * forma clássica por construção, não por ajuste. O intercepto de fluxo
 * zero (`PVC = (V_total−aoUnstressed−svUnstressed)/(Ca+Csv)`) é a "mean
 * **systemic** filling pressure" no sentido estrito de Guyton — restrita à
 * circulação sistêmica (Ao+Sv), a mesma convenção do experimento real de
 * bypass. É um número **diferente**, por construção, de
 * `computeMsfpAlgebraic` (que soma os 4 compartimentos vasculares —
 * sistêmico + pulmonar — mais próximo do conceito relacionado, mas
 * distinto, de "mean **circulatory** filling pressure"; ver Rothe 1993, "Mean
 * circulatory filling pressure: its meaning and measurement"). Não é uma
 * inconsistência entre as duas funções — são duas grandezas
 * fisiologicamente diferentes, cada uma correta para o que mede.
 *
 * `V_total` (volume conjunto Ao+Sv, mantido fixo ao longo de toda a
 * curva) vem de um assentamento único do circuito fechado **com o coração
 * batendo normalmente** (`baseParams`, sem zerar `Ees`) — representa "o
 * momento do bypass", partindo do estado de repouso real, e é lido uma
 * única vez (não por ponto varrido — a curva inteira agora é O(1) por
 * ponto, sem nenhuma simulação dinâmica por ponto).
 */
export function sweepVenousReturnCurve(
  baseParams: SimParams,
  pvcValues: mmHg[],
  settleS = 20,
): GuytonPoint[] {
  const sim = createSimulation(baseParams);
  advanceSimulation(sim, settleS);
  const vTotal = sim.state[IDX_V_AO] + sim.state[IDX_V_SV];

  const svUnstressed = unstressedEffective(baseParams.svUnstressedBase, baseParams.venousTone);
  const denom = baseParams.Ca * (baseParams.Rv + baseParams.Rp) + baseParams.Csv * baseParams.Rv;
  const numeratorConst = vTotal - baseParams.aoUnstressed - svUnstressed;
  const pvcCoef = baseParams.Ca + baseParams.Csv;

  return pvcValues.map((pvc) => ({
    pvc,
    flow: (numeratorConst - pvcCoef * pvc) / denom,
  }));
}

/**
 * Curva de função cardíaca (MODEL.md 3.5): com o coração **pulsando
 * normalmente**, varre um alvo de pressão do compartimento venoso sistêmico
 * (`V_sv` clampado — a pré-carga "de entrada" do circuito) e mede o débito
 * cardíaco (DC) resultante em regime quase-estável.
 *
 * Decisão de implementação (investigação empírica ao escrever
 * `guytonConsistency.test.ts`): clampar `V_AD` diretamente trava o átrio
 * numa "reserva infinita" — ele nunca esvazia pelo enchimento ventricular
 * normal a cada batimento, porque o clamp reimpõe o volume mesmo durante a
 * sístole atrial — o que **infla o DC artificialmente** (quase 2× o real).
 * `V_sv`, sendo um reservatório upstream sem contração própria, não tem
 * esse problema — e é exatamente por isso que esta curva (coração
 * batendo, precisa do enchimento/esvaziamento atrial de verdade a cada
 * ciclo) continua clampando `V_sv`, diferente de `sweepVenousReturnCurve`
 * (coração completamente bypassado, ver a nota lá — quando não há
 * batimento algum, o problema de "reserva infinita" não existe, o que
 * permite resolver aquela curva em forma fechada). A PVC reportada no
 * ponto é **medida** (`raMeanTransmural`, já calculada por
 * `computeBeatMetrics`), não assumida igual ao `V_sv` de entrada — assim o
 * eixo-x desta curva é diretamente comparável ao de
 * `sweepVenousReturnCurve` (a mesma grandeza física, pressão do átrio
 * direito), mesmo as duas vindo de mecanismos totalmente diferentes.
 */
export function sweepCardiacFunctionCurve(
  baseParams: SimParams,
  vSvSweep: mL[],
  settleBeats = 15,
): GuytonPoint[] {
  return vSvSweep.map((vSvTarget) => {
    const params = { ...baseParams };
    const sim = createSimulation(params);
    clampVsv(sim, vSvTarget);

    const beatDur = 60 / params.heartRate;
    const beatSteps = Math.round(beatDur / sim.dt);
    for (let b = 0; b < settleBeats; b++) {
      for (let i = 0; i < beatSteps; i++) {
        clampVsv(sim, vSvTarget);
        advanceSimulation(sim, sim.dt);
      }
    }

    // A partir daqui o clamp já não é reimposto (recordBeat não aceita um
    // callback por passo) — mede-se o batimento com a pré-carga "como
    // convergiu", não mais ativamente fixada; recalibra a referência de
    // deriva uma última vez para essa janela de medida.
    sim.initialTotalVolume = totalVolume(sim.state);
    const samples = recordBeat(sim, beatDur);
    const m = computeBeatMetrics(samples, params.heartRate, params);
    return { pvc: m.raMeanTransmural, flow: (m.co * 1000) / 60 }; // L/min → mL/s
  });
}

/**
 * Reimpõe o clamp de `V_sv` a cada passo, recalibrando `initialTotalVolume`
 * junto — o clamp é uma injeção/remoção deliberada de volume (reservatório
 * de pressão prescrita, não um circuito conservativo fechado), então a
 * checagem de deriva de volume (MODEL.md 5.3) precisa medir só o que o RK4
 * faz *entre* reimposições do clamp, não o volume que o próprio clamp
 * introduziu — mesmo padrão que `injectVolume` já usa para bolus. Usado
 * por `sweepCardiacFunctionCurve`.
 */
function clampVsv(sim: Simulation, vSvTarget: number): void {
  sim.state[IDX_V_SV] = vSvTarget;
  sim.initialTotalVolume = totalVolume(sim.state);
}

/**
 * Encontra o cruzamento das duas curvas por interpolação linear entre os
 * pontos varridos mais próximos onde `retorno − cardíaca` muda de sinal.
 * Retorna `null` se as curvas varridas não se cruzarem no intervalo dado.
 */
export function findGuytonCrossing(
  returnCurve: GuytonPoint[],
  cardiacCurve: GuytonPoint[],
): { pvc: mmHg; flow: number } | null {
  const n = Math.min(returnCurve.length, cardiacCurve.length);
  for (let i = 0; i < n - 1; i++) {
    const d0 = returnCurve[i].flow - cardiacCurve[i].flow;
    const d1 = returnCurve[i + 1].flow - cardiacCurve[i + 1].flow;
    if (d0 === 0) return { pvc: returnCurve[i].pvc, flow: returnCurve[i].flow };
    if ((d0 < 0) !== (d1 < 0)) {
      const t = d0 / (d0 - d1);
      const pvc = returnCurve[i].pvc + t * (returnCurve[i + 1].pvc - returnCurve[i].pvc);
      const flow = returnCurve[i].flow + t * (returnCurve[i + 1].flow - returnCurve[i].flow);
      return { pvc, flow };
    }
  }
  return null;
}
