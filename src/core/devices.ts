/**
 * Suporte circulatório mecânico — Fase 6 (PROMPT.md Seção 8, "opcional" no
 * texto original, tornada obrigatória por emenda de escopo aprovada após a
 * Fase 1, ver "Emendas ao escopo original" em MODEL.md). Cada dispositivo
 * como fonte/dreno de fluxo com sua própria curva P-Q — nenhum dispositivo
 * é um novo compartimento de estado, só termos adicionais nas equações de
 * fluxo/pressão já existentes (ver `circulation.ts`).
 */

import { activation, type ActivationParams } from "./chambers.ts";
import type { SimParams } from "./params.ts";
import type { mL, mL_per_s, mmHg, s } from "./units.ts";

/**
 * IABP (balão intra-aórtico) — contrapulsação: infla na diástole (aumenta
 * a pressão diastólica aórtica, "augmentation", melhora perfusão
 * coronariana), desinfla logo antes da sístole (reduz a pós-carga que o
 * VE enxerga no início da ejeção). Modelado como **deslocamento de
 * volume** dentro do compartimento aórtico, não como sangue circulante —
 * por isso não entra em `derivatives()` como um fluxo (não participa da
 * conservação de volume de sangue); entra diretamente na equação de
 * pressão do compartimento aórtico (`pArterial`), como um volume "virtual"
 * que pressuriza o compartimento sem mudar `V_ao`.
 *
 * Sincronizado ao ciclo cardíaco através da mesma `e(t)` já usada para a
 * ativação ventricular (double-Hill ou seno — MODEL.md 1.4): infla quando
 * `e(t)` está baixo (diástole), desinfla quando `e(t)` sobe (sístole).
 * `V_balão(t) = V_max·(1 − e(t))` — forma simples que captura a assinatura
 * qualitativa de contrapulsação sem precisar de um gerador de forma de
 * onda dedicado ao balão.
 */
export function iabpBalloonVolume(
  t: s,
  activationParams: ActivationParams,
  p: SimParams,
): mL {
  if (!p.iabpEnabled) return 0;
  const e = activation(t, activationParams);
  return p.iabpVolumeMl * (1 - e);
}

/**
 * Impella — bomba axial percutânea que drena o VE e devolve à aorta,
 * contornando a valva aórtica. Curva P-Q simplificada e linear (forma
 * padrão de bombas centrífugas/axiais dentro da faixa operacional
 * clínica, não a curva exata do fabricante):
 *
 *   Q = max(0, Q0 − k·(P_ao − P_ve))
 *
 * `Q0` = fluxo máximo a gradiente zero; `k` = quanto o fluxo cai por mmHg
 * de gradiente contra a bomba. `max(0, ...)` — a bomba não reverte de
 * sentido (sempre VE→Ao quando ligada).
 */
export function impellaFlow(pVe: mmHg, pAo: mmHg, p: SimParams): mL_per_s {
  if (!p.impellaEnabled) return 0;
  return Math.max(0, p.impellaQ0 - p.impellaK * (pAo - pVe));
}

/**
 * ECMO VA (veno-arterial) — drena o compartimento venoso sistêmico
 * (canulação venosa central) e devolve ao compartimento arterial sistêmico
 * (canulação arterial periférica), contornando o coração inteiro. Mesma
 * forma de curva P-Q simplificada e linear do Impella.
 */
export function ecmoFlow(pSv: mmHg, pAo: mmHg, p: SimParams): mL_per_s {
  if (!p.ecmoEnabled) return 0;
  return Math.max(0, p.ecmoQ0 - p.ecmoK * (pAo - pSv));
}
