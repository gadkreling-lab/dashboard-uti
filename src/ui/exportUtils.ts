/**
 * Exportação (Fase 5, PROMPT.md Seção 6: "PNG do loop e CSV do estado").
 * Tudo client-side — `canvas.toBlob`/`Blob` + link de download temporário,
 * sem servidor, sem dependência nova.
 */

import { findLastClosedCycle } from "../render/canvasPvLoop.ts";
import type { RingBuffer } from "../render/ringBuffer.ts";
import type { SimParams } from "../core/params.ts";
import type { ThrottledMetrics } from "./useSimWorker.ts";
import { dtIntegration } from "../core/params.ts";

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Exporta o `<canvas>` de um painel de loop P-V como PNG. */
export function exportLoopPng(canvas: HTMLCanvasElement, chamberLabel: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    downloadBlob(blob, `loop-pv-${chamberLabel}-${Date.now()}.png`);
  }, "image/png");
}

/**
 * Exporta "o estado" (PROMPT.md 6): as métricas atuais + o traçado
 * completo do último ciclo fechado (VE e VD) — um único CSV com duas
 * seções (métricas como pares chave/valor, depois o traçado com seu
 * próprio cabeçalho de coluna) para ser fácil de levar para uma aula e
 * replotar em qualquer planilha.
 */
export function exportStateCsv(
  ring: RingBuffer,
  params: SimParams,
  metrics: ThrottledMetrics | null,
): void {
  const lines: string[] = [];
  lines.push("# Simulador de Loops Pressão-Volume — exportação de estado");
  lines.push(`# gerado em ${new Date().toISOString()}`);
  lines.push("#");
  lines.push("# métricas atuais");
  lines.push("metrica,valor");
  if (metrics) {
    for (const [k, v] of Object.entries(metrics)) {
      lines.push(`${k},${Number.isFinite(v) ? v : ""}`);
    }
  }
  lines.push("");
  lines.push("# traçado do último ciclo fechado");
  lines.push("t_s,v_ve_ml,p_ve_mmhg,p_ao_mmhg,v_vd_ml,p_vd_mmhg,pth_mmhg");

  const period = 60 / params.heartRate;
  const lookback = Math.round((period / dtIntegration.default) * 2.5); // ver nota em canvasPvLoop.ts#drawPvLoop
  const cycleRange = findLastClosedCycle(ring, period, lookback);
  if (cycleRange) {
    ring.forEachInTimeRange(cycleRange.tStart, cycleRange.tEnd, lookback, (s) => {
      lines.push(`${s.t},${s.vVe},${s.pVe},${s.pAo},${s.vVd},${s.pVd},${s.pth}`);
    });
  }

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, `estado-simulador-${Date.now()}.csv`);
}
