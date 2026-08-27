/**
 * Válvulas — diodo com resistência. Ver MODEL.md Seção 2.1.
 *
 * Q = max(0, ΔP) / R_forward         (sentido anterógrado)
 * Q = min(0, ΔP) / R_regurg          (sentido retrógrado, se R_regurg finito)
 *
 * Sem inertância na Fase 1 (MODEL.md 2.2 documenta `L` para a via aórtica,
 * mas o escopo aprovado da Fase 1 — ARCHITECTURE.md Seção 7 — não inclui;
 * fica para uma fase seguinte).
 */

import type { mL_per_s, mmHg, mmHg_s_per_mL } from "./units.ts";

/**
 * Fluxo através de uma válvula diodo-resistiva.
 * `pUpstream`/`pDownstream` são as pressões a montante/jusante no sentido
 * anterógrado fisiológico da válvula. Retorna fluxo positivo = anterógrado.
 */
export function valveFlow(
  pUpstream: mmHg,
  pDownstream: mmHg,
  rForward: mmHg_s_per_mL,
  rRegurg: mmHg_s_per_mL,
): mL_per_s {
  const dp = pUpstream - pDownstream;
  return dp >= 0 ? dp / rForward : dp / rRegurg;
}
