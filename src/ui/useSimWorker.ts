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

/** Atraso antes de iniciar a segunda etapa de um preset de duas etapas — ver `Preset.settleThenParams`. */
const PRESET_SETTLE_DELAY_MS = 20000;
/**
 * A segunda etapa em si é aplicada em rampa (não como um salto instantâneo
 * único) — mesmo já a partir de um estado assentado, um salto grande e
 * instantâneo em vários parâmetros simultâneos (ou um bolus grande de uma
 * vez) pode empurrar o AD (cuja EDPVR é extremamente complacente perto do
 * basal — mesma observação da investigação de Guyton na Fase 3, ver
 * LIMITATIONS.md) momentaneamente abaixo de zero, sem que o RK4 de passo
 * fixo "veja" a descontinuidade chegando. Uma rampa curta reproduz o
 * caminho comprovadamente estável de um usuário arrastando um slider aos
 * poucos, em vez de defini-lo de uma vez.
 */
const PRESET_RAMP_STEPS = 10;
const PRESET_RAMP_STEP_MS = 400; // ~4s de rampa total

/**
 * Interpola os campos numéricos de `to` entre os valores correspondentes
 * de `from` e o alvo, na fração `frac` (0..1); campos não-numéricos (ex.:
 * `pthMode`, uma string) só são incluídos no passo final. Genérico para
 * poder ser reusado por qualquer subconjunto de `SimParams`.
 */
function rampNumericParams<T extends Record<string, unknown>>(
  from: T,
  to: Partial<T>,
  frac: number,
  isFinalStep: boolean,
): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(to) as (keyof T)[]) {
    const toValue = to[key];
    const fromValue = from[key];
    if (typeof toValue === "number" && typeof fromValue === "number") {
      out[key] = (fromValue + (toValue - fromValue) * frac) as T[keyof T];
    } else if (isFinalStep) {
      out[key] = toValue as T[keyof T];
    }
  }
  return out;
}

export function useSimWorker() {
  const workerRef = useRef<Worker | null>(null);
  const ringRef = useRef<RingBuffer>(new RingBuffer(DEFAULT_RING_CAPACITY));
  const paramsRef = useRef<SimParams>(defaultParams());
  const settleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      if (settleTimeoutRef.current !== null) {
        clearTimeout(settleTimeoutRef.current);
        settleTimeoutRef.current = null;
      }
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
   *
   * Presets de duas etapas (`settleThenParams`/`settleThenBolusMl`) agendam
   * a segunda etapa ~20s depois (tempo de assentamento), aplicada ao vivo
   * em rampa curta via `setParams`/`bolus` (não via reset) — ver nota em
   * `PRESET_RAMP_STEPS`/`Preset.settleThenParams`. Qualquer agendamento
   * pendente de um preset anterior é cancelado antes de agendar o novo.
   */
  function loadPreset(preset: Preset) {
    if (settleTimeoutRef.current !== null) {
      clearTimeout(settleTimeoutRef.current);
      settleTimeoutRef.current = null;
    }

    const full = presetParams(preset);
    Object.assign(paramsRef.current, full);
    send({ type: "setParams", payload: full });
    ringRef.current.clear();
    setInstability(null);
    send({ type: "reset" });
    if (preset.bolusMl) {
      send({ type: "bolus", volumeMl: preset.bolusMl });
    }

    if (preset.settleThenParams || preset.settleThenBolusMl) {
      settleTimeoutRef.current = setTimeout(() => {
        const fromParams = { ...paramsRef.current };
        const bolusPerStep = preset.settleThenBolusMl
          ? preset.settleThenBolusMl / PRESET_RAMP_STEPS
          : 0;

        let step = 0;
        function rampTick() {
          step++;
          const frac = step / PRESET_RAMP_STEPS;
          if (preset.settleThenParams) {
            const payload = rampNumericParams(
              fromParams,
              preset.settleThenParams,
              frac,
              step === PRESET_RAMP_STEPS,
            );
            if (Object.keys(payload).length > 0) {
              Object.assign(paramsRef.current, payload);
              send({ type: "setParams", payload });
            }
          }
          if (bolusPerStep) {
            send({ type: "bolus", volumeMl: bolusPerStep });
          }
          if (step < PRESET_RAMP_STEPS) {
            settleTimeoutRef.current = setTimeout(rampTick, PRESET_RAMP_STEP_MS);
          } else {
            settleTimeoutRef.current = null;
          }
        }
        rampTick();
      }, PRESET_SETTLE_DELAY_MS);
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
