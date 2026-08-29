/**
 * Seletor de presets clínicos (Fase 4, PROMPT.md Seção 6). Aplicar um
 * preset substitui TODOS os parâmetros e reinicia a simulação — ver
 * `useSimWorker.ts#loadPreset`. A nota de cada preset (por que os
 * parâmetros mudaram) fica sempre visível abaixo do seletor.
 */

import { useState } from "react";
import { presets, type Preset } from "../core/presets.ts";

interface PresetSelectorProps {
  onSelect: (preset: Preset) => void;
}

export function PresetSelector({ onSelect }: PresetSelectorProps) {
  const [selectedId, setSelectedId] = useState(presets[0].id);
  const selected = presets.find((p) => p.id === selectedId) ?? presets[0];

  return (
    <section className="panel presets-panel">
      <h2>Presets clínicos</h2>
      <label className="slider-row">
        <span className="slider-label">Cenário</span>
        <select
          value={selectedId}
          onChange={(e) => {
            const id = e.target.value;
            setSelectedId(id);
            const preset = presets.find((p) => p.id === id);
            if (preset) onSelect(preset);
          }}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <p className="fieldset-note">{selected.note}</p>
    </section>
  );
}
