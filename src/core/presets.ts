/**
 * Presets clínicos (Fase 4, PROMPT.md Seção 6 + emenda aprovada em
 * MODEL.md "Emendas ao escopo original"). PROMPT.md lista 16 itens
 * separados por "·"; um deles ("insuficiência aórtica aguda vs. crônica")
 * descreve dois cenários distintos num só marcador — aqui viram 2 presets
 * selecionáveis separadamente (aguda e crônica têm sinais hemodinâmicos
 * diferentes: sem vs. com adaptação ventricular, ver notas abaixo), o que
 * dá 17 presets a partir do PROMPT.md original + 1 aprovado
 * (diurético/diálise) = **18 no total**.
 *
 * Cada preset é um objeto de *overrides* completos sobre `defaultParams()`
 * (não deltas incrementais sobre o estado atual) — selecionar um preset
 * reaplica o cenário inteiro de forma reprodutível, independente de que
 * sliders o usuário tenha mexido antes, e é aplicado de uma vez (não em
 * rampa) diretamente no reset. Alguns presets também injetam um bolus de
 * volume uma única vez ao serem aplicados (`bolusMl`, negativo = remoção)
 * — é a mesma operação de `injectVolume` já usada pelo botão de bolus
 * manual, só automatizada aqui (ver `useSimWorker.ts`/`App.tsx`).
 *
 * **Nota histórica:** até a correção de causa raiz descrita em
 * `circulation.ts#guardFlow` (MODEL.md 6/D10), 3 destes presets (choque
 * séptico, diurético/diálise, PEEP alto) precisavam de uma aplicação em
 * duas etapas — assentar primeiro, só depois aplicar a mudança em rampa —
 * porque aplicá-los de uma vez a partir do reset desestabilizava o AD
 * (`negativeVolume` por margem de centésimos de mL). Com `guardFlow`
 * impedindo qualquer fluxo de drenar um compartimento abaixo de zero,
 * todos os 18 presets aplicam de uma vez, como os demais — verificado em
 * `presets.test.ts`.
 */

import { defaultParams, type SimParams } from "./params.ts";

export interface Preset {
  id: string;
  label: string;
  /** Nota curta explicando quais parâmetros mudaram e por quê (exigido em PROMPT.md 6). */
  note: string;
  paramOverrides?: Partial<SimParams>;
  /** Bolus de volume aplicado uma vez ao entrar no preset (mL; negativo = remoção). */
  bolusMl?: number;
}

/** Reconstrói o objeto de parâmetros completo de um preset (defaults + overrides). */
export function presetParams(preset: Preset): SimParams {
  return { ...defaultParams(), ...(preset.paramOverrides ?? {}) };
}

export const presets: Preset[] = [
  {
    id: "normal",
    label: "Normal",
    note: "Todos os parâmetros no default calibrado (Fase 1/2) — ponto de referência para comparar os demais presets.",
  },
  {
    id: "septic-shock",
    label: "Choque séptico",
    note: "↓Rp e ↑svUnstressedBase (vasoplegia/venodilatação — mais volume pooling no leito não-estressado, ↓MSFP), depressão miocárdica variável (↓Ees_VE moderado), taquicardia compensatória.",
    // `svUnstressedBase` recalibrado de 3400→2900 (achado numa investigação
    // de bugs relatados pelo usuário): 3400 (isolado dos outros 3
    // overrides) já colapsa o sistema para um equilíbrio patológico
    // (SV≈2 mL, PAM≈1 mmHg — essencialmente ausência de débito, não
    // "choque séptico") porque o volume total de sangue do modelo não tem
    // margem para perder 700 mL de volume estressado de uma vez sem
    // esvaziar quase toda a pré-carga. 2900 (+200 mL sobre o default de
    // 2700, na mesma direção clínica de vasoplegia/pooling venoso)
    // converge para PAM≈49/SV≈48mL/DC≈5,6L/min — hipotenso e taquicárdico
    // (o padrão clássico de "warm shock"), mas ainda claramente perfundindo
    // — ver `presets.test.ts` para a regressão.
    paramOverrides: {
      Rp: 0.45,
      svUnstressedBase: 2900,
      Ees_VE: 1.6,
      heartRate: 115,
    },
  },
  {
    id: "cardiogenic-shock",
    label: "Choque cardiogênico",
    note: "↓↓↓Ees_VE (falência de bomba severa) com ↑Rp e ↑venousTone compensatórios modestos (vasoconstrição reflexa) e taquicardia.",
    // Overrides originais (Ees_VE 1.0 / Rp 1.4 / venousTone 0.6) foram
    // relatados pelo usuário como produzindo PAS/PAD/PAM=182/72/123 — faixa
    // HIPERTENSIVA para um preset de "choque". Investigação por isolamento
    // de parâmetro (mesma metodologia do choque séptico, D13) mostrou que
    // `venousTone` domina o efeito: ele desloca volume não-estressado→
    // estressado (`circulation.ts#unstressedEffective`) SEM mudar o volume
    // total, então em 0.6 (60% do `svUnstressedBase`=2700 default) ele
    // injeta ~1600 mL de pré-carga extra — SV/EDV disparam via
    // Frank-Starling a ponto de compensar (e superar) a queda de Ees_VE,
    // resultando em DC supranormal (7,1 L/min) e pressões hipertensas, não
    // em "choque" (débito baixo). `Rp` isolado também eleva PAD/PAM mais do
    // que reduz o DC nesse regime. Sweep sistemático (venousTone 0→0.6,
    // depois Ees_VE 1.0→0.3 com Rp/venousTone fixos mais modestos) mostrou
    // que reduzir a contratilidade de forma mais severa — mantendo a
    // compensação neuro-hormonal discreta em vez de dominante — é o que
    // reproduz o quadro clínico esperado: PAS/PAD/PAM=81/64/72 (hipotenso),
    // EDV=265/ESV=232/SV=33 mL (VE dilatado e congesto), EF=12% (falência
    // sistólica severa), DC=3,46 L/min (baixo débito, consistente com
    // choque) — verificado estável em assentamento de 200 batimentos (vs.
    // 30 padrão) para descartar colapso lento não visível a curto prazo.
    // Ver `presets.test.ts` para a regressão de plausibilidade.
    paramOverrides: {
      Ees_VE: 0.4,
      Rp: 1.15,
      venousTone: 0.15,
      heartRate: 105,
    },
  },
  {
    id: "hfref",
    label: "IC com FE reduzida (HFrEF)",
    note: "↓Ees_VE + ↑V0_VE (ventrículo dilatado, remodelamento excêntrico), tônus venoso e Rp levemente elevados (ativação neuro-hormonal compensatória).",
    paramOverrides: {
      Ees_VE: 1.0,
      V0_VE: 30,
      venousTone: 0.4,
      Rp: 1.1,
      heartRate: 85,
    },
  },
  {
    id: "hfpef",
    label: "HFpEF",
    note: "EDPVR rígida (↑↑λ_VE, ↑P0_VE — faixa de HCM/HFpEF, MODEL.md 1.3), Ees_VE preservada; ↑Rp e ↓Ca elevam a elastância arterial efetiva Ea (acoplamento V-A desfavorável, assinatura clássica de HFpEF).",
    paramOverrides: {
      lambda_VE: 0.05,
      P0_VE: 0.3,
      Rp: 1.3,
      Ca: 0.7,
    },
  },
  {
    id: "aortic-stenosis",
    label: "Estenose aórtica",
    note: "↑↑aorticRForward (obstrução na via de saída) com hipertrofia concêntrica compensatória (↑Ees_VE, ↑λ_VE — parede mais espessa e mais rígida).",
    paramOverrides: {
      aorticRForward: 0.08,
      Ees_VE: 2.8,
      lambda_VE: 0.035,
    },
  },
  {
    id: "acute-ar",
    label: "Insuficiência aórtica aguda",
    note: "↓↓aorticRRegurg (refluxo severo) SEM adaptação ventricular — VE ainda não dilatou/hipertrofiou (V0_VE normal), mal tolerado: taquicardia compensatória marcada.",
    paramOverrides: {
      aorticRRegurg: 0.15,
      heartRate: 105,
    },
  },
  {
    id: "chronic-ar",
    label: "Insuficiência aórtica crônica",
    note: "Mesmo grau de refluxo (↓↓aorticRRegurg) COM adaptação ventricular — dilatação excêntrica compensatória (↑V0_VE) permite acomodar a sobrecarga de volume com FC quase normal, ao contrário da forma aguda.",
    paramOverrides: {
      aorticRRegurg: 0.15,
      V0_VE: 35,
      heartRate: 80,
    },
  },
  {
    id: "acute-mr",
    label: "Insuficiência mitral aguda",
    note: "↓↓mitralRRegurg (refluxo severo para o AE) sem dilatação atrial/ventricular compensatória (agudo) — taquicardia compensatória.",
    paramOverrides: {
      mitralRRegurg: 0.1,
      heartRate: 100,
    },
  },
  {
    id: "mitral-stenosis",
    label: "Estenose mitral",
    note: "↑↑mitralRForward (obstrução ao enchimento do VE) — a elevação de pressão no AE/circulação pulmonar emerge da dinâmica do modelo, não é forçada diretamente.",
    paramOverrides: {
      mitralRForward: 0.15,
    },
  },
  {
    id: "tamponade",
    label: "Tamponamento pericárdico",
    note: "↑↑efusão pericárdica (compressão das 4 câmaras, MODEL.md 4.3) com taquicardia e venoconstrição reflexas (mecanismo compensatório clássico, tríade de Beck).",
    paramOverrides: {
      pericardialEffusionMl: 350,
      heartRate: 110,
      venousTone: 0.3,
    },
  },
  {
    id: "rv-failure-pe",
    label: "Falência de VD / TEP",
    note: "↑↑RpPulm (hipertensão pulmonar aguda por embolia) com ↓Ees_VD (falência do VD por sobrecarga de pressão aguda) — taquicardia e venoconstrição compensatórias.",
    paramOverrides: {
      RpPulm: 0.35,
      Ees_VD: 0.3,
      heartRate: 110,
      venousTone: 0.3,
    },
  },
  {
    id: "hypovolemia",
    label: "Hipovolemia",
    note: "Remoção de volume circulante (bolus negativo) com taquicardia e venoconstrição reflexas compensatórias.",
    paramOverrides: {
      heartRate: 100,
      venousTone: 0.3,
    },
    bolusMl: -600,
  },
  {
    id: "fluid-bolus",
    label: "Bolus de fluido",
    note: "+500 mL no compartimento venoso sistêmico, sem nenhuma outra mudança — para demonstrar Frank-Starling isoladamente.",
    bolusMl: 500,
  },
  {
    id: "norepinephrine",
    label: "Noradrenalina",
    note: "↑venousTone (venoconstrição, desloca volume não-estressado→estressado) + ↑Rp (vasoconstrição arterial) — efeito α-adrenérgico predominante.",
    paramOverrides: {
      venousTone: 0.5,
      Rp: 1.3,
    },
  },
  {
    id: "dobutamine",
    label: "Dobutamina",
    note: "↑Ees_VE (inotropismo β1) + FC discretamente ↑ (cronotropismo) + Rp discretamente ↓ (efeito vasodilatador β2 leve).",
    paramOverrides: {
      Ees_VE: 3.4,
      heartRate: 90,
      Rp: 0.85,
    },
  },
  {
    id: "high-peep",
    label: "Efeito de PEEP alto",
    note: "Ventilação mecânica com PEEP=10 mmHg (MODEL.md 4.4) — ↓SV com divergência entre pressão de enchimento medida (↑) e transmural (quase inalterada). Valor dentro da faixa verificada estável a partir do regime assentado (PEEP=15 desestabiliza mesmo assentado — ver LIMITATIONS.md).",
    paramOverrides: {
      pthMode: "peep",
      peepLevel: 10,
    },
  },
  {
    id: "diuretic-dialysis",
    label: "Diurético / diálise",
    note: "Balanço hídrico negativo (remoção de volume por diurético ou ultrafiltração) — preset aprovado como emenda ao escopo original (ver MODEL.md 'Emendas ao escopo original'); mecanicamente idêntico ao bolus de fluido, com volumeMl negativo.",
    bolusMl: -400,
  },
];
