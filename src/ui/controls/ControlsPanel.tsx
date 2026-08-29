/**
 * Sliders da Fase 1 (ARCHITECTURE.md Seção 7): Ees_VE, EDPVR (P0_VE,
 * λ_VE), Rp, Ca, FC. Fase 2 acrescenta: contratilidade do VD, pós-carga
 * pulmonar (RpPulm), tônus venoso (venoconstrição) e atraso AV. Fase 3
 * acrescenta: rigidez septal (interdependência), efusão pericárdica
 * (tamponamento) e pressão intratorácica (ventilação espontânea/PEEP).
 * Fase 4 acrescenta: resistências de válvula (lesões — estenose/
 * insuficiência, MODEL.md 2.1/7.3) e o seletor de presets clínicos.
 * Fase 6 acrescenta: suporte circulatório mecânico (IABP, Impella, ECMO
 * VA — MODEL.md 4.5).
 */

import { useState } from "react";
import {
  aorticRForward,
  aorticRRegurg,
  avDelay,
  Ca,
  ecmoK,
  ecmoQ0,
  Ees_spt,
  Ees_VD,
  Ees_VE,
  heartRate,
  iabpVolumeMl,
  impellaK,
  impellaQ0,
  lambda_VE,
  mitralRForward,
  mitralRRegurg,
  P0_VE,
  peepLevel,
  pericardialEffusionMl,
  pulmonicRForward,
  pulmonicRRegurg,
  type PthMode,
  pthModeDefault,
  Rp,
  RpPulm,
  type SimParams,
  tricuspidRForward,
  tricuspidRRegurg,
  venousTone,
} from "../../core/params.ts";
import { Slider } from "./Slider.tsx";

interface ControlsPanelProps {
  onChange: (partial: Partial<SimParams>) => void;
  onBolus: (mlAmount: number) => void;
  /**
   * Snapshot dos parâmetros ativos no momento em que este painel é
   * montado — usado só para semear o `useState` de cada slider (não é
   * atualizado em tempo real; sliders continuam sendo a fonte de verdade
   * local após a montagem). Necessário para que os presets clínicos
   * (Fase 4, `core/presets.ts`) reflitam corretamente nos sliders: o
   * seletor de presets remonta este painel (via `key`) sempre que um
   * preset é aplicado, e passa os parâmetros recém-aplicados aqui — sem
   * isso os sliders ficariam "mentindo" (mostrando o default antigo)
   * depois de um preset mudar os parâmetros por baixo.
   */
  initialParams?: Partial<SimParams>;
}

export function ControlsPanel({ onChange, onBolus, initialParams }: ControlsPanelProps) {
  const p = initialParams ?? {};
  const [ees, setEes] = useState(p.Ees_VE ?? Ees_VE.default);
  const [p0, setP0] = useState(p.P0_VE ?? P0_VE.default);
  const [lambda, setLambda] = useState(p.lambda_VE ?? lambda_VE.default);
  const [rp, setRp] = useState(p.Rp ?? Rp.default);
  const [ca, setCa] = useState(p.Ca ?? Ca.default);
  const [hr, setHr] = useState(p.heartRate ?? heartRate.default);
  const [eesVd, setEesVd] = useState(p.Ees_VD ?? Ees_VD.default);
  const [rpPulm, setRpPulm] = useState(p.RpPulm ?? RpPulm.default);
  const [tone, setTone] = useState(p.venousTone ?? venousTone.default);
  const [avd, setAvd] = useState(p.avDelay ?? avDelay.default);
  const [eesSpt, setEesSpt] = useState(p.Ees_spt ?? Ees_spt.default);
  const [effusion, setEffusion] = useState(p.pericardialEffusionMl ?? pericardialEffusionMl.default);
  const [pthMode, setPthMode] = useState<PthMode>(p.pthMode ?? pthModeDefault);
  const [peep, setPeep] = useState(p.peepLevel ?? peepLevel.default);
  const [aoFwd, setAoFwd] = useState(p.aorticRForward ?? aorticRForward.default);
  const [aoReg, setAoReg] = useState(p.aorticRRegurg ?? aorticRRegurg.default);
  const [miFwd, setMiFwd] = useState(p.mitralRForward ?? mitralRForward.default);
  const [miReg, setMiReg] = useState(p.mitralRRegurg ?? mitralRRegurg.default);
  const [triFwd, setTriFwd] = useState(p.tricuspidRForward ?? tricuspidRForward.default);
  const [triReg, setTriReg] = useState(p.tricuspidRRegurg ?? tricuspidRRegurg.default);
  const [pulFwd, setPulFwd] = useState(p.pulmonicRForward ?? pulmonicRForward.default);
  const [pulReg, setPulReg] = useState(p.pulmonicRRegurg ?? pulmonicRRegurg.default);
  const [iabpOn, setIabpOn] = useState(p.iabpEnabled ?? false);
  const [iabpVol, setIabpVol] = useState(p.iabpVolumeMl ?? iabpVolumeMl.default);
  const [impellaOn, setImpellaOn] = useState(p.impellaEnabled ?? false);
  const [impellaQ, setImpellaQ] = useState(p.impellaQ0 ?? impellaQ0.default);
  const [impellaKVal, setImpellaKVal] = useState(p.impellaK ?? impellaK.default);
  const [ecmoOn, setEcmoOn] = useState(p.ecmoEnabled ?? false);
  const [ecmoQ, setEcmoQ] = useState(p.ecmoQ0 ?? ecmoQ0.default);
  const [ecmoKVal, setEcmoKVal] = useState(p.ecmoK ?? ecmoK.default);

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

      <fieldset>
        <legend>Válvulas (lesões)</legend>
        <p className="fieldset-note">
          "Direta" = resistência ao fluxo anterógrado (↑↑ = estenose).
          "Reversa" = resistência ao fluxo retrógrado (↓↓ = insuficiência/
          refluxo; ≈1000 = valva competente, sem refluxo relevante). Escala
          logarítmica nos dois.
        </p>
        <Slider
          label="Aórtica — direta (estenose)"
          value={aoFwd}
          min={aorticRForward.min}
          max={aorticRForward.max}
          step={0.0001}
          unit={aorticRForward.unit}
          logScale
          onChange={(v) => {
            setAoFwd(v);
            onChange({ aorticRForward: v });
          }}
        />
        <Slider
          label="Aórtica — reversa (insuficiência)"
          value={aoReg}
          min={aorticRRegurg.min}
          max={aorticRRegurg.max}
          step={1}
          unit={aorticRRegurg.unit}
          logScale
          onChange={(v) => {
            setAoReg(v);
            onChange({ aorticRRegurg: v });
          }}
        />
        <Slider
          label="Mitral — direta (estenose)"
          value={miFwd}
          min={mitralRForward.min}
          max={mitralRForward.max}
          step={0.0001}
          unit={mitralRForward.unit}
          logScale
          onChange={(v) => {
            setMiFwd(v);
            onChange({ mitralRForward: v });
          }}
        />
        <Slider
          label="Mitral — reversa (insuficiência)"
          value={miReg}
          min={mitralRRegurg.min}
          max={mitralRRegurg.max}
          step={1}
          unit={mitralRRegurg.unit}
          logScale
          onChange={(v) => {
            setMiReg(v);
            onChange({ mitralRRegurg: v });
          }}
        />
        <Slider
          label="Tricúspide — direta (estenose)"
          value={triFwd}
          min={tricuspidRForward.min}
          max={tricuspidRForward.max}
          step={0.0001}
          unit={tricuspidRForward.unit}
          logScale
          onChange={(v) => {
            setTriFwd(v);
            onChange({ tricuspidRForward: v });
          }}
        />
        <Slider
          label="Tricúspide — reversa (insuficiência)"
          value={triReg}
          min={tricuspidRRegurg.min}
          max={tricuspidRRegurg.max}
          step={1}
          unit={tricuspidRRegurg.unit}
          logScale
          onChange={(v) => {
            setTriReg(v);
            onChange({ tricuspidRRegurg: v });
          }}
        />
        <Slider
          label="Pulmonar — direta (estenose)"
          value={pulFwd}
          min={pulmonicRForward.min}
          max={pulmonicRForward.max}
          step={0.0001}
          unit={pulmonicRForward.unit}
          logScale
          onChange={(v) => {
            setPulFwd(v);
            onChange({ pulmonicRForward: v });
          }}
        />
        <Slider
          label="Pulmonar — reversa (insuficiência)"
          value={pulReg}
          min={pulmonicRRegurg.min}
          max={pulmonicRRegurg.max}
          step={1}
          unit={pulmonicRRegurg.unit}
          logScale
          onChange={(v) => {
            setPulReg(v);
            onChange({ pulmonicRRegurg: v });
          }}
        />
      </fieldset>

      <fieldset>
        <legend>Suporte circulatório mecânico</legend>
        <p className="fieldset-note">
          Cada dispositivo como fonte/dreno de fluxo com curva P-Q própria
          (IABP: deslocamento de volume sincronizado ao ciclo). Ligar mais
          de um ao mesmo tempo é permitido (ex.: Impella + IABP).
        </p>

        <label className="didactic-checkbox">
          <input
            type="checkbox"
            checked={iabpOn}
            onChange={(e) => {
              const v = e.target.checked;
              setIabpOn(v);
              onChange({ iabpEnabled: v });
            }}
          />
          IABP (balão intra-aórtico)
        </label>
        {iabpOn && (
          <Slider
            label="Volume do balão"
            value={iabpVol}
            min={iabpVolumeMl.min}
            max={iabpVolumeMl.max}
            step={1}
            unit={iabpVolumeMl.unit}
            onChange={(v) => {
              setIabpVol(v);
              onChange({ iabpVolumeMl: v });
            }}
          />
        )}

        <label className="didactic-checkbox">
          <input
            type="checkbox"
            checked={impellaOn}
            onChange={(e) => {
              const v = e.target.checked;
              setImpellaOn(v);
              onChange({ impellaEnabled: v });
            }}
          />
          Impella (VE → aorta)
        </label>
        {impellaOn && (
          <>
            <Slider
              label="Fluxo máx. (Q0)"
              value={impellaQ}
              min={impellaQ0.min}
              max={impellaQ0.max}
              step={1}
              unit={impellaQ0.unit}
              onChange={(v) => {
                setImpellaQ(v);
                onChange({ impellaQ0: v });
              }}
            />
            <Slider
              label="Inclinação P-Q (k)"
              value={impellaKVal}
              min={impellaK.min}
              max={impellaK.max}
              step={0.01}
              unit={impellaK.unit}
              onChange={(v) => {
                setImpellaKVal(v);
                onChange({ impellaK: v });
              }}
            />
          </>
        )}

        <label className="didactic-checkbox">
          <input
            type="checkbox"
            checked={ecmoOn}
            onChange={(e) => {
              const v = e.target.checked;
              setEcmoOn(v);
              onChange({ ecmoEnabled: v });
            }}
          />
          ECMO VA (veno-arterial)
        </label>
        {ecmoOn && (
          <>
            <Slider
              label="Fluxo máx. (Q0)"
              value={ecmoQ}
              min={ecmoQ0.min}
              max={ecmoQ0.max}
              step={1}
              unit={ecmoQ0.unit}
              onChange={(v) => {
                setEcmoQ(v);
                onChange({ ecmoQ0: v });
              }}
            />
            <Slider
              label="Inclinação P-Q (k)"
              value={ecmoKVal}
              min={ecmoK.min}
              max={ecmoK.max}
              step={0.01}
              unit={ecmoK.unit}
              onChange={(v) => {
                setEcmoKVal(v);
                onChange({ ecmoK: v });
              }}
            />
          </>
        )}
      </fieldset>
    </section>
  );
}
