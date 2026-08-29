/**
 * Web Worker do solver — laço de simulação desacoplado do render
 * (ARCHITECTURE.md Seções 3–4). Passo fixo do RK4, publica para a main
 * thread em ticks throttled via `postMessage`/`ArrayBuffer` transferível
 * (decisão D5).
 */

import { instantaneousQuantities } from "../core/circulation.ts";
import {
  createCycleMetricsTracker,
  updateCycleMetricsTracker,
} from "../core/metrics.ts";
import { defaultParams, dtIntegration, type SimParams } from "../core/params.ts";
import {
  createSimulation,
  injectVolume,
  stepSimulation,
  type Simulation,
} from "../core/simulation.ts";
import { IDX_V_VD, IDX_V_VE } from "../core/state.ts";
import {
  frameBufferLength,
  HEADER_SIZE,
  METRICS_COUNT,
  type MainToWorkerMessage,
  type WorkerToMainMessage,
} from "./protocol.ts";

// ---------------------------------------------------------------------------
// Estado do worker
// ---------------------------------------------------------------------------

let sim: Simulation = createSimulation(defaultParams());
let tracker = createCycleMetricsTracker();
let paused = false;
let stoppedByInstability = false;

const TICK_PERIOD_MS = 16; // ~60 Hz de passos internos
const POST_INTERVAL_S = 1 / 9; // ~9 Hz de publicação (dentro de 5-10 Hz, ARCHITECTURE Seção 3)
const MAX_CATCHUP_S = 0.25; // evita "espiral da morte" se a aba ficar em segundo plano
const SAMPLE_CAPACITY = 4096; // amostras acumuladas entre publicações (folga generosa)

// Pool de 3 buffers pré-alocados, reciclados em rotação — evita alocação
// no laço quente (ARCHITECTURE.md Seções 3–4).
const POOL_SIZE = 3;
const bufferPool: ArrayBuffer[] = [];
for (let i = 0; i < POOL_SIZE; i++) {
  bufferPool.push(new ArrayBuffer(frameBufferLength(SAMPLE_CAPACITY) * 4));
}
let poolIndex = 0;

let sampleWrite = 0;
let accumulatedSinceFlush = 0;
let lastWallTimeMs: number | null = null;

let stepTimeAccumulatedUs = 0;
let stepTimeCount = 0;

function resetSimulation(): void {
  sim = createSimulation(sim.params);
  tracker = createCycleMetricsTracker();
  sampleWrite = 0;
  accumulatedSinceFlush = 0;
  stoppedByInstability = false;
  stepTimeAccumulatedUs = 0;
  stepTimeCount = 0;
}

function applyParams(payload: Partial<SimParams>): void {
  Object.assign(sim.params, payload);
}

// ---------------------------------------------------------------------------
// Buffers de acumulação de amostras (não os buffers do pool — são cópiados
// para lá só na hora de publicar, para poder descartar/recomeçar sem
// depender de qual buffer do pool está "em trânsito" para a main thread).
// ---------------------------------------------------------------------------

const sampleVVe = new Float32Array(SAMPLE_CAPACITY);
const samplePVe = new Float32Array(SAMPLE_CAPACITY);
const samplePAo = new Float32Array(SAMPLE_CAPACITY);
const sampleVVd = new Float32Array(SAMPLE_CAPACITY);
const samplePVd = new Float32Array(SAMPLE_CAPACITY);
const samplePth = new Float32Array(SAMPLE_CAPACITY);
let sampleT0: number | null = null;

function recordSample(): void {
  if (sampleWrite >= SAMPLE_CAPACITY) return; // descarta excedente raro (folga generosa evita isso na prática)
  const q = instantaneousQuantities(sim.state, sim.t, sim.params);
  if (sampleT0 === null) sampleT0 = sim.t;
  sampleVVe[sampleWrite] = sim.state[IDX_V_VE];
  samplePVe[sampleWrite] = q.pVe;
  samplePAo[sampleWrite] = q.pAo;
  sampleVVd[sampleWrite] = sim.state[IDX_V_VD];
  samplePVd[sampleWrite] = q.pVd;
  samplePth[sampleWrite] = q.pth;
  sampleWrite++;

  const period = 60 / sim.params.heartRate;
  updateCycleMetricsTracker(
    tracker,
    sim.t,
    period,
    sim.state[IDX_V_VE],
    q.pVe,
    q.pAo,
    sim.params.heartRate,
    sim.state[IDX_V_VD],
    q.pVd,
    q.pPa,
    q.pSv,
    q.pPv,
    q.pVeMeasured,
    q.pAd,
    q.pAdMeasured,
    sim.params,
  );
}

function flush(): void {
  const buffer = bufferPool[poolIndex];
  poolIndex = (poolIndex + 1) % POOL_SIZE;
  const view = new Float32Array(buffer);

  view[0] = sampleWrite;
  view[1] = dtIntegration.default;
  view[2] = sampleT0 ?? sim.t;

  const m = tracker.last;
  const metricsValues = [
    m?.sv ?? Number.NaN,
    m?.ef ?? Number.NaN,
    m?.co ?? Number.NaN,
    sim.params.heartRate,
    m?.pas ?? Number.NaN,
    m?.pad ?? Number.NaN,
    m?.pam ?? Number.NaN,
    m?.edv ?? Number.NaN,
    m?.esv ?? Number.NaN,
    stepTimeCount > 0 ? stepTimeAccumulatedUs / stepTimeCount : Number.NaN,
    m?.svVd ?? Number.NaN,
    m?.efVd ?? Number.NaN,
    m?.coVd ?? Number.NaN,
    m?.pasP ?? Number.NaN,
    m?.padP ?? Number.NaN,
    m?.pamP ?? Number.NaN,
    m?.pvc ?? Number.NaN,
    m?.pcp ?? Number.NaN,
    m?.edpVeTransmural ?? Number.NaN,
    m?.edpVeMeasured ?? Number.NaN,
    m?.raMeanTransmural ?? Number.NaN,
    m?.raMeanMeasured ?? Number.NaN,
    m?.sw ?? Number.NaN,
    m?.pe ?? Number.NaN,
    m?.pva ?? Number.NaN,
    m?.mvo2 ?? Number.NaN,
    m?.efficiency ?? Number.NaN,
    m?.ea ?? Number.NaN,
    m?.eaOverEes ?? Number.NaN,
    m?.tau ?? Number.NaN,
  ];
  for (let i = 0; i < METRICS_COUNT; i++) {
    view[HEADER_SIZE + i] = metricsValues[i];
  }

  const base = HEADER_SIZE + METRICS_COUNT;
  view.set(sampleVVe.subarray(0, sampleWrite), base);
  view.set(samplePVe.subarray(0, sampleWrite), base + sampleWrite);
  view.set(samplePAo.subarray(0, sampleWrite), base + 2 * sampleWrite);
  view.set(sampleVVd.subarray(0, sampleWrite), base + 3 * sampleWrite);
  view.set(samplePVd.subarray(0, sampleWrite), base + 4 * sampleWrite);
  view.set(samplePth.subarray(0, sampleWrite), base + 5 * sampleWrite);

  const msg: WorkerToMainMessage = { type: "frame", buffer };
  postMessage(msg, [buffer]);

  // Devolve um novo ArrayBuffer ao slot usado (o antigo foi transferido e
  // não pode mais ser escrito por este worker).
  bufferPool[(poolIndex + POOL_SIZE - 1) % POOL_SIZE] = new ArrayBuffer(
    frameBufferLength(SAMPLE_CAPACITY) * 4,
  );

  sampleWrite = 0;
  sampleT0 = null;
  stepTimeAccumulatedUs = 0;
  stepTimeCount = 0;
}

function tick(): void {
  const now = performance.now();
  if (lastWallTimeMs === null) lastWallTimeMs = now;
  let dtWallS = (now - lastWallTimeMs) / 1000;
  lastWallTimeMs = now;
  if (dtWallS > MAX_CATCHUP_S) dtWallS = MAX_CATCHUP_S;

  if (!paused && !stoppedByInstability) {
    const dt = sim.dt;
    const nSteps = Math.max(0, Math.round(dtWallS / dt));
    const stepStart = performance.now();
    for (let i = 0; i < nSteps; i++) {
      const report = stepSimulation(sim);
      if (!report.stable) {
        stoppedByInstability = true;
        const msg: WorkerToMainMessage = {
          type: "instability",
          reason: report.reason ?? "unknown",
          detail: report.detail ?? "",
        };
        postMessage(msg);
        break;
      }
      recordSample();
    }
    const stepElapsedUs = (performance.now() - stepStart) * 1000;
    if (nSteps > 0) {
      stepTimeAccumulatedUs += stepElapsedUs;
      stepTimeCount += nSteps;
    }

    accumulatedSinceFlush += dtWallS;
    if (accumulatedSinceFlush >= POST_INTERVAL_S) {
      flush();
      accumulatedSinceFlush = 0;
    }
  }

  setTimeout(tick, TICK_PERIOD_MS);
}

// ---------------------------------------------------------------------------
// Mensagens da main thread
// ---------------------------------------------------------------------------

self.onmessage = (ev: MessageEvent<MainToWorkerMessage>) => {
  const msg = ev.data;
  switch (msg.type) {
    case "setParams":
      applyParams(msg.payload);
      break;
    case "bolus":
      injectVolume(sim, msg.volumeMl);
      break;
    case "pause":
      paused = true;
      break;
    case "resume":
      paused = false;
      lastWallTimeMs = null; // evita um salto grande de dtWall após pausa
      break;
    case "reset":
      resetSimulation();
      break;
  }
};

postMessage({ type: "ready" } satisfies WorkerToMainMessage);
tick();
