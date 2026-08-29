/**
 * Suporte circulatório mecânico (Fase 6, MODEL.md 4.5, `devices.ts`) —
 * assinaturas qualitativas de cada dispositivo, cada uma comparando
 * regime estável com vs. sem o dispositivo ligado.
 */

import { describe, expect, it } from "vitest";
import { steadyBeatMetrics, settledSimulation } from "./testHelpers.ts";

describe("IABP — contrapulsação", () => {
  it("↑ pressão diastólica aórtica (PAD) com o balão ligado", () => {
    const baseline = steadyBeatMetrics();
    const withIabp = steadyBeatMetrics({ iabpEnabled: true, iabpVolumeMl: 40 });
    expect(withIabp.pad).toBeGreaterThan(baseline.pad);
  }, 20000);
});

describe("Impella — bomba axial VE→Ao", () => {
  // Coração comprometido (análogo ao preset "choque cardiogênico") — torna
  // o efeito do suporte claramente atribuível ao dispositivo, não
  // confundido com uma função basal já adequada.
  const compromised = { Ees_VE: 1.0, Rp: 1.4 };

  it("↑ pressão arterial média (PAM) com o Impella ligado", () => {
    const baseline = steadyBeatMetrics(compromised);
    const withImpella = steadyBeatMetrics({
      ...compromised,
      impellaEnabled: true,
      impellaQ0: 58,
      impellaK: 0.2,
    });
    expect(withImpella.pam).toBeGreaterThan(baseline.pam);
  }, 20000);

  it("↓ volume diastólico final do VE (descarga ventricular) com o Impella ligado", () => {
    const baseline = steadyBeatMetrics(compromised);
    const withImpella = steadyBeatMetrics({
      ...compromised,
      impellaEnabled: true,
      impellaQ0: 58,
      impellaK: 0.2,
    });
    expect(withImpella.edv).toBeLessThan(baseline.edv);
  }, 20000);
});

describe("ECMO VA — suporte veno-arterial", () => {
  // Falência quase completa da bomba — o objetivo do teste é mostrar que o
  // ECMO sustenta perfusão substancialmente melhor que a bomba nativa
  // sozinha nesse cenário, não replicar hemodinâmica normal.
  const nearFailure = { Ees_VE: 0.5, Ees_VD: 0.15 };

  it("↑ pressão arterial média (PAM) com o ECMO ligado, sob falência quase completa da bomba nativa", () => {
    const baseline = steadyBeatMetrics(nearFailure);
    const withEcmo = steadyBeatMetrics({
      ...nearFailure,
      ecmoEnabled: true,
      ecmoQ0: 67,
      ecmoK: 0.15,
    });
    expect(withEcmo.pam).toBeGreaterThan(baseline.pam * 1.2);
  }, 20000);
});

describe("os 3 dispositivos simultâneos — estabilidade", () => {
  it("permanece estável com IABP + Impella + ECMO ligados ao mesmo tempo, no topo das respectivas faixas de slider", () => {
    const sim = settledSimulation(
      {
        iabpEnabled: true,
        iabpVolumeMl: 60,
        impellaEnabled: true,
        impellaQ0: 100,
        impellaK: 0.6,
        ecmoEnabled: true,
        ecmoQ0: 120,
        ecmoK: 0.5,
      },
      30,
    );
    // `settledSimulation` já lança se instável — chegar aqui sem exceção já é o teste.
    expect(sim.t).toBeGreaterThan(0);
  }, 20000);
});
