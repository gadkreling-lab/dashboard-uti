/**
 * Pressão média de enchimento sistêmico (MSFP) e diagrama de Guyton
 * derivados da simulação — MODEL.md Seções 3.4/3.5. Não são impostos por
 * fórmula: a versão "algébrica" é uma leitura direta de volume
 * estressado/complacência instantâneos (útil como métrica barata e como
 * base do diagrama de Guyton), e `measureMsfpVirtualStop` roda a "parada
 * virtual" (zera a elastância ventricular e deixa o sistema relaxar) para
 * confirmar que o número realmente emerge da dinâmica.
 *
 * Fonte: Guyton AC, Coleman TG, Granger HJ — MSFP e retorno venoso; Guyton
 * AC. Physiol Rev. 1955 (diagrama clássico, reproduzido aqui por simulação).
 */

import { instantaneousQuantities, unstressedEffective } from "./circulation.ts";
import type { SimParams } from "./params.ts";
import {
  cloneState,
  IDX_V_AO,
  IDX_V_PA,
  IDX_V_PV,
  IDX_V_SV,
  type StateVector,
} from "./state.ts";
import type { Simulation } from "./simulation.ts";
import { advanceSimulation, createSimulation } from "./simulation.ts";
import { recordBeat, computeBeatMetrics } from "./metrics.ts";
import type { mmHg, s } from "./units.ts";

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
 * Curva de retorno venoso (MODEL.md 3.5): para cada PVC (pressão do
 * compartimento venoso sistêmico) clampada, mede o fluxo de retorno
 * `Q_retorno = (P_sv − P_ad)/Rv` numa simulação em que o coração roda
 * normalmente mas `V_sv` é reafirmado a cada passo para manter `P_sv`
 * fixa (reservatório de pressão prescrita — o "clamp" do prompt) — assim
 * a parte vascular fica livre para assentar em torno daquela PVC imposta
 * sem o volume total do compartimento venoso mudar por causa do próprio
 * retorno.
 */
export function sweepVenousReturnCurve(
  baseParams: SimParams,
  pvcValues: mmHg[],
  settleS = 6,
): GuytonPoint[] {
  return pvcValues.map((pvc) => {
    const params = { ...baseParams };
    const vSvTarget =
      pvc * params.Csv + unstressedEffective(params.svUnstressedBase, params.venousTone);
    const sim = createSimulation(params);
    sim.state[IDX_V_SV] = vSvTarget;

    const steps = Math.round(settleS / sim.dt);
    for (let i = 0; i < steps; i++) {
      sim.state[IDX_V_SV] = vSvTarget; // clamp: reimpõe PVC a cada passo
      const report = advanceSimulation(sim, sim.dt);
      if (!report.stable) break;
    }

    // Mede o fluxo médio de retorno num batimento final, com o clamp ainda ativo.
    const beatDur = 60 / params.heartRate;
    const beatSteps = Math.round(beatDur / sim.dt);
    let flowSum = 0;
    let count = 0;
    for (let i = 0; i < beatSteps; i++) {
      sim.state[IDX_V_SV] = vSvTarget;
      const q = instantaneousQuantities(sim.state, sim.t, params);
      flowSum += q.qVenousReturn;
      count++;
      advanceSimulation(sim, sim.dt);
    }
    return { pvc, flow: count > 0 ? flowSum / count : 0 };
  });
}

/**
 * Curva de função cardíaca (MODEL.md 3.5): para cada PVC clampada (mesmo
 * mecanismo de `sweepVenousReturnCurve`), mede o débito cardíaco (DC) em
 * regime quase-estável.
 */
export function sweepCardiacFunctionCurve(
  baseParams: SimParams,
  pvcValues: mmHg[],
  settleBeats = 15,
): GuytonPoint[] {
  return pvcValues.map((pvc) => {
    const params = { ...baseParams };
    const vSvTarget =
      pvc * params.Csv + unstressedEffective(params.svUnstressedBase, params.venousTone);
    const sim = createSimulation(params);
    sim.state[IDX_V_SV] = vSvTarget;

    const beatDur = 60 / params.heartRate;
    const beatSteps = Math.round(beatDur / sim.dt);
    for (let b = 0; b < settleBeats; b++) {
      for (let i = 0; i < beatSteps; i++) {
        sim.state[IDX_V_SV] = vSvTarget;
        advanceSimulation(sim, sim.dt);
      }
    }

    const samples = recordBeat(sim, beatDur);
    const m = computeBeatMetrics(samples, params.heartRate);
    return { pvc, flow: (m.co * 1000) / 60 }; // L/min → mL/s
  });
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
