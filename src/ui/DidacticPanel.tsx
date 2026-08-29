/**
 * Painel "Ferramentas didáticas" (Fase 5, PROMPT.md Seções 5-6): reúne os
 * 3 recursos exigidos além das anotações no próprio loop (que ficam no
 * canvas, `canvasPvLoop.ts`) — comparação antes/depois (loop "fantasma"),
 * exportação (PNG/CSV) e o tour guiado.
 */

interface DidacticPanelProps {
  onSnapshotGhost: () => void;
  onClearGhost: () => void;
  hasGhost: boolean;
  showPhaseLabels: boolean;
  onToggleShowPhaseLabels: (v: boolean) => void;
  onExportVePng: () => void;
  onExportVdPng: () => void;
  onExportCsv: () => void;
  onOpenTour: () => void;
}

export function DidacticPanel({
  onSnapshotGhost,
  onClearGhost,
  hasGhost,
  showPhaseLabels,
  onToggleShowPhaseLabels,
  onExportVePng,
  onExportVdPng,
  onExportCsv,
  onOpenTour,
}: DidacticPanelProps) {
  return (
    <section className="panel didactic-panel">
      <h2>Ferramentas didáticas</h2>

      <div className="didactic-group">
        <span className="didactic-group-label">Comparação antes/depois</span>
        <div className="didactic-buttons">
          <button type="button" onClick={onSnapshotGhost}>
            Marcar loop atual como referência
          </button>
          <button type="button" onClick={onClearGhost} disabled={!hasGhost}>
            Limpar referência
          </button>
        </div>
      </div>

      <div className="didactic-group">
        <label className="didactic-checkbox">
          <input
            type="checkbox"
            checked={showPhaseLabels}
            onChange={(e) => onToggleShowPhaseLabels(e.target.checked)}
          />
          Anotar fases do ciclo no loop do VE
        </label>
      </div>

      <div className="didactic-group">
        <span className="didactic-group-label">Exportar</span>
        <div className="didactic-buttons">
          <button type="button" onClick={onExportVePng}>PNG — loop VE</button>
          <button type="button" onClick={onExportVdPng}>PNG — loop VD</button>
          <button type="button" onClick={onExportCsv}>CSV — estado atual</button>
        </div>
      </div>

      <div className="didactic-group">
        <button type="button" onClick={onOpenTour}>Tour guiado</button>
      </div>
    </section>
  );
}
