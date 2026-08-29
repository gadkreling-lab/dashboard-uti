/**
 * Traçados de tempo mínimos da Fase 1: P_VE(t), P_ao(t) (ARCHITECTURE.md
 * Seção 7). O restante dos traçados (P AE, P AP, P VD, PVC, fluxo aórtico,
 * e(t)) entra a partir da Fase 2, quando essas estruturas existirem.
 */

interface TracesPanelProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export function TracesPanel({ canvasRef }: TracesPanelProps) {
  return (
    <section className="panel">
      <h2>Traçados no Tempo</h2>
      <canvas ref={canvasRef} width={480} height={220} className="traces-canvas" />
      <div className="legend">
        <span className="legend-item"><span className="swatch loop" /> P_VE(t)</span>
        <span className="legend-item"><span className="swatch edpvr" /> P_ao(t)</span>
      </div>
    </section>
  );
}
