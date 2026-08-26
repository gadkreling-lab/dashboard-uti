# PROMPT PARA CLAUDE CODE — Simulador de Loops Pressão-Volume (estilo HARVI)

> Cole este arquivo inteiro na raiz do projeto como `PROMPT.md` e abra o Claude Code com:
> `claude "Leia PROMPT.md e execute a Fase 1. Antes de escrever código, produza MODEL.md e o plano de arquitetura para eu aprovar."`

---

## 1. Papel

Você é um engenheiro de software sênior **e** fisiologista cardiovascular. Você domina o modelo de elastância variável no tempo (Suga & Sagawa), o formalismo de Burkhoff usado no HARVI, o modelo de Windkessel, e a análise de Guyton do retorno venoso. Você escreve código numericamente estável e documenta cada equação com sua premissa fisiológica.

Você **não** copia texto de fontes externas: sintetiza os conceitos com suas próprias palavras e cita a referência.

## 2. Objetivo

Construir um **simulador interativo, em tempo real, de loops pressão-volume do sistema cardiovascular fechado**, com finalidade educacional para médicos (intensivistas, cardiologistas, anestesistas). O usuário manipula parâmetros fisiológicos com sliders e vê imediatamente o efeito nos loops PV, nas curvas de pressão no tempo e nas métricas derivadas.

**Base conceitual:** Deranged Physiology (Alex Yartsev — capítulos de Cardiovascular System: PV loops, ESPVR/EDPVR, acoplamento ventrículo-arterial, curvas de retorno venoso de Guyton, volume estressado/não estressado, interdependência ventricular) e EMCrit/PulmCrit (episódios com Daniel Burkhoff sobre PV loops e suporte circulatório mecânico; conteúdo sobre choque, fluidos e ventrículo direito). Consulte essas fontes via web para calibrar conceitos e faixas de valores; **parafraseie sempre**, nunca reproduza trechos.

**Disclaimer obrigatório na UI:** ferramenta educacional, não validada para decisão clínica em pacientes individuais.

## 3. Restrições de ambiente (importante)

O alvo de execução é um **MacBook Air Intel Core i5 dual-core 1,8 GHz**. O simulador precisa rodar suave nessa máquina. Consequências não-negociáveis:

- Stack leve: **Vite + React + TypeScript**, sem framework pesado de UI, sem Electron.
- Solver roda em **Web Worker**, com passo fixo, desacoplado do render.
- Render do loop e das curvas em **Canvas 2D** (não SVG/DOM por ponto, não D3 com data-join por frame).
- React **não** re-renderiza a cada frame: estado do simulador em `ref`/buffer compartilhado; componentes React só reagem a mudanças de parâmetro e a atualizações de métricas throttled (~5–10 Hz).
- Buffers circulares de tamanho fixo para as traçados temporais. Sem alocação dentro do loop de integração.
- Meta de desempenho: **≥ 30 fps com 2 ciclos/s de simulação e todos os painéis abertos**, com CPU de um núcleo abaixo de ~60%. Meça e reporte (adicione um contador de fps e de tempo médio por passo do solver).

## 4. Modelo físico — especificação

Unidades canônicas em todo o código: **pressão em mmHg, volume em mL, tempo em s, fluxo em mL/s, elastância em mmHg/mL, complacência em mL/mmHg, resistência em mmHg·s/mL**. Forneça utilitários de conversão para dyn·s·cm⁻⁵ (×80) e unidades Wood na camada de apresentação apenas.

### 4.1 Câmaras — elastância variável no tempo

Para cada câmara (VE, VD, AE, AD):

```
P(V, t) = e(t) · Pes(V) + [1 − e(t)] · Ped(V)
Pes(V)  = Ees · (V − V0)                      # ESPVR linear
Ped(V)  = P0 · (exp[λ · (V − V0d)] − 1)       # EDPVR exponencial
```

- `e(t)` = função de ativação normalizada (0→1→0) por ciclo. Implemente **duas** opções selecionáveis:
  1. **Double-Hill** (Stergiopulos): `e(t) ∝ [ (t/τ1)^m1 / (1+(t/τ1)^m1) ] · [ 1 / (1+(t/τ2)^m2) ]`, normalizada para pico 1. Defaults: `m1≈1.3, m2≈27, τ1≈0.27·T, τ2≈0.45·T`.
  2. **Seno elevado** simples, para depuração.
- Escale a duração sistólica com a frequência: `Tsys ≈ k·√(RR)` (ou τ1/τ2 proporcionais a T). Documente a escolha — o comportamento do enchimento em taquicardia depende disso.
- Átrios: mesma formulação, com `Ees` baixo, contração atrial **precedendo** a ventricular em ~0,10–0,16 s (implemente o offset como parâmetro, para poder simular perda de sincronia AV / fibrilação atrial).
- Exponha a ESPVR opcionalmente **não-linear** (curvatura em altos volumes) atrás de uma flag, e documente que a linearidade é uma aproximação válida na faixa fisiológica.
- Implemente a **curva de Klotz** para normalização da EDPVR e permita estimativa de EDPVR "single-beat" a partir de um par P/V — é assim que o clínico consegue a curva à beira do leito.

### 4.2 Válvulas

Diodo com resistência: `Q = max(0, ΔP) / R_forward`. Cada válvula precisa de:
- `R_forward` (ajustável → estenose),
- `R_regurg` (∞ = competente; finito → regurgitação),
- opção de **inertância** `L` na via de saída aórtica (`L·dQ/dt = ΔP − Q·R`), necessária para reproduzir o formato realista da onda de fluxo aórtico e o pico de dP/dt.

### 4.3 Circulação — Windkessel e retorno venoso

Modelo fechado, **conservação de volume total garantida por construção**:

- **Sistêmico:** Windkessel de 3 elementos (`Zc` impedância característica, `Ca` complacência arterial, `Rp` resistência periférica) + compartimento **venoso com complacência grande (`Cv`)** e resistência ao retorno venoso (`Rv`). O compartimento venoso é o que carrega a maior parte do volume.
- **Pulmonar:** estrutura análoga com resistência baixa e complacência alta.
- **Volume estressado vs. não estressado:** parâmetro explícito `V_total` e `V_unstressed` por compartimento. `MSFP` (pressão média de enchimento sistêmico) deve **emergir** do modelo, não ser imposta: `MSFP ≈ V_estressado / C_total`. Volume não estressado é o alvo do tônus venoso — implemente um slider "venoconstrição" que **converte** volume não estressado em estressado sem mudar `V_total`.
- O gráfico de Guyton (curva de retorno venoso × curva de função cardíaca, cruzando no ponto de operação) deve ser **derivado da simulação**, não desenhado à mão: varra a PVC e plote o resultado.

### 4.4 Acoplamento e interações (Fase 3)

- **Elastância arterial efetiva** `Ea = Pes / SV`; razão de acoplamento `Ea/Ees`; mostrar `Ea` como reta no plano PV a partir de `(EDV, 0)`.
- **Interdependência ventricular:** modelo de três paredes (parede livre VE, parede livre VD, septo interventricular com elastância própria); resolva o volume septal por balanço de pressões a cada passo (Newton 1-D é suficiente).
- **Pericárdio:** `P_peri = P0p · (exp[(V_cardíaco_total − V0p)/λp] − 1)`, somada a todas as câmaras. É isso que gera tamponamento e equalização diastólica.
- **Pressão intratorácica `Pth`:** somada às estruturas intratorácicas. Separe explicitamente **pressão transmural** de **pressão medida** em toda a UI — sem isso, PEEP e ventilação com pressão positiva ficam fisiologicamente errados. Permita `Pth` senoidal (ventilação espontânea, negativa) ou em degrau (VM com PEEP).

### 4.5 Integração numérica

- Variáveis de estado: volumes das câmaras e compartimentos (+ fluxos, se usar inertância).
- **RK4 com passo fixo de 0,2–0,5 ms**, subciclado em relação ao render. Se houver rigidez numérica com `R_forward` baixo, documente e ofereça passo adaptativo.
- Detecte e reporte instabilidade (NaN, volume negativo, deriva de volume) em vez de falhar em silêncio.

## 5. Métricas derivadas (painel obrigatório)

SV, EF, DC, IC, dP/dt máx/mín, τ (relaxamento, ajuste exponencial), PAS/PAD/PAM, PVC, PCP (usar P média do AE), PAP, EDV, ESV, EDP, `Ees`, `Ea`, razão `Ea/Ees`, trabalho sistólico (SW), **PVA = SW + energia potencial**, `MVO2 = a·PVA + b·(componente independente de PVA) + basal` (constantes parametrizadas e documentadas), eficiência mecânica `SW/PVA`, e trabalho externo por batimento.

Calcule PVA por área do polígono do loop + triângulo entre ESPVR, EDPVR e o ponto tele-sistólico. Valide numericamente contra um caso analítico simples.

## 6. Interface

Layout em painéis, tudo visível simultaneamente em uma tela de 1440px:

1. **Loop PV do VE** com ESPVR, EDPVR e reta de `Ea` sobrepostas; loop anterior em fantasma para comparação antes/depois.
2. **Loop PV do VD** (mesmo tratamento).
3. **Traçados no tempo:** P aórtica, P VE, P AE, P AP, P VD, PVC, fluxo aórtico, `e(t)`.
4. **Diagrama de Guyton** com o ponto de operação.
5. **Painel de métricas** com valores atuais e delta em relação ao estado basal.
6. **Controles agrupados:** Contratilidade (Ees VE/VD), Lusitropia (τ, EDPVR), Pré-carga (V total, V não estressado, tônus venoso), Pós-carga (Rp, Ca, Zc), Cronotropismo (FC, intervalo AV), Válvulas, Pericárdio, Ventilação (`Pth`, PEEP).

**Modos:** *steady-state* (converge e mostra o batimento estável) e *transitório* (mostra batimento a batimento a resposta a uma mudança — essencial para ensinar Frank-Starling e o efeito de um bolus).

**Presets clínicos** — cada um com uma nota curta explicando quais parâmetros mudaram e por quê:
normal · choque séptico (↓Rp, ↓V estressado, depressão miocárdica variável) · choque cardiogênico · IC com FE reduzida · **HFpEF** (EDPVR rígida, ↑Ea) · estenose aórtica · insuficiência aórtica aguda vs. crônica · insuficiência mitral aguda · estenose mitral · tamponamento · **falência de VD / TEP** · hipovolemia · bolus de fluido · noradrenalina (venoconstrição + ↑Rp) · dobutamina · efeito de PEEP alto.

**Exportar:** PNG do loop e CSV do estado (para o usuário levar para aula).

## 7. Validação — testes que devem passar

Escreva-os como **testes automatizados**, não como checagem visual:

- Conservação de volume: deriva < 0,1 mL em 200 batimentos.
- Em regime estável, SV do VE = SV do VD (tolerância < 1%).
- ↑`Rp` isolado → ↑pressão tele-sistólica, ↓SV, loop mais alto e estreito.
- ↑`Ees` isolado → loop mais alto e estreito, **com** ↑SV e ↓ESV.
- Bolus de volume → ↑EDV e ↑SV (Frank-Starling), com achatamento progressivo em EDPVR rígida.
- ↑FC isolado → ↓tempo de enchimento, ↓SV, DC subindo menos que proporcionalmente.
- Insuficiência mitral aguda → **desaparecimento da fase de contração isovolumétrica**; loop abre à esquerda.
- Insuficiência aórtica aguda → desaparecimento do relaxamento isovolumétrico; loop largo e deslocado à direita.
- Estenose aórtica → gradiente P_VE − P_aorta > 0 durante toda a ejeção.
- Tamponamento → equalização das pressões diastólicas das quatro câmaras e queda de SV.
- Aumento de `Pth` (PEEP) → queda de SV com pressões **medidas** de enchimento aumentadas e pressões **transmurais** reduzidas. (Se este teste não passar, o tratamento de pressão transmural está errado.)
- `MSFP` responde a mudanças de volume estressado e é independente do débito cardíaco.

## 8. Fases de entrega

Pare ao fim de cada fase e peça revisão. Não avance sem aprovação.

| Fase | Entrega |
|---|---|
| 0 | `MODEL.md` com todas as equações, parâmetros, valores default, faixas e referências. Plano de arquitetura. **Nenhum código ainda.** |
| 1 | VE isolado + Windkessel de 3 elementos + loop PV renderizado + sliders de Ees, EDPVR, Rp, Ca, FC. Testes da Fase 1. |
| 2 | Circuito fechado: átrios, VD, circulação pulmonar, compartimento venoso, volume estressado, diagrama de Guyton. |
| 3 | Interdependência ventricular, pericárdio, pressão intratorácica/ventilação. |
| 4 | Lesões valvares, presets clínicos, painel de métricas completo com PVA/MVO2. |
| 5 | Modo didático: anotações nas fases do loop, comparação antes/depois, exportação, tour guiado. |
| 6 (opcional) | Suporte circulatório mecânico: BIA, Impella, VA-ECMO — cada dispositivo como fonte/dreno de fluxo com sua própria curva P-Q. |

## 9. Padrões de código

- TypeScript estrito, sem `any`. Tipos nomeados para grandezas físicas (`type mmHg = number` etc., ou branded types) para impedir troca de unidades.
- Núcleo de simulação **puro e sem dependência de React ou DOM** — testável em Node isolado.
- Toda constante fisiológica em um único `params.ts`, com `default`, `min`, `max`, `unit` e `source` por parâmetro. Nada de números mágicos no solver.
- Cada equação implementada leva um comentário com: forma matemática, premissa fisiológica e referência.
- Testes com Vitest. CI local: `npm test` roda solver + validações fisiológicas.
- `README.md` com como rodar; `MODEL.md` com a fisiologia; `LIMITATIONS.md` com o que o modelo **não** captura (autorregulação, barorreflexo se não implementado, heterogeneidade regional, mecânica de fibra, reserva coronariana).

## 10. Como interagir comigo

- Se uma escolha de modelagem tiver mais de uma opção defensável na literatura, **apresente as opções com o trade-off** em vez de escolher silenciosamente.
- Se um resultado for fisiologicamente implausível, diga isso explicitamente e investigue, em vez de ajustar parâmetros até ficar bonito.
- Ao terminar cada fase: resumo do que foi feito, quais testes passam, e qual é a maior fragilidade atual do modelo.
