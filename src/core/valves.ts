/**
 * Válvulas — diodo com resistência. Ver MODEL.md Seção 2.1.
 *
 * Q = max(0, ΔP) / R_forward         (sentido anterógrado)
 * Q = min(0, ΔP) / R_regurg          (sentido retrógrado, se R_regurg finito)
 *
 * Sem inertância na Fase 1 (MODEL.md 2.2 documenta `L` para a via aórtica,
 * mas o escopo aprovado da Fase 1 — ARCHITECTURE.md Seção 7 — não inclui;
 * fica para uma fase seguinte).
 *
 * Suavização numérica (introduzida na Fase 3): a condutância (1/R) troca de
 * `1/R_forward` para `1/R_regurg` por um blend sigmoide em torno de
 * `ΔP=0`, em vez de uma chave abrupta. Nas Fases 1/2 a chave abrupta nunca
 * chegou a importar na prática (o gradiente transvalvar normal fica bem
 * longe de zero na maior parte do ciclo) — mas a partir da Fase 3, a
 * restrição pericárdica (MODEL.md 4.3) pode comprimir os gradientes
 * atrioventriculares perto de zero por trechos sustentados do ciclo
 * (tamponamento, sobrecarga extrema de volume), e a derivada da condutância
 * tem um salto de ~5 ordens de grandeza em `R_forward` (~0,004) vs.
 * `R_regurg` (~1000) exatamente onde a trajetória passa a ficar — isso
 * desestabiliza o RK4 de passo fixo (investigado empiricamente: instável
 * mesmo variando `dt` numa faixa ampla e os parâmetros do pericárdio
 * isoladamente, ver nota de calibração em `params.ts`). `VALVE_SMOOTH_MMHG`
 * é a largura da transição — pequena o bastante (0,1 mmHg) para não mudar
 * o comportamento validado nas Fases 1/2 (gradientes normais ficam ordens
 * de grandeza acima disso), grande o bastante para remover o "canto" que
 * quebrava a integração.
 */

import type { mL_per_s, mmHg, mmHg_s_per_mL } from "./units.ts";

const VALVE_SMOOTH_MMHG = 0.1;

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
  const gForward = 1 / rForward;
  const gRegurg = 1 / rRegurg;
  const blend = 1 / (1 + Math.exp(-dp / VALVE_SMOOTH_MMHG));
  const conductance = gRegurg + (gForward - gRegurg) * blend;
  return dp * conductance;
}
