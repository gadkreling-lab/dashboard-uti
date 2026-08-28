/**
 * Painel de métricas. Fase 1: leitura mínima (loop → números), atualizado
 * no ritmo throttled que já chega do worker (~9 Hz — seguro re-renderizar
 * aqui). Fase 2: acrescenta o lado direito (SV/EF/DC do VD, PAP, PVC, PCP).
 * Fase 3: acrescenta a separação transmural vs. medida (MODEL.md 4.4) —
 * EDP do VE e pressão média do AD, sempre lado a lado (nunca só uma).
 * Fase 4: acrescenta PVA/MVO2/eficiência/Ea/Ea-Ees/τ (MODEL.md Seção 6) —
 * "painel de métricas completo".
 */

import type { ThrottledMetrics } from "./useSimWorker.ts";

interface MetricsPanelProps {
  metrics: ThrottledMetrics | null;
  fps: number;
}

function fmt(v: number | undefined, digits = 1): string {
  if (v === undefined || Number.isNaN(v)) return "—";
  return v.toFixed(digits);
}

export function MetricsPanel({ metrics, fps }: MetricsPanelProps) {
  return (
    <section className="panel metrics-panel">
      <h2>Métricas</h2>
      <div className="metrics-grid">
        <div><span className="metric-label">FC</span> {fmt(metrics?.heartRate, 0)} bpm</div>
        <div><span className="metric-label">SV</span> {fmt(metrics?.sv)} mL</div>
        <div><span className="metric-label">EF</span> {fmt((metrics?.ef ?? 0) * 100, 0)}%</div>
        <div><span className="metric-label">DC</span> {fmt(metrics?.co, 2)} L/min</div>
        <div><span className="metric-label">EDV</span> {fmt(metrics?.edv)} mL</div>
        <div><span className="metric-label">ESV</span> {fmt(metrics?.esv)} mL</div>
        <div><span className="metric-label">PAS/PAD/PAM</span> {fmt(metrics?.pas, 0)}/{fmt(metrics?.pad, 0)}/{fmt(metrics?.pam, 0)} mmHg</div>
      </div>
      <h3>Ventrículo direito / circulação pulmonar</h3>
      <div className="metrics-grid">
        <div><span className="metric-label">SV VD</span> {fmt(metrics?.svVd)} mL</div>
        <div><span className="metric-label">EF VD</span> {fmt((metrics?.efVd ?? 0) * 100, 0)}%</div>
        <div><span className="metric-label">DC VD</span> {fmt(metrics?.coVd, 2)} L/min</div>
        <div><span className="metric-label">PAP sist/diast/média</span> {fmt(metrics?.pasP, 0)}/{fmt(metrics?.padP, 0)}/{fmt(metrics?.pamP, 0)} mmHg</div>
        <div><span className="metric-label">PVC</span> {fmt(metrics?.pvc, 1)} mmHg</div>
        <div><span className="metric-label">PCP (proxy)</span> {fmt(metrics?.pcp, 1)} mmHg</div>
      </div>
      <h3>Transmural vs. medida (Pth/pericárdio)</h3>
      <div className="metrics-grid">
        <div><span className="metric-label">EDP VE transmural</span> {fmt(metrics?.edpVeTransmural, 1)} mmHg</div>
        <div><span className="metric-label">EDP VE medida</span> {fmt(metrics?.edpVeMeasured, 1)} mmHg</div>
        <div><span className="metric-label">P. AD transmural</span> {fmt(metrics?.raMeanTransmural, 1)} mmHg</div>
        <div><span className="metric-label">P. AD medida</span> {fmt(metrics?.raMeanMeasured, 1)} mmHg</div>
      </div>
      <h3>Trabalho/energia (VE) — PVA/MVO2</h3>
      <div className="metrics-grid">
        <div><span className="metric-label">SW</span> {fmt(metrics?.sw, 0)} mmHg·mL</div>
        <div><span className="metric-label">PE</span> {fmt(metrics?.pe, 0)} mmHg·mL</div>
        <div><span className="metric-label">PVA</span> {fmt(metrics?.pva, 0)} mmHg·mL</div>
        <div><span className="metric-label">MVO2</span> {fmt(metrics?.mvo2, 2)} mL O2/bat.</div>
        <div><span className="metric-label">Eficiência</span> {fmt((metrics?.efficiency ?? 0) * 100, 0)}%</div>
        <div><span className="metric-label">Ea</span> {fmt(metrics?.ea, 2)} mmHg/mL</div>
        <div><span className="metric-label">Ea/Ees</span> {fmt(metrics?.eaOverEes, 2)}</div>
        <div><span className="metric-label">τ (Weiss)</span> {fmt((metrics?.tau ?? Number.NaN) * 1000, 0)} ms</div>
      </div>
      <div className="perf-counters">
        <span>{fps} fps</span>
        <span>{fmt(metrics?.avgStepTimeUs, 2)} µs/passo do solver</span>
      </div>
    </section>
  );
}
