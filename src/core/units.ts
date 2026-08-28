/**
 * Unidades canônicas do simulador (ver MODEL.md Seção 0).
 *
 * Pressão: mmHg · Volume: mL · Tempo: s · Fluxo: mL/s
 * Elastância: mmHg/mL · Complacência: mL/mmHg · Resistência: mmHg·s/mL
 *
 * Decisão de tipos (ver PROMPT.md Seção 9 — "type mmHg = number, ou branded
 * types"): usamos aliases simples (não branded types). Um branded type
 * impediria trocar `mmHg` por `mL` em tempo de compilação, mas exigiria
 * casts em toda a aritmética do laço quente do integrador (RK4, milhares de
 * passos/s) — custo real de performance e legibilidade no código que mais
 * roda. Os aliases abaixo documentam a unidade esperada em cada assinatura
 * de função (o `core` inteiro, `params.ts` incluído), pegando erros de
 * unidade em code review e no uso da API pública; a aritmética interna do
 * integrador trabalha com `number`/`Float64Array` puros por performance.
 */

export type mmHg = number;
export type mL = number;
export type s = number;
export type mL_per_s = number;
/** Elastância: mmHg/mL */
export type mmHg_per_mL = number;
/** Complacência: mL/mmHg */
export type mL_per_mmHg = number;
/** Resistência: mmHg·s/mL */
export type mmHg_s_per_mL = number;
/** Inertância: mmHg·s²/mL (reservado — não usado na Fase 1, ver MODEL.md 2.2) */
export type mmHg_s2_per_mL = number;
/** Constante de rigidez exponencial da EDPVR: 1/mL */
export type per_mL = number;
/** Condutância (inclinação da curva P-Q de um dispositivo de suporte circulatório, Fase 6): mL/s por mmHg */
export type mL_per_s_per_mmHg = number;

/**
 * Conversão de resistência de mmHg·s/mL (unidade canônica) para
 * dyn·s·cm⁻⁵. Ver MODEL.md Seção 0 e decisão D1.
 */
export function resistanceToDynSCm5(r: mmHg_s_per_mL): number {
  return r * 1333;
}

/**
 * Conversão de resistência calculada do jeito clínico direto —
 * R = ΔP[mmHg] / DC[L/min], resultado em mmHg·min/L (Unidade Wood) — para
 * dyn·s·cm⁻⁵. Ver MODEL.md Seção 0 e decisão D1: este é um fator diferente
 * do de `resistanceToDynSCm5`, porque a unidade de entrada é diferente
 * (mmHg·min/L, não mmHg·s/mL).
 */
export function woodUnitsToDynSCm5(rWood: number): number {
  return rWood * 80;
}

/** mmHg·s/mL → Unidade Wood (mmHg·min/L). */
export function resistanceToWoodUnits(r: mmHg_s_per_mL): number {
  return r * 0.06;
}

/** Unidade Wood (mmHg·min/L) → mmHg·s/mL (unidade canônica). */
export function woodUnitsToResistance(rWood: number): mmHg_s_per_mL {
  return rWood / 0.06;
}

/**
 * Energia de área P-V (mmHg·mL) → Joules. Confirmado em Suga 1981 (ver
 * MODEL.md Seção 6): 1 mmHg·mL = 1,333×10⁻⁴ J.
 */
export function pvAreaToJoules(mmHgMl: number): number {
  return mmHgMl * 1.333e-4;
}
