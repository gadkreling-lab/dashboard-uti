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
  IDX_V_AD,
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
 * "PVC" no sentido clássico de Guyton é a pressão do átrio direito (a
 * pressão a jusante que resiste ao retorno venoso, não a pressão do
 * reservatório venoso a montante) — investigado empiricamente ao escrever
 * o teste de consistência desta seção: uma primeira versão desta varredura
 * clampava `V_sv` (o compartimento venoso sistêmico) para as duas curvas, o
 * que faz as duas *subirem juntas* com a "PVC" (mais pressão a montante →
 * mais fluxo em qualquer configuração resistiva), nunca se cruzando — o
 * padrão clássico em X só emerge clampando a pressão certa (a jusante, não
 * a montante). Corrigido clampando `V_AD` (átrio direito), invertendo a
 * EDPVR do próprio AD para achar o volume que dá a pressão-alvo.
 */
function vAdTargetFor(pvc: mmHg, p: SimParams): mL {
  // ped(V) = P0·(exp[λ(V−V0d)]−1) ⟹ V = V0d + ln(1+pvc/P0)/λ
  return p.V0d_AD + Math.log(1 + pvc / p.P0_AD) / p.lambda_AD;
}

/**
 * Reimpõe o "clamp" de PVC (`V_AD` fixo) e recalibra `initialTotalVolume`
 * junto — o clamp é uma injeção/remoção deliberada de volume (reservatório
 * de pressão prescrita, não um circuito conservativo fechado), então a
 * checagem de deriva de volume (MODEL.md 5.3) precisa medir só o que o RK4
 * faz *entre* reimposições do clamp, não o volume que o próprio clamp
 * introduziu — mesmo padrão que `injectVolume` já usa para bolus.
 */
function clampVad(sim: Simulation, vAdTarget: number): void {
  sim.state[IDX_V_AD] = vAdTarget;
  sim.initialTotalVolume = totalVolume(sim.state);
}

/**
 * Curva de retorno venoso (MODEL.md 3.5): para cada PVC (pressão do átrio
 * direito) clampada, mede o fluxo de retorno `Q_retorno = (P_sv − PVC)/Rv`
 * com o coração **parado** (`Ees` zerado nas 4 câmaras — "sem o coração
 * bombeando", MODEL.md 3.5) — a parte vascular assenta livremente em torno
 * da PVC imposta, e o fluxo resultante decresce com a PVC (menos gradiente
 * levando sangue da periferia para o átrio), como na construção clássica.
 */
export function sweepVenousReturnCurve(
  baseParams: SimParams,
  pvcValues: mmHg[],
  settleS = 6,
): GuytonPoint[] {
  return pvcValues.map((pvc) => {
    const params: SimParams = {
      ...baseParams,
      Ees_VE: 0,
      Ees_VD: 0,
      Ees_AE: 0,
      Ees_AD: 0,
    };
    const vAdTarget = vAdTargetFor(pvc, baseParams);
    const sim = createSimulation(params);
    clampVad(sim, vAdTarget);

    const steps = Math.round(settleS / sim.dt);
    for (let i = 0; i < steps; i++) {
      clampVad(sim, vAdTarget); // clamp: reimpõe PVC a cada passo
      const report = advanceSimulation(sim, sim.dt);
      if (!report.stable) break;
    }

    // Mede o fluxo médio de retorno num intervalo final, com o clamp ainda ativo.
    const measureS = Math.max(settleS, 1);
    const measureSteps = Math.round(measureS / sim.dt);
    let flowSum = 0;
    let count = 0;
    for (let i = 0; i < measureSteps; i++) {
      clampVad(sim, vAdTarget);
      const q = instantaneousQuantities(sim.state, sim.t, params);
      flowSum += q.qVenousReturn;
      count++;
      advanceSimulation(sim, sim.dt);
    }
    return { pvc, flow: count > 0 ? flowSum / count : 0 };
  });
}

/**
 * Curva de função cardíaca (MODEL.md 3.5): com o coração **pulsando
 * normalmente**, varre um alvo de pressão do compartimento venoso sistêmico
 * (`V_sv` clampado — a pré-carga "de entrada" do circuito) e mede o débito
 * cardíaco (DC) resultante em regime quase-estável.
 *
 * Decisão de implementação (investigação empírica ao escrever
 * `guytonConsistency.test.ts`): clampar `V_AD` diretamente (como a curva de
 * retorno faz) trava o átrio numa "reserva infinita" — ele nunca esvazia
 * pelo enchimento ventricular normal a cada batimento, porque o clamp
 * reimpõe o volume mesmo durante a sístole atrial — o que **infla o DC
 * artificialmente** (quase 2× o real). `V_sv`, sendo um reservatório
 * upstream sem contração própria, não tem esse problema. Em vez de assumir
 * que o `pvc` de entrada é a PVC (pressão do AD) resultante, a PVC
 * reportada no ponto é **medida** (`raMeanTransmural`, já calculada por
 * `computeBeatMetrics`) — assim o eixo-x de `sweepVenousReturnCurve`
 * (PVC verdadeiramente imposta) e desta curva (PVC que emerge de um `V_sv`
 * imposto) ficam na mesma unidade física comparável, mesmo vindo de
 * mecanismos de clamp diferentes.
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
 * Reimpõe o clamp de `V_sv` — mesmo padrão que `clampVad`, usado por
 * `sweepCardiacFunctionCurve` (ver nota de decisão acima).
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
