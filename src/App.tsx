import { useRef, useState } from "react";
import { ControlsPanel } from "./ui/controls/ControlsPanel.tsx";
import { DidacticPanel } from "./ui/DidacticPanel.tsx";
import { GuidedTour } from "./ui/GuidedTour.tsx";
import { MetricsPanel } from "./ui/MetricsPanel.tsx";
import { PresetSelector } from "./ui/PresetSelector.tsx";
import { PvLoopPanel } from "./ui/PvLoopPanel.tsx";
import { TracesPanel } from "./ui/TracesPanel.tsx";
import { exportLoopPng, exportStateCsv } from "./ui/exportUtils.ts";
import { useRenderLoop, type GhostSnapshots } from "./ui/useRenderLoop.ts";
import { useSimWorker } from "./ui/useSimWorker.ts";
import { captureLoopSnapshot } from "./render/canvasPvLoop.ts";
import { presetParams, type Preset } from "./core/presets.ts";
import { dtIntegration, type SimParams } from "./core/params.ts";

export default function App() {
  const { ringRef, paramsRef, metrics, instability, setParams, bolus, reset, loadPreset } =
    useSimWorker();

  const pvVeCanvasRef = useRef<HTMLCanvasElement>(null);
  const pvVdCanvasRef = useRef<HTMLCanvasElement>(null);
  const tracesCanvasRef = useRef<HTMLCanvasElement>(null);

  // Fase 5 — loop "fantasma" de comparação antes/depois e anotações de
  // fase: refs (não state) para o valor lido pelo laço de render a cada
  // frame (nunca disparar re-render do React por frame, mesmo princípio de
  // `ringRef`/`paramsRef`); espelhados em `useState` só para a UI dos
  // próprios controles (botão "Limpar" desabilitado, estado do checkbox).
  const ghostRef = useRef<GhostSnapshots>({ VE: null, VD: null });
  const [hasGhost, setHasGhost] = useState(false);
  const showPhaseLabelsRef = useRef(true);
  const [showPhaseLabels, setShowPhaseLabels] = useState(true);
  const [tourOpen, setTourOpen] = useState(false);

  const fps = useRenderLoop(
    ringRef,
    paramsRef,
    pvVeCanvasRef,
    pvVdCanvasRef,
    tracesCanvasRef,
    ghostRef,
    showPhaseLabelsRef,
  );

  // Parâmetros usados para semear os sliders do ControlsPanel na próxima
  // montagem (ver nota em ControlsPanelProps.initialParams) + contador
  // usado como `key` para forçar a remontagem a cada preset aplicado.
  // `undefined` = usa os defaults normais (nenhum preset aplicado ainda).
  const [controlsSeed, setControlsSeed] = useState<{ gen: number; params?: SimParams }>({
    gen: 0,
  });
  function handlePresetSelect(preset: Preset) {
    // Snapshot "fantasma" automático (achado comparando com o simulador
    // cathmath.org/pvloop: lá, a primeira escolha de doença/droga/MCS já
    // guarda o loop anterior como referência sozinha, sem exigir um clique
    // manual em "Marcar como referência" antes). Só quando NÃO já existe um
    // fantasma — nunca sobrescreve uma referência que o usuário guardou de
    // propósito; a partir daí, trocar de preset de novo não re-snapshotta
    // (senão a referência "andaria" a cada clique, perdendo a comparação
    // original que o usuário provavelmente queria manter).
    if (!hasGhost) handleSnapshotGhost();
    loadPreset(preset);
    setControlsSeed((s) => ({ gen: s.gen + 1, params: presetParams(preset) }));
  }

  function handleSnapshotGhost() {
    const params = paramsRef.current;
    const ring = ringRef.current;
    const period = 60 / params.heartRate;
    const lookback = Math.round((period / dtIntegration.default) * 2.5); // ver nota em canvasPvLoop.ts#drawPvLoop
    const ve = captureLoopSnapshot(ring, period, lookback, "VE");
    const vd = captureLoopSnapshot(ring, period, lookback, "VD");
    ghostRef.current = { VE: ve, VD: vd };
    setHasGhost(ve !== null || vd !== null);
  }
  function handleClearGhost() {
    ghostRef.current = { VE: null, VD: null };
    setHasGhost(false);
  }
  function handleToggleShowPhaseLabels(v: boolean) {
    showPhaseLabelsRef.current = v;
    setShowPhaseLabels(v);
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Simulador de Loops Pressão-Volume — Fase 6</h1>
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
        <DidacticPanel
          onSnapshotGhost={handleSnapshotGhost}
          onClearGhost={handleClearGhost}
          hasGhost={hasGhost}
          showPhaseLabels={showPhaseLabels}
          onToggleShowPhaseLabels={handleToggleShowPhaseLabels}
          onExportVePng={() => pvVeCanvasRef.current && exportLoopPng(pvVeCanvasRef.current, "VE")}
          onExportVdPng={() => pvVdCanvasRef.current && exportLoopPng(pvVdCanvasRef.current, "VD")}
          onExportCsv={() => exportStateCsv(ringRef.current, paramsRef.current, metrics)}
          onOpenTour={() => setTourOpen(true)}
        />
      </main>

      {tourOpen && <GuidedTour onClose={() => setTourOpen(false)} />}
    </div>
  );
}
