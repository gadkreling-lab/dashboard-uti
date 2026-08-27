/**
 * Painel do loop PV do VE. O `<canvas>` só é montado aqui — o desenho em
 * si acontece no laço de `requestAnimationFrame` de `useRenderLoop`
 * (ARCHITECTURE.md Seção 3), não em re-render do React.
 */

interface PvLoopPanelProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export function PvLoopPanel({ canvasRef }: PvLoopPanelProps) {
  return (
    <section className="panel">
      <h2>Loop P-V do Ventrículo Esquerdo</h2>
      <canvas ref={canvasRef} width={480} height={420} className="pv-canvas" />
      <div className="legend">
        <span className="legend-item"><span className="swatch loop" /> Loop P-V</span>
        <span className="legend-item"><span className="swatch espvr" /> ESPVR</span>
        <span className="legend-item"><span className="swatch edpvr" /> EDPVR</span>
      </div>
    </section>
  );
}
