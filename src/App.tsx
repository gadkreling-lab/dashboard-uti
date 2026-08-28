import { useRef, useState } from "react";
import { ControlsPanel } from "./ui/controls/ControlsPanel.tsx";
import { MetricsPanel } from "./ui/MetricsPanel.tsx";
import { PresetSelector } from "./ui/PresetSelector.tsx";
import { PvLoopPanel } from "./ui/PvLoopPanel.tsx";
import { TracesPanel } from "./ui/TracesPanel.tsx";
import { useRenderLoop } from "./ui/useRenderLoop.ts";
import { useSimWorker } from "./ui/useSimWorker.ts";
import { presetFinalParams, type Preset } from "./core/presets.ts";
import type { SimParams } from "./core/params.ts";

export default function App() {
  const { ringRef, paramsRef, metrics, instability, setParams, bolus, reset, loadPreset } =
    useSimWorker();

  const pvVeCanvasRef = useRef<HTMLCanvasElement>(null);
  const pvVdCanvasRef = useRef<HTMLCanvasElement>(null);
  const tracesCanvasRef = useRef<HTMLCanvasElement>(null);
  const fps = useRenderLoop(ringRef, paramsRef, pvVeCanvasRef, pvVdCanvasRef, tracesCanvasRef);

  // Parâmetros usados para semear os sliders do ControlsPanel na próxima
  // montagem (ver nota em ControlsPanelProps.initialParams) + contador
  // usado como `key` para forçar a remontagem a cada preset aplicado.
  // `undefined` = usa os defaults normais (nenhum preset aplicado ainda).
  const [controlsSeed, setControlsSeed] = useState<{ gen: number; params?: SimParams }>({
    gen: 0,
  });
  function handlePresetSelect(preset: Preset) {
    loadPreset(preset);
    setControlsSeed((s) => ({ gen: s.gen + 1, params: presetFinalParams(preset) }));
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Simulador de Loops Pressão-Volume — Fase 4</h1>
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
        <PresetSelector onSelect={handlePresetSelect} />
        <PvLoopPanel canvasRef={pvVeCanvasRef} title="Loop P-V do Ventrículo Esquerdo" showEa />
        <PvLoopPanel canvasRef={pvVdCanvasRef} title="Loop P-V do Ventrículo Direito" />
        <TracesPanel canvasRef={tracesCanvasRef} />
        <ControlsPanel
          key={controlsSeed.gen}
          onChange={setParams}
          onBolus={bolus}
          initialParams={controlsSeed.params}
        />
        <MetricsPanel metrics={metrics} fps={fps} />
      </main>
    </div>
  );
}
