/**
 * Sliders da Fase 1 (ARCHITECTURE.md Seção 7): Ees_VE, EDPVR (P0_VE,
 * λ_VE), Rp, Ca, FC. Fase 2 acrescenta: contratilidade do VD, pós-carga
 * pulmonar (RpPulm), tônus venoso (venoconstrição) e atraso AV. Fase 3
 * acrescenta: rigidez septal (interdependência), efusão pericárdica
 * (tamponamento) e pressão intratorácica (ventilação espontânea/PEEP). Os
 * demais grupos de controle do prompt original (lesões valvares) entram na
 * Fase 4.
 */

import { useState } from "react";
import {
  avDelay,
  Ca,
  Ees_spt,
  Ees_VD,
  Ees_VE,
  heartRate,
  lambda_VE,
  P0_VE,
  peepLevel,
  pericardialEffusionMl,
  type PthMode,
  pthModeDefault,
  Rp,
  RpPulm,
  type SimParams,
  venousTone,
} from "../../core/params.ts";
import { Slider } from "./Slider.tsx";

interface ControlsPanelProps {
  onChange: (partial: Partial<SimParams>) => void;
  onBolus: (mlAmount: number) => void;
}

export function ControlsPanel({ onChange, onBolus }: ControlsPanelProps) {
  const [ees, setEes] = useState(Ees_VE.default);
  const [p0, setP0] = useState(P0_VE.default);
  const [lambda, setLambda] = useState(lambda_VE.default);
  const [rp, setRp] = useState(Rp.default);
  const [ca, setCa] = useState(Ca.default);
  const [hr, setHr] = useState(heartRate.default);
  const [eesVd, setEesVd] = useState(Ees_VD.default);
  const [rpPulm, setRpPulm] = useState(RpPulm.default);
  const [tone, setTone] = useState(venousTone.default);
  const [avd, setAvd] = useState(avDelay.default);
  const [eesSpt, setEesSpt] = useState(Ees_spt.default);
  const [effusion, setEffusion] = useState(pericardialEffusionMl.default);
  const [pthMode, setPthMode] = useState<PthMode>(pthModeDefault);
  const [peep, setPeep] = useState(peepLevel.default);

  return (
    <section className="panel controls-panel">
      <h2>Controles</h2>

      <fieldset>
        <legend>Contratilidade</legend>
        <Slider
          label="Ees (VE)"
          value={ees}
          min={Ees_VE.min}
          max={Ees_VE.max}
          step={0.05}
          unit={Ees_VE.unit}
          onChange={(v) => {
            setEes(v);
            onChange({ Ees_VE: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>EDPVR (rigidez diastólica)</legend>
        <Slider
          label="P0"
          value={p0}
          min={P0_VE.min}
          max={P0_VE.max}
          step={0.005}
          unit={P0_VE.unit}
          onChange={(v) => {
            setP0(v);
            onChange({ P0_VE: v });
          }}
        />
        <Slider
          label="λ"
          value={lambda}
          min={lambda_VE.min}
          max={lambda_VE.max}
          step={0.001}
          unit={lambda_VE.unit}
          onChange={(v) => {
            setLambda(v);
            onChange({ lambda_VE: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Pós-carga</legend>
        <Slider
          label="Rp"
          value={rp}
          min={Rp.min}
          max={Rp.max}
          step={0.05}
          unit={Rp.unit}
          onChange={(v) => {
            setRp(v);
            onChange({ Rp: v });
          }}
        />
        <Slider
          label="Ca"
          value={ca}
          min={Ca.min}
          max={Ca.max}
          step={0.05}
          unit={Ca.unit}
          onChange={(v) => {
            setCa(v);
            onChange({ Ca: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Cronotropismo</legend>
        <Slider
          label="Frequência cardíaca"
          value={hr}
          min={heartRate.min}
          max={heartRate.max}
          step={1}
          unit={heartRate.unit}
          onChange={(v) => {
            setHr(v);
            onChange({ heartRate: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Pré-carga</legend>
        <button type="button" onClick={() => onBolus(150)}>
          Bolus de fluido (+150 mL)
        </button>
      </fieldset>

      <fieldset>
        <legend>Ventrículo direito / circulação pulmonar</legend>
        <Slider
          label="Ees (VD)"
          value={eesVd}
          min={Ees_VD.min}
          max={Ees_VD.max}
          step={0.02}
          unit={Ees_VD.unit}
          onChange={(v) => {
            setEesVd(v);
            onChange({ Ees_VD: v });
          }}
        />
        <Slider
          label="RVP (RpPulm)"
          value={rpPulm}
          min={RpPulm.min}
          max={RpPulm.max}
          step={0.01}
          unit={RpPulm.unit}
          onChange={(v) => {
            setRpPulm(v);
            onChange({ RpPulm: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Tônus venoso / condução AV</legend>
        <Slider
          label="Venoconstrição"
          value={tone}
          min={venousTone.min}
          max={venousTone.max}
          step={0.05}
          unit={venousTone.unit}
          onChange={(v) => {
            setTone(v);
            onChange({ venousTone: v });
          }}
        />
        <Slider
          label="Atraso AV"
          value={avd}
          min={avDelay.min}
          max={avDelay.max}
          step={0.01}
          unit={avDelay.unit}
          onChange={(v) => {
            setAvd(v);
            onChange({ avDelay: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Interdependência ventricular / pericárdio</legend>
        <Slider
          label="Rigidez septal (Ees_spt)"
          value={eesSpt}
          min={Ees_spt.min}
          max={Ees_spt.max}
          step={5}
          unit={Ees_spt.unit}
          onChange={(v) => {
            setEesSpt(v);
            onChange({ Ees_spt: v });
          }}
        />
        <Slider
          label="Efusão pericárdica (tamponamento)"
          value={effusion}
          min={pericardialEffusionMl.min}
          max={pericardialEffusionMl.max}
          step={10}
          unit={pericardialEffusionMl.unit}
          onChange={(v) => {
            setEffusion(v);
            onChange({ pericardialEffusionMl: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Ventilação (pressão intratorácica)</legend>
        <label className="slider-row">
          <span className="slider-label">Modo</span>
          <select
            value={pthMode}
            onChange={(e) => {
              const v = e.target.value as PthMode;
              setPthMode(v);
              onChange({ pthMode: v });
            }}
          >
            <option value="spontaneous">Espontânea</option>
            <option value="peep">Mecânica com PEEP</option>
          </select>
        </label>
        {pthMode === "peep" && (
          <Slider
            label="PEEP"
            value={peep}
            min={peepLevel.min}
            max={peepLevel.max}
            step={1}
            unit={peepLevel.unit}
            onChange={(v) => {
              setPeep(v);
              onChange({ peepLevel: v });
            }}
          />
        )}
      </fieldset>
    </section>
  );
}
