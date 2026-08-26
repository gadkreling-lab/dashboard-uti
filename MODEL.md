# MODEL.md — Fisiologia e equações do simulador de loops P-V

Status: **Fase 0 (pré-código)**. Este documento especifica o modelo matemático completo
(incluindo partes que só serão *implementadas* nas Fases 2–4), os parâmetros com seus
valores default/faixas/fontes, e as decisões de modelagem onde havia mais de uma opção
defensável na literatura. Nenhuma linha de código de simulação foi escrita ainda — este
documento é o que será convertido em `core/*.ts` a partir da Fase 1.

> **Disclaimer.** Ferramenta educacional. Os valores abaixo são pontos de partida
> plausíveis extraídos/derivados da literatura fisiológica geral; não são
> específicos de paciente e não devem orientar decisão clínica.

---

## 0. Convenções

- Unidades canônicas internas (todo o `core`): pressão em **mmHg**, volume em **mL**,
  tempo em **s**, fluxo em **mL/s**, elastância em **mmHg/mL**, complacência em
  **mL/mmHg**, resistência em **mmHg·s/mL**.
- Conversões só existem na camada de apresentação:
  `dyn·s·cm⁻⁵ = mmHg·s/mL × 1333` (usarei **1333**, não 80 — ver nota de decisão D1
  abaixo, é um ponto onde o prompt original tem um fator que precisa de correção).
  Unidade Wood (**UW = mmHg·min/L**) = `mmHg·s/mL × (60/1000) = mmHg·s/mL × 0,06`.
- Índices de câmara: VE, VD, AE, AD. Índices de compartimento vascular: `ao` (aorta/
  arterial sistêmico), `sv` (venoso sistêmico), `pa` (arterial pulmonar), `pv` (venoso
  pulmonar).
- `t` é sempre tempo dentro do ciclo cardíaco corrente, `t ∈ [0, T)`, `T = 60/FC` (s).
- Convenção de sinal: fluxo `Q` é positivo no sentido anterógrado fisiológico normal de
  cada válvula/compartimento.

---

## 1. Câmaras cardíacas — elastância variável no tempo (time-varying elastance, TVE)

### 1.1 Formulação geral

```
P(V, t) = e(t) · Pes(V) + [1 − e(t)] · Ped(V)
```

**Premissa fisiológica:** a relação pressão-volume instantânea de uma câmara oscila,
ciclo a ciclo, entre duas envoltórias-limite: a relação sistólica final (ESPVR, rigidez
máxima da câmara ativada) e a relação diastólica final (EDPVR, câmara totalmente
relaxada). `e(t)` é a fração de "ativação" contrátil naquele instante — uma
simplificação amplamente usada desde Suga & Sagawa (1974) de que, para fins de
acoplamento com a circulação, a câmara se comporta como um elastância que varia no
tempo e é aproximadamente independente do volume instantâneo (a chamada
*load-independence* da elastância, válida como primeira aproximação; violações
conhecidas — dependência de carga da própria Ees, efeitos de frequência — ficam em
`LIMITATIONS.md`).

**Fonte:** Suga H, Sagawa K, Shoukas AA. "Load independence of the instantaneous
pressure-volume ratio of the canine left ventricle..." Circ Res. 1973;32:314-322;
formalismo consolidado em Sagawa K et al., *Cardiac Contraction and the
Pressure-Volume Relationship* (Oxford, 1988) — a base teórica também usada no HARVI de
Burkhoff.

### 1.2 ESPVR — relação sistólica final

```
Pes(V) = Ees · (V − V0)
```

Linear por padrão. `Ees` (mmHg/mL) é o índice de contratilidade independente de carga;
`V0` (mL) é o intercepto de volume (volume teórico a pressão zero — **não** é o volume
diastólico final, e pode ser negativo ou positivo conforme a câmara e a doença).

**Decisão de modelagem D2 — linearidade da ESPVR:** a ESPVR verdadeira tem leve
curvatura côncava para volumes muito altos (a câmara "endurece" perto do limite de
estiramento das fibras). Duas opções documentadas no prompt:

| Opção | Vantagem | Desvantagem |
|---|---|---|
| **Linear** (default) | 2 parâmetros, robusta numericamente, é o padrão usado clinicamente para estimar Ees à beira do leito (inclinação da reta que liga os pontos tele-sistólicos de vários batimentos com pré-carga variável) | Superestima Pes em volumes muito acima do fisiológico; não captura o efeito "de segurança" contra sobredistensão sistólica |
| **Não-linear** (flag `espvrNonlinear`), forma `Pes(V) = Ees·(V−V0) + α·(V−V0)²` para `α ≥ 0`, ou forma potência tipo Klotz aplicada ao lado sistólico | Mais realista em patologia com dilatação extrema (ex. cardiomiopatia dilatada terminal) | Mais um parâmetro para calibrar sem base robusta de "valor default" na literatura clínica de rotina |

Decisão: **linear por default, não-linear atrás de flag**, exatamente como pedido.
A curvatura, quando ligada, usa o termo quadrático acima (forma mais simples e estável
de introduzir concavidade sem reintroduzir uma dependência forte de novos parâmetros).

**Fonte:** revisão de Ees clínico — Kass DA, Beyar R, et al. Circulation. 1987 (single
beat Ees); Deranged Physiology — "Ventricular pressure-volume loop" e "Ees" (Yartsev).

### 1.3 EDPVR — relação diastólica final

```
Ped(V) = P0 · (exp[λ · (V − V0d)] − 1)
```

Exponencial, forma padrão desde Suga/Sagawa. `P0` (mmHg) é um fator de escala,
`λ` (1/mL) é a rigidez (constante de "stiffness" exponencial), `V0d` (mL) é o volume de
referência (câmara "descarregada"). Quanto maior `λ`, mais rígida a câmara (fenótipo
HFpEF).

**Curva de Klotz (normalização/estimativa single-beat):** Klotz et al. propuseram um
método para estimar a EDPVR inteira de uma câmara a partir de **um único** par medido
`(Vm, Pm)` no fim da diástole — clinicamente relevante porque, à beira do leito, só se
tem esse ponto (não uma família de batimentos com pré-carga variável).

O que documento aqui com confiança (verificado contra múltiplas implementações
independentes do método):
```
V0  = Vm · (0,6 − 0,006 · Pm)          # intercepto de volume estimado
```
A segunda etapa do método (obter o expoente da curva de potência `P = α·(V−V0)^β`
ajustando-a para passar por `(Vm, Pm)` e por um ponto de referência populacional em
P = 30 mmHg) depende de uma constante de regressão que **não vou afirmar de memória
com o nível de precisão exigido por este documento** — antes de codificar essa parte
(prevista como utilitário opcional, não é bloqueante para a Fase 1) vou confirmar os
coeficientes exatos contra a fonte primária:

**Fonte a verificar antes da implementação:** Klotz S, Dickstein ML, Burkhoff D.
"A computational method of prediction of the end-diastolic pressure-volume relationship
by single beat." Nat Protoc. 2007;2(9):2152-2158 (a versão de método consolidada do
artigo original Klotz et al., Am J Physiol Heart Circ Physiol. 2006;291:H403-H412).

Uso prático no simulador: a **EDPVR paramétrica (`P0`, `λ`, `V0d`) é a representação
primária** usada pelo solver em todas as fases; a curva de Klotz entra apenas como
**ferramenta auxiliar de calibração** (Fase 2+) — o usuário informa um par `(Vm, Pm)"
plausível e a ferramenta sugere `P0/λ/V0d` que aproximam essa curva, sem trocar a
representação interna do solver. Isso evita colocar uma fórmula não totalmente
verificada no caminho crítico do integrador.

### 1.4 Função de ativação `e(t)`

Duas opções, selecionáveis em runtime (parâmetro de UI, não de física):

**(a) Double-Hill (Stergiopulos) — default:**
```
e(t) = [ (t/τ1)^m1 / (1 + (t/τ1)^m1) ] · [ 1 / (1 + (t/τ2)^m2) ]  /  peak
```
onde `peak` é o valor máximo da expressão sobre um ciclo, usado para normalizar
`e(t) ∈ [0,1]`. Defaults: `m1 = 1,3`, `m2 = 27`, `τ1 = 0,27·T`, `τ2 = 0,45·T`.

**Premissa fisiológica:** o primeiro fator (sigmoide crescente) modela o *upstroke*
rápido da contração isovolumétrica; o segundo fator (sigmoide decrescente com `m2`
grande) modela o relaxamento mais abrupto no fim da sístole. O produto reproduz bem a
assimetria observada (subida mais lenta que a descida) em elastância ventricular
medida experimentalmente.

**(b) Seno elevado (debug):**
```
e(t) = 0,5 · (1 − cos(2π·t/Tsys))   para t ∈ [0, Tsys]; 0 caso contrário
```
Simétrica, um parâmetro (`Tsys`), útil para depurar o solver sem a assimetria da
double-Hill (mais fácil verificar analiticamente dP/dt de pico, simetria do loop etc.).

**Decisão de modelagem D3 — acoplamento de `e(t)` com a FC:** a duração sistólica não é
fixa; encurta com taquicardia. Duas abordagens defensáveis:
1. **Escalar `τ1, τ2` proporcionalmente a `T`** (`τ1 = 0,27·T`, `τ2 = 0,45·T`) — mantém
   a *fração* do ciclo em sístole aproximadamente constante. Mais simples, mas a
   fisiologia real mostra que o **tempo de enchimento diastólico encolhe
   desproporcionalmente mais rápido que o tempo sistólico** conforme a FC sobe (é
   exatamente por isso que taquicardia extrema reduz o enchimento antes de reduzir a
   ejeção).
2. **Relação de Bazett-like para o intervalo sistólico** `Tsys ≈ k·√(RR)` (análoga à
   correção de QT), com `k ≈ 0,15–0,2 s^0.5` e o **restante do ciclo é diástole**, que
   portanto encolhe mais que proporcionalmente. Esta é a opção pedida no prompt como
   preferencial (`Tsys ≈ k·√(RR)`) e é a que produz o comportamento clinicamente
   esperado em taquicardia.

**Decisão:** uso (2) como default — `Tsys = k·√(RR)`, com `τ1 = 0,6·Tsys`,
`τ2 = 1,0·Tsys` (mantendo a proporção relativa τ1:τ2 do caso de referência a FC 75,
T=0,8s, onde Tsys≈0,32s dá τ1≈0,27·T e τ2≈0,45·T dos defaults originais — os dois
esquemas concordam no ponto de referência e divergem em taquicardia/bradicardia, que é
exatamente o comportamento desejado). `k` é exposto como parâmetro calibrável.

**Fonte:** Stergiopulos N, Meister JJ, Westerhof N (double-Hill e(t), formalização
usada em múltiplos simuladores de câmara variável no tempo publicados); relação
Tsys–FC: extrapolação da literatura de intervalo sistólico (analogia com correção de
Bazett para QT) e Deranged Physiology (efeito da FC sobre tempo de enchimento
diastólico).

### 1.5 Átrios

Mesma formulação TVE, com:
- `Ees_atrial` baixo (contratilidade atrial é bem menor que a ventricular — ordem de
  grandeza ~0,3–0,6 mmHg/mL vs. 1,5–2,5 mmHg/mL do VE).
- Ativação atrial com o **mesmo gerador `e(t)`**, mas com um **offset temporal**
  negativo (`AV_delay`, default 0,12 s, faixa 0,10–0,16 s) — a contração atrial
  antecede a ventricular. `AV_delay = 0` ou negativo permite simular perda de
  sincronismo AV / fibrilação atrial (nesse caso, na Fase 2, a ativação atrial deixa de
  ser periódica coerente com o QRS — modelado como perda de contração atrial efetiva,
  isto é, `Ees_atrial → valor residual` e sem pico sincronizado, não como um gerador
  caótico completo).

**Fonte:** Deranged Physiology — "Atrial contribution to ventricular filling";
valores típicos de Ees atrial: literatura de elastância atrial humana (ordem de
grandeza consolidada em múltiplas séries ecocardiográficas/cateterismo).

---

## 2. Válvulas

### 2.1 Modelo diodo-resistivo

```
Q = max(0, ΔP) / R_forward         (sentido anterógrado)
Q = min(0, ΔP) / R_regurg          (sentido retrógrado, se R_regurg finito)
```

`R_forward` grande simula estenose; `R_regurg = ∞` (implementado como resistência muito
alta, não literalmente infinita, para evitar divisão por zero/instabilidade) é válvula
competente; `R_regurg` finito simula regurgitação/insuficiência.

### 2.2 Inertância (via de saída aórtica)

```
L · dQ/dt = ΔP − Q · R_forward
```
equivalente a `dQ/dt = (ΔP − Q·R_forward) / L`. Estado adicional `Q_ao` (fluxo pela
valva aórtica) entra no vetor de integração quando esta opção está ligada.

**Premissa fisiológica:** o sangue tem massa/inércia; sem o termo `L`, o fluxo
aórtico responde instantaneamente ao gradiente de pressão, o que produz uma onda de
fluxo com formato irrealista (sem o pico precoce característico e sem o pequeno
retorno/incisura protodiastólica). `L` é o que permite reproduzir o pico de `dP/dt`
observado experimentalmente.

**Decisão de modelagem D4 — quando ligar `L`:** a inertância só é modelada
explicitamente na via aórtica (é onde importa clinicamente para dP/dt e morfologia de
onda de fluxo); as demais válvulas (mitral, pulmonar, tricúspide) usam o modelo
resistivo puro por simplicidade e porque o prompt só pede inertância na "via de saída
aórtica". Documentado como simplificação em `LIMITATIONS.md`.

**Fonte:** formalismo padrão de modelos de parâmetros concentrados (lumped-parameter)
cardiovasculares — usado por Burkhoff e derivados no HARVI para reproduzir onda de
fluxo aórtico realista.

---

## 3. Circulação — Windkessel e retorno venoso

### 3.1 Windkessel sistêmico de 3 elementos (Fase 1)

Estado: `V_ao` (volume no compartimento arterial sistêmico), com
`P_ao = (V_ao − V_ao,unstressed) / Ca`.

```
dV_ao/dt = Q_valva_aortica − Q_para_periferia
Q_para_periferia = (P_ao − P_venoso_a_jusante) / Rp    [Fase 1: a jusante = "sink" fixo/PVC fixa]
```
`Zc` (impedância característica) entra como resistência **em série** logo na saída da
valva aórtica, antes do nó de complacência `Ca` — é isso que separa o Windkessel de 3
elementos do de 2 elementos e que gera o salto inicial (upstroke rápido) da pressão
aórtica no início da ejeção, distinto da resistência periférica `Rp` que governa o
runoff diastólico.

Circuito equivalente:
```
VE ejeta → [válvula aórtica + L] → nó com Zc em série → capacitor Ca (para "terra"
de referência de pressão) → resistor Rp → retorno venoso
```

**Fase 1 (VE isolado):** como o circuito ainda não está fechado (sem VD/pulmão/veias
completos), o "retorno" do compartimento arterial sistêmico para o VE é modelado por
um reservatório venoso simplificado de complacência fixa (`Cv` fixo, `Rv` fixo) que
alimenta o enchimento do VE — suficiente para fechar o loop localmente sem ainda
implementar a circulação pulmonar. Isso é o que o prompt pede explicitamente para a
Fase 1 ("VE isolado + Windkessel de 3 elementos"). A partir da Fase 2 este reservatório
simplificado é substituído pelo circuito fechado completo (Seção 3.2–3.4).

**Fonte:** Windkessel de 3 elementos — Westerhof N, Lambert JW, Noordergraaf A. "An
artificial arterial system for pumping hearts." J Appl Physiol. 1971; revisão em
Westerhof N et al. "The arterial Windkessel." Med Biol Eng Comput. 2009 — a base
padrão usada por Burkhoff/HARVI para pós-carga.

### 3.2 Compartimento venoso sistêmico (Fase 2)

`Cv` grande (complacência venosa é ~20–30× a arterial — é onde mora a maior parte do
volume sanguíneo), `Rv` = resistência ao retorno venoso (inclui resistência venosa +
pequenas vênulas, controla o *gradiente* entre MSFP e PVC que impulsiona o retorno).

### 3.3 Circulação pulmonar (Fase 2)

Estrutura análoga (Windkessel + venoso), com resistência basal muito menor (~1/6 a 1/10
da sistêmica) e complacência arterial maior — leito pulmonar é de baixa
pressão/resistência e alta complacência.

### 3.4 Volume estressado vs. não estressado e MSFP

```
V_compartimento = V_unstressed + V_stressed
P_compartimento = V_stressed / C_compartimento     (aproximação linear de complacência)
```
`V_unstressed` é o volume que "enche" o compartimento sem gerar pressão de distensão
(o vaso preenche seu volume de repouso antes de começar a se distender);
`V_stressed` é o que efetivamente gera pressão. Fisiologicamente, a maior parte do
volume não estressado está no sistema venoso, que é o reservatório de capacitância
principal.

```
MSFP ≈ V_stressed,total / C_total     (com o coração parado / sem gradientes de fluxo)
```
No simulador, MSFP **não é imposta** — surge somando, a cada instante, o volume
estressado de todos os compartimentos vasculares e dividindo pela soma das
complacências (aproximação válida quando as resistências entre compartimentos são
pequenas o bastante para equalizar rapidamente a pressão na ausência de bombeamento;
para reportar MSFP como métrica, o simulador roda uma "parada virtual" — zera Ees de
ambos os ventrículos por alguns ciclos simulados e lê a pressão de equilíbrio — em vez
de usar a fórmula algébrica diretamente, para validar que o número realmente emerge da
dinâmica e não é só uma conta em paralelo).

**Venoconstrição:** slider único que desloca volume de `V_unstressed` para
`V_stressed` **em compartimentos venosos**, mantendo `V_total` constante por
construção (é uma transferência, nunca uma criação de volume):
```
V_unstressed,venoso(t) = V_unstressed,venoso,basal · (1 − tônus)
V_stressed,venoso(t)   = V_stressed,venoso,basal + [V_unstressed,venoso,basal − V_unstressed,venoso(t)]
```
`tônus ∈ [0, 1]`, 0 = basal, 1 = venoconstrição máxima modelada.

**Fonte:** Guyton AC, Coleman TG, Granger HJ — teoria do retorno venoso e MSFP (base
clássica); revisão moderna em Deranged Physiology — "Mean systemic filling pressure" e
"Stressed vs unstressed volume"; Rothe CF. "Reflex control of veins and vascular
capacitance." Physiol Rev. 1983 (venoconstrição/capacitância).

### 3.5 Diagrama de Guyton derivado

Não desenhado manualmente. Procedimento (Fase 2): a partir de um estado convergido,
varre-se sistematicamente uma **PVC imposta** (clampada) em N valores dentro de uma
faixa fisiológica; para cada valor:
- **Curva de retorno venoso:** roda-se apenas a parte vascular (sem o coração
  bombeando, ou com o coração como um "sink" de fluxo prescrito) e mede-se o fluxo de
  retorno resultante `Q_retorno(PVC)` — tipicamente quase linear, com plateau em PVC
  muito negativa (colapso de veia cava, ainda não modelado explicitamente na Fase 2;
  ver `LIMITATIONS.md`).
- **Curva de função cardíaca:** roda-se o coração completo com aquela PVC como
  pré-carga fixa até convergência e mede-se o débito cardíaco resultante
  `DC(PVC)`.
- O cruzamento das duas curvas varridas é o ponto de operação; compara-se com o ponto
  de operação da simulação em malha fechada (sem PVC clampada) como teste de
  consistência.

**Fonte:** Guyton AC. "Determination of cardiac output by equating venous return
curves with cardiac response curves." Physiol Rev. 1955 — construção clássica do
diagrama, reproduzida aqui por simulação em vez de por fórmula fechada.

---

## 4. Acoplamento e interações (Fase 3 — documentado agora, não implementado ainda)

### 4.1 Elastância arterial efetiva e acoplamento V-A

```
Ea = Pes / SV
```
`Pes` = pressão tele-sistólica (aproximada, em regime de Windkessel simples, por
`P_ao` no fechamento da valva aórtica). `Ea` é geometricamente a inclinação da reta que
liga o ponto tele-sistólico do loop PV ao ponto `(EDV, 0)` no eixo de volume — é assim
que será desenhada sobreposta ao loop PV.

`razão de acoplamento = Ea/Ees` — ótimo de eficiência energética classicamente descrito
perto de `Ea/Ees ≈ 1` (eficiência mecânica máxima), enquanto o débito máximo (não a
eficiência) ocorre em `Ea/Ees` um pouco menor (~0,5–1,0 conforme a fonte). Isso será
um dos pontos onde a UI vai mostrar explicitamente o trade-off eficiência-vs-débito,
não apenas um número.

**Fonte:** Sunagawa K, Maughan WL, Sagawa K. "Optimal arterial resistance for the
maximal stroke work studies in isolated canine left ventricle." Circ Res. 1985;
revisão em Burkhoff D, Sagawa K. "Ventricular efficiency predicted by an analytical
model." Am J Physiol. 1986 — e a extensão pedagógica em Deranged Physiology,
"Ventriculo-arterial coupling".

### 4.2 Interdependência ventricular (modelo de três paredes)

Modelo clássico de Beyar/Santamore-type de três elastâncias (parede livre do VE,
parede livre do VD, septo interventricular), em que a pressão transmural de cada
câmara depende da posição do septo, resolvida por balanço de pressão entre as duas
câmaras através do septo a cada passo de tempo (Newton 1-D, já que é uma única
incógnita escalar — o "volume septal" ou deslocamento — por passo). Isso é o mecanismo
que produz interdependência ventricular real: sobrecarga de volume ou pressão de um
ventrículo desloca o septo e reduz a complacência efetiva do outro.

**Fonte:** Santamore WP, Burkhoff D. "Hemodynamic consequences of ventricular
interaction as assessed by model analysis." Am J Physiol. 1991 (o modelo de três
elastâncias/septo mais citado neste contexto); Beyar R, Dong SJ, Smith ER, et al.
"Ventricular interaction and septal deformation: a model compensating for
material property changes." Am J Physiol. 1993.

### 4.3 Pericárdio

```
P_peri = P0p · (exp[(V_cardíaco_total − V0p)/λp] − 1)      se V_cardíaco_total > V0p, senão ≈0
```
somada às pressões transmurais de todas as quatro câmaras (o pericárdio envolve o
coração inteiro, não uma câmara isolada — `V_cardíaco_total` é a soma dos volumes das
quatro câmaras + septo). É o mecanismo de tamponamento e de equalização diastólica
(quando `P_peri` domina, todas as pressões diastólicas convergem para valores
próximos).

**Fonte:** formalismo padrão de restrição pericárdica em modelos de câmara variável no
tempo (mesma família funcional da EDPVR, aplicada ao saco pericárdico) — usado em
Burkhoff/HARVI e descrito em Deranged Physiology, "Cardiac tamponade".

### 4.4 Pressão intratorácica e pressão transmural vs. medida

```
P_transmural = P_medida − Pth      (para estruturas intratorácicas: câmaras, grandes vasos intratorácicos, pericárdio)
```
O solver **sempre integra em termos de pressão transmural** (é ela que determina volume
via as relações ESPVR/EDPVR/Windkessel); `Pth` é somada de volta apenas para reportar
a "pressão medida" (a que um cateter mostraria) na UI e nos traçados de tempo. Os dois
valores são expostos lado a lado em todo lugar da interface onde uma pressão
intratorácica aparece — nunca só um dos dois.

`Pth(t)`:
- Ventilação espontânea: aproximada por senoide negativa em torno de um baseline
  (mais negativa na inspiração).
- Ventilação mecânica com PEEP: degrau positivo constante (PEEP) + eventualmente um
  componente adicional na fase inspiratória (ciclo pressão-controlada), modelado na
  Fase 3 como forma de onda configurável (retangular simplificada é suficiente para o
  teste de validação pedido: "↑Pth → ↓SV medido/transmural corretamente").

**Fonte:** Deranged Physiology — "Effects of positive pressure ventilation on the
cardiovascular system"; Jardin F, Vieillard-Baron A — literatura de interação
cardiopulmonar em ventilação mecânica (base conceitual para a separação
transmural/medida, tema recorrente em EMCrit/PulmCrit sobre PEEP e pré-carga).

---

## 5. Integração numérica

### 5.1 Variáveis de estado

Fase 1 (mínimo): `V_VE`, `V_ao` (mais `Q_ao` se inertância ligada).
Fase 2+ (circuito fechado completo): `V_VE, V_VD, V_AE, V_AD, V_ao, V_sv, V_pa, V_pv`
(+ fluxos com inertância onde aplicável, + posição septal como variável algébrica
resolvida por Newton a cada passo, não integrada).

### 5.2 RK4, passo fixo

Passo fixo `dt ∈ [0,0002, 0,0005]` s (0,2–0,5 ms), sub-ciclado em relação ao render
(render em ~30–60 Hz consome N passos de solver por frame, N determinado por `dt` e
pelo tempo real decorrido, não pelo contrário). RK4 clássico de 4 estágios sobre o
vetor de estado completo; as equações algébricas (pressões a partir de volumes,
fluxos de válvula a partir de pressões) são recalculadas em cada estágio, não
mantidas em cache do passo anterior.

**Rigidez numérica esperada:** `R_forward` muito baixo (estenose ausente/valva muito
"aberta") aproxima o sistema de uma restrição algébrica dura entre as pressões das duas
câmaras conectadas — isso é a fonte de rigidez clássica em modelos de válvula
diodo-resistiva. Mitigação planejada, em ordem de preferência:
1. Impor um **piso mínimo** em `R_forward` (fisiologicamente uma valva nativa nunca
   tem resistência zero) suficiente para manter o passo fixo estável — documentar o
   valor mínimo encontrado empiricamente durante a Fase 1 nos testes.
2. Se isso não bastar em algum preset extremo, oferecer **passo adaptativo opcional**
   (RK45/Dormand-Prince) *apenas* como modo de diagnóstico fora do laço de render em
   tempo real (o laço interativo continua com passo fixo, requisito não-negociável de
   desempenho) — usado para validar que o passo fixo escolhido não está introduzindo
   erro visível.

### 5.3 Detecção de instabilidade

A cada passo (ou a cada N passos, throttled): checar `NaN`/`Infinity` em qualquer
estado, volume de câmara/compartimento negativo, e deriva de volume total acumulada
acima de um limiar. Ao detectar, o worker **para a simulação e emite um evento de erro
estruturado** (não lança exceção silenciosa nem continua computando lixo) — a UI
mostra isso como um estado explícito, não como um loop travado ou congelado sem
explicação.

---

## 6. Métricas derivadas

| Métrica | Definição |
|---|---|
| EDV, ESV | Volume no fim da diástole (início de `e(t)>0` crescente) / no fim da sístole (`dP/dt` cruza para negativo após o pico, ou `e(t)` cruza abaixo de um limiar decrescente — método exato a fixar nos testes da Fase 1) |
| SV | `EDV − ESV` |
| EF | `SV / EDV` |
| DC (CO) | `SV · FC / 1000` (L/min, com SV em mL) |
| IC | `DC / BSA` (BSA como input opcional; sem BSA, IC não é exibido) |
| dP/dt máx/mín | máximo/mínimo de `dP_VE/dt` durante o ciclo (fase isovolumétrica) |
| τ (relaxamento) | ajuste exponencial `P(t) = P∞ + (P0−P∞)·e^{−t/τ}` (Weiss) sobre o segmento de relaxamento isovolumétrico |
| PAS/PAD/PAM | máx/mín/média de `P_ao` no ciclo estável (PAM ≈ PAD + (PAS−PAD)/3, mas calculada por integral, não pela fórmula aproximada, já que temos a curva completa) |
| PVC | pressão (transmural) do compartimento venoso sistêmico |
| PCP | proxy = pressão média do AE (aproximação clínica padrão de "capilar pulmonar em cunha" por pressão atrial esquerda, válida na ausência de doença valvar mitral/pulmonar significativa — limitação documentada) |
| PAP | pressão no compartimento arterial pulmonar |
| EDP | `Ped(EDV)` do VE (pressão diastólica final) |
| Ees, Ea, Ea/Ees | ver Seções 1.2 e 4.1 |
| SW (trabalho sistólico) | área do loop PV fechado = `∮ P dV` |
| PVA | `SW + PE`, `PE` = energia potencial = área do triângulo entre a reta ESPVR, a EDPVR e a vertical no ponto tele-sistólico (região abaixo da ESPVR e acima da EDPVR, à esquerda do ponto tele-sistólico) |
| MVO2 | `a·PVA + b + basal`, forma linear de Suga — ver nota abaixo |
| Eficiência mecânica | `SW / PVA` |

**PVA — método de cálculo:** área do polígono fechado do loop (via fórmula do
"shoelace"/Gauss sobre os pontos amostrados do ciclo) para SW, mais a área do triângulo
`(V0_ESPVR-ish, 0) — (EDV, Ped(EDV)) — (ESV, Pes(ESV))` para PE, calculada
analiticamente a partir das retas/curvas ESPVR e EDPVR, não por integração numérica
separada (evita erro de dupla discretização). **Validação planejada:** caso analítico
fechado com ESPVR e EDPVR linearizadas e `e(t)` triangular simples, onde a área total
pode ser calculada à mão — teste de regressão comparando solver vs. fórmula fechada
(tolerância definida nos testes da Fase 1/4).

**MVO2 — nota de honestidade sobre as constantes:** a forma linear
`MVO2 = a·PVA + b·(componente PVA-independente) + MVO2_basal` é bem estabelecida
qualitativamente (Suga H. "Total mechanical energy of a ventricle model and cardiac
oxygen consumption." Am J Physiol. 1979;236:H498-H505), mas os valores numéricos de
`a`, `b` publicados são de **preparação canina isolada** e não se transferem
diretamente para humanos em mL O2 absolutos. Vou expor `a`, `b`, `MVO2_basal` como
parâmetros **explicitamente rotulados como "calibração didática, não quantitativa"**
em `params.ts`, com a fonte citada, em vez de apresentar um número absoluto de
consumo de O2 como se fosse validado — o valor pedagógico está na **forma da relação**
(quanto de MVO2 é "gasto" em trabalho externo vs. em tensão/PVA-independente vs.
metabolismo basal), não no valor absoluto em mL O2/min.

---

## 7. Parâmetros — tabela default/faixa/fonte

Convertida para `params.ts` a partir da Fase 1 (apenas o subconjunto usado em cada
fase é efetivamente exposto na UI daquela fase; a tabela completa já está aqui para
não ter que revalidar fontes depois).

### 7.1 Ventrículo esquerdo (ativo desde a Fase 1)

| Parâmetro | Símbolo | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|---|
| Elastância sistólica máxima | Ees_VE | 2,0 | 0,3–5,0 | mmHg/mL | Ordem de grandeza consolidada em séries de cateterismo/Ees single-beat humano; normal ~1,5–2,5, IC ↓, hipercontrátil ↑ (Deranged Physiology, "Ees") |
| Intercepto de volume ESPVR | V0_VE | 10 | −20–40 | mL | Convenção usada em modelos de câmara TVE (Burkhoff-style); tipicamente pequeno e positivo |
| Escala EDPVR | P0_VE | 0,12 | 0,03–0,6 | mmHg | Ajustado para que EDP fique ~8–12 mmHg em EDV ~120 mL no caso normal — ver nota de calibração abaixo |
| Rigidez EDPVR | λ_VE | 0,024 | 0,010–0,060 | 1/mL | ↑ em HFpEF (EDPVR rígida); faixa consistente com curvas de Klotz típicas para VE humano normal→rígido |
| Volume de referência EDPVR | V0d_VE | 5 | −10–20 | mL | Convenção de câmara descarregada |
| Frequência cardíaca | FC | 75 | 30–200 | bpm | Padrão clínico |
| Constante Tsys | k | 0,17 | 0,12–0,22 | s^0.5 | Calibrado para Tsys≈0,32s em FC=75 (RR=0,8s), consistente com τ1/τ2 default da double-Hill — ver D3 |
| Double-Hill m1 | m1 | 1,3 | 1,0–2,0 | — | Stergiopulos et al. |
| Double-Hill m2 | m2 | 27 | 15–40 | — | Stergiopulos et al. |
| Zc | Zc | 0,06 | 0,02–0,15 | mmHg·s/mL | ~1/10 de Rp típico — impedância característica aórtica (Westerhof) |
| Complacência arterial sistêmica | Ca | 1,2 | 0,5–3,0 | mL/mmHg | Faixa clássica de complacência aórtica/grandes artérias humanas |
| Resistência periférica | Rp | 1,0 | 0,4–3,0 | mmHg·s/mL | ~800 dyn·s·cm⁻⁵ no caso normal (1,0×1333≈1333 dyn·s·cm⁻⁵ — nota: RVS normal costuma ser citada como 800–1200 dyn·s·cm⁻⁵; ajustarei o default exato de Rp durante a calibração da Fase 1 para que PAM/DC caiam na faixa normal, documentando o ajuste nos testes) |
| Reservatório venoso simplificado (só Fase 1) | Cv_simplificado | 50 | 20–100 | mL/mmHg | Placeholder de fechamento local de circuito — substituído na Fase 2 pelo compartimento venoso completo |

**Nota de calibração aberta (a resolver com testes, não por decisão de documento):** os
defaults acima são pontos de partida; a calibração fina (rodar o modelo em steady-state
e verificar que PAS/PAD/PAM, EDV, ESV, SV, DC caem nas faixas normais de referência —
PAS 100–130, PAD 60–85, DC 4–7 L/min, EF 55–70%) será feita **empiricamente na Fase 1**,
com os ajustes registrados nos testes automatizados (um teste de "steady-state normal
dentro de faixas fisiológicas" faz parte da suíte da Fase 1), não fixados a priori
aqui como se já estivessem validados.

### 7.2 Demais câmaras e compartimentos (documentado agora, ativado na Fase 2)

| Parâmetro | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|
| Ees_VD | 0,6 | 0,2–1,5 | mmHg/mL | VD normalmente ~1/3 da contratilidade do VE (câmara de baixa pressão) — Deranged Physiology, "RV function" |
| Ees_AE, Ees_AD | 0,4 / 0,3 | 0,1–1,0 | mmHg/mL | Contratilidade atrial, ordem de grandeza bem menor que a ventricular |
| Rv (resistência venosa sistêmica) | 0,05 | 0,02–0,2 | mmHg·s/mL | Pequena fração de Rp — a maior parte da queda pressórica é pré-capilar |
| Rp pulmonar | 0,1 | 0,03–0,4 | mmHg·s/mL | ~1/8–1/10 da Rp sistêmica — leito pulmonar de baixa resistência |
| Ca pulmonar | 4,0 | 2,0–8,0 | mL/mmHg | Leito pulmonar de alta complacência |
| AV delay | 0,12 | 0,10–0,16 | s | Ver Seção 1.5 |
| V_total (volume sanguíneo total) | 5000 | 3000–7000 | mL | Volemia normal adulto ~65–75 mL/kg |
| V_unstressed sistêmico venoso | ~2700 (a calibrar) | — | mL | A maior parte do volume não estressado está no leito venoso sistêmico (Rothe 1983) — valor exato calibrado para que MSFP basal caia em ~7–10 mmHg (faixa clássica) |

### 7.3 Válvulas, pericárdio, torácico (documentado agora, ativado nas Fases 3–4)

| Parâmetro | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|
| R_forward (cada válvula nativa) | 0,003–0,01 | 0,001–5,0 | mmHg·s/mL | Baixo = valva pouco obstrutiva; ↑↑ simula estenose severa |
| R_regurg (cada válvula) | 1000 (≈ competente) | 0,05–1000 | mmHg·s/mL | ↓ = regurgitação mais severa |
| L (inertância aórtica) | 0,0005–0,001 | 0,0001–0,005 | mmHg·s²/mL | Faixa usada em modelos lumped-parameter para reproduzir dP/dt e formato de onda de fluxo realistas |
| P0p / λp (pericárdio) | 0,2 / 0,02 | — | mmHg / 1/mL | Análogo ao EDPVR, aplicado ao volume cardíaco total |
| Pth basal | 0 | −10–+30 | mmHg | 0 = referência atmosférica; negativo = inspiração espontânea; positivo = PEEP |

---

## 8. Resumo das decisões de modelagem com trade-off explícito (D1–D4)

- **D1 — fator de conversão para dyn·s·cm⁻⁵:** o fator correto é **×1333**
  (1 mmHg·s/mL = 1333 dyn·s·cm⁻⁵), não ×80. ×80 é o fator usado para converter
  **mmHg diretamente em dyn/cm²** sem passar por resistência — é um erro comum de
  confundir "converter pressão" com "converter resistência". Vou usar **1333** na
  implementação e sinalizo aqui a divergência em relação ao texto original do prompt
  para sua aprovação explícita antes de codificar.
- **D2 — ESPVR linear vs. não-linear:** linear default, não-linear atrás de flag
  (Seção 1.2).
- **D3 — acoplamento Tsys–FC:** `Tsys = k·√(RR)` com τ1/τ2 derivados proporcionalmente
  a `Tsys`, não a `T` inteiro (Seção 1.4) — produz encurtamento diastólico
  desproporcional em taquicardia, fisiologicamente mais correto que escalar tudo por
  `T`.
- **D4 — escopo da inertância:** só na via de saída aórtica, não nas demais válvulas
  (Seção 2.2).

---

## 9. Referências (consolidado)

1. Suga H, Sagawa K, Shoukas AA. Circ Res. 1973;32:314-322.
2. Sagawa K, Maughan L, Suga H, Sunagawa K. *Cardiac Contraction and the
   Pressure-Volume Relationship*. Oxford University Press, 1988.
3. Klotz S, Dickstein ML, Burkhoff D. Nat Protoc. 2007;2(9):2152-2158 (single-beat
   EDPVR) — coeficientes de regressão a confirmar contra a fonte antes de codificar.
4. Klotz S et al. Am J Physiol Heart Circ Physiol. 2006;291:H403-H412.
5. Stergiopulos N, Meister JJ, Westerhof N — formalização double-Hill de e(t).
6. Westerhof N, Lambert JW, Noordergraaf A. J Appl Physiol. 1971 (Windkessel).
7. Westerhof N, Lankhaar JW, Westerhof BE. Med Biol Eng Comput. 2009 (revisão
   Windkessel).
8. Guyton AC. Physiol Rev. 1955 (curvas de retorno venoso/função cardíaca).
9. Rothe CF. Physiol Rev. 1983 (capacitância venosa, volume não estressado).
10. Sunagawa K, Maughan WL, Sagawa K. Circ Res. 1985 (acoplamento V-A, resistência
    arterial ótima).
11. Burkhoff D, Sagawa K. Am J Physiol. 1986 (eficiência ventricular).
12. Santamore WP, Burkhoff D. Am J Physiol. 1991 (interdependência ventricular).
13. Beyar R, Dong SJ, Smith ER, et al. Am J Physiol. 1993 (modelo de septo).
14. Suga H. Am J Physiol. 1979;236:H498-H505 (PVA/MVO2).
15. Kass DA, Beyar R et al. Circulation. 1987 (Ees single-beat clínico).
16. Deranged Physiology (Alex Yartsev) — capítulos de Cardiovascular System citados
    ao longo do documento (PV loops, Ees, EDPVR, retorno venoso, interdependência
    ventricular, efeitos da ventilação mecânica). Consultado para calibrar faixas de
    valores e sequência pedagógica; conceitos parafraseados, não copiados.
17. EMCrit/PulmCrit — episódios com Daniel Burkhoff sobre loops P-V e suporte
    circulatório mecânico; conteúdo de choque/fluidos/VD. Consultado para calibrar
    a ênfase clínica dos presets (Fase 4) e a lista de "o que intensivista quer ver".
    Conceitos parafraseados.

**Nota de processo:** os itens 3, 5 e 16–17 acima serão **reconfirmados via busca web**
no início da implementação de cada parte correspondente (curva de Klotz na Fase 2,
presets clínicos na Fase 4), em vez de agora, para não travar a aprovação deste
documento em uma verificação que só é bloqueante quando o código respectivo for
escrito. As demais referências (1, 2, 6–15) são de formalismo matemático padrão que já
verifiquei com confiança suficiente para virar código.
