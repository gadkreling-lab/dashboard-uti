interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
  /**
   * Escala logarítmica (Fase 4) — necessária para as resistências de
   * válvula (`params.ts` 2.1), cuja faixa fisiológica/patológica cobre
   * 3-4 ordens de grandeza (ex.: `aorticRRegurg` de 0,05 a 1000
   * mmHg·s/mL); um slider linear deixaria quase toda a faixa "normal"
   * espremida num punhado de pixels. `min`/`max` continuam em unidades
   * lineares — a conversão para/de log10 é interna a este componente.
   */
  logScale?: boolean;
}

export function Slider({ label, value, min, max, step, unit, onChange, logScale }: SliderProps) {
  const digits = step < 0.01 ? 3 : 2;

  if (logScale) {
    const logMin = Math.log10(min);
    const logMax = Math.log10(max);
    const logStep = (logMax - logMin) / 200; // 200 posições ao longo de toda a faixa
    const logValue = Math.log10(Math.max(value, min));
    return (
      <label className="slider-row">
        <span className="slider-label">
          {label} <span className="slider-value">{value.toFixed(digits)} {unit}</span>
        </span>
        <input
          type="range"
          min={logMin}
          max={logMax}
          step={logStep}
          value={logValue}
          onChange={(e) => onChange(Math.pow(10, Number(e.target.value)))}
        />
      </label>
    );
  }

  return (
    <label className="slider-row">
      <span className="slider-label">
        {label} <span className="slider-value">{value.toFixed(digits)} {unit}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
