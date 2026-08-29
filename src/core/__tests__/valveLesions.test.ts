/**
 * Lesões valvares — 3 assinaturas qualitativas exigidas em PROMPT.md Seção
 * 7 (comportamentos que o modelo *deve* reproduzir sob lesão):
 *
 * 1. Insuficiência mitral: desaparecimento da fase de contração
 *    isovolumétrica — o volume já começa a cair assim que a pressão do VE
 *    sobe (refluxo para o AE não espera a valva aórtica abrir), "abrindo"
 *    o canto superior-esquerdo do loop.
 * 2. Insuficiência aórtica: desaparecimento do relaxamento isovolumétrico —
 *    o volume já começa a subir assim que a pressão do VE cai (refluxo da
 *    aorta não espera a valva mitral abrir), e o loop fica mais largo e
 *    deslocado para volumes maiores (sobrecarga de volume diastólica).
 * 3. Estenose aórtica: gradiente VE-aorta positivo sustentado durante toda
 *    a ejeção, bem maior que o baseline. Nota: o gradiente médio não é ~0
 *    nem no baseline — a impedância característica Zc (MODEL.md 3.1, em
 *    série entre a valva e o Windkessel) já produz um gradiente sistólico
 *    de dezenas de mmHg mesmo com a valva quase ideal; o teste compara o
 *    gradiente sob estenose *contra esse baseline*, não contra zero.
 *
 * Metodologia: os limites de fase (abertura/fechamento da valva aórtica,
 * fim da diástole) são localizados por cruzamento de pressão/volume, nunca
 * pelo mínimo/máximo global de volume da amostra — o mínimo global de
 * `vVe` NÃO marca de forma confiável o fim da sístole neste modelo: durante
 * a diástase (platô de baixa pressão entre o relaxamento isovolumétrico e o
 * enchimento rápido), o volume pode derivar ligeiramente abaixo do valor
 * atingido logo após a ejeção — um artefato numérico pequeno, mas grande o
 * bastante para confundir `argmin` puro. O fechamento da valva aórtica
 * (P_VE cruza abaixo de P_ao) é o marcador robusto de fim de sístole.
 *
 * **Nota (achada investigando um bug relatado pelo usuário):** essa
 * ressalva ficou só aqui por várias sessões — nunca tinha sido propagada
 * para o código de produção (`computeBeatMetrics`, `updateCycleMetricsTracker`,
 * a reta de Ea em `canvasPvLoop.ts`), que continuava usando o mínimo
 * global. Sob lesão LEVE o suficiente (`mitralRRegurg=0.08`/`aorticRRegurg=0.1`,
 * os valores usados aqui) a diferença nunca ficou grande o bastante para
 * ser notada visualmente — só sob a lesão mais severa do preset real da
 * UI (`mitralRRegurg=0.1`) o volume continuava caindo bem além do fim
 * real da ejeção, o suficiente para quebrar a reta de Ea e inflar EF/DC.
 * `core/metrics.ts#findTrueEndSystoleIdx` agora implementa a mesma lógica
 * usada aqui, como código de produção — este arquivo mantém sua própria
 * cópia local (`findAorticValveWindow`, abaixo) porque também precisa do
 * índice de ABERTURA da valva (`aoOpenIdx`, para o gradiente de ejeção),
 * que a versão de produção não expõe.
 */

import { describe, expect, it } from "vitest";
import { recordBeat, type BeatSamples } from "../metrics.ts";
import { settledSimulation } from "./testHelpers.ts";

const VOL_EPS_ML = 1.0;

function argmaxOf(arr: Float64Array): number {
  let m = -Infinity;
  let idx = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) { m = arr[i]; idx = i; }
  return idx;
}

/** Primeiro índice, avançando circularmente a partir de `startIdx`, em que `predicate` é verdadeiro. */
function firstIndexAfter(
  samples: BeatSamples,
  startIdx: number,
  predicate: (idx: number) => boolean,
): number {
  const n = samples.t.length;
  for (let k = 1; k < n; k++) {
    const idx = (startIdx + k) % n;
    if (predicate(idx)) return idx;
  }
  return -1;
}

/** Duração (s) entre `startIdx` e `endIdx`, avançando circularmente — corrige o "wraparound" do índice contra o tempo absoluto (monotônico, não circular). */
function durationBetween(samples: BeatSamples, startIdx: number, endIdx: number, period: number): number {
  let dt = samples.t[endIdx] - samples.t[startIdx];
  if (dt < 0) dt += period;
  return dt;
}

/** Fim da diástole (pico de volume) → abertura da valva aórtica → fechamento da valva aórtica (fim da ejeção/sístole). */
function findAorticValveWindow(samples: BeatSamples) {
  const edIdx = argmaxOf(samples.vVe);
  const aoOpenIdx = firstIndexAfter(samples, edIdx, (idx) => samples.pVe[idx] >= samples.pAo[idx]);
  const aoCloseIdx = firstIndexAfter(samples, aoOpenIdx, (idx) => samples.pVe[idx] < samples.pAo[idx]);
  return { edIdx, aoOpenIdx, aoCloseIdx };
}

describe("insuficiência mitral — desaparecimento da contração isovolumétrica", () => {
  it("a duração da janela isovolumétrica de contração encolhe sob IM severa", () => {
    const baselineSim = settledSimulation();
    const period = 60 / baselineSim.params.heartRate;
    const baseline = recordBeat(baselineSim, period);
    const edIdx = argmaxOf(baseline.vVe);
    const edv = baseline.vVe[edIdx];
    const startFallIdx = firstIndexAfter(baseline, edIdx, (idx) => baseline.vVe[idx] < edv - VOL_EPS_ML);
    const baselineDur = durationBetween(baseline, edIdx, startFallIdx, period);

    const mrSim = settledSimulation({ mitralRRegurg: 0.08 });
    const mrPeriod = 60 / mrSim.params.heartRate;
    const mr = recordBeat(mrSim, mrPeriod);
    const mrEdIdx = argmaxOf(mr.vVe);
    const mrEdv = mr.vVe[mrEdIdx];
    const mrStartFallIdx = firstIndexAfter(mr, mrEdIdx, (idx) => mr.vVe[idx] < mrEdv - VOL_EPS_ML);
    const mrDur = durationBetween(mr, mrEdIdx, mrStartFallIdx, mrPeriod);

    expect(baselineDur).toBeGreaterThan(0);
    expect(mrDur).toBeLessThan(baselineDur * 0.5);
  }, 20000);
});

describe("insuficiência aórtica — desaparecimento do relaxamento isovolumétrico + sobrecarga de volume", () => {
  it("a duração da janela isovolumétrica de relaxamento encolhe e o EDV sobe sob IAo severa", () => {
    const baselineSim = settledSimulation();
    const period = 60 / baselineSim.params.heartRate;
    const baseline = recordBeat(baselineSim, period);
    const { aoCloseIdx: esIdx } = findAorticValveWindow(baseline);
    const esv = baseline.vVe[esIdx];
    const edvBaseline = baseline.vVe[argmaxOf(baseline.vVe)];
    const startRiseIdx = firstIndexAfter(baseline, esIdx, (idx) => baseline.vVe[idx] > esv + VOL_EPS_ML);
    const baselineDur = durationBetween(baseline, esIdx, startRiseIdx, period);

    const arSim = settledSimulation({ aorticRRegurg: 0.1 });
    const arPeriod = 60 / arSim.params.heartRate;
    const ar = recordBeat(arSim, arPeriod);
    const { aoCloseIdx: arEsIdx } = findAorticValveWindow(ar);
    const arEsv = ar.vVe[arEsIdx];
    const edvAr = ar.vVe[argmaxOf(ar.vVe)];
    const arStartRiseIdx = firstIndexAfter(ar, arEsIdx, (idx) => ar.vVe[idx] > arEsv + VOL_EPS_ML);
    const arDur = durationBetween(ar, arEsIdx, arStartRiseIdx, arPeriod);

    expect(baselineDur).toBeGreaterThan(0);
    expect(arDur).toBeLessThan(baselineDur * 0.5);
    // Loop "largo e deslocado para a direita" — sobrecarga de volume
    // diastólica pelo refluxo aórtico (assinatura clássica de IAo crônica).
    expect(edvAr).toBeGreaterThan(edvBaseline * 1.15);
  }, 20000);
});

describe("estenose aórtica — gradiente VE-aorta sustentado durante a ejeção", () => {
  it("o gradiente médio de ejeção sob EAo severa é bem maior que o do baseline", () => {
    function meanEjectionGradient(samples: BeatSamples): number {
      const { aoOpenIdx, aoCloseIdx } = findAorticValveWindow(samples);
      const n = samples.t.length;
      let offset = aoCloseIdx - aoOpenIdx;
      if (offset <= 0) offset += n;

      let sum = 0;
      let count = 0;
      for (let k = 0; k <= offset; k++) {
        const idx = (aoOpenIdx + k) % n;
        sum += samples.pVe[idx] - samples.pAo[idx];
        count++;
      }
      return sum / count;
    }

    const baselineSim = settledSimulation();
    const baseline = recordBeat(baselineSim, 60 / baselineSim.params.heartRate);
    const baselineGradient = meanEjectionGradient(baseline);

    // ~13× a resistência direta default (0,006) — estenose aórtica severa,
    // ainda dentro da faixa fisiologicamente plausível (gradientes de pico
    // na casa de 60-70 mmHg, EDV com elevação discreta por pós-carga
    // aumentada — ver investigação de calibração no histórico do commit).
    const asSim = settledSimulation({ aorticRForward: 0.08 });
    const as = recordBeat(asSim, 60 / asSim.params.heartRate);
    const asGradient = meanEjectionGradient(as);

    expect(baselineGradient).toBeGreaterThan(0);
    expect(asGradient).toBeGreaterThan(baselineGradient * 1.8);
  }, 20000); // 2 settledSimulation() + recordBeat() sob carga do sistema podem passar de 5s, ver nota em performance.test.ts
});
