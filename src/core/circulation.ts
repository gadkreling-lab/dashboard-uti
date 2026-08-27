/**
 * Circuito fechado da Fase 3: 4 câmaras (VE, VD, AE, AD) com interdependência
 * ventricular via septo (MODEL.md 4.2), pericárdio (4.3) e pressão
 * intratorácica/transmural-vs-medida (4.4), 4 válvulas (mitral, aórtica,
 * tricúspide, pulmonar), Windkessel sistêmico de 3 elementos (Zc, Ca, Rp),
 * Windkessel pulmonar de 2 elementos (RpPulm, CaPulm — sem Zc próprio
 * documentado, MODEL.md 3.3), e compartimentos venosos sistêmico/pulmonar
 * com volume estressado/não-estressado (MODEL.md 3.2–3.4).
 *
 * Topologia (conservação de volume garantida por construção — cada fluxo
 * aparece com sinais opostos em exatamente duas derivadas de estado):
 *
 *   V_pv --[Rpv]--> AE --[mitral]--> VE --[aórtica+Zc]--> V_ao --[Rp]-->
 *   V_sv --[Rv]--> AD --[tricúspide]--> VD --[pulmonar]--> V_pa --[RpPulm]--> V_pv
 *
 * Referencial de pressão (MODEL.md 4.4): câmaras e vasculatura pulmonar são
 * estruturas intratorácicas — a pressão que a relação TVE/Windkessel produz
 * é "transmural" (referenciada ao espaço intratorácico via pericárdio); a
 * pressão "medida" (o que um cateter zerado à atmosfera mostraria) soma
 * `Pth`. O compartimento arterial/venoso sistêmicos (`V_ao`, `V_sv`) são
 * tratados como extratorácicos (simplificação — a maior parte de cada leito
 * está fora do tórax) e por isso não recebem `Pth`. Isso significa que só
 * os dois fluxos que cruzam a fronteira torácica — retorno venoso
 * (`V_sv` → AD) e ejeção aórtica (VE → `V_ao`) — precisam somar `Pth` no
 * lado intratorácico para ficar na mesma referência do lado extratorácico;
 * os demais fluxos (mitral, tricúspide, pulmonar, `qPulmPeripheral`,
 * `qPulmVenous`, `qSystemic`) conectam dois pontos do mesmo referencial e
 * `Pth` cancela identicamente na diferença de pressão.
 */

import {
  activation,
  chamberPressure,
  type ActivationParams,
} from "./chambers.ts";
import {
  intrathoracicPressure,
  pericardialPressure,
  solveSeptalShift,
  type SeptalChamberParams,
} from "./interdependence.ts";
import type { SimParams } from "./params.ts";
import {
  IDX_V_AD,
  IDX_V_AE,
  IDX_V_AO,
  IDX_V_PA,
  IDX_V_PV,
  IDX_V_SV,
  IDX_V_VD,
  IDX_V_VE,
  type StateVector,
} from "./state.ts";
import type { mL, mL_per_s, mmHg, s } from "./units.ts";
import { valveFlow } from "./valves.ts";

export function activationParamsFrom(p: SimParams): ActivationParams {
  return {
    shape: p.activationShape,
    heartRate: p.heartRate,
    tsysK: p.tsysK,
    m1: p.doubleHillM1,
    m2: p.doubleHillM2,
  };
}

export function activationParamsAtrialFrom(p: SimParams): ActivationParams {
  return { ...activationParamsFrom(p), phaseAdvance: p.avDelay };
}

/** Reexportado para quem só precisa de e(t) (ex.: UI mostrando a fase do ciclo). */
export { activation };

function veSeptalParams(p: SimParams): SeptalChamberParams {
  return {
    ees: p.Ees_VE,
    v0: p.V0_VE,
    espvrAlpha: p.espvrNonlinearAlpha,
    p0: p.P0_VE,
    lambda: p.lambda_VE,
    v0d: p.V0d_VE,
  };
}
function vdSeptalParams(p: SimParams): SeptalChamberParams {
  return {
    ees: p.Ees_VD,
    v0: p.V0_VD,
    espvrAlpha: p.espvrNonlinearAlpha,
    p0: p.P0_VD,
    lambda: p.lambda_VD,
    v0d: p.V0d_VD,
  };
}

/** Pressão do VE sem interdependência septal nem pericárdio (uso: ESPVR/EDPVR "puras" para desenho do loop). */
export function pVentricle(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsFrom(p),
    p.Ees_VE,
    p.V0_VE,
    p.espvrNonlinearAlpha,
    p.P0_VE,
    p.lambda_VE,
    p.V0d_VE,
  );
}

/** Pressão do VD sem interdependência septal nem pericárdio (uso: ESPVR/EDPVR "puras" para desenho do loop). */
export function pRightVentricle(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsFrom(p),
    p.Ees_VD,
    p.V0_VD,
    p.espvrNonlinearAlpha,
    p.P0_VD,
    p.lambda_VD,
    p.V0d_VD,
  );
}

export function pLeftAtrium(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsAtrialFrom(p),
    p.Ees_AE,
    p.V0_AE,
    0,
    p.P0_AE,
    p.lambda_AE,
    p.V0d_AE,
  );
}

export function pRightAtrium(v: number, t: s, p: SimParams): mmHg {
  return chamberPressure(
    v,
    t,
    activationParamsAtrialFrom(p),
    p.Ees_AD,
    p.V0_AD,
    0,
    p.P0_AD,
    p.lambda_AD,
    p.V0d_AD,
  );
}

export function pArterial(vAo: number, p: SimParams): mmHg {
  return (vAo - p.aoUnstressed) / p.Ca;
}

export function pPulmonaryArterial(vPa: number, p: SimParams): mmHg {
  return (vPa - p.paUnstressed) / p.CaPulm;
}

/** Volume não-estressado efetivo de um compartimento venoso, dado o tônus (MODEL.md 3.4). */
export function unstressedEffective(base: number, venousTone: number): number {
  return base * (1 - venousTone);
}

export function pSystemicVenous(vSv: number, p: SimParams): mmHg {
  return (vSv - unstressedEffective(p.svUnstressedBase, p.venousTone)) / p.Csv;
}

export function pPulmonaryVenous(vPv: number, p: SimParams): mmHg {
  return (vPv - unstressedEffective(p.pvUnstressedBase, p.venousTone)) / p.Cpv;
}

export interface InstantaneousQuantities {
  t: s;
  /** Deslocamento de volume septal (mL), MODEL.md 4.2 — positivo = abaulado em direção ao VD. */
  vSpt: mL;
  /** Pressão pericárdica (mmHg), somada às 4 câmaras — MODEL.md 4.3. */
  pPericardial: mmHg;
  /** Pressão intratorácica no instante `t` — MODEL.md 4.4. */
  pth: mmHg;
  /** Pressões transmurais (o que o solver usa internamente, o que define a curva P-V "verdadeira" da câmara). */
  pVe: mmHg;
  pVd: mmHg;
  pAe: mmHg;
  pAd: mmHg;
  /** Pressões medidas (transmural + Pth para as 4 câmaras — o que um cateter zerado à atmosfera leria). */
  pVeMeasured: mmHg;
  pVdMeasured: mmHg;
  pAeMeasured: mmHg;
  pAdMeasured: mmHg;
  pAo: mmHg;
  pSv: mmHg;
  pPa: mmHg;
  pPv: mmHg;
  qMitral: mL_per_s;
  qAo: mL_per_s;
  qSystemic: mL_per_s;
  qVenousReturn: mL_per_s;
  qTricuspid: mL_per_s;
  qPulmonic: mL_per_s;
  qPulmPeripheral: mL_per_s;
  qPulmVenous: mL_per_s;
}

/** Calcula pressões e fluxos instantâneos do sistema, sem alterar o estado. */
export function instantaneousQuantities(
  state: StateVector,
  t: s,
  p: SimParams,
): InstantaneousQuantities {
  const vVe = state[IDX_V_VE];
  const vVd = state[IDX_V_VD];
  const vAe = state[IDX_V_AE];
  const vAd = state[IDX_V_AD];

  // Interdependência ventricular (MODEL.md 4.2): resolve o deslocamento
  // septal por balanço de pressão, depois usa os volumes efetivos
  // ajustados para as pressões "puras" (pré-pericárdio) do VE/VD.
  const actVe = activationParamsFrom(p);
  const actVd = activationParamsFrom(p);
  const vSpt = solveSeptalShift(
    vVe, vVd, t, actVe, veSeptalParams(p), actVd, vdSeptalParams(p), p.Ees_spt,
  );
  const pVePure = pVentricle(vVe - vSpt, t, p);
  const pVdPure = pRightVentricle(vVd + vSpt, t, p);
  const pAePure = pLeftAtrium(vAe, t, p);
  const pAdPure = pRightAtrium(vAd, t, p);

  // Pericárdio (MODEL.md 4.3): soma-se igualmente às 4 câmaras — o volume
  // cardíaco total usa os volumes reais (não ajustados pelo septo, que só
  // redistribui pressão entre VE/VD, não muda volume de sangue nenhum).
  const vTotalCardiac = vVe + vVd + vAe + vAd;
  const pPericardial = pericardialPressure(vTotalCardiac, p);

  const pVe = pVePure + pPericardial;
  const pVd = pVdPure + pPericardial;
  const pAe = pAePure + pPericardial;
  const pAd = pAdPure + pPericardial;

  // Pressão intratorácica (MODEL.md 4.4): soma-se para obter a pressão
  // "medida" das 4 câmaras (estruturas intratorácicas); o compartimento
  // arterial/venoso sistêmicos ficam de fora (extratorácicos, ver nota no
  // topo do arquivo).
  const pth = intrathoracicPressure(t, p);
  const pVeMeasured = pVe + pth;
  const pVdMeasured = pVd + pth;
  const pAeMeasured = pAe + pth;
  const pAdMeasured = pAd + pth;

  const pAo = pArterial(state[IDX_V_AO], p);
  const pSv = pSystemicVenous(state[IDX_V_SV], p);
  const pPa = pPulmonaryArterial(state[IDX_V_PA], p);
  const pPv = pPulmonaryVenous(state[IDX_V_PV], p);

  // Fluxos inteiramente intratorácicos: os dois lados estão no mesmo
  // referencial (transmural), Pth cancela — usa as pressões transmurais
  // diretamente (pVe/pVd/pAe/pAd, não as versões "medidas").
  const qMitral = valveFlow(pAe, pVe, p.mitralRForward, p.mitralRRegurg);
  const qTricuspid = valveFlow(pAd, pVd, p.tricuspidRForward, p.tricuspidRRegurg);
  const qPulmonic = valveFlow(pVd, pPa, p.pulmonicRForward, p.pulmonicRRegurg);
  const qPulmPeripheral = (pPa - pPv) / p.RpPulm;
  const qPulmVenous = (pPv - pAe) / p.Rpv;

  // Fluxos que cruzam a fronteira torácica: o lado intratorácico usa a
  // pressão "medida" (+Pth) para ficar na mesma referência atmosférica do
  // lado extratorácico (Ao, Sv) — é assim que ↑Pth reduz o retorno venoso
  // e a ejeção efetiva mesmo com o solver integrando em termos transmurais.
  const qAo = valveFlow(
    pVeMeasured,
    pAo,
    p.aorticRForward + p.Zc,
    p.aorticRRegurg + p.Zc,
  );
  const qSystemic = (pAo - pSv) / p.Rp;
  const qVenousReturn = (pSv - pAdMeasured) / p.Rv;

  return {
    t,
    vSpt,
    pPericardial,
    pth,
    pVe,
    pVd,
    pAe,
    pAd,
    pVeMeasured,
    pVdMeasured,
    pAeMeasured,
    pAdMeasured,
    pAo,
    pSv,
    pPa,
    pPv,
    qMitral,
    qAo,
    qSystemic,
    qVenousReturn,
    qTricuspid,
    qPulmonic,
    qPulmPeripheral,
    qPulmVenous,
  };
}

/**
 * Derivada do vetor de estado no instante `t`. Escreve em `out` (mesmo
 * tamanho de `state`) para não alocar dentro do laço quente do RK4.
 */
export function derivatives(
  state: StateVector,
  t: s,
  p: SimParams,
  out: StateVector,
): void {
  const q = instantaneousQuantities(state, t, p);

  out[IDX_V_VE] = q.qMitral - q.qAo;
  out[IDX_V_VD] = q.qTricuspid - q.qPulmonic;
  out[IDX_V_AE] = q.qPulmVenous - q.qMitral;
  out[IDX_V_AD] = q.qVenousReturn - q.qTricuspid;
  out[IDX_V_AO] = q.qAo - q.qSystemic;
  out[IDX_V_SV] = q.qSystemic - q.qVenousReturn;
  out[IDX_V_PA] = q.qPulmonic - q.qPulmPeripheral;
  out[IDX_V_PV] = q.qPulmPeripheral - q.qPulmVenous;
}
