import { useRef } from "react";
import { ControlsPanel } from "./ui/controls/ControlsPanel.tsx";
import { MetricsPanel } from "./ui/MetricsPanel.tsx";
import { PvLoopPanel } from "./ui/PvLoopPanel.tsx";
import { TracesPanel } from "./ui/TracesPanel.tsx";
import { useRenderLoop } from "./ui/useRenderLoop.ts";
import { useSimWorker } from "./ui/useSimWorker.ts";

export default function App() {
  const { ringRef, paramsRef, metrics, instability, setParams, bolus, reset } =
    useSimWorker();

  const pvVeCanvasRef = useRef<HTMLCanvasElement>(null);
  const pvVdCanvasRef = useRef<HTMLCanvasElement>(null);
  const tracesCanvasRef = useRef<HTMLCanvasElement>(null);
  const fps = useRenderLoop(ringRef, paramsRef, pvVeCanvasRef, pvVdCanvasRef, tracesCanvasRef);

  return (
    <div className="app">
      <header className="app-header">
        <h1>Simulador de Loops Pressão-Volume — Fase 2</h1>
        <p className="disclaimer">
          Ferramenta educacional. Não validada para decisão clínica em pacientes
          individuais.
        </p>
      </header>

      {instability && (
        <div className="instability-banner" role="alert">
          <strong>Simulação instável:</strong> {instability.reason} — {instability.detail}
          <button type="button" onClick={reset}>Reiniciar simulação</button>
        </div>
      )}

      <main className="app-grid">
        <PvLoopPanel canvasRef={pvVeCanvasRef} title="Loop P-V do Ventrículo Esquerdo" />
        <PvLoopPanel canvasRef={pvVdCanvasRef} title="Loop P-V do Ventrículo Direito" />
        <TracesPanel canvasRef={tracesCanvasRef} />
        <ControlsPanel onChange={setParams} onBolus={bolus} />
        <MetricsPanel metrics={metrics} fps={fps} />
      </main>
    </div>
  );
}
