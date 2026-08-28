/**
 * Hook que cria o Web Worker do solver, mantém o ring buffer de exibição
 * (fora do estado do React — ARCHITECTURE.md Seção 3) e expõe métricas
 * throttled como estado normal do React (a atualização já vem a ~9 Hz do
 * worker, então re-renderizar aqui é aceitável).
 */

import { useEffect, useRef, useState } from "react";
import { defaultParams, type SimParams } from "../core/params.ts";
import { presetParams, type Preset } from "../core/presets.ts";
import { DEFAULT_RING_CAPACITY, RingBuffer } from "../render/ringBuffer.ts";
import {
  HEADER_SIZE,
  METRICS_COUNT,
  METRICS_FIELDS,
  type MainToWorkerMessage,
  type MetricsField,
  type WorkerToMainMessage,
} from "../worker/protocol.ts";

export type ThrottledMetrics = Record<MetricsField, number>;

export interface InstabilityInfo {
  reason: string;
  detail: string;
}

export function useSimWorker() {
  const workerRef = useRef<Worker | null>(null);
  const ringRef = useRef<RingBuffer>(new RingBuffer(DEFAULT_RING_CAPACITY));
  const paramsRef = useRef<SimParams>(defaultParams());
  const [metrics, setMetrics] = useState<ThrottledMetrics | null>(null);
  const [instability, setInstability] = useState<InstabilityInfo | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL("../worker/simWorker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    worker.onmessage = (ev: MessageEvent<WorkerToMainMessage>) => {
      const msg = ev.data;
      if (msg.type === "ready") {
        setReady(true);
        return;
      }
      if (msg.type === "instability") {
        setInstability({ reason: msg.reason, detail: msg.detail });
        return;
      }
      if (msg.type === "frame") {
        const view = new Float32Array(msg.buffer);
        const nSamples = view[0];
        const dtSample = view[1];
        const t0 = view[2];

        const m = {} as ThrottledMetrics;
        for (let i = 0; i < METRICS_COUNT; i++) {
          m[METRICS_FIELDS[i]] = view[HEADER_SIZE + i];
        }
        setMetrics(m);

        const base = HEADER_SIZE + METRICS_COUNT;
        const ring = ringRef.current;
        for (let i = 0; i < nSamples; i++) {
          const t = t0 + i * dtSample;
          const vVe = view[base + i];
          const pVe = view[base + nSamples + i];
          const pAo = view[base + 2 * nSamples + i];
          const vVd = view[base + 3 * nSamples + i];
          const pVd = view[base + 4 * nSamples + i];
          const pth = view[base + 5 * nSamples + i];
          ring.push(t, vVe, pVe, pAo, vVd, pVd, pth);
        }
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  function send(msg: MainToWorkerMessage) {
    workerRef.current?.postMessage(msg);
  }

  function setParams(partial: Partial<SimParams>) {
    Object.assign(paramsRef.current, partial);
    send({ type: "setParams", payload: partial });
  }

  function bolus(volumeMl: number) {
    send({ type: "bolus", volumeMl });
  }

  function reset() {
    ringRef.current.clear();
    setInstability(null);
    send({ type: "reset" });
  }

  /**
   * Aplica um preset clínico completo (Fase 4, `core/presets.ts`): substitui
   * TODOS os parâmetros (não só os que o preset lista — os demais voltam ao
   * default), reinicia a simulação a partir do estado inicial padrão, e só
   * então aplica o bolus do preset (se houver) — ordem importa, o bolus
   * injeta volume no estado *pós-reset*, não no estado anterior ao preset.
   * Aplicado de uma vez (não em rampa) — `guardFlow` (`circulation.ts`,
   * MODEL.md 6/D10) protege o solver contra qualquer perturbação
   * instantânea drenar um compartimento abaixo de zero, então não há mais
   * necessidade de assentar/aplicar em etapas (ver nota histórica em
   * `presets.ts`).
   */
  function loadPreset(preset: Preset) {
    const full = presetParams(preset);
    Object.assign(paramsRef.current, full);
    send({ type: "setParams", payload: full });
    ringRef.current.clear();
    setInstability(null);
    send({ type: "reset" });
    if (preset.bolusMl) {
      send({ type: "bolus", volumeMl: preset.bolusMl });
    }
  }

  return {
    ringRef,
    paramsRef,
    metrics,
    instability,
    ready,
    setParams,
    bolus,
    reset,
    loadPreset,
  };
}
