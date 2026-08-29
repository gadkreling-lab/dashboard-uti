# Simulador de Loops Pressão-Volume

Simulador interativo, em tempo real, de loops pressão-volume do sistema
cardiovascular, com finalidade educacional para médicos (intensivistas,
cardiologistas, anestesistas). Ver `PROMPT.md` para a especificação
original, `MODEL.md` para a fisiologia e equações, `ARCHITECTURE.md` para
o plano de arquitetura, e `LIMITATIONS.md` para o que o modelo **não**
captura.

> **Disclaimer.** Ferramenta educacional. Não validada para decisão
> clínica em pacientes individuais.

## Status: Fase 6 (todas as fases do PROMPT.md entregues, incluindo a opcional)

Circuito fechado completo (Fase 2: VE, VD, AE, AD, 4 válvulas, Windkessel
sistêmico + pulmonar, compartimentos venosos com volume estressado/
não-estressado, MSFP, curvas de Guyton) + interdependência ventricular via
septo, pericárdio (com efusão/tamponamento) e pressão intratorácica com
separação transmural/medida (Fase 3), ver `src/core/interdependence.ts`,
+ lesões valvares expostas na UI, 18 presets clínicos e painel de
métricas completo com PVA/MVO2/eficiência/Ea/Ea-Ees/τ (Fase 4), ver
`src/core/presets.ts`/`src/core/metrics.ts`, + modo didático: anotações
das 4 fases do ciclo no loop do VE, comparação antes/depois (loop
"fantasma"), exportação de PNG/CSV, e tour guiado (Fase 5), ver
`src/ui/DidacticPanel.tsx`, **+ suporte circulatório mecânico: IABP
(contrapulsação), Impella (VE→Ao) e ECMO VA — cada um como fonte/dreno de
fluxo (ou, no caso do IABP, deslocamento de volume) com sua própria curva
P-Q, ligáveis simultaneamente (Fase 6)**, ver `src/core/devices.ts`.
Dois painéis de loop P-V (VE e VD, cada um com a curva transmural e a
curva de pressão *medida* — transmural + Pth — sobrepostas, mais a reta
de Ea no painel do VE), traçados de `P_VE(t)`/`P_ao(t)`, painel de
métricas com a leitura transmural-vs-medida sempre em par (EF/DC/Ea-Ees
com faixa semântica colorida normal/borderline/anormal — `src/ui/
metricBands.ts` — e o loop "fantasma" de comparação capturado
automaticamente na primeira troca de preset, ideias vistas e adaptadas
do simulador cathmath.org/pvloop), seletor de
presets clínicos com nota explicativa, e sliders de contratilidade (`Ees`
VE/VD), EDPVR (`P0`, `λ`), pós-carga sistêmica (`Rp`, `Ca`) e pulmonar
(`RpPulm`), frequência cardíaca, tônus venoso, atraso AV, rigidez septal,
efusão pericárdica, modo de ventilação (espontânea/PEEP), resistências de
válvula (lesões — estenose/insuficiência, escala logarítmica, 4 valvas) e
suporte circulatório mecânico (IABP/Impella/ECMO). Tudo em Canvas 2D,
atualizado em tempo real a partir de um Web Worker.

O que **não** está ainda (ver `ARCHITECTURE.md` Seção 7 para o escopo
completo e `LIMITATIONS.md` para as implicações fisiológicas): inertância
aórtica (`L`), curva de Klotz, e o painel visual de UI do diagrama de
Guyton (o cruzamento em X das curvas de retorno venoso/função cardíaca em
si — corrigido na raiz nesta sessão por uma solução em forma fechada, ver
MODEL.md 3.5/D12 — já existe e está testado, `guytonConsistency.test.ts`,
só falta o painel).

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
normais de referência, instrumentação de desempenho do solver, (Fase 2)
igualdade de SV/DC entre VE e VD no circuito fechado e resposta da MSFP a
volume estressado/FC, consistência da curva de função cardíaca varrida
contra a malha fechada, (Fase 3) equalização das pressões diastólicas +
queda de SV sob tamponamento, e queda de SV com divergência
transmural/medida sob PEEP, e (Fase 4) SW/PE contra casos analíticos
(formas sintéticas + quadratura de Simpson independente), as 3 assinaturas
qualitativas de lesão valvar exigidas em PROMPT.md 7 (insuficiência mitral/
aórtica, estenose aórtica), estabilidade dos 18 presets clínicos (aplicados
de uma vez, sem rampa — ver `guardFlow`/MODEL.md 6/D10), convergência do
acumulador de métricas em tempo real (SW/PVA/MVO2/Ea) contra o cálculo
offline, regressão da correção de causa raiz de `guardFlow` (PEEP=15 a
partir de um estado recém-criado, tamponamento extremo + tônus venoso
máximo simultâneos), (Fase 5) localização do último ciclo fechado,
captura do loop "fantasma" e expansão do viewbox para incluí-lo, (Fase 6)
as assinaturas de cada dispositivo de suporte mecânico (IABP → ↑PAD,
Impella → ↑PAM e ↓EDV sob função comprometida, ECMO → ↑PAM sob falência
quase completa da bomba nativa) e estabilidade com os 3 ligados
simultaneamente no topo de suas faixas, o piso de resistência valvar
(`valves.ts`, MODEL.md D11) — correção de causa raiz que mantém as vias
mitral/tricúspide/pulmonar estáveis mesmo com `R_forward→0` extremo (antes
gerava `NaN` direto no cruzamento de pressão), sem alterar nenhum
comportamento na faixa documentada dos sliders —, e o cruzamento em X do
diagrama de Guyton (`guyton.ts`, MODEL.md D12) — curva de retorno venoso
resolvida em forma fechada (circuito de bypass linear), estritamente
decrescente, cruzando a curva de função cardíaca num ponto real dentro da
faixa fisiológica de PVC e deslocando-se na direção certa sob
venoconstrição, e a recalibração da largura de suavização valvar
(`VALVE_SMOOTH_MMHG`, MODEL.md D13) e do preset "Choque séptico" —
achados investigando bugs relatados pelo usuário — mais uma segunda
suíte de presets checando plausibilidade fisiológica (SV mínimo), não só
estabilidade numérica, e a correção de causa raiz do ESV (MODEL.md D14)
— fim VERDADEIRO da sístole via cruzamento de pressão na valva de saída,
não mais o mínimo global de volume do ciclo, que sob lesão regurgitante
severa marcava um ponto tardio demais e inflava EF/DC de forma
implausível, os rótulos de fase do loop caindo de "isovolumétrica/o"
quando a janela deixa de ser isovolumétrica de fato sob refluxo severo
(MODEL.md D15, medindo a excursão de volume dentro da janela, não só a
diferença entre seus dois extremos) — as duas janelas só relabelam sob
insuficiência MITRAL de fato (o mesmo vazamento retrógrado segue ativo
antes e depois do fechamento aórtico); insuficiência aórtica isolada, por
uma limitação estrutural documentada (falta de pressão atrial esquerda no
ring buffer, ver LIMITATIONS.md), nunca derruba nenhum dos dois rótulos —
, e a recalibração do preset "Choque
cardiogênico" (MODEL.md D16) — achado direto do usuário (pressões
hipertensivas e débito supranormal num preset de "choque"), corrigido
reduzindo a contratilidade de forma mais severa em vez de depender de
compensação neuro-hormonal dominante.

## Estrutura do projeto

```
src/
  core/            núcleo de simulação puro — sem React/DOM, testável em
                    Node isolado (params.ts, units.ts, chambers.ts,
                    valves.ts, circulation.ts, integrator.ts, state.ts,
                    simulation.ts, metrics.ts, guyton.ts,
                    interdependence.ts, __tests__/)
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
