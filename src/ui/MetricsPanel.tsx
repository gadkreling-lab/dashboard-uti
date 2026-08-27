/**
 * Leitura mínima de métricas — não é o "painel de métricas completo"
 * (esse é escopo da Fase 4, com PVA/MVO2). Útil já na Fase 1 para o
 * usuário relacionar o loop desenhado a números, atualizado no ritmo
 * throttled que já chega do worker (~9 Hz — seguro re-renderizar aqui).
 * Fase 2: acrescenta o lado direito (SV/EF/DC do VD, PAP, PVC, PCP).
 * Fase 3: acrescenta a separação transmural vs. medida (MODEL.md 4.4) —
 * EDP do VE e pressão média do AD, sempre lado a lado (nunca só uma).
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
      <div className="perf-counters">
        <span>{fps} fps</span>
        <span>{fmt(metrics?.avgStepTimeUs, 2)} µs/passo do solver</span>
      </div>
    </section>
  );
}
