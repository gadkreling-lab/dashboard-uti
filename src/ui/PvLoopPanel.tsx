/**
 * Painel do loop PV de uma câmara ventricular. O `<canvas>` só é montado
 * aqui — o desenho em si acontece no laço de `requestAnimationFrame` de
 * `useRenderLoop` (ARCHITECTURE.md Seção 3), não em re-render do React.
 * Fase 2: generalizado para VE e VD (dois painéis lado a lado).
 */

interface PvLoopPanelProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  title: string;
}

export function PvLoopPanel({ canvasRef, title }: PvLoopPanelProps) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <canvas ref={canvasRef} width={420} height={360} className="pv-canvas" />
      <div className="legend">
        <span className="legend-item"><span className="swatch loop" /> Loop P-V</span>
        <span className="legend-item"><span className="swatch espvr" /> ESPVR</span>
        <span className="legend-item"><span className="swatch edpvr" /> EDPVR</span>
      </div>
    </section>
  );
}
