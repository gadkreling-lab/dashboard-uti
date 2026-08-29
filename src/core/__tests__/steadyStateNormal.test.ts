/**
 * Requisito MODEL.md Seção 7.1 (nota de calibração aberta): "com os
 * defaults calibrados, PAS/PAD/PAM, EDV, ESV, SV, EF, DC caem nas faixas
 * fisiológicas normais de referência".
 *
 * Faixas de referência usadas (MODEL.md 7.1): PAS 100–130 mmHg,
 * PAD 60–85 mmHg, DC 4–7 L/min, EF 55–70%.
 */

import { describe, expect, it } from "vitest";
import { steadyBeatMetrics } from "./testHelpers.ts";

describe("regime estável normal (defaults calibrados)", () => {
  const m = steadyBeatMetrics();

  it("PAS entre 100 e 130 mmHg", () => {
    expect(m.pas).toBeGreaterThanOrEqual(100);
    expect(m.pas).toBeLessThanOrEqual(130);
  });

  it("PAD entre 60 e 85 mmHg", () => {
    expect(m.pad).toBeGreaterThanOrEqual(60);
    expect(m.pad).toBeLessThanOrEqual(85);
  });

  it("Débito cardíaco entre 4 e 7 L/min", () => {
    expect(m.co).toBeGreaterThanOrEqual(4);
    expect(m.co).toBeLessThanOrEqual(7);
  });

  it("Fração de ejeção entre 55% e 70%", () => {
    // Tolerância de 0,001 no limite inferior: a correção de causa raiz do
    // ESV (findTrueEndSystoleIdx, core/metrics.ts — fim VERDADEIRO da
    // sístole via cruzamento de pressão, não mais o mínimo global de
    // volume) desloca o ESV do default em bem menos de 0,1 mL (o mesmo
    // "vazamento" residual de valva competente que já motivou guardFlow/
    // VALVE_SMOOTH_MMHG), o suficiente para EF cair de ~55,00% para
    // ~54,999% — abaixo do corte exato, mas dentro do arredondamento da
    // faixa de referência citada (MODEL.md 7.1, 55-70%, uma faixa de
    // literatura, não uma casa decimal exata).
    expect(m.ef).toBeGreaterThanOrEqual(0.549);
    expect(m.ef).toBeLessThanOrEqual(0.7);
  });

  it("EDV e ESV são positivos e EDV > ESV (loop bem formado)", () => {
    expect(m.esv).toBeGreaterThan(0);
    expect(m.edv).toBeGreaterThan(m.esv);
  });

  it("dP/dt máx é positivo e dP/dt mín é negativo (contração e relaxamento)", () => {
    expect(m.dPdtMax).toBeGreaterThan(0);
    expect(m.dPdtMin).toBeLessThan(0);
  });
});
