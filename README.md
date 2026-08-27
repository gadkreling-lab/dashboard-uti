# Simulador de Loops Pressão-Volume

Simulador interativo, em tempo real, de loops pressão-volume do sistema
cardiovascular, com finalidade educacional para médicos (intensivistas,
cardiologistas, anestesistas). Ver `PROMPT.md` para a especificação
original, `MODEL.md` para a fisiologia e equações, `ARCHITECTURE.md` para
o plano de arquitetura, e `LIMITATIONS.md` para o que o modelo **não**
captura.

> **Disclaimer.** Ferramenta educacional. Não validada para decisão
> clínica em pacientes individuais.

## Status: Fase 2

Circuito fechado completo: VE, VD, AE, AD (mesma formulação TVE), 4
válvulas (mitral, aórtica, tricúspide, pulmonar — diodo-resistivo),
Windkessel sistêmico de 3 elementos + Windkessel pulmonar de 2 elementos,
compartimentos venosos sistêmico/pulmonar com volume estressado/
não-estressado, MSFP (algébrica e por "parada virtual") e as curvas do
diagrama de Guyton (varredura de PVC clampada) derivadas por simulação
em `src/core/guyton.ts`. Dois painéis de loop P-V (VE e VD), traçados de
`P_VE(t)`/`P_ao(t)`, e sliders de contratilidade (`Ees` VE/VD), EDPVR
(`P0`, `λ`), pós-carga sistêmica (`Rp`, `Ca`) e pulmonar (`RpPulm`),
frequência cardíaca, tônus venoso e atraso AV. Tudo em Canvas 2D,
atualizado em tempo real a partir de um Web Worker.

O que **não** está ainda (ver `ARCHITECTURE.md` Seção 7 para o escopo
completo e `LIMITATIONS.md` para as implicações fisiológicas):
interdependência ventricular, pericárdio, pressão intratorácica, lesões
valvares, presets clínicos, PVA/MVO2, exportação — e, dentro da própria
Fase 2, o painel de UI do diagrama de Guyton e o teste automatizado de
consistência do cruzamento das curvas (as funções de varredura já
existem em `guyton.ts`, só não têm painel nem teste ainda).

## Como rodar

Requer Node.js 20+.

```bash
npm install

npm run dev      # servidor de desenvolvimento (Vite), http://localhost:5173
npm test         # suíte de testes (Vitest) — solver + validações fisiológicas
npm run build    # build de produção (tsc -b && vite build)
npm run lint      # oxlint
```

`npm test` roda a suíte inteira do núcleo de simulação: conservação de
volume, direção dos efeitos fisiológicos isolados (pós-carga,
contratilidade, pré-carga/bolus, frequência cardíaca), detecção de
instabilidade, validação analítica contra a fórmula fechada de
acoplamento V-A (Sunagawa et al. 1983), regime estável dentro das faixas
normais de referência, instrumentação de desempenho do solver, e (Fase 2)
igualdade de SV/DC entre VE e VD no circuito fechado e resposta da MSFP a
volume estressado/FC.

## Estrutura do projeto

```
src/
  core/            núcleo de simulação puro — sem React/DOM, testável em
                    Node isolado (params.ts, units.ts, chambers.ts,
                    valves.ts, circulation.ts, integrator.ts, state.ts,
                    simulation.ts, metrics.ts, guyton.ts, __tests__/)
  worker/          Web Worker do solver — laço de integração desacoplado
                    do render, publica para a UI via postMessage/
                    ArrayBuffer transferível (protocol.ts, simWorker.ts)
  render/          desenho em Canvas 2D — buffer circular + funções de
                    desenho do loop P-V e dos traçados de tempo
  ui/              componentes React — painéis, controles (sliders),
                    hooks de integração com o worker e o laço de render
```

Ver `ARCHITECTURE.md` para o racional completo dessa divisão (em
particular: por que `core` não depende de React/DOM, e a decisão sobre o
protocolo de comunicação com o worker).

## Padrões de código

TypeScript estrito, sem `any`. Tipos nomeados para grandezas físicas em
`core/units.ts` (decisão documentada ali: aliases simples, não branded
types — ver o comentário no topo do arquivo). Toda constante fisiológica
vive em `core/params.ts`, com `default`/`min`/`max`/`unit`/`source` — sem
números mágicos no solver.
