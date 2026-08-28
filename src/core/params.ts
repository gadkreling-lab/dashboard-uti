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
  mL_per_s,
  mL_per_s_per_mmHg,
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
// Interdependência ventricular, pericárdio, pressão intratorácica
// (MODEL.md Seções 4.2–4.4, Fase 3).
// ---------------------------------------------------------------------------

/**
 * Rigidez da "mola" septal (decisão D7 — mola linear, não TVE septal
 * completa; ver interdependence.ts). Nota de calibração: valores baixos
 * (testados até ~5) deixam o septo "mole" demais — ele absorve boa parte
 * do gradiente de pressão VE-VD *normal* de cada batimento (não só
 * sobrecargas anormais), produzindo deslocamentos septais de dezenas de
 * mL e quebrando o regime calibrado da Fase 2 (instabilidade numérica
 * abaixo de ~Ees_spt=10). `Ees_spt=80` foi escolhido por manter
 * PAS/PAD/DC/EF e SV_VE≈SV_VD dentro de ~1% dos valores calibrados da
 * Fase 2 (interdependência quase inerte no regime normal — MODEL.md 4.2
 * descreve o mecanismo como relevante para desvios *agudos* de carga, não
 * para a assimetria normal VE/VD de cada batimento) enquanto ainda produz
 * deslocamento septal visível sob sobrecarga de volume do VD.
 */
export const Ees_spt: ParamSpec<mmHg_per_mL> = spec(
  80,
  10,
  300,
  "mmHg/mL",
  "MODEL.md 4.2 — calibrado empiricamente na Fase 3 (ver nota acima) para produzir interdependência qualitativamente visível sem desestabilizar o regime calibrado da Fase 2",
);

/**
 * Nota de calibração — `P0p`/`λp` (Fase 3): a combinação documentada em
 * MODEL.md 7.3 (`P0p=0,2`, `λp=0,02`, na mesma ordem de grandeza da EDPVR
 * de câmara individual) desestabiliza o RK4 de passo fixo assim que o
 * volume cardíaco total ultrapassa `V0p` por uma margem modesta — a
 * exponencial do pericárdio soma **os 4 volumes de câmara simultaneamente**
 * (ao contrário da EDPVR, que depende só do volume da própria câmara), o
 * que cria um acoplamento muito mais "rígido" (Jacobiano com contribuição
 * em todas as 4 equações de estado a partir do mesmo termo) do que
 * qualquer EDPVR isolada. Investigado isolando cada mecanismo novo da Fase
 * 3 (interdependência septal, pericárdio, suavização de válvula) — só o
 * pericárdio, isolado, já reproduz a instabilidade; aumentar `Ees_spt`
 * (deixando o septo quase rígido) não resolve. `λp` foi recalibrado para
 * `200` (10× mais suave) para manter a derivada da exponencial dentro do
 * regime que o RK4 consegue integrar de forma estável — ver também a
 * suavização introduzida em `valves.ts` (o gradiente atrioventricular
 * fica perto de zero sob restrição pericárdica, expondo o "canto" do
 * modelo de válvula diodo que já era uma fragilidade conhecida, ver
 * `LIMITATIONS.md`). Consequência aceita: o sinal fisiológico do
 * pericárdio fica mais gradual (menos "explosivo") do que uma calibração
 * ingênua daria — ainda assim produz a assinatura qualitativa esperada
 * (queda de SV + convergência das 4 pressões diastólicas, ver
 * `closedLoopFase3.test.ts`).
 */
export const P0p: ParamSpec<mmHg> = spec(
  0.2,
  0.05,
  1.0,
  "mmHg",
  "MODEL.md 7.3 — fator de escala da pressão pericárdica exponencial",
);
export const lambdaP: ParamSpec<per_mL> = spec(
  200,
  100,
  400,
  "1/mL",
  "MODEL.md 7.3 documenta 0,02 (mesma ordem da EDPVR de câmara), mas isso desestabiliza o RK4 de passo fixo (ver nota de calibração acima) — recalibrado para 200 na Fase 3",
);
/** Volume cardíaco total (4 câmaras) acima do qual o pericárdio começa a restringir de forma perceptível. */
export const V0p: ParamSpec<mL> = spec(
  450,
  200,
  700,
  "mL",
  "Calibrado empiricamente na Fase 3 para que o pericárdio seja quase inativo no regime normal da Fase 2 e engaje visivelmente com sobrecarga de volume/efusão — ordem de grandeza consistente com Spotnitz & Kaiser via Glantz & Parmley 1978 (contribuição pericárdica ~metade da rigidez diastólica aparente total)",
);
/**
 * Volume de fluido no saco pericárdico (slider de tamponamento) — não é
 * sangue circulante, só comprime o coração. Faixa 0–500 mL: até a Fase 4
 * era um limite numérico (acima disso o RK4 divergia mesmo com `λp`
 * recalibrado) — corrigido na raiz por `guardFlow` (`circulation.ts`,
 * MODEL.md 6/D10; testado estável até 1000 mL). A faixa do slider
 * permanece 0–500 mL por ser já um derrame pericárdico clinicamente
 * extremo, suficiente para demonstrar tamponamento qualitativamente — não
 * por limite numérico.
 */
export const pericardialEffusionMl: ParamSpec<mL> = spec(
  0,
  0,
  500,
  "mL",
  "MODEL.md 4.3 — 0 = sem efusão; valores altos simulam tamponamento pericárdico (faixa do slider limitada por realismo clínico, não por estabilidade numérica desde guardFlow — ver nota de calibração acima)",
);

export type PthMode = "spontaneous" | "peep";
export const pthModeDefault: PthMode = "spontaneous";

export const pthBaseline: ParamSpec<mmHg> = spec(
  0,
  -10,
  5,
  "mmHg",
  "MODEL.md 7.3 — 0 = referência atmosférica basal antes da oscilação respiratória",
);
export const pthAmplitude: ParamSpec<mmHg> = spec(
  0,
  0,
  15,
  "mmHg",
  "Amplitude da oscilação de Pth na ventilação espontânea — 0 = inerte por default (preserva o regime basal calibrado nas Fases 1/2, MODEL.md 7.3 'Pth basal=0'); ordem de grandeza clássica de swing pleural inspiratório ao ligar (~3-6 mmHg)",
);
export const respRate: ParamSpec<number> = spec(
  14,
  6,
  40,
  "resp/min",
  "Frequência respiratória — padrão clínico de repouso",
);
export const peepLevel: ParamSpec<mmHg> = spec(
  0,
  0,
  30,
  "mmHg",
  "MODEL.md 7.3 — degrau positivo constante ('retangular simplificada', suficiente para o teste de validação: ↑Pth → ↓SV com pressões medidas de enchimento ↑ e transmurais ↓)",
);

// ---------------------------------------------------------------------------
// MVO2 — MODEL.md Seção 6. Constantes caninas (Khalafbeigui/Suga/Sagawa
// 1979, Suga/Hayashi/Shirahata 1981, mesmos 13 corações replicados nos dois
// artigos) — rotuladas na UI como "canino, não normalizado por BSA humana".
// Forma primária: MVO2 = a·PVA + b (2 parâmetros, com suporte de regressão
// direto). A decomposição de 3 termos do PROMPT.md fica como possível flag
// pedagógica futura, não implementada agora (ver MODEL.md 6, "tensão real
// na literatura").
// ---------------------------------------------------------------------------

export const mvo2A: ParamSpec<number> = spec(
  1.53e-5,
  1.3e-5,
  2.0e-5,
  "mL O2/(mmHg·mL)",
  "MODEL.md 6 — valor replicado em Khalafbeigui/Suga/Sagawa 1979 e Suga/Hayashi/Shirahata 1981 (mesmos 13 corações), preferido sobre 1,64×10⁻⁵ (subconjunto menor de 10 corações, só no artigo de 1981)",
);
export const mvo2B: ParamSpec<number> = spec(
  0.017,
  0.01,
  0.025,
  "mL O2/batimento",
  "MODEL.md 6 — média dos dois interceptos replicados (0,015 e 0,019), sem correlação estabelecida com Ees em nenhuma das duas fontes",
);

// ---------------------------------------------------------------------------
// Suporte circulatório mecânico (MODEL.md 4.5, Fase 6 — PROMPT.md Seção 8,
// "opcional" no texto original, tornada obrigatória por emenda de escopo
// aprovada após a Fase 1, ver "Emendas ao escopo original" no topo de
// MODEL.md). Cada dispositivo como fonte/dreno de fluxo com sua própria
// curva P-Q (Impella/ECMO) ou como deslocamento de volume sincronizado ao
// ciclo (IABP) — ver `devices.ts`. Flags `*Enabled` são booleanas simples
// (não `ParamSpec` — a UI usa checkbox, não slider; default sempre `false`
// para não alterar o regime calibrado quando o dispositivo não está em
// uso, mesmo princípio já usado em `pthAmplitude`/Fase 3).
// ---------------------------------------------------------------------------

export const iabpEnabled = false;
/**
 * Volume de deslocamento do balão (stroke volume) — faixa clínica típica
 * de balões intra-aórticos adultos, 30-50 mL (Datascope/Maquet, capacidade
 * nominal 30-50cc conforme tamanho do paciente).
 */
export const iabpVolumeMl: ParamSpec<mL> = spec(
  40,
  0,
  60,
  "mL",
  "MODEL.md 4.5 — capacidade nominal típica de balão intra-aórtico adulto (30-50 mL)",
);

export const impellaEnabled = false;
/**
 * Fluxo máximo a gradiente zero (curva P-Q simplificada, linear —
 * `Q = max(0, Q0 − k·ΔP)`). Default ≈ Impella CP (débito máximo ~3,5 L/min
 * = 58,3 mL/s).
 */
export const impellaQ0: ParamSpec<mL_per_s> = spec(
  58,
  0,
  100,
  "mL/s",
  "MODEL.md 4.5 — Impella CP, débito máximo ~3,5 L/min a gradiente de pressão zero; faixa até ~100 mL/s cobre a família Impella 5.0/5.5",
);
export const impellaK: ParamSpec<mL_per_s_per_mmHg> = spec(
  0.2,
  0.05,
  0.6,
  "mL/s/mmHg",
  "MODEL.md 4.5 — inclinação simplificada (linear) da curva P-Q de uma bomba axial na faixa operacional clínica; não é a curva do fabricante, é uma aproximação didática",
);

export const ecmoEnabled = false;
/** Fluxo máximo a gradiente zero. Default ≈ 4 L/min, débito típico de ECMO VA em adulto. */
export const ecmoQ0: ParamSpec<mL_per_s> = spec(
  67,
  0,
  120,
  "mL/s",
  "MODEL.md 4.5 — débito típico de ECMO VA em adulto, 3-6 L/min; faixa até 120 mL/s (~7,2 L/min) cobre suporte de alto fluxo",
);
export const ecmoK: ParamSpec<mL_per_s_per_mmHg> = spec(
  0.15,
  0.05,
  0.5,
  "mL/s/mmHg",
  "MODEL.md 4.5 — inclinação simplificada (linear) da curva P-Q de uma bomba centrífuga na faixa operacional clínica; aproximação didática, não a curva do fabricante",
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
    Ees_spt: Ees_spt.default,
    P0p: P0p.default,
    lambdaP: lambdaP.default,
    V0p: V0p.default,
    pericardialEffusionMl: pericardialEffusionMl.default,
    pthMode: pthModeDefault,
    pthBaseline: pthBaseline.default,
    pthAmplitude: pthAmplitude.default,
    respRate: respRate.default,
    peepLevel: peepLevel.default,
    mvo2A: mvo2A.default,
    mvo2B: mvo2B.default,
    iabpEnabled,
    iabpVolumeMl: iabpVolumeMl.default,
    impellaEnabled,
    impellaQ0: impellaQ0.default,
    impellaK: impellaK.default,
    ecmoEnabled,
    ecmoQ0: ecmoQ0.default,
    ecmoK: ecmoK.default,
  };
}

export type SimParams = ReturnType<typeof defaultParams>;

/** Volume/s injetado no compartimento venoso sistêmico (bolus de fluido — recurso de teste/UI, não parâmetro fisiológico fixo). */
export type BolusInjection = { atTime: s; volumeMl: mL };
