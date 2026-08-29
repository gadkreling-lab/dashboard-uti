/**
 * Painel do loop PV de uma câmara ventricular. O `<canvas>` só é montado
 * aqui — o desenho em si acontece no laço de `requestAnimationFrame` de
 * `useRenderLoop` (ARCHITECTURE.md Seção 3), não em re-render do React.
 * Fase 2: generalizado para VE e VD (dois painéis lado a lado).
 * Fase 3: acrescenta o loop com pressão "medida" (transmural + Pth) —
 * coincide com o transmural quando Pth=0 (default), só diverge visualmente
 * quando o usuário liga ventilação espontânea/PEEP (MODEL.md 4.4).
 * Fase 4: acrescenta a reta de Ea (só desenhada/legendada no painel do VE
 * — é onde o acoplamento V-A é definido nesta implementação).
 */

interface PvLoopPanelProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  title: string;
  showEa?: boolean;
}

export function PvLoopPanel({ canvasRef, title, showEa = false }: PvLoopPanelProps) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <canvas ref={canvasRef} width={420} height={360} className="pv-canvas" />
      <div className="legend">
        <span className="legend-item"><span className="swatch loop" /> Loop P-V (transmural)</span>
        <span className="legend-item"><span className="swatch measured" /> Loop P-V (medida)</span>
        <span className="legend-item"><span className="swatch espvr" /> ESPVR</span>
        <span className="legend-item"><span className="swatch edpvr" /> EDPVR</span>
        {showEa && (
          <span className="legend-item"><span className="swatch ea" /> Ea (elastância arterial efetiva)</span>
        )}
      </div>
    </section>
  );
}
