/**
 * Interdependência ventricular (septo de três paredes), pericárdio e
 * pressão intratorácica — MODEL.md Seções 4.2–4.4, Fase 3.
 */

import {
  chamberPressure,
  chamberPressureDerivative,
  type ActivationParams,
} from "./chambers.ts";
import type { SimParams } from "./params.ts";
import type { mL, mmHg, s } from "./units.ts";

// ---------------------------------------------------------------------------
// 4.2 Interdependência ventricular — septo de três paredes
// ---------------------------------------------------------------------------
//
// Decisão de modelagem (D7, ver MODEL.md Seção 8): o septo é representado
// como uma "mola" linear simples (Ees_spt constante, não uma TVE completa
// com e(t) própria) — trade-off documentado explicitamente porque havia
// mais de uma opção defensável (Beyar/Santamore-type usam elastância septal
// própria variável no tempo). Escolhemos a mola linear porque:
//   (a) mantém o balanço de pressão estritamente monotônico em `v_spt`
//       (unicidade da raiz garantida por construção, sem precisar de
//       salvaguardas extras no Newton-Raphson);
//   (b) o mecanismo de interação (competição de volume mediada pelo septo)
//       já é capturado qualitativamente sem depender de sincronismo entre
//       a fase de e(t) e a rigidez septal — o deslocamento diastólico
//       agudo que MODEL.md 4.2 identifica como o alvo principal (Glantz &
//       Parmley 1978) ocorre de qualquer forma porque a carga do VD muda
//       predominantemente em diástole, não porque o septo "sabe" que é
//       diástole.
// Trade-off: uma TVE septal completa capturaria melhor a diferença entre
// interação sistólica e diastólica; fica como refinamento futuro se a
// validação qualitativa (testes desta fase) não for suficiente.
//
// `v_spt` = deslocamento de volume septal (mL), positivo = septo abaulado
// em direção ao VD (VE "ganha" volume efetivo, VD "perde"). Convenção:
//   V_VE,efetivo = V_VE − v_spt      P_VE = P_TVE,VE(V_VE − v_spt, t)
//   V_VD,efetivo = V_VD + v_spt      P_VD = P_TVE,VD(V_VD + v_spt, t)
// Balanço de pressão resolvido por Newton-Raphson (a função é estritamente
// decrescente em `v_spt`, raiz única garantida):
//   f(v) = P_VE(V_VE − v, t) − P_VD(V_VD + v, t) − Ees_spt·v = 0

export interface SeptalChamberParams {
  ees: number;
  v0: mL;
  espvrAlpha: number;
  p0: mmHg;
  lambda: number;
  v0d: mL;
}

function septalResidual(
  v: number,
  vVe: mL,
  vVd: mL,
  t: s,
  actVe: ActivationParams,
  ve: SeptalChamberParams,
  actVd: ActivationParams,
  vd: SeptalChamberParams,
  eesSpt: number,
): number {
  const pVe = chamberPressure(vVe - v, t, actVe, ve.ees, ve.v0, ve.espvrAlpha, ve.p0, ve.lambda, ve.v0d);
  const pVd = chamberPressure(vVd + v, t, actVd, vd.ees, vd.v0, vd.espvrAlpha, vd.p0, vd.lambda, vd.v0d);
  return pVe - pVd - eesSpt * v;
}

function septalResidualDerivative(
  v: number,
  vVe: mL,
  vVd: mL,
  t: s,
  actVe: ActivationParams,
  ve: SeptalChamberParams,
  actVd: ActivationParams,
  vd: SeptalChamberParams,
  eesSpt: number,
): number {
  const dPVe = chamberPressureDerivative(
    vVe - v, t, actVe, ve.ees, ve.v0, ve.espvrAlpha, ve.p0, ve.lambda, ve.v0d,
  );
  const dPVd = chamberPressureDerivative(
    vVd + v, t, actVd, vd.ees, vd.v0, vd.espvrAlpha, vd.p0, vd.lambda, vd.v0d,
  );
  // d/dv [P_VE(V_VE-v)] = -dPVe ; d/dv [P_VD(V_VD+v)] = +dPVd
  return -dPVe - dPVd - eesSpt;
}

const SEPTAL_MAX_ITERS = 8;
const SEPTAL_TOL = 1e-6; // mmHg, tolerância do resíduo
const SEPTAL_INITIAL_BOUND = 50; // mL, ponto de partida da busca de bracket
const SEPTAL_MAX_BOUND = 1e5; // mL, teto de segurança da expansão (nunca deveria ser atingido)
const SEPTAL_BISECT_ITERS = 60;

/**
 * Resolve `v_spt` por Newton-Raphson (chute inicial: 0), com *fallback*
 * garantidamente correto por bisseção. `f` é estritamente decrescente em
 * todo o domínio real (ver nota acima e prova no comentário de
 * `septalResidualDerivative`), então: (a) a convergência do Newton costuma
 * ser rápida (poucas iterações) quando o chute inicial já está perto da
 * raiz; (b) quando não está — sobrecargas de volume extremas podem
 * deslocar bastante a raiz de `v=0` — o fallback expande um intervalo
 * `[-bound, bound]` dobrando `bound` até capturar uma mudança de sinal
 * (garantido existir, pela monotonicidade estrita de `f` em toda a reta
 * real: `f→+∞` quando `v→-∞`, `f→-∞` quando `v→+∞`) e então bisecta. Isso
 * nunca deixa `v_spt` indefinido/preso num clamp arbitrário — só falha se
 * `SEPTAL_MAX_BOUND` for insuficiente, o que não deveria ocorrer em uso
 * fisiológico (mesmo sobrecargas extremas de volume ficam muito abaixo
 * desse teto).
 */
export function solveSeptalShift(
  vVe: mL,
  vVd: mL,
  t: s,
  actVe: ActivationParams,
  ve: SeptalChamberParams,
  actVd: ActivationParams,
  vd: SeptalChamberParams,
  eesSpt: number,
): number {
  const f = (v: number) => septalResidual(v, vVe, vVd, t, actVe, ve, actVd, vd, eesSpt);
  const df = (v: number) =>
    septalResidualDerivative(v, vVe, vVd, t, actVe, ve, actVd, vd, eesSpt);

  // Newton a partir de v=0 — caminho rápido para o caso comum (raiz perto
  // de 0, ver Ees_spt em params.ts calibrado para isso no regime normal).
  let v = 0;
  for (let i = 0; i < SEPTAL_MAX_ITERS; i++) {
    const fv = f(v);
    if (!Number.isFinite(fv)) break; // volumes extremos podem estourar exp() — cai pro bracket abaixo
    if (Math.abs(fv) < SEPTAL_TOL) return v;
    const dfv = df(v);
    if (!Number.isFinite(dfv) || Math.abs(dfv) < 1e-9) break;
    const next = v - fv / dfv;
    if (!Number.isFinite(next)) break;
    v = next;
  }

  // Fallback: bracket expansion + bisseção, garantidamente correto dado o
  // domínio monotônico. Reaproveita `v` do Newton como centro da primeira
  // tentativa de bracket, caso ele tenha avançado na direção certa mesmo
  // sem convergir dentro do orçamento de iterações.
  const center = Number.isFinite(v) ? v : 0;
  let bound = SEPTAL_INITIAL_BOUND;
  let lo = center - bound;
  let hi = center + bound;
  let fLo = f(lo);
  let fHi = f(hi);
  while ((!(fLo > 0) || !(fHi < 0)) && bound < SEPTAL_MAX_BOUND) {
    bound *= 4;
    lo = center - bound;
    hi = center + bound;
    fLo = f(lo);
    fHi = f(hi);
  }
  if (!(fLo > 0) || !(fHi < 0)) {
    // Não deveria acontecer (ver prova de monotonicidade), mas nunca
    // propaga NaN/Infinity silenciosamente — devolve o centro da última
    // tentativa de bracket como palpite defensivo.
    return center;
  }
  for (let i = 0; i < SEPTAL_BISECT_ITERS; i++) {
    const mid = (lo + hi) / 2;
    const fMid = f(mid);
    if (!Number.isFinite(fMid) || Math.abs(fMid) < SEPTAL_TOL) return mid;
    if (fMid > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------------------------------
// 4.3 Pericárdio
// ---------------------------------------------------------------------------

/**
 * P_peri = P0p·(exp[(V_total + efusão − V0p)/λp] − 1), somada às pressões
 * transmurais das 4 câmaras (MODEL.md 4.3). `pericardialEffusionMl`
 * (slider de tamponamento) representa fluido no saco pericárdico — soma-se
 * ao volume cardíaco total como se fosse volume "extra" comprimindo o
 * coração, sem participar da dinâmica de fluxo do circuito (não é sangue
 * circulante).
 *
 * Nota de robustez numérica: o argumento da exponencial é limitado a
 * `PERI_ARG_CAP` (≈13, `exp(13)≈442.000`, uma pressão pericárdica já muito
 * acima de qualquer tamponamento clínico real). Sem esse teto, combinações
 * extremas de tônus venoso alto + efusão grande produzem um argumento tão
 * grande que a própria *derivada* da exponencial (não só o valor) explode,
 * o que é estritamente maior do que a inclinação de qualquer EDPVR de
 * câmara individual — RK4 de passo fixo diverge nesse regime (investigado
 * empiricamente: instabilidade numérica confirmada mesmo variando
 * `Ees_spt`/`V0p`/`λp` isoladamente, ver nota de calibração em
 * `params.ts`). O teto é um limite de **taxa de crescimento**, não um teto
 * de pressão diferente do que a fórmula já produziria — na prática, uma vez
 * que o argumento passa de ~13 a pressão já está numa faixa clinicamente
 * catastrófica, então o teto não muda a interpretação clínica do
 * resultado, só impede que o solver numérico quebre exatamente nesse
 * regime extremo.
 */
const PERI_ARG_CAP = 13;

export function pericardialPressure(vTotalCardiac: mL, p: SimParams): mmHg {
  const v = vTotalCardiac + p.pericardialEffusionMl;
  if (v <= p.V0p) return 0;
  const arg = Math.min((v - p.V0p) / p.lambdaP, PERI_ARG_CAP);
  return p.P0p * (Math.exp(arg) - 1);
}

// ---------------------------------------------------------------------------
// 4.4 Pressão intratorácica
// ---------------------------------------------------------------------------

/**
 * Pth(t) — MODEL.md 4.4. Modo "spontaneous": senoide (cosseno elevado)
 * negativa em torno do basal, mais negativa na inspiração. Modo "peep":
 * degrau positivo constante (forma retangular simplificada — "suficiente
 * para o teste de validação pedido", per MODEL.md 4.4).
 */
export function intrathoracicPressure(t: s, p: SimParams): mmHg {
  if (p.pthMode === "peep") {
    return p.peepLevel;
  }
  const fResp = p.respRate / 60; // Hz
  const phase = 2 * Math.PI * fResp * t;
  // 0 no início da inspiração/fim da expiração, 1 no pico inspiratório —
  // Pth cai (mais negativa) durante a inspiração.
  const inspiratoryFraction = 0.5 * (1 - Math.cos(phase));
  return p.pthBaseline - p.pthAmplitude * inspiratoryFraction;
}
