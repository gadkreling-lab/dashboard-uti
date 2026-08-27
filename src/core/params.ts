/**
 * Todo parâmetro fisiológico do simulador, com default/min/max/unidade/fonte.
 * Nenhum número mágico deve aparecer em `chambers.ts`, `valves.ts` ou
 * `circulation.ts` — se um valor físico é usado ali, ele vem daqui.
 *
 * Fase 2: circuito fechado completo — 4 câmaras (VE, VD, AE, AD), circulação
 * pulmonar, compartimentos venosos com volume estressado/não-estressado (ver
 * MODEL.md Seções 1.5, 3.2–3.5, 7.2). Os parâmetros de pericárdio/torácico
 * (Seção 7.3) continuam fora — entram na Fase 3.
 */

import type {
  mL,
  mL_per_mmHg,
  mmHg,
  mmHg_per_mL,
  mmHg_s_per_mL,
  per_mL,
  s,
} from "./units.ts";

export interface ParamSpec<T> {
  default: T;
  min: T;
  max: T;
  unit: string;
  /** Referência textual — ver MODEL.md para a citação completa. */
  source: string;
}

function spec<T>(
  default_: T,
  min: T,
  max: T,
  unit: string,
  source: string,
): ParamSpec<T> {
  return { default: default_, min, max, unit, source };
}

// ---------------------------------------------------------------------------
// Câmaras — elastância variável no tempo (MODEL.md Seções 1.1–1.5)
// Ventrículo esquerdo (Fase 1) + VD, AE, AD (Fase 2, mesma formulação TVE).
// ---------------------------------------------------------------------------

export const Ees_VE: ParamSpec<mmHg_per_mL> = spec(
  2.4,
  0.3,
  5.0,
  "mmHg/mL",
  "MODEL.md 7.1 — dentro de 1 DP do Ees humano normal medido (2,2±1,4 mmHg/mL, Pak et al. 1996); valor exato ajustado durante calibração empírica da Fase 1 para que o regime estável caia nas faixas normais de PAS/PAD/DC/EF em conjunto com os demais defaults",
);
export const V0_VE: ParamSpec<mL> = spec(
  10,
  -20,
  40,
  "mL",
  "MODEL.md 7.1 — intercepto de volume da ESPVR, convenção de câmara TVE",
);
export const P0_VE: ParamSpec<mmHg> = spec(
  0.12,
  0.03,
  0.6,
  "mmHg",
  "MODEL.md 7.1 — fator de escala da EDPVR exponencial",
);
export const lambda_VE: ParamSpec<per_mL> = spec(
  0.024,
  0.01,
  0.06,
  "1/mL",
  "MODEL.md 7.1/1.3 — calibrado entre normal humano medido (~0,010, Zile 2004) e HCM (~0,052, Pak 1996)",
);
export const V0d_VE: ParamSpec<mL> = spec(
  5,
  -10,
  20,
  "mL",
  "MODEL.md 7.1 — volume de referência da EDPVR (câmara descarregada)",
);

/** Flag: liga o termo quadrático de curvatura da ESPVR (decisão D2), válida para qualquer câmara. */
export const espvrNonlinearAlpha: ParamSpec<number> = spec(
  0,
  0,
  0.05,
  "mmHg/mL²",
  "MODEL.md 1.2, decisão D2 — 0 = ESPVR linear (default); >0 introduz concavidade em volumes altos",
);

export const Ees_VD: ParamSpec<mmHg_per_mL> = spec(
  0.6,
  0.2,
  1.5,
  "mmHg/mL",
  "MODEL.md 7.2 — VD normalmente ~1/3 da contratilidade do VE (câmara de baixa pressão), Deranged Physiology 'RV function'",
);
export const V0_VD: ParamSpec<mL> = spec(
  15,
  -10,
  50,
  "mL",
  "Ordem de grandeza análoga a V0_VE, escalada para o volume maior do VD — calibrado empiricamente na Fase 2",
);
export const P0_VD: ParamSpec<mmHg> = spec(
  0.08,
  0.02,
  0.4,
  "mmHg",
  "EDPVR do VD normalmente mais complacente que a do VE (parede livre mais fina) — calibrado empiricamente na Fase 2",
);
export const lambda_VD: ParamSpec<per_mL> = spec(
  0.018,
  0.008,
  0.05,
  "1/mL",
  "EDPVR do VD normalmente mais complacente que a do VE — calibrado empiricamente na Fase 2",
);
export const V0d_VD: ParamSpec<mL> = spec(
  10,
  -10,
  30,
  "mL",
  "Análogo a V0d_VE, escalado para o VD — calibrado empiricamente na Fase 2",
);

export const Ees_AE: ParamSpec<mmHg_per_mL> = spec(
  0.4,
  0.1,
  1.0,
  "mmHg/mL",
  "MODEL.md 7.2 — contratilidade atrial, ordem de grandeza bem menor que a ventricular",
);
export const V0_AE: ParamSpec<mL> = spec(
  5,
  -10,
  20,
  "mL",
  "Análogo a V0_VE, escalado para o átrio — calibrado empiricamente na Fase 2",
);
export const P0_AE: ParamSpec<mmHg> = spec(
  0.06,
  0.01,
  0.3,
  "mmHg",
  "Átrios são câmaras finas e complacentes — EDPVR mais rasa que a ventricular, calibrado empiricamente na Fase 2",
);
export const lambda_AE: ParamSpec<per_mL> = spec(
  0.01,
  0.004,
  0.04,
  "1/mL",
  "Átrios são câmaras finas e complacentes — calibrado empiricamente na Fase 2",
);
export const V0d_AE: ParamSpec<mL> = spec(
  5,
  -10,
  20,
  "mL",
  "Análogo a V0d_VE, escalado para o átrio — calibrado empiricamente na Fase 2",
);

export const Ees_AD: ParamSpec<mmHg_per_mL> = spec(
  0.3,
  0.1,
  1.0,
  "mmHg/mL",
  "MODEL.md 7.2 — contratilidade atrial, ordem de grandeza bem menor que a ventricular",
);
export const V0_AD: ParamSpec<mL> = spec(
  5,
  -10,
  20,
  "mL",
  "Análogo a V0_AE — calibrado empiricamente na Fase 2",
);
export const P0_AD: ParamSpec<mmHg> = spec(
  0.05,
  0.01,
  0.3,
  "mmHg",
  "Análogo a P0_AE, câmara de pressão ainda mais baixa — calibrado empiricamente na Fase 2",
);
export const lambda_AD: ParamSpec<per_mL> = spec(
  0.009,
  0.004,
  0.04,
  "1/mL",
  "Análogo a λ_AE — calibrado empiricamente na Fase 2",
);
export const V0d_AD: ParamSpec<mL> = spec(
  5,
  -10,
  20,
  "mL",
  "Análogo a V0d_AE — calibrado empiricamente na Fase 2",
);

// ---------------------------------------------------------------------------
// Cronotropismo e função de ativação e(t) (MODEL.md Seção 1.4, decisão D3)
// ---------------------------------------------------------------------------

export const heartRate: ParamSpec<number> = spec(
  75,
  30,
  200,
  "bpm",
  "MODEL.md 7.1 — padrão clínico",
);

/**
 * Constante da relação Tsys = k·√(RR) (decisão D3).
 * `k = 0,358` dá `Tsys ≈ 0,32 s` em FC=75 (RR=0,8 s) — corrige um erro
 * aritmético do MODEL.md original (`k=0,17` foi documentado como dando
 * `Tsys≈0,32s`, mas `0,17·√0,8 ≈ 0,152s`; o valor correto é `k≈0,358`).
 * Corrigido durante a calibração empírica da Fase 1 (ver `MODEL.md`, nota
 * de correção na Seção 7.1).
 */
export const tsysK: ParamSpec<number> = spec(
  0.358,
  0.28,
  0.42,
  "s^0.5",
  "MODEL.md 7.1 (corrigido) — k≈0,358 dá Tsys≈0,32s em FC=75, consistente com tempo de ejeção do VE fisiológico normal (~280-320ms)",
);

export const doubleHillM1: ParamSpec<number> = spec(
  1.3,
  1.0,
  2.0,
  "—",
  "MODEL.md 7.1 — Stergiopulos et al., double-Hill",
);

export const doubleHillM2: ParamSpec<number> = spec(
  27,
  15,
  40,
  "—",
  "MODEL.md 7.1 — Stergiopulos et al., double-Hill",
);

/** Seletor de forma de e(t): "doubleHill" (default) ou "sine" (depuração). */
export type ActivationShape = "doubleHill" | "sine";
export const activationShapeDefault: ActivationShape = "doubleHill";

/**
 * Offset temporal da ativação atrial em relação à ventricular (MODEL.md
 * Seção 1.5) — a contração atrial *antecede* a ventricular. Implementado
 * como deslocamento de fase do mesmo gerador `e(t)` (não um gerador
 * independente).
 */
export const avDelay: ParamSpec<s> = spec(
  0.12,
  0.0,
  0.16,
  "s",
  "MODEL.md 1.5/7.2 — contração atrial antecede a ventricular; 0 permite simular perda de sincronismo AV",
);

// ---------------------------------------------------------------------------
// Windkessel sistêmico de 3 elementos (MODEL.md Seção 3.1) + pulmonar de 2
// elementos (Seção 3.3 — sem Zc próprio documentado; decisão registrada em
// MODEL.md ao sincronizar a Fase 2).
// ---------------------------------------------------------------------------

export const Zc: ParamSpec<mmHg_s_per_mL> = spec(
  0.06,
  0.02,
  0.15,
  "mmHg·s/mL",
  "MODEL.md 7.1 — razão Zc/Rp confirmada contra dados humanos (Sunagawa 1983, Kelly 1992)",
);

export const Ca: ParamSpec<mL_per_mmHg> = spec(
  1.2,
  0.5,
  3.0,
  "mL/mmHg",
  "MODEL.md 7.1 — confirmado entre jovem normotenso (~1,65) e idoso hipertenso (~1,0) humanos, Kelly et al. 1992",
);

export const Rp: ParamSpec<mmHg_s_per_mL> = spec(
  0.95,
  0.4,
  3.0,
  "mmHg·s/mL",
  "MODEL.md 7.1 — confirmado entre jovem normotenso (~0,92) e idoso hipertenso (~1,57) humanos, Kelly et al. 1992; ajuste fino (1,0→0,95) na calibração empírica da Fase 1",
);

export const RpPulm: ParamSpec<mmHg_s_per_mL> = spec(
  0.1,
  0.03,
  0.4,
  "mmHg·s/mL",
  "MODEL.md 7.2 — ~1/8–1/10 da Rp sistêmica, leito pulmonar de baixa resistência",
);

export const CaPulm: ParamSpec<mL_per_mmHg> = spec(
  4.0,
  2.0,
  8.0,
  "mL/mmHg",
  "MODEL.md 7.2 — leito pulmonar de alta complacência",
);

// ---------------------------------------------------------------------------
// Compartimentos venosos — volume estressado/não-estressado (MODEL.md 3.2/3.4)
// P = (V_estado − V_unstressed_efetivo) / C. Compartimentos arteriais (ao,
// pa) usam V_unstressed fixo e pequeno (simplificação: a maior parte do
// volume não-estressado do corpo está no leito venoso, MODEL.md 3.4).
// ---------------------------------------------------------------------------

export const Csv: ParamSpec<mL_per_mmHg> = spec(
  30,
  15,
  60,
  "mL/mmHg",
  "MODEL.md 3.2 — complacência venosa sistêmica total, grande reservatório de capacitância; calibrado empiricamente na Fase 2",
);

export const Rv: ParamSpec<mmHg_s_per_mL> = spec(
  0.075,
  0.02,
  0.2,
  "mmHg·s/mL",
  "MODEL.md 7.2 — resistência ao retorno venoso sistêmico (veias/vênulas), pequena fração de Rp; ajustado (0,05→0,075) na calibração empírica da Fase 2 — ver nota de correção 7.2",
);

/** Volume não-estressado basal do compartimento venoso sistêmico, antes do efeito do tônus. */
export const svUnstressedBase: ParamSpec<mL> = spec(
  2700,
  1500,
  4000,
  "mL",
  "MODEL.md 7.2 — maior parte do volume não-estressado do corpo está no leito venoso sistêmico (Rothe 1983); calibrado para MSFP basal ~7-10 mmHg",
);

export const Cpv: ParamSpec<mL_per_mmHg> = spec(
  6.0,
  2.0,
  12.0,
  "mL/mmHg",
  "Complacência venosa pulmonar — leito pulmonar de alta complacência (MODEL.md 3.3); calibrado empiricamente na Fase 2",
);

export const Rpv: ParamSpec<mmHg_s_per_mL> = spec(
  0.02,
  0.01,
  0.1,
  "mmHg·s/mL",
  "Resistência ao retorno venoso pulmonar, análoga a Rv mas menor (trajeto mais curto) — calibrado empiricamente na Fase 2",
);

/** Volume não-estressado (fixo, sem tônus) dos compartimentos arteriais e venoso pulmonar. */
export const aoUnstressed: ParamSpec<mL> = spec(
  0,
  0,
  50,
  "mL",
  "Simplificação: arteriolar sistêmico opera quase todo como volume estressado (MODEL.md 3.4)",
);
export const paUnstressed: ParamSpec<mL> = spec(
  0,
  0,
  50,
  "mL",
  "Simplificação: análogo a aoUnstressed para o leito arterial pulmonar",
);
export const pvUnstressedBase: ParamSpec<mL> = spec(
  150,
  0,
  400,
  "mL",
  "Volume não-estressado do leito venoso pulmonar — menor que o sistêmico, calibrado empiricamente na Fase 2",
);

/**
 * Tônus venoso — venoconstrição (MODEL.md 3.4): converte volume
 * não-estressado em estressado nos compartimentos venosos (sistêmico e
 * pulmonar), sem mudar o volume total por construção. 0 = basal,
 * 1 = venoconstrição máxima modelada.
 */
export const venousTone: ParamSpec<number> = spec(
  0,
  0,
  1,
  "—",
  "MODEL.md 3.4 — slider de venoconstrição (ex.: efeito de noradrenalina, Fase 4)",
);

// ---------------------------------------------------------------------------
// Válvulas — diodo-resistivo (MODEL.md Seção 2.1). Sem inertância na Fase 1/2
// (MODEL.md 2.2 documenta L, mas ARCHITECTURE.md reserva para fase seguinte).
// ---------------------------------------------------------------------------

export const aorticRForward: ParamSpec<mmHg_s_per_mL> = spec(
  0.006,
  0.001,
  5.0,
  "mmHg·s/mL",
  "MODEL.md 7.3 — faixa 0,003–0,01 default; ↑↑ simula estenose aórtica",
);
export const aorticRRegurg: ParamSpec<mmHg_s_per_mL> = spec(
  1000,
  0.05,
  1000,
  "mmHg·s/mL",
  "MODEL.md 7.3 — 1000 ≈ valva competente; ↓ simula insuficiência aórtica",
);
export const mitralRForward: ParamSpec<mmHg_s_per_mL> = spec(
  0.004,
  0.001,
  5.0,
  "mmHg·s/mL",
  "MODEL.md 7.3 — faixa 0,003–0,01 default; ↑↑ simula estenose mitral",
);
export const mitralRRegurg: ParamSpec<mmHg_s_per_mL> = spec(
  1000,
  0.05,
  1000,
  "mmHg·s/mL",
  "MODEL.md 7.3 — 1000 ≈ valva competente; ↓ simula insuficiência mitral",
);
export const tricuspidRForward: ParamSpec<mmHg_s_per_mL> = spec(
  0.004,
  0.001,
  5.0,
  "mmHg·s/mL",
  "Análoga à mitral (câmaras de baixa pressão) — faixa MODEL.md 7.3",
);
export const tricuspidRRegurg: ParamSpec<mmHg_s_per_mL> = spec(
  1000,
  0.05,
  1000,
  "mmHg·s/mL",
  "MODEL.md 7.3 — 1000 ≈ valva competente; ↓ simula insuficiência tricúspide",
);
export const pulmonicRForward: ParamSpec<mmHg_s_per_mL> = spec(
  0.006,
  0.001,
  5.0,
  "mmHg·s/mL",
  "Análoga à aórtica — faixa MODEL.md 7.3",
);
export const pulmonicRRegurg: ParamSpec<mmHg_s_per_mL> = spec(
  1000,
  0.05,
  1000,
  "mmHg·s/mL",
  "MODEL.md 7.3 — 1000 ≈ valva competente; ↓ simula insuficiência pulmonar",
);

// ---------------------------------------------------------------------------
// Integração numérica (MODEL.md Seção 5)
// ---------------------------------------------------------------------------

/** Passo fixo do RK4, em segundos. Faixa documentada: 0,2–0,5 ms. */
export const dtIntegration: ParamSpec<s> = spec(
  0.0003,
  0.0002,
  0.0005,
  "s",
  "MODEL.md 5.2 — passo fixo RK4",
);

/** Limiar de deriva de volume total (mL) acima do qual o worker reporta instabilidade. */
export const volumeDriftThreshold = 0.5; // mL

// ---------------------------------------------------------------------------
// Condições iniciais do estado (mL) — 8 compartimentos, calibradas
// empiricamente (Fase 2) para que o regime estável caia nas faixas
// fisiológicas normais de referência de ambos os lados do coração.
// ---------------------------------------------------------------------------

export const initialVolumes = {
  V_VE: 120 as mL,
  V_VD: 145 as mL,
  V_AE: 65 as mL,
  V_AD: 70 as mL,
  V_ao: 100 as mL,
  V_sv: 2600 as mL,
  V_pa: 80 as mL,
  V_pv: 420 as mL,
};

/** Agrupa todos os parâmetros ativos na Fase 2 num único objeto de defaults. */
export function defaultParams() {
  return {
    Ees_VE: Ees_VE.default,
    V0_VE: V0_VE.default,
    P0_VE: P0_VE.default,
    lambda_VE: lambda_VE.default,
    V0d_VE: V0d_VE.default,
    Ees_VD: Ees_VD.default,
    V0_VD: V0_VD.default,
    P0_VD: P0_VD.default,
    lambda_VD: lambda_VD.default,
    V0d_VD: V0d_VD.default,
    Ees_AE: Ees_AE.default,
    V0_AE: V0_AE.default,
    P0_AE: P0_AE.default,
    lambda_AE: lambda_AE.default,
    V0d_AE: V0d_AE.default,
    Ees_AD: Ees_AD.default,
    V0_AD: V0_AD.default,
    P0_AD: P0_AD.default,
    lambda_AD: lambda_AD.default,
    V0d_AD: V0d_AD.default,
    espvrNonlinearAlpha: espvrNonlinearAlpha.default,
    heartRate: heartRate.default,
    tsysK: tsysK.default,
    doubleHillM1: doubleHillM1.default,
    doubleHillM2: doubleHillM2.default,
    activationShape: activationShapeDefault,
    avDelay: avDelay.default,
    Zc: Zc.default,
    Ca: Ca.default,
    Rp: Rp.default,
    RpPulm: RpPulm.default,
    CaPulm: CaPulm.default,
    Csv: Csv.default,
    Rv: Rv.default,
    svUnstressedBase: svUnstressedBase.default,
    Cpv: Cpv.default,
    Rpv: Rpv.default,
    aoUnstressed: aoUnstressed.default,
    paUnstressed: paUnstressed.default,
    pvUnstressedBase: pvUnstressedBase.default,
    venousTone: venousTone.default,
    aorticRForward: aorticRForward.default,
    aorticRRegurg: aorticRRegurg.default,
    mitralRForward: mitralRForward.default,
    mitralRRegurg: mitralRRegurg.default,
    tricuspidRForward: tricuspidRForward.default,
    tricuspidRRegurg: tricuspidRRegurg.default,
    pulmonicRForward: pulmonicRForward.default,
    pulmonicRRegurg: pulmonicRRegurg.default,
  };
}

export type SimParams = ReturnType<typeof defaultParams>;

/** Volume/s injetado no compartimento venoso sistêmico (bolus de fluido — recurso de teste/UI, não parâmetro fisiológico fixo). */
export type BolusInjection = { atTime: s; volumeMl: mL };
