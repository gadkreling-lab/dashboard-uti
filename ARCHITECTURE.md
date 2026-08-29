# ARCHITECTURE.md — Plano de arquitetura

Status: **Fase 0 (pré-código)**, para aprovação junto com `MODEL.md`. Descreve a
arquitetura alvo (para orientar decisões que a Fase 1 já precisa tomar corretamente,
mesmo implementando só um subconjunto) e o escopo concreto da Fase 1.

## 1. Stack

- **Vite + React + TypeScript**, estrito (`strict: true`, sem `any`).
- **Vitest** para testes (roda o núcleo de simulação puro em Node, sem DOM).
- Nenhuma dependência de gráficos pesada (sem D3, sem Recharts) — Canvas 2D nativo.
- Nenhum framework de estado global pesado (Redux etc.) — necessidade real aqui é
  pequena: parâmetros (poucas dezenas de números) + buffers de simulação, não um grafo
  de estado de aplicação complexo.

## 2. Estrutura de diretórios (visão completa; Fase 1 usa um subconjunto)

```
/src
  /core                      # PURO — sem import de React/DOM, testável isolado em Node
    params.ts                # todo parâmetro físico: default/min/max/unit/source
    units.ts                 # branded types (mmHg, mL, mmHgPerML, ...) + conversões de apresentação
    chambers.ts               # P(V,t), ESPVR, EDPVR, Klotz (Fase 2+), e(t) double-Hill/seno
    valves.ts                 # diodo-resistor + inertância
    circulation.ts            # Windkessel 3-el., compartimento venoso (Fase 2+), pulmonar (Fase 2+)
    guyton.ts                 # varredura de PVC → curvas de retorno venoso/função cardíaca (Fase 2+)
    interdependence.ts        # septo/pericárdio/Pth (Fase 3)
    metrics.ts                # SV, EF, DC, dP/dt, τ, PVA, MVO2, Ea, Ea/Ees...
    integrator.ts             # RK4 passo fixo + detecção de instabilidade
    state.ts                  # tipo do vetor de estado + montagem/decomposição
    presets.ts                # presets clínicos como overrides completos de params
                                # (Fase 4, entregue) — inclui diurético/diálise
                                # (BH negativo), emenda aprovada após a Fase 1
    devices.ts                 # suporte circulatório mecânico: BIA, Impella, ECMO VA
                                # como fonte/dreno de fluxo com curva P-Q própria
                                # (Fase 6 — confirmada, não mais opcional, ver MODEL.md)
    __tests__/                # Vitest: testes de validação fisiológica (Seção 7 do MODEL.md)
  /worker
    simWorker.ts               # laço de simulação: recebe params via postMessage,
                                # roda integrator em passo fixo, escreve em buffers
                                # circulares, publica métricas throttled (~5-10 Hz)
    protocol.ts                # tipos das mensagens worker<->main thread
  /render
    canvasPvLoop.ts            # desenho do loop PV (Canvas 2D, requestAnimationFrame)
    canvasTraces.ts            # traçados de tempo (P aórtica, P VE, fluxo, e(t)...)
    canvasGuyton.ts            # diagrama de Guyton (Fase 2+)
    ringBuffer.ts              # buffer circular tipado, tamanho fixo, sem alocação em uso
  /ui
    App.tsx
    PvLoopPanel.tsx             # monta <canvas>, delega desenho a canvasPvLoop, sem estado por frame
    TracesPanel.tsx
    MetricsPanel.tsx            # lê métricas throttled (React state normal aqui é OK — 5-10Hz)
    controls/                   # sliders agrupados por categoria (contratilidade, pré-carga...)
    useSimWorker.ts              # hook: cria o worker, expõe setParams(), assina métricas throttled
  main.tsx
/tests                          # (ou dentro de /core/__tests__, ver Seção 6)
README.md
MODEL.md
ARCHITECTURE.md
LIMITATIONS.md                  # a partir da Fase 1
PROMPT.md
```

**Por que `core` não importa React/DOM:** é o requisito mais importante do documento
de padrões de código (Seção 9 do `PROMPT.md`) — o solver precisa ser testável em Node
puro, e precisa poder rodar dentro do Web Worker (que não tem acesso ao DOM/React de
qualquer forma). Isolar `core` também é o que permite escrever os testes de validação
fisiológica (Seção 7 do `PROMPT.md`) sem precisar montar componentes React.

## 3. Fluxo de dados

```
[UI: sliders]
     │ (usuário arrasta um slider)
     ▼
setParams(partial) ──────────► postMessage({type:"params", payload}) ──────► [Worker]
                                                                                 │
                                                                    integrator.step()
                                                                    em loop com dt fixo,
                                                                    N passos por "tick" de
                                                                    worker (setInterval/
                                                                    self-scheduling), grava
                                                                    em ring buffers locais
                                                                    ao worker
                                                                                 │
                                              a cada tick: copia janela do ring     │
                                              buffer + métricas para um             │
                                              ArrayBuffer transferível ──────────────┘
                                                          │
                                                          ▼
                                         postMessage(buffer, [buffer])  (transferable,
                                                                         zero-copy)
                                                          │
                                                          ▼
                                            [main thread] useSimWorker.onmessage
                                                          │
                                    ┌─────────────────────┼───────────────────────┐
                                    ▼                                             ▼
                     grava em ring buffer "de exibição"                métricas: setState
                     (mesma estrutura, no main thread)                 React throttled
                     — SEM disparar re-render React                    (~5-10 Hz, é OK
                                                                         re-renderizar aqui)
                                    │
                                    ▼
                    requestAnimationFrame loop (render/) lê o ring
                    buffer de exibição diretamente (refs, não state)
                    e desenha no Canvas 2D a cada frame — este loop
                    NÃO depende de re-render do React
```

**Ponto central:** existem **dois relógios independentes** — o passo de integração
(fixo, 0,2–0,5 ms, dentro do worker) e o frame de render (variável, ~16-33 ms, no main
thread via `requestAnimationFrame`). Eles só se comunicam por buffers, nunca por
acoplamento direto. Isso é o que permite manter render fluido mesmo se o solver
atrasar um pouco, e vice-versa.

## 4. Decisão de modelagem D5 — protocolo de comunicação com o Worker

Trade-off explícito (o prompt pede isso quando há mais de uma opção defensável):

| Opção | Vantagem | Desvantagem |
|---|---|---|
| **`SharedArrayBuffer`** + `Atomics`, worker e main thread leem/escrevem o mesmo buffer sem cópia | Latência mínima teórica, sem overhead de `postMessage` | Exige cabeçalhos `Cross-Origin-Opener-Policy`/`Cross-Origin-Embedder-Policy` no servidor que serve a página — nem todo host estático simples (ex. GitHub Pages sem configuração extra) envia esses headers por padrão; quebra silenciosamente em produção se o deploy não for pensado para isso desde o início |
| **`postMessage` com `ArrayBuffer` transferível** (transferable objects), sem `SharedArrayBuffer` | Funciona em qualquer host estático sem configuração especial de headers; ainda é zero-copy (transferência de ownership, não clonagem) | Não é *verdadeiramente* compartilhado — cada mensagem transfere um snapshot; para nossa taxa de atualização (throttled ~5-10 Hz para métricas, buffer de traçado em batch por tick) isso é perfeitamente suficiente, e a re-alocação de um novo `ArrayBuffer` do lado do worker a cada tick usa um pool pré-alocado para não violar a regra de "sem alocação no loop quente" |

**Decisão:** `postMessage` com transferable `ArrayBuffer` e um pequeno pool de buffers
reciclados no worker (double-buffering: enquanto um buffer está "em trânsito"
transferido para o main thread, o worker escreve no outro; quando o main thread
termina de consumir, devolve a posse via outro `postMessage` transferindo de volta —
ou, mais simples e suficiente na nossa taxa de throttling, o worker simplesmente
aloca de um pool de 2-3 buffers de tamanho fixo pré-alocados na inicialização e
os reutiliza em rotação). Evita a fragilidade de deploy do `SharedArrayBuffer` sem
abrir mão do requisito de "sem alocação no loop de integração" (a alocação do pool
acontece uma vez, na inicialização do worker, não a cada passo/tick).

## 5. Buffers circulares

`RingBuffer<T>` genérico tipado (Float32Array por canal — tempo, P_VE, P_ao, V_VE,
fluxo aórtico, e(t)...), tamanho fixo calculado para cobrir a janela de tempo que a UI
precisa mostrar (ex. últimos ~3-4 ciclos cardíacos ao FC mínimo suportado, para os
traçados de tempo) mais o necessário para desenhar 1-2 loops PV completos (loop atual +
loop "fantasma" anterior, guardado como snapshot separado no momento da mudança de
parâmetro, não recalculado do ring buffer geral). Escrita é sempre por índice
circular (`idx = (idx+1) % capacity`), nunca `push`/`shift` (que realocariam).

## 6. Testes

- `core/__tests__/*.test.ts`, Vitest, rodando em Node (sem jsdom necessário para o
  núcleo). `npm test` roda tudo.
- Cada teste de validação fisiológica da Seção 7 do `PROMPT.md` vira um `describe`
  block referenciando explicitamente qual requisito do prompt está validando (para
  rastreabilidade), com o `MODEL.md` como fonte da verdade sobre o que "correto"
  significa numericamente.
- Testes de performance (fps, tempo médio por passo do solver) são medidos e
  reportados via um contador simples embutido na UI (não como assertion de CI — CPU de
  CI não reflete o MacBook Air alvo), mas o *código de instrumentação* (contador de
  fps, tempo médio/passo) é parte do escopo de código, não só um "nice to have"
  manual — é como reportamos a meta de desempenho da Seção 3 do prompt de forma
  verificável, não anedótica.

## 7. Escopo concreto da Fase 1

Implementa exatamente o que `PROMPT.md` pede na linha da Fase 1, nem mais nem menos:

**Modelo físico ativo:**
- VE isolado com TVE completo (ESPVR linear + flag não-linear, EDPVR exponencial,
  `e(t)` double-Hill + seno elevado seletável).
- Válvula aórtica e válvula mitral (diodo-resistivo; mitral precisa existir para
  fechar o ciclo de enchimento do VE, mesmo que ainda não haja AE — enchimento vem do
  reservatório venoso simplificado da Seção 3.1 do `MODEL.md`).
- Windkessel sistêmico de 3 elementos (`Zc`, `Ca`, `Rp`) + reservatório venoso
  simplificado de fechamento local (`Cv_simplificado`, Seção 3.1 do `MODEL.md`).
- RK4 passo fixo, detecção de instabilidade (NaN/volume negativo/deriva).

**Não entra ainda (fica documentado no MODEL.md, ativado em fases seguintes):** AE,
AD, VD, circulação pulmonar, volume estressado/não-estressado explícito por
compartimento, diagrama de Guyton, interdependência ventricular, pericárdio, Pth,
lesões valvares, presets clínicos, PVA/MVO2 completos (SW isolado do VE pode já ser
calculado, já que só depende do loop do VE).

**UI da Fase 1:**
- Painel do loop PV do VE (com ESPVR e EDPVR sobrepostas — já vale desenhar, é barato
  e ajuda a validar visualmente desde já; `Ea` fica para a Fase 3 conforme o prompt).
- Traçado de tempo mínimo: `P_VE(t)`, `P_ao(t)` (o restante dos traçados da Seção 6 do
  prompt depende de câmaras que só existem a partir da Fase 2).
- Sliders: `Ees_VE`, EDPVR (`P0_VE`, `λ_VE`), `Rp`, `Ca`, FC.
- Contador de fps e tempo médio por passo do solver, visível.
- Disclaimer educacional fixo na UI.
- Sem presets, sem exportação PNG/CSV ainda (Fases 4/5).

**Testes da Fase 1** (subconjunto da Seção 7 do prompt que já é testável com VE
isolado):
- Conservação de volume no circuito local (VE + Windkessel + reservatório): deriva
  < 0,1 mL em 200 batimentos.
- ↑`Rp` isolado → ↑pressão tele-sistólica, ↓SV, loop mais alto e estreito.
- ↑`Ees` isolado → loop mais alto e estreito, com ↑SV e ↓ESV.
- Bolus de volume (adicionar volume ao reservatório venoso simplificado) → ↑EDV e
  ↑SV, com achatamento progressivo em EDPVR mais rígida (`λ_VE` alto).
- ↑FC isolado → ↓tempo de enchimento, ↓SV, DC subindo menos que proporcionalmente.
- Detecção de instabilidade: teste que força `R_forward→0` extremo e verifica que o
  sistema ou permanece estável (piso mínimo aplicado) ou reporta o erro estruturado —
  nunca produz NaN silencioso.
- **Validação analítica do acoplamento V-A (novo, adicionado após leitura de
  Sunagawa, Maughan, Burkhoff, Sagawa 1983 — ver `MODEL.md` Seção 4.1):** para um
  conjunto de parâmetros fixos (`Ees`, `V0`, `Zc`, `Rp`, `Ca`, FC), calcular `Ea`
  pela fórmula fechada `Ea=(Zc+Rp)/[ts+τ(1−exp(−td/τ))]` e `SV` pela fórmula de
  acoplamento `SV=(V_ED−V0)/(1+Ea/Ees)`, e comparar com o `SV` medido no loop
  convergido do solver RK4 em regime estável. Este é o caso analítico mais forte da
  suíte da Fase 1 porque valida **magnitude**, não só direção — os testes
  qualitativos abaixo (↑Rp, ↑Ees) continuam valendo como checagem independente de
  direção do efeito.
- Teste de "steady-state normal": com os defaults calibrados, PAS/PAD/PAM, EDV, ESV,
  SV, EF, DC caem nas faixas fisiológicas normais de referência citadas no `MODEL.md`
  Seção 7.1.
- Teste de performance instrumentado (não é assertion dura de CI, mas roda e reporta):
  tempo médio por passo do solver.

Os demais testes da Seção 7 do prompt (SV VE=VD, insuficiências valvares, tamponamento,
Pth/PEEP, MSFP) precisam de estruturas que só existem a partir da Fase 2/3/4 e ficam
documentados no `MODEL.md` para quando chegar a hora.

### Fase 2 (entregue) — circuito fechado completo

**Modelo físico ativo (além de tudo da Fase 1):**
- 4 câmaras: VD, AE, AD com a mesma formulação TVE do VE (`chambers.ts`
  generalizado); átrios com offset de fase `avDelay` sobre o mesmo gerador
  `e(t)` (`phaseAdvance` em `ActivationParams`).
- 4 válvulas: tricúspide e pulmonar somam-se à mitral/aórtica já existentes
  (mesmo diodo-resistivo).
- Windkessel sistêmico de 3 elementos (inalterado) + Windkessel pulmonar de
  **2 elementos** (`RpPulm`, `CaPulm`, sem `Zc` próprio — decisão registrada
  em `MODEL.md` 3.3).
- Compartimentos venosos sistêmico (`V_sv`, `Csv`) e pulmonar (`V_pv`,
  `Cpv`) com volume estressado/não-estressado explícito e slider único de
  tônus venoso (`venousTone`) aplicado aos dois.
- `guyton.ts`: MSFP algébrica (`computeMsfpAlgebraic`, O(1), usada para o
  teste de resposta a volume estressado) e MSFP por "parada virtual"
  (`measureMsfpVirtualStop`, zera `Ees` dos ventrículos e deixa relaxar);
  varredura de PVC clampada para as curvas de retorno venoso e função
  cardíaca (`sweepVenousReturnCurve`/`sweepCardiacFunctionCurve`) e
  cruzamento por interpolação (`findGuytonCrossing`) — **sem** teste
  automatizado de consistência contra o ponto de operação em malha fechada
  e **sem** painel de UI ainda (maior fragilidade em aberto desta entrega,
  ver `MODEL.md` 3.5 e o resumo de entrega no fim da fase). **Nota
  posterior:** o cruzamento em X foi corrigido na raiz numa sessão futura
  (`sweepVenousReturnCurve` reescrita como forma fechada, MODEL.md D12) —
  ver a seção "Fase 3" abaixo; o painel de UI continua não implementado.
- Estado: `STATE_SIZE=8` (`V_VE, V_VD, V_AE, V_AD, V_ao, V_sv, V_pa, V_pv`,
  ordem igual à documentada em `MODEL.md` 5.1).

**UI da Fase 2 (além de tudo da Fase 1):**
- Segundo painel de loop P-V (VD), reaproveitando `drawPvLoop` generalizado
  por um seletor de câmara (`"VE" | "VD"`).
- Painel de métricas estendido: SV/EF/DC do VD, PAP sistólica/diastólica/
  média, PVC, PCP (proxy).
- Sliders novos: `Ees_VD`, `RpPulm`, `venousTone`, `avDelay`. **Não
  adicionados ainda:** sliders de contratilidade atrial isolada
  (`Ees_AE`/`Ees_AD`) e de complacência pulmonar (`CaPulm`) — parâmetros
  existem em `params.ts` e são ajustáveis programaticamente, só não têm
  slider dedicado nesta entrega.
- Traçados de tempo: ainda só `P_VE(t)`/`P_ao(t)` (mesmo escopo da Fase 1) —
  `P_VD(t)`/PAP/PVC/`e(t)` como traçados adicionais ficam para quando o
  painel de traçados for revisado (não bloqueante para os requisitos da
  Fase 2).

**Testes da Fase 2 (`closedLoopFase2.test.ts`, além da suíte da Fase 1
recalibrada para o circuito de 8 compartimentos):**
- `SV_VE ≈ SV_VD` e `DC_VE ≈ DC_VD` em regime estável, tolerância <1%.
- MSFP algébrica aumenta com tônus venoso e com bolus de volume.
- MSFP por parada virtual varia <20% entre FC=60 e FC=110 (a algébrica lida
  direto de um instante do coração batendo varia ~20%+ mais — investigado e
  documentado em `MODEL.md` 3.4/Nota de calibração como artefato de
  definição, não de física; por isso a versão "que importa" para reportar é
  a dinâmica).
- MSFP por parada virtual cai na faixa clássica (~4–15 mmHg).

### Fase 3 (entregue) — interdependência ventricular, pericárdio, Pth

**Modelo físico ativo (além de tudo da Fase 2):**
- `interdependence.ts` (novo): `solveSeptalShift` (Newton-Raphson com
  fallback de bisseção por expansão de bracket — ver MODEL.md 4.2),
  `pericardialPressure`, `intrathoracicPressure`.
- `circulation.ts` reescrito: pressões do VE/VD passam pelo balanço septal
  antes de virar pressão transmural; pericárdio somado às 4 câmaras; `Pth`
  soma-se às pressões "medidas" e entra nos 2 fluxos que cruzam a fronteira
  torácica (retorno venoso, ejeção aórtica) — ver MODEL.md 4.4.
- `valves.ts`: condutância suavizada (blend sigmoide em torno de `ΔP=0`, não
  mais uma chave `max(0,ΔP)/R` abrupta) — necessário para estabilidade sob
  restrição pericárdica (gradientes AV comprimidos perto de zero).
- `chambers.ts`: `pesDerivative`/`pedDerivative`/`chamberPressureDerivative`
  (novo) — usadas pelo Newton-Raphson septal.
- `metrics.ts`/`protocol.ts`/`simWorker.ts`: `edpVeTransmural`/
  `edpVeMeasured`/`raMeanTransmural`/`raMeanMeasured` (4 métricas novas,
  transmural vs. medida sempre em par).

**Fragilidade numérica descoberta e mitigada nesta fase (ver MODEL.md
decisões D7/D8 e `LIMITATIONS.md` para o relato completo da investigação):**
o RK4 de passo fixo divergia sob combinações de tônus venoso alto +
pericárdio ativo, mesmo depois de corrigir um bug real no fallback de
bisseção do solver septal (guarda de sinal invertida) — a causa raiz era
estrutural (pericárdio acopla os 4 volumes de câmara simultaneamente) e
exigiu recalibrar `λp` (10× mais suave) e suavizar o modelo de válvula, não
só ajustar `Ees_spt`.

**UI da Fase 3 (além de tudo da Fase 2):**
- Painel de métricas: seção "Transmural vs. medida" (EDP do VE, pressão
  média do AD, sempre os dois lado a lado).
- Sliders novos: rigidez septal (`Ees_spt`), efusão pericárdica
  (tamponamento), modo de ventilação (espontânea/PEEP) com slider de PEEP
  condicional.
- Segundo traço no loop P-V (`drawPvLoop`) com a pressão *medida*
  (transmural + Pth) sobreposta em tracejado — coincide com a transmural
  quando `Pth=0` (default), diverge visualmente ao ligar PEEP/ventilação
  espontânea. Requereu um 6º canal no protocolo worker→main (`Pth` por
  amostra, `protocol.ts`); verificado visualmente via Playwright.

**Testes da Fase 3 (`closedLoopFase3.test.ts`):**
- Tamponamento (efusão 300 mL) → ↓SV e convergência das 4 pressões
  diastólicas transmurais (espalhamento max-min menor que o basal).
- PEEP (10 mmHg, aplicado a uma simulação já assentada — ver nota de
  metodologia no próprio teste) → ↓SV, pressão de enchimento do AD *medida*
  sobe, e a *transmural* sobe bem menos (ou cai) que a medida — a assinatura
  que prova que a separação transmural/medida está implementada
  corretamente, não só que alguma pressão subiu.

**Guyton (fechando a pendência da Fase 2, investigado a fundo na Fase 3):**
ver MODEL.md 3.5 e LIMITATIONS.md para o relato completo — `V_sv` (a
montante) não produz o cruzamento clássico em X; `V_AD` (a jusante, a
variável certa) exige volumes atriais fisiologicamente implausíveis na
faixa normal de PVC. `sweepCardiacFunctionCurve` sozinha ficou validada
como fiel à malha fechada (`guytonConsistency.test.ts`, <1% de erro no DC e
na PVC medida), mas o cruzamento em X e o painel visual continuavam sem
solução.

**Corrigido na raiz numa sessão posterior (MODEL.md decisão D12):** a
causa raiz era medir a curva de retorno *dinamicamente*, com a câmara
atrial de verdade participando do clamp — o experimento clássico de
Guyton desvia (bypassa) o coração e os pulmões inteiramente. Modelado
assim, `sweepVenousReturnCurve` deixou de ser uma simulação dinâmica e
passou a resolver, em forma fechada, um circuito linear de 2 nós (`V_ao`,
`V_sv`) — sem clamp de volume implausível, estritamente decrescente por
construção. O cruzamento em X agora existe e é testado
(`guytonConsistency.test.ts`): ponto real dentro da faixa fisiológica de
PVC, deslocando-se na direção certa sob venoconstrição. O painel visual
de UI continua não implementado (a infraestrutura de dados já existe e
está testada) — ver LIMITATIONS.md para o relato completo.

### Fase 4 (entregue) — lesões valvares, presets, PVA/MVO2, reta de Ea

**Modelo físico ativo (além de tudo da Fase 3):** nenhum mecanismo novo —
lesões valvares já existiam como parâmetros desde a Fase 1/2
(`aorticRForward`/`aorticRRegurg`/etc. em `params.ts`), só não estavam
expostos na UI. `presets.ts` (novo) define 18 presets clínicos como
overrides completos de `defaultParams()` (não deltas incrementais).

**Núcleo — `metrics.ts` estendido:**
- `shoelaceArea` (SW), `potentialEnergy` (PE, integral analítica fechada de
  Pes−Ped entre V0 e ESV), `tauWeiss` (τ, regressão log-linear
  assíntota-zero) — todas com contrapartes O(1) streaming em
  `CycleMetricsTracker`/`updateCycleMetricsTracker` para o worker em tempo
  real (acumulador incremental do shoelace fechando contra a 1ª amostra do
  ciclo; janela do τ ancorada no pico de pressão sistólica, não no volume
  mínimo, por não poder "olhar para trás" — ver MODEL.md 6/D9 para o porquê
  completo dessa diferença offline vs. streaming).
- `computeBeatMetrics`/`updateCycleMetricsTracker` passam a receber
  `PvaParams` (subconjunto de `SimParams`) para calcular MVO2/PVA — mudança
  de assinatura propagada a todos os call sites (`guyton.ts`, testes).

**Worker/protocolo:** `METRICS_FIELDS` ganha 8 campos novos (`sw`, `pe`,
`pva`, `mvo2`, `efficiency`, `ea`, `eaOverEes`, `tau`) — nenhum canal novo
de amostra por passo foi necessário (essas métricas são por-ciclo, não
por-amostra).

**UI:**
- `MetricsPanel.tsx`: seção "Trabalho/energia (VE) — PVA/MVO2".
- `ControlsPanel.tsx`: fieldset "Válvulas (lesões)", 8 sliders (`R_forward`/
  `R_regurg` × aórtica/mitral/tricúspide/pulmonar). Ranges cobrem 3-4 ordens
  de grandeza (ex. `aorticRRegurg` 0,05–1000) — `Slider.tsx` ganhou um modo
  `logScale` (escala log10 internamente, `min`/`max` continuam lineares)
  porque um slider linear deixaria a faixa "normal" espremida num punhado
  de pixels.
- `PresetSelector.tsx` (novo): seletor de cenário + nota explicativa
  sempre visível. `useSimWorker.ts#loadPreset`: substitui todos os
  parâmetros, reseta, aplica bolus se houver. `ControlsPanel` é remontado
  (via `key`) a cada preset com `initialParams` semeando os sliders pelo
  cenário aplicado — sem isso os sliders mentiriam sobre o estado real após
  um preset.
- `canvasPvLoop.ts`: reta de Ea (segmento de Sunagawa, só painel do VE).
  **Bug real de escala corrigido durante a verificação visual desta fase**
  em `computeAutoViewBox` — ver MODEL.md 6 para o detalhe (avaliava a
  ESPVR no extremo errado do volume, inflando a escala vertical 2-3× e
  espremendo a alça real).

**Fragilidade numérica descoberta e corrigida na raiz nesta fase
(`guardFlow`):** 3 presets (choque séptico, diurético/diálise, PEEP alto)
desestabilizavam (`negativeVolume` no AD, por margem de centésimos de mL)
ao aplicar sua mudança completa de uma vez, mesmo a partir de um estado já
assentado — mesma família de fragilidade do AD (EDPVR ultra-complacente
perto do basal) já documentada na investigação de Guyton da Fase 3. A
primeira hipótese (erro de discretização do RK4 perto da descontinuidade)
foi **testada e refutada**: sub-passos até 50× mais finos reproduziam o
mesmo overshoot exato — não é artefato numérico, é a própria solução exata
da EDO. Causa real: um fluxo dirigido só por gradiente de pressão não tem
piso físico em V=0. Corrigido em `circulation.ts#guardFlow` — cada um dos 8
fluxos do circuito é multiplicado por um fator suave baseado no volume do
compartimento que está drenando (`V/(V+0,1mL)`), aplicado ao fluxo (não à
derivada já somada, para preservar a conservação de volume por
construção). Isso resolveu não só os 3 presets (que voltaram a aplicar de
uma vez, sem rampa) como também, retroativamente, as fragilidades
análogas já documentadas da Fase 3 (pericárdio+tônus venoso, PEEP=15) —
ver MODEL.md 6/decisão D10 e `LIMITATIONS.md` para o relato completo.

`guardFlow` **não** corrigia a válvula com `R_forward→0` extremo
(mecanismo diferente — a condutância divergia para `+∞` e gerava `NaN`
direto, não um fluxo finito drenando um compartimento além de V=0).
Corrigido separadamente (mesma sessão): `valveFlow` (`valves.ts`) agora
aplica um piso mínimo em `R_forward`/`R_regurg` antes de inverter
(`RESISTANCE_FLOOR_MMHG_S_PER_ML=1e-4`, 10× abaixo do `min=0,001` dos
sliders — inerte em toda a faixa alcançável pela UI). Protege mitral,
tricúspide e pulmonar (nenhuma tem `Zc` em série, ao contrário da via
aórtica) igualmente, por viver dentro da função primitiva que calcula o
fluxo, não em quem a chama. Ver MODEL.md decisão D11 e `LIMITATIONS.md`
para o relato completo; `valves.test.ts` para os testes da função
isolada.

**Testes da Fase 4:**
- `pvaValidation.test.ts`: SW contra formas sintéticas (retângulo,
  triângulo — área em forma fechada); PE contra quadratura numérica
  independente (Simpson), com e sem ESPVR não-linear.
- `valveLesions.test.ts`: as 3 assinaturas qualitativas exigidas em
  PROMPT.md 7 — IM severa encolhe a janela isovolumétrica de contração;
  IAo severa encolhe a de relaxamento e aumenta o EDV (sobrecarga de
  volume); EAo severa produz gradiente VE-aorta médio bem maior que o
  baseline durante a ejeção (o baseline não é ~0 — ver nota no teste sobre
  a contribuição de `Zc`).
- `presets.test.ts`: os 18 presets assentam de forma estável (30
  batimentos), aplicados de uma vez.
- `cycleMetricsTracker.test.ts` estendido: SW/PVA/MVO2/Ea do acumulador
  streaming convergem para o cálculo offline (<5%).
- `closedLoopFase3.test.ts` ganha 2 testes de regressão para `guardFlow`:
  PEEP=15 a partir de um estado recém-criado, e efusão pericárdica de
  1000 mL + `venousTone=1,0` simultaneamente.

### Fase 5 (entregue) — modo didático: anotações, comparação, exportação, tour

Escopo exato de PROMPT.md 8 ("Modo didático: anotações nas fases do loop,
comparação antes/depois, exportação, tour guiado"). Sem mudança nenhuma no
`core` — é inteiramente `render`/`ui`.

**`canvasPvLoop.ts` estendido:**
- `computeVePhaseLandmarks` (novo, privada): localiza os 4 pontos médios
  das fases do ciclo do VE (contração isovolumétrica, ejeção, relaxamento
  isovolumétrico, enchimento) pelos mesmos cruzamentos `P_VE`/`P_ao` já
  usados em `valveLesions.test.ts` — reaproveita o algoritmo, não
  reimplementa. Só VE: o VD precisaria de `P_pa` por amostra, que não é
  publicado no ring buffer (só métricas agregadas por ciclo).
  `drawPvLoop` desenha os rótulos via `ctx.fillText`, atrás de um toggle
  (`showPhaseLabels`, ligado por default).
- `captureLoopSnapshot`/`LoopSnapshot` (novo, exportado): captura o
  traçado do ciclo fechado atual sob demanda (botão "marcar como
  referência", não a cada frame) — usado pelo overlay "fantasma". `
  computeAutoViewBox` ganha um parâmetro `ghost` opcional para expandir a
  janela e incluir o fantasma na mesma escala do loop atual (comparação
  visual só faz sentido nos mesmos eixos).
- **Bug de margem encontrado escrevendo o teste de `findLastClosedCycle`
  (`canvasPvLoop.test.ts`, novo):** o multiplicador de `lookback` usado
  para localizar a última fronteira de ciclo fechada era `1,5×` o período
  — uma janela de exatamente 1,5 período pode conter só 1 fronteira
  dependendo da fase exata em que cai (fronteiras espaçadas por 1 período
  cravado), fazendo o loop "piscar" por um frame ocasionalmente. Corrigido
  para `2,5×` (garante ≥2 fronteiras em qualquer janela ≥2 períodos) nos 3
  call sites (`canvasPvLoop.ts`, `exportUtils.ts`, `App.tsx`).

**`exportUtils.ts` (novo):** `exportLoopPng` (`canvas.toBlob` + link de
download temporário) e `exportStateCsv` (métricas atuais como pares
chave/valor + traçado completo do último ciclo fechado, um único CSV,
sem servidor).

**UI:** `DidacticPanel.tsx` (novo) reúne os controles de comparação
antes/depois (marcar/limpar referência), o toggle de anotações, os 3
botões de exportação (PNG VE/VD, CSV) e o botão do tour.
`GuidedTour.tsx` (novo): modal sequencial de 8 passos, um por painel —
**escopo consciente:** sem biblioteca de spotlight/destaque posicional
(um tour com highlight de cada painel na tela é um refinamento futuro,
não essencial ao objetivo de orientar um usuário novo). `useRenderLoop.ts`
ganha `ghostRef`/`showPhaseLabelsRef` como parâmetros — refs, não state,
mesmo princípio de `ringRef`/`paramsRef` (nunca disparar re-render do
React por frame); a UI dos próprios controles (botão "Limpar" desabilitado,
estado do checkbox) usa `useState` espelhado.

**Escopo não coberto — "Modos" (PROMPT.md 6, não repetido no checklist da
Fase 5):** *steady-state* (converge e mostra o batimento estável) e
*transitório* (batimento a batimento) não viraram um toggle de UI
dedicado — a arquitetura já real-time (worker rodando continuamente, cada
mudança de parâmetro visível no próximo batimento) já satisfaz
substantivamente o requisito de "modo transitório" por construção,
sem precisar de um modo separado. Registrado como decisão de escopo, não
como pendência esquecida — ver `LIMITATIONS.md`.

**Testes da Fase 5 (`canvasPvLoop.test.ts`, novo):**
`findLastClosedCycle` encontra um intervalo ≈1 período; `captureLoopSnapshot`
captura um traçado com V/P em faixa fisiológica plausível e retorna `null`
com buffer insuficiente; `computeAutoViewBox` expande a janela para incluir
um fantasma fora da faixa atual. Verificado visualmente via Playwright:
anotações de fase, overlay fantasma (screenshot com as 4 legendas visíveis
e o loop cinza tracejado atrás do atual), export de PNG/CSV disparando
downloads reais com conteúdo correto, e o modal do tour abrindo/avançando.

### Fase 6 (entregue) — suporte circulatório mecânico

Escopo de PROMPT.md 8 (tabela de fases, "cada dispositivo como
fonte/dreno de fluxo com sua própria curva P-Q"), tornado obrigatório por
emenda de escopo aprovada após a Fase 1 (ver MODEL.md "Emendas ao escopo
original"). Nenhum dispositivo é um compartimento de estado novo — só
termos adicionais nas equações de fluxo/pressão já existentes.

**`devices.ts` (novo):** `iabpBalloonVolume` (IABP — deslocamento de
volume sincronizado a `e(t)`, não um fluxo), `impellaFlow`/`ecmoFlow`
(curvas P-Q lineares simplificadas, `Q = max(0, Q0 − k·ΔP)`). Ver MODEL.md
4.5 (nova seção) para a derivação completa e as simplificações
declaradas.

**`circulation.ts` estendido:**
- `pArterial` ganha um 3º parâmetro `t` — só call site, dentro de
  `instantaneousQuantities`, atualizado.
- `InstantaneousQuantities` ganha `qImpella`/`qEcmo`.
- `derivatives()`: Impella subtrai do VE e soma à Ao (contorna a valva
  aórtica); ECMO subtrai do `V_sv` e soma à Ao (contorna o coração
  inteiro). Ambos passam por `guardFlow` (mesma proteção da Fase 4/D10) —
  como as curvas P-Q são sempre `≥0` por construção, `guardFlow` só
  precisa proteger o lado "fonte".

**Parâmetros (`params.ts`):** flags `iabpEnabled`/`impellaEnabled`/
`ecmoEnabled` são booleanas simples (não `ParamSpec` — UI usa checkbox),
default `false` (inertes até o usuário ligar, mesmo princípio de
`pthAmplitude` na Fase 3). `iabpVolumeMl`, `impellaQ0`/`impellaK`,
`ecmoQ0`/`ecmoK` como `ParamSpec` normais.

**UI (`ControlsPanel.tsx`):** fieldset "Suporte circulatório mecânico" —
3 checkboxes + sliders condicionais (só aparecem com o dispositivo
ligado, mesmo padrão do modo PEEP na Fase 3). Múltiplos dispositivos
podem ficar ligados simultaneamente (ex.: Impella + IABP) — testado
estável no topo das faixas dos 3 ao mesmo tempo.

**Testes da Fase 6 (`devices.test.ts`):** IABP → ↑PAD; Impella → ↑PAM e
↓EDV do VE (descarga ventricular) sob função comprometida; ECMO → ↑PAM
substancial sob falência quase completa da bomba nativa; os 3 dispositivos
simultâneos no topo de suas faixas → estável.

**Simplificações declaradas (ver MODEL.md 4.5/`LIMITATIONS.md`):** curvas
P-Q lineares didáticas, não a curva de nenhum fabricante específico;
nenhuma interação hemodinâmica entre dispositivos além da soma direta de
seus fluxos; a métrica `co` do painel continua nativa só (via valva
aórtica) — não inclui o fluxo de Impella/ECMO.

### Pós-Fase 6 — correções de bugs relatados pelo usuário + comparação com cathmath.org/pvloop

Fora do escopo de fase numerada — feedback do usuário sobre o app rodando
de verdade, depois de todas as 6 fases entregues. Ver MODEL.md decisão
D13 e `LIMITATIONS.md` para o relato completo dos bugs (loop irregular
sob choque séptico, suavização valvar) e da fragilidade investigada mas
não corrigida (PEEP extremo, decisão de produto em aberto).

**Comparação com cathmath.org/pvloop:** o usuário colou o código-fonte
completo do simulador. Diferença estrutural: cathmath **não integra
nenhuma EDO** — calcula os 4 pontos de canto do loop por álgebra fechada
(a mesma equação de acoplamento de Sunagawa que `analyticalValidation.test.ts`
usa como *checagem* do nosso solver, lá usada como *gerador primário*) e
interpola curvas entre eles. Sem circulação sistêmica/pulmonar, átrios,
pericárdio ou PEEP — é um gerador de forma de loop de VE isolado, não um
simulador de circuito fechado. Duas consequências diretas:
- **Loop assimétrico sob regurgitação** (perda do "canto" isovolumétrico
  vertical) é hard-codificado no cathmath (frações sintéticas `ivcFrac`/
  `ivrFrac` por lesão, com uma nota de comentário longa justificando a
  fisiologia). No nosso caso **emerge sozinho da integração real** — já
  validado em `valveLesions.test.ts` desde a Fase 4, sem precisar de
  nenhum caso especial por lesão.
- **Presets como números-alvo diretos** (sem estado dinâmico) tornam essa
  classe de bug (convergir para um equilíbrio patológico) estruturalmente
  impossível pro cathmath — não têm equilíbrio nenhum para convergir. É o
  preço de ter uma simulação de verdade: mais fiel, mas exposta a um tipo
  de bug que uma ferramenta puramente geométrica não pode ter.

**2 melhorias de UI adotadas do cathmath** (`src/ui/metricBands.ts`,
novo): faixas semânticas coloridas (normal/borderline/anormal) em EF/DC/
Ea-Ees no painel de métricas — núcleo "normal" citado das próprias fontes
já usadas neste projeto (MODEL.md 7.1 para EF/DC, MODEL.md 4.1 para
Ea/Ees), não copiado do cathmath; e snapshot automático do loop
"fantasma" na primeira troca de preset (`App.tsx#handlePresetSelect`),
sem sobrescrever uma referência que o usuário já tenha marcado
manualmente.

## 8. Riscos e mitigação (desempenho no MacBook Air i5 dual-core)

- **Risco:** RK4 a 0,2 ms de passo com 2 ciclos/s exige ~1,7M-4,2M passos/s conforme o
  `dt` escolhido dentro da faixa 0,2-0,5ms — número de operações por passo é pequeno
  (poucas dezenas de flops para o subsistema da Fase 1), mas overhead de função em JS
  pode dominar se o código não for cuidadoso (closures, objetos alocados por passo).
  **Mitigação:** escrever o laço quente do integrator sobre arrays planos
  (`Float64Array` para o estado), evitar objetos intermediários por passo, e escolher
  o `dt` efetivo dentro da faixa permitida (0,2–0,5 ms) com base na medição real na
  Fase 1, documentando a escolha final.
- **Risco:** `postMessage` do worker para o main thread em alta frequência pode virar
  gargalo se disparado a cada passo de integração. **Mitigação:** desacoplar
  explicitamente — o worker só publica para o main thread em ticks throttled (a cada
  N passos de integração, correspondendo a ~5-10 Hz para métricas e a uma taxa maior
  mas ainda batched para os dados de traçado/loop, nunca por passo individual).
- **Risco:** GC pauses por alocação incidental em qualquer lugar do caminho quente
  (worker ou render). **Mitigação:** pool de buffers pré-alocados (Seção 4), ring
  buffers de tamanho fixo (Seção 5), revisão de código explícita nesse ponto antes de
  considerar a Fase 1 concluída — vou medir e reportar isso nos resultados de fim de
  fase, não apenas afirmar que está ok.

## 9. O que peço para aprovar antes de escrever código

1. `MODEL.md` — em particular a **decisão D1** (fator de conversão ×1333, corrigindo o
   ×80 do prompt original) e a lista de constantes que ficam explicitamente marcadas
   como "a confirmar/calibrar" em vez de fixadas agora (Klotz, MVO2, `Rp`/volume não
   estressado exatos).
2. Este plano de arquitetura, em particular a **decisão D5** (protocolo de worker via
   `postMessage`/transferable em vez de `SharedArrayBuffer`) e o escopo exato da
   Fase 1 listado na Seção 7 acima.

Assim que aprovado, começo a Fase 1 (código) exatamente dentro desse escopo.
