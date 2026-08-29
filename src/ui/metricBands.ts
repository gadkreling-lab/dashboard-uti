/**
 * Faixas semânticas (normal/borderline/anormal) para os índices que se
 * beneficiam de leitura rápida "isto está OK?" no painel de métricas —
 * ideia vista no simulador cathmath.org/pvloop (EF/DC/Ea-Ees com faixas
 * coloridas) e adaptada aqui às faixas já documentadas/citadas neste
 * projeto, não às dele.
 *
 * EF e DC: o núcleo "normal" (55-70% / 4-7 L/min) é o mesmo já usado como
 * requisito de calibração em `steadyStateNormal.test.ts` (MODEL.md 7.1).
 * Ea/Ees: o núcleo "normal" (0,6-1,2) é a faixa consolidada de 3 fontes em
 * MODEL.md 4.1 ("Faixa normal humana consolidada de Ea/Ees" — Chantler
 * 2008, Bastos/Burkhoff 2020, Burkhoff/Sagawa). As bordas externas
 * (borderline/anormal) de todos os três são julgamento clínico razoável
 * meu para dar contexto a um valor fora do núcleo — não têm a mesma
 * citação direta que o núcleo, ao contrário do núcleo em si.
 */

export type MetricBand = "normal" | "borderline" | "abnormal";

interface BandRange {
  normal: [number, number];
  borderline: [number, number]; // faixa externa que ainda conta como borderline, não anormal
}

function classify(value: number, range: BandRange): MetricBand {
  const [nLo, nHi] = range.normal;
  const [bLo, bHi] = range.borderline;
  if (value >= nLo && value <= nHi) return "normal";
  if (value >= bLo && value <= bHi) return "borderline";
  return "abnormal";
}

const EF_PERCENT: BandRange = { normal: [55, 70], borderline: [40, 80] };
const CO_L_MIN: BandRange = { normal: [4, 7], borderline: [2.5, 9] };
const EA_OVER_EES: BandRange = { normal: [0.6, 1.2], borderline: [0.3, 1.8] };

/**
 * Reaproveitada para EF do VD também (`MetricsPanel.tsx`) — simplificação
 * consciente: a faixa normal de EF do VD citada na literatura costuma ser
 * um pouco mais ampla/baixa que a do VE (geometria diferente), mas este
 * projeto não tem uma fonte própria citada para uma faixa de VD separada
 * (ao contrário do núcleo do VE, que vem de MODEL.md 7.1), então usar a
 * mesma faixa aqui é melhor que inventar um número sem fonte.
 */
export function classifyEfPercent(ef: number): MetricBand {
  return classify(ef, EF_PERCENT);
}
export function classifyCoLMin(co: number): MetricBand {
  return classify(co, CO_L_MIN);
}
export function classifyEaOverEes(ratio: number): MetricBand {
  return classify(ratio, EA_OVER_EES);
}

/** Classe CSS (ver index.css) para um `MetricBand`, ou `undefined` para um valor ainda não disponível. */
export function bandClass(band: MetricBand | undefined): string | undefined {
  if (!band) return undefined;
  return `metric-${band}`;
}
