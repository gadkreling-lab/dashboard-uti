/**
 * Protocolo de mensagens entre a UI (main thread) e o Web Worker do
 * solver. Decisão D5 (ARCHITECTURE.md Seção 4): `postMessage` com
 * `ArrayBuffer` transferível, não `SharedArrayBuffer` — evita depender de
 * headers COOP/COEP no host de deploy.
 */

import type { SimParams } from "../core/params.ts";

// ---------------------------------------------------------------------------
// Main thread → Worker
// ---------------------------------------------------------------------------

export type MainToWorkerMessage =
  | { type: "setParams"; payload: Partial<SimParams> }
  | { type: "bolus"; volumeMl: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "reset" };

// ---------------------------------------------------------------------------
// Worker → Main thread
// ---------------------------------------------------------------------------

/**
 * Layout do `Float32Array` transferido a cada tick (throttled, ~8–10 Hz):
 *
 *   [0]                 nSamples
 *   [1]                 dtSample (s) — intervalo entre amostras do laço quente
 *   [2]                 t0 (s) — tempo de simulação da primeira amostra
 *   [3..3+METRICS_COUNT) bloco de métricas, ordem fixa (ver `METRICS_FIELDS`)
 *   [depois]            nSamples de V_VE, depois nSamples de P_VE, depois nSamples de P_ao
 */
export const HEADER_SIZE = 3;

export const METRICS_FIELDS = [
  "sv",
  "ef",
  "co",
  "heartRate",
  "pas",
  "pad",
  "pam",
  "edv",
  "esv",
  "avgStepTimeUs",
] as const;
export type MetricsField = (typeof METRICS_FIELDS)[number];
export const METRICS_COUNT = METRICS_FIELDS.length;

export function frameBufferLength(nSamples: number): number {
  return HEADER_SIZE + METRICS_COUNT + 3 * nSamples;
}

export type WorkerToMainMessage =
  | { type: "frame"; buffer: ArrayBuffer }
  | { type: "instability"; reason: string; detail: string }
  | { type: "ready" };
