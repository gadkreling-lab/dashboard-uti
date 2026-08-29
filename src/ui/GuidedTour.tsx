/**
 * Tour guiado (Fase 5, PROMPT.md Seção 5). Modal sequencial simples — sem
 * biblioteca de spotlight/tooltip posicional (escopo consciente: ver
 * ARCHITECTURE.md Seção 7, "Fase 5" — um tour com destaque posicional por
 * painel é um refinamento futuro, não essencial para o objetivo didático
 * de orientar um usuário novo pela primeira vez).
 */

import { useState } from "react";

interface TourStep {
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  {
    title: "Bem-vindo",
    text: "Este simulador mostra, em tempo real, como o coração e a circulação respondem a mudanças de contratilidade, pré-carga, pós-carga, frequência cardíaca, lesões valvares e mais — através do loop pressão-volume (P-V), a ferramenta central de fisiologia cardiovascular usada por intensivistas e cardiologistas.",
  },
  {
    title: "Loop P-V do Ventrículo Esquerdo",
    text: "A alça amarela é o loop P-V do VE ao longo de um batimento: eixo horizontal = volume, eixo vertical = pressão. A curva laranja (ESPVR) é o limite sistólico — quão \"forte\" o coração contrai; a curva verde (EDPVR) é o limite diastólico — quão \"rígido\" o coração está relaxado. A reta pontilhada azul é a Ea (elastância arterial efetiva), que representa a pós-carga vista pelo coração.",
  },
  {
    title: "Loop P-V do Ventrículo Direito",
    text: "Mesmo tratamento, para o lado direito do coração — normalmente um loop mais \"achatado\" (câmara de baixa pressão), útil para ensinar falência de VD e hipertensão pulmonar.",
  },
  {
    title: "Traçados no tempo",
    text: "Mostra como a pressão do VE e a pressão aórtica variam ao longo dos últimos batimentos — complementa o loop P-V mostrando a dimensão do tempo que o loop, por si só, não mostra.",
  },
  {
    title: "Controles",
    text: "Os sliders mudam parâmetros fisiológicos em tempo real — contratilidade, EDPVR, pós-carga, frequência cardíaca, tônus venoso, lesões valvares, pericárdio e ventilação. Cada mudança já aparece no próximo batimento.",
  },
  {
    title: "Presets clínicos",
    text: "18 cenários prontos (choque séptico, tamponamento, estenose aórtica, etc.), cada um com uma nota explicando o que mudou e por quê — um jeito rápido de demonstrar uma síndrome clínica inteira sem mexer em cada slider manualmente.",
  },
  {
    title: "Painel de métricas",
    text: "Números derivados do loop: SV, EF, DC, PAS/PAD/PAM, e o painel de trabalho/energia (SW, PVA, MVO2, eficiência, Ea, τ) — o \"resumo numérico\" do que o loop está mostrando visualmente.",
  },
  {
    title: "Ferramentas didáticas",
    text: "Marque o loop atual como referência para comparar visualmente um \"antes\" (cinza, tracejado) contra um \"depois\" — útil para ensinar o efeito de uma intervenção. Também dá para exportar o loop como PNG ou o estado atual como CSV para levar para uma aula.",
  },
];

interface GuidedTourProps {
  onClose: () => void;
}

export function GuidedTour({ onClose }: GuidedTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;

  return (
    <div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Tour guiado">
      <div className="tour-modal">
        <div className="tour-header">
          <span className="tour-step-count">
            Passo {stepIndex + 1} de {STEPS.length}
          </span>
          <button type="button" className="tour-close" onClick={onClose} aria-label="Fechar tour">
            ✕
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-footer">
          <button type="button" onClick={() => setStepIndex((i) => i - 1)} disabled={isFirst}>
            Anterior
          </button>
          {isLast ? (
            <button type="button" onClick={onClose}>Concluir</button>
          ) : (
            <button type="button" onClick={() => setStepIndex((i) => i + 1)}>Próximo</button>
          )}
        </div>
      </div>
    </div>
  );
}
