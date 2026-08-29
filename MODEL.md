# MODEL.md — Fisiologia e equações do simulador de loops P-V

Status: **Fase 6 concluída — todas as fases do PROMPT.md entregues,
incluindo a opcional.** Fase 6 (suporte circulatório mecânico — IABP,
Impella, ECMO VA, cada um como fonte/dreno de fluxo ou deslocamento de
volume com sua própria curva P-Q, ver Seção 4.5) e Fase 5 (modo didático —
anotações de fase, comparação antes/depois, exportação PNG/CSV, tour
guiado, ver `ARCHITECTURE.md` "Fase 5") somam-se a: Fase 4 (lesões
valvares expostas na UI, 18 presets clínicos, painel de métricas completo
com PVA/MVO2/eficiência/Ea/Ea-Ees/τ, reta de Ea no loop P-V — ver
`src/core/presets.ts`, `src/core/metrics.ts`, Seção 6 abaixo) e a
interdependência ventricular via septo, pericárdio, pressão intratorácica
com separação transmural/medida da Fase 3 — ver `src/core/interdependence.ts`,
`src/core`, `src/worker`, `src/render`, `src/ui`. Este documento
especifica o modelo matemático
completo (incluindo partes que só serão *implementadas* nas Fases 2 em diante), os
parâmetros com seus valores default/faixas/fontes, e as decisões de modelagem onde
havia mais de uma opção defensável na literatura.

> **Disclaimer.** Ferramenta educacional. Os valores abaixo são pontos de partida
> plausíveis extraídos/derivados da literatura fisiológica geral; não são
> específicos de paciente e não devem orientar decisão clínica.

## Emendas ao escopo original (aprovadas após a Fase 1)

O `PROMPT.md` original (colado pelo usuário, mantido como está — não editado) lista os
presets e fases de entrega. Duas mudanças de escopo foram aprovadas depois da Fase 1,
e valem como emenda a esse texto, não como reinterpretação dele:

1. **Novo preset — diurético/diálise (balanço hídrico negativo). Implementado na
   Fase 4** (`src/core/presets.ts`, id `diuretic-dialysis`). O `PROMPT.md`
   Seção 6 lista presets de fluido só na direção positiva (bolus). Balanço hídrico
   negativo (diurético, ultrafiltração em diálise) entra como preset irmão,
   ao lado de bolus/noradrenalina/dobutamina — mecanicamente é a mesma operação de
   `injectVolume` já implementada na Fase 1, só com `volumeMl` negativo (remove
   volume do compartimento venoso/estressado em vez de adicionar). Não exigiu
   arquitetura nova — só o preset e o controle de UI correspondentes, mais uma
   aplicação em rampa (não instantânea) para evitar uma fragilidade numérica
   marginal do AD, ver nota de implementação na Seção 6.
2. **Fase 6 deixa de ser opcional.** Suporte circulatório mecânico (balão
   intra-aórtico, Impella, ECMO VA — cada dispositivo como fonte/dreno de fluxo com
   curva P-Q própria, `PROMPT.md` Seção 8) passa a ser escopo confirmado do projeto,
   não um "se sobrar tempo". Não muda nada da arquitetura agora — só formaliza a
   intenção para quando chegarmos lá.

---

## 0. Convenções

- Unidades canônicas internas (todo o `core`): pressão em **mmHg**, volume em **mL**,
  tempo em **s**, fluxo em **mL/s**, elastância em **mmHg/mL**, complacência em
  **mL/mmHg**, resistência em **mmHg·s/mL**.
- Conversões só existem na camada de apresentação. **Duas constantes diferentes,
  para duas convenções de unidade diferentes — ver decisão D1 revisada abaixo:**
  - Resistência na unidade canônica interna (`mmHg·s/mL`) → `dyn·s·cm⁻⁵`:
    fator **×1333**.
  - Resistência calculada do jeito clínico usual, direto de `ΔP[mmHg]/DC[L/min]`
    (que **não** é `mmHg·s/mL`, é `mmHg·min/L` = Unidade Wood) → `dyn·s·cm⁻⁵`:
    fator **×80**.
  - Unidade Wood (**UW = mmHg·min/L**) = `mmHg·s/mL × (60/1000) = mmHg·s/mL × 0,06`;
    equivalentemente, `1 mmHg·s/mL = 16,667 UW`. Os dois fatores acima são
    consistentes entre si: `16,667 UW × 80 = 1333`.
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

**Confirmação direta na fonte primária (Sagawa 1978, Circ Res 43:677-687 — lido
integralmente):** a forma `P_ES = E_es(V_ES − V_d)` é a Eq. 1 do artigo, e o autor é
explícito que a linearidade é uma **aproximação quase-linear** (não exata) validada
empiricamente em ventrículo canino contra dados isovolumétricos e ejetantes
combinados (Fig. 3 do artigo). Dois pontos que o artigo levanta e que valem registrar
aqui:
- `V_d` (nosso `V0`) **não é rigorosamente constante durante a sístole** — os autores
  mostram (Fig. 5, família de isócronas `E(t)=P(t)/[V(t)−V_d(t)]`) que `V_d(t)` varia
  nos primeiros ~80 ms de sístole e só depois se torna aproximadamente
  tempo-invariante; por simplicidade, o próprio Sagawa recomenda tratar `V_d` como
  constante igual ao valor tele-sistólico ao longo de todo o ciclo — é exatamente a
  simplificação que este modelo já adota, agora citada explicitamente como tal (não
  como uma aproximação nossa não-documentada, mas como a mesma simplificação
  historicamente aceita na literatura).
- `Ees` **escala com o tamanho do coração** — o artigo estima que, para pressões
  sistólicas comparáveis, o `Ees` humano deveria ser ~1/2 a 1/3 do `Ees` canino
  medido (cães de ~20 kg), porque o volume tele-sistólico humano é proporcionalmente
  maior. Ees canino controle nesse estudo: `3,86 ± 0,55 mmHg/mL` (chegando a
  `5,18–5,95 mmHg/mL` com inotrópicos); a escala apontada pelo próprio Sagawa
  posiciona o `Ees` humano basal em torno de **~1,3–2,0 mmHg/mL**, faixa que **confirma
  diretamente a ordem de grandeza do nosso default `Ees_VE = 2,4 mmHg/mL`** (Seção 7.1
  — o valor exato foi ajustado um pouco acima desse centro na calibração empírica da
  Fase 1, ainda dentro de 1 DP do dado humano direto de Pak et al. 1996) em vez de ser
  apenas uma estimativa indireta de revisões clínicas. `V_d` canino nesses estudos:
  5–8 mL (num coração ~4x menor que o humano) — consistente com o nosso default
  `V0_VE = 10 mL`, na mesma ordem de grandeza depois de escalar por tamanho.
- Faixa de controle neuro-humoral sobre `Ees`: reflexo barorreceptor isolado
  ~±20% para ±50 mmHg de pressão no receptor; toda a faixa de controle nervoso
  descrita cobre um fator ~3,5×. Isquemia cerebral grave (ventrículo denervado)
  pode elevar `Ees` a até 350% do controle. Esses números sustentam a faixa ampla
  que já tínhamos adotado (`Ees_VE` 0,3–5,0 mmHg/mL) sem precisar alargá-la.
- Ressalva do próprio autor sobre uso clínico de `Ees`, relevante para
  `LIMITATIONS.md`: os dois maiores obstáculos práticos são estimar `V_d` num
  paciente individual e normalizar `Emax` por tamanho corporal para comparar entre
  pacientes — nenhum dos dois é resolvido "de graça" pelo formalismo matemático.

**Nota histórica curta (Kuhtz-Buschbeck et al. "Rediscovery of Otto Frank's
contribution to science." J Mol Cell Cardiol. 2018;119:96-103, lido integralmente):**
este artigo traduz e comenta publicações originais de Otto Frank (1895–1914) — o
"Frank" do Frank-Starling — e não traz números novos para calibrar o modelo, mas
confirma um ponto que já assumíamos implicitamente: no coração de rã de Frank, as
curvas de pressão máxima isovolumétrica e ejetante (isotônica) **divergiam
consideravelmente** — por isso o diagrama original de Frank tinha uma *família* de
curvas de "máximos de contração pós-carregada" dependente da pré-carga, não uma
única reta. A simplificação que usamos (uma única ESPVR, válida tanto para
contrações isovolumétricas quanto ejetantes) só se tornou defensável décadas depois,
quando Suga & Yamakoshi (1977, citado no artigo) mostraram que, **no ventrículo
canino** (mamífero, diferente do coração de rã), as pressões máximas isovolumétricas
e ejetantes de fato coincidem numa única curva — é essa a base empírica real por trás
da nossa Seção 1.2, não apenas uma convenção adotada por conveniência.

**Fonte:** Sagawa K. "The ventricular pressure-volume diagram revisited." Circ Res.
1978;43(5):677-687 (lido integralmente — ver acima); Kass DA, Beyar R, et al.
Circulation. 1987 (single beat Ees clínico); Kuhtz-Buschbeck JP, Drake-Holland A,
Noble MIM, Lohff B, Schaefer J. J Mol Cell Cardiol. 2018;119:96-103 (lido
integralmente, ver nota acima); Deranged Physiology — "Ventricular pressure-volume
loop" e "Ees" (Yartsev).

### 1.3 EDPVR — relação diastólica final

```
Ped(V) = P0 · (exp[λ · (V − V0d)] − 1)
```

Exponencial, forma padrão desde Suga/Sagawa. `P0` (mmHg) é um fator de escala,
`λ` (1/mL) é a rigidez (constante de "stiffness" exponencial), `V0d` (mL) é o volume de
referência (câmara "descarregada"). Quanto maior `λ`, mais rígida a câmara (fenótipo
HFpEF).

**Esclarecimento conceitual importante (Glantz & Parmley 1978, ver referência
completa mais abaixo e na Seção 4.3):** `λ` **não é uma propriedade pura do músculo
cardíaco** — é uma rigidez **de câmara**, que mistura a elasticidade intrínseca da
parede com a geometria (razão espessura de parede/raio da câmara). Os autores
mostram, com um modelo mecânico derivado de primeiros princípios (câmara esférica de
casca fina), que hipertrofia leve (↑ espessura de parede, `η=h/r`) desloca a curva
P-V para cima/esquerda **mesmo sem nenhuma mudança na elasticidade intrínseca do
músculo**, e dilatação (↑ tamanho de repouso da câmara) achata e desloca a curva para
a direita, também sem mudança de elasticidade. Isso é consistente com — e explica —
por que nosso `λ` (um parâmetro único, de câmara) já é a forma correta de
representação para um simulador de parâmetros concentrados: não tentamos separar
"rigidez do músculo" de "geometria da câmara" como duas grandezas independentes,
porque a literatura clínica também não faz essa distinção ao medir EDPVR num
paciente — `λ` deve ser lido e documentado na UI como "rigidez diastólica da câmara",
não como "rigidez do músculo", para não sugerir uma precisão mecanística que o modelo
não tem.

**Nota de honestidade sobre a robustez de qualquer "índice de rigidez" clínico:** o
mesmo artigo mostra, com dados de cães, que qualquer parâmetro de rigidez calculado
a partir de um segmento curto da curva diastólica (`dP/dV`, `P/V`, o próprio `λ` de
um ajuste exponencial, entre outros) **varia significativamente conforme qual parte
da curva é usada no ajuste** — não é um número estável e único por coração. Isso não
invalida nosso uso de `λ` como parâmetro **gerador** dentro do solver (aqui `Ped(V)`
é a curva-verdade que definimos, não algo ajustado de dados ruidosos), mas é uma
ressalva importante para qualquer funcionalidade futura de "estimar o `λ` do seu
paciente a partir deste loop" — esse tipo de estimativa clínica real é
sabidamente instável, e a UI deveria comunicar essa incerteza, não apresentar um
único número como se fosse preciso.

**Calibração humana direta (Zile, Baicu, Gaasch. "Diastolic Heart Failure —
Abnormalities in Active Relaxation and Passive Stiffness of the Left Ventricle."
N Engl J Med. 2004;350:1953-1959, lido integralmente):** este é um estudo clínico
(cateterismo + ecocardiograma, 47 pacientes com IC diastólica/HFpEF definida pelos
critérios de Vasan-Levy, 10 controles) que mede diretamente a forma `P=A·e^(βV)` (a
mesma família da nossa `Ped`, sem o termo `V0d`/`−1`) em humanos. Números exatos:
- **Controles:** `P = 2,3·e^(0,010·V)` → nossa constante de rigidez `λ ≈ 0,010 /mL`.
- **HFpEF, pressão diastólica mínima corrigida para relaxamento incompleto (a curva
  fisiologicamente correta — ver nota abaixo):** `P = 1,5·e^(0,034·V)` →
  `λ ≈ 0,034 /mL`, ~3,4× a rigidez do controle.
- Isso **confirma e ancora numericamente** nossa faixa `λ_VE` 0,010–0,060 /mL (Seção
  7.1): o extremo inferior é literalmente o valor humano normal medido, e HFpEF fica
  a ~1/3 do caminho até o topo da faixa — dá um alvo preciso para o preset "HFpEF" da
  Fase 4 (multiplicar `λ_VE` basal por ~3,4×, não um número escolhido a dedo).
- `τ` (constante de relaxamento isovolumétrico, método de Weiss): **35±10 ms**
  controles vs. **59±14 ms** HFpEF — vira o default/faixa de referência de `τ` na
  Seção 7.1 (que antes só tinha `τ` como métrica derivada, sem faixa de calibração
  citada). **Faixa ampliada após conferir outra fonte** (Bastos, Burkhoff et al.
  "Invasive left ventricle pressure–volume analysis: overview and practical clinical
  implications." Eur Heart J. 2020;41(12):1286-1297, lido nas primeiras 6 páginas):
  essa revisão cita `τ` normal como **~20–30 ms**, relaxamento prejudicado
  **70–100 ms** — valores mais baixos que Zile 2004/Pak 1996. A faixa de referência
  de `τ` no simulador (Seção 7.1) deve refletir essa variabilidade real entre fontes
  (método de medida, população, espécie) em vez de um único par de números: uso
  **20–100 ms** como faixa ampla, com ~35–50 ms como região "normal" central.

**Limitação documentada — sucção diastólica precoce não capturada:** a mesma revisão
(Bastos/Burkhoff 2020, Fig. 3C) descreve que, em enchimento sob recolhimento elástico
(ex. VE pequeno/hipovolêmico, estenose mitral), a pressão pode cair **abaixo de
zero** logo após a abertura da valva mitral — sucção diastólica ativa que intensifica
o enchimento inicial — efeito que é atenuado/ausente em HFrEF/HFpEF com pressões de
enchimento altas. Nossa `Ped(V)` exponencial simples não produz pressão negativa
nessa faixa de volume (fica positiva ou perto de zero por construção); isso é uma
simplificação documentada, não um bug — vai para `LIMITATIONS.md` junto com os outros
efeitos de enchimento ativo que o modelo não captura.

**Nota importante sobre pressão "medida" vs. "corrigida" na diástole precoce —
relevante para a fidelidade do nosso `e(t)`:** o estudo mostra que a pressão
diastólica mínima **medida** superestima a rigidez passiva verdadeira quando o
relaxamento está incompleto (lento) — nos pacientes com HFpEF, ~7±5 mmHg da pressão
diastólica mínima medida vinha de relaxamento ainda incompleto, não de rigidez
passiva pura (curva medida sem correção: `P=6,5·e^(0,018V)`, com `λ` medido **menor**
que o corrigido, 0,018 vs. 0,034 — contra-intuitivo à primeira vista, mas é porque a
pressão medida em baixo volume já vem inflada pelo relaxamento incompleto, achatando
a curva ajustada). **Isso é, na prática, exatamente o comportamento que nosso `e(t)`
já reproduz por construção** — `P(V,t)=e(t)·Pes(V)+[1−e(t)]·Ped(V)`: se `e(t)` ainda
não voltou a 0 no início da diástole (relaxamento lento), a pressão medida naquele
instante já é uma mistura de `Pes` e `Ped`, exatamente a "contaminação" que o estudo
mede e corrige manualmente. **Implicação para a UI:** o slider de Lusitropia deve
efetivamente controlar a velocidade de decaimento de `e(t)` (via `τ2`/`m2` da
double-Hill — ver Seção 1.4), não um parâmetro dissociado; é essa ligação que faz
`τ` (Weiss) responder ao slider de lusitropia como uma métrica **derivada**, e não um
input direto e desacoplado do resto do modelo — documentando explicitamente essa
ligação porque o Painel de Controles do prompt agrupa "Lusitropia (τ, EDPVR)" como se
fossem parâmetros irmãos, quando na nossa implementação `τ` é *resultado* do
decaimento de `e(t)`, e só `EDPVR` (`λ`) é input direto.

**Mais calibração humana direta, agora por 4 fenótipos (Pak, Maughan, Baughman,
Kass. "Marked Discordance Between Dynamic and Passive Diastolic Pressure-Volume
Relations in Idiopathic Hypertrophic Cardiomyopathy." Circulation. 1996;94:52-60,
lido integralmente — extraído do `.epub`):** 42 pacientes cateterizados, EDPVR
verdadeira (multi-batimento, pré-carga variada por oclusão de VCI) ajustada à mesma
família `P=P0+α(e^(βV)−1)` — algebricamente equivalente à nossa `Ped`. `β_EDPVR`
(nosso `λ`) por grupo: **normal 0,025±0,018 /mL**, LVH-hipertensiva 0,020±0,011 /mL,
**HCM (cardiomiopatia hipertrófica) 0,052±0,021 /mL** (a mais rígida), DCM
(cardiomiopatia dilatada) 0,015±0,009 /mL (a mais complacente). Combinado com o
normal/HFpEF de Zile 2004 acima, agora temos calibração humana direta cobrindo quase
toda a faixa `λ_VE` 0,010–0,060 /mL, com alvos específicos para presets da Fase 4:
HFpEF/HCM no extremo rígido (~0,03–0,05), DCM/IC-FE-reduzida no extremo complacente
(~0,015). O mesmo estudo também dá `Ees` humano por grupo (Tabela 1): **normal
2,2±1,4 mmHg/mL** (confirma quase exatamente nosso default `Ees_VE=2,0`), HCM
5,6±3,2 e LVH-HTN 5,1±5,5 (hipercontráteis), e **DCM 0,7±0,5 mmHg/mL** — alvo de
calibração direto para o preset "IC com FE reduzida" da Fase 4 (reduzir `Ees_VE` do
normal ~2,0 para ~0,7, não um número escolhido a dedo). `τ` humano por grupo:
normal 49±13 ms, LVH-HTN 51±16 ms, DCM 54±12 ms — na mesma faixa do Zile 2004;
HCM 40±12 ms, **não prolongado** apesar da rigidez alta (relaxamento e rigidez
passiva são eixos fisiologicamente distintos, exatamente como o modelo TVE já os
trata como parâmetros separados — `e(t)` para relaxamento, `λ`/EDPVR para rigidez).

**Achado adicional relevante para `LIMITATIONS.md`:** o artigo mostra que a curva de
enchimento de **um único batimento** (`PVR_fill`) pode ser bem mais "achatada"
(aparentando maior complacência) do que a EDPVR passiva verdadeira (obtida de vários
batimentos com pré-carga variada) — discordância dramática em HCM, atribuída a
interação ventricular direita-esquerda e efeitos de restrição pericárdica que se
dissipam de forma diferente conforme a câmara enche. **Implicação para o nosso
modelo:** como a Fase 1/2 ainda não tem septo/pericárdio (Fase 3), a trajetória
diastólica simulada de uma câmara isolada **coincide por construção** com a `Ped`
paramétrica — não há mecanismo para gerar essa discordância observada clinicamente.
Isso é uma simplificação aceitável até a Fase 3 (quando interdependência ventricular
e pericárdio entram no modelo e passam a poder gerar esse efeito), mas deve ficar
documentado como uma diferença conhecida entre "curva de enchimento de um batimento
simulado" e "o que se mediria clinicamente num paciente real com geometria
ventricular distorcida", especialmente relevante para qualquer preset futuro de HCM.

**Decisão de modelagem D6 — forma funcional da EDPVR, exponencial vs. sigmoidal:**
Pasipoularides A. "Right and left ventricular diastolic pressure–volume relations: a
comprehensive review." J Cardiovasc Transl Res. 2013;6(2):239-252 (lido nas primeiras
páginas) propõe um modelo mais sofisticado — a pressão diastólica medida é decomposta
em uma componente de relaxamento ativo decadente (`Pr`, exponencial no tempo) **mais**
uma componente de enchimento passivo (`Pf`, função **sigmoidal** do volume, não
puramente exponencial), porque a EDPVR verdadeira é côncava em volumes baixos e
convexa em volumes altos — um exponencial simples só captura a parte convexa.

| Opção | Vantagem | Desvantagem |
|---|---|---|
| **Exponencial simples** `Ped(V)=P0(exp[λ(V−V0d)]−1)` (nossa escolha, default) | 3 parâmetros, é a forma pedida no prompt original, é a forma universal em simuladores de câmara TVE (Burkhoff/HARVI), estável numericamente, suficiente para reproduzir a faixa fisiológica normal→HFpEF calibrada acima | Não captura a leve concavidade em volumes muito baixos; é puramente convexa em toda a faixa |
| **Sigmoidal (Pasipoularides)**, 5 parâmetros (`A,B,C,K1,K2`) | Mais fiel à forma real da curva em toda a faixa de enchimento, inclusive nos extremos | Muito mais parâmetros para calibrar sem uma fonte de "valores default" tão consolidada quanto a exponencial; mais uma decomposição relaxamento/enchimento que exigiria refatorar como o `e(t)` interage com a EDPVR |

**Decisão:** mantenho a exponencial como forma única do solver em todas as fases —
é a que o prompt pediu, é a que o resto da literatura consolidada (Sagawa, Suga,
Klotz) usa como padrão, e a calibração contra Zile 2004 acima mostra que ela já
reproduz números humanos reais corretamente na faixa fisiológica relevante para este
simulador. O modelo sigmoidal fica documentado aqui como alternativa citável, não
como um item de backlog — não vejo justificativa para a complexidade adicional dado
o escopo educacional do projeto.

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

**Nota de implementação (Fase 2):** o offset é implementado como um
`phaseAdvance` opcional em `ActivationParams` (`src/core/chambers.ts`) —
`e_atrial(t) = e(t + avDelay)`, mesmo gerador double-Hill/seno do VE/VD,
avaliado num instante deslocado para a frente (contração antecipada). A
faixa do slider foi ampliada para `0,0–0,16 s` (em vez de `0,10–0,16`) para
permitir simular perda de sincronismo AV por deslocamento de fase até zero;
o modo "sem contração atrial efetiva" (`Ees_atrial → residual`, sem pico
sincronizado) descrito acima como alternativa mais realista para fibrilação
atrial **não** foi implementado na Fase 2 — fica para quando o simulador
tratar arritmias explicitamente (fora do escopo atual).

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

Implementado com um piso mínimo em `R_forward`/`R_regurg` antes de inverter
(`RESISTANCE_FLOOR_MMHG_S_PER_ML`, `valves.ts`) — inerte em toda a faixa
documentada dos sliders (Seção 7), garante que a condutância nunca deixa
de ser finita mesmo para `R→0` patológico. Ver decisão D11 (Seção 8) para
o trade-off completo.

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

Circuito equivalente (topologia confirmada contra a Fig. 3A de Sunagawa et al. 1983,
lida na fonte primária — nosso `Zc` é o `Rc` do artigo, mesma grandeza):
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

**Decisão de implementação — Windkessel pulmonar de 2 elementos (sem `Zc`
próprio):** ao contrário do lado sistêmico (Seção 3.1, 3 elementos — `Zc` em
série + `Rp` + `Ca`), o lado pulmonar é implementado como Windkessel de
**2 elementos** (`RpPulm` + `CaPulm`, sem impedância característica em
série). Racional: `Zc` sistêmico existe para modelar o salto inicial rápido
de pressão aórtica por causa da impedância de entrada de um vaso rígido de
alto fluxo (aorta proximal); o leito pulmonar é estruturalmente diferente —
vasos mais complacentes, pressões bem mais baixas — e a literatura consultada
para este projeto não documentou um `Zc` pulmonar com a mesma robustez de
evidência que o `Zc` sistêmico (Sunagawa 1983, Seção 3.1). Consequência
prática já visível na fragilidade numérica: **a válvula pulmonar, como a
mitral, não tem elemento em série análogo a um `Zc` protegendo-a** — ver
`LIMITATIONS.md`.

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

**Status de implementação — corrigido na raiz (decisão D12, Seção 8):** o
mecanismo de "PVC clampada" foi implementado em `src/core/guyton.ts` na
Fase 2/3, mas duas tentativas esbarraram em problemas reais: **clampar
`V_sv`** para as duas curvas faz as duas subirem sempre juntas (`V_sv` é a
variável a *montante*, não a jusante — a PVC de Guyton é a pressão do
átrio direito); trocar para **clampar `V_AD`** diretamente dá a direção
certa (decrescente) mas expõe outro problema: a EDPVR do AD é complacente
demais perto de `V0d_AD` para a faixa de PVC baixa — "clampar" até 1 mmHg
exigia `V_AD≈340` mL, fisiologicamente implausível, inflando o DC
artificialmente.

**Causa raiz identificada (nesta sessão):** as duas tentativas mediam a
curva de retorno *dinamicamente*, com a câmara atrial de verdade
participando do clamp. O experimento clássico de Guyton não faz isso — ele
**desvia (bypassa) o coração e os pulmões inteiramente**: um circuito
extracorpóreo drena a veia cava para um reservatório de pressão
controlada, e uma bomba externa devolve esse mesmo fluxo direto na aorta.
A complacência do átrio direito nunca entra na conta.

**Correção:** `sweepVenousReturnCurve` deixou de ser uma simulação
dinâmica e passou a resolver, em forma fechada, o circuito
resistivo-capacitivo linear de 2 nós (`V_ao`, `V_sv`, ligados por `Rp`)
mais a fonte de pressão externa do bypass (`PVC`, ligada a `V_sv` por
`Rv`, reinjetada em `V_ao` pela bomba):
```
Q(PVC) = [V_total − aoUnstressed − svUnstressed − PVC·(Ca+Csv)]
         / [Ca·(Rv+Rp) + Csv·Rv]
```
Estritamente decrescente em `PVC` por construção (coeficiente negativo),
não por ajuste — `V_total` (volume Ao+Sv) vem de um único assentamento do
circuito fechado com o coração batendo normalmente. O intercepto de fluxo
zero é a "mean **systemic** filling pressure" no sentido estrito de
Guyton (sistêmico apenas) — uma grandeza diferente, por construção, de
`computeMsfpAlgebraic` (que soma os 4 compartimentos vasculares, mais
próxima de "mean **circulatory** filling pressure"; Rothe 1993 distingue
as duas). `sweepCardiacFunctionCurve` continua clampando `V_sv` com o
coração batendo, inalterada (já validada). Ver a nota completa da
derivação em `src/core/guyton.ts`.

**O que ficou implementado, testado e confiável:** a curva de função
cardíaca isolada (`sweepCardiacFunctionCurve`) é fiel ao comportamento real
do circuito fechado — clampar `V_sv` exatamente no valor em que a malha
fechada converge reproduz o DC real com <1% de erro e a PVC medida bate com
a PVC real medida na malha fechada, também com <1% de erro. **O cruzamento
em X agora existe e é testado** (`findGuytonCrossing`,
`guytonConsistency.test.ts`): um ponto real dentro da faixa fisiológica de
PVC, que se desloca na direção certa sob venoconstrição (↑PVC, ↑fluxo,
mesma direção de noradrenalina). Ele **não** reproduz ponto a ponto o
DC/PVC exatos da malha fechada intacta — não é o objetivo: é uma projeção
simplificada em 2 curvas de um sistema de dimensão bem maior, a mesma
ressalva que a literatura clássica já faz sobre essa construção. O painel
de UI do diagrama continua não implementado — fica para quando houver
demanda de uso real por ele (a infraestrutura de dados já existe e está
testada). A MSFP em si (algébrica e por parada virtual) está implementada
e testada desde a Fase 2 (`computeMsfpAlgebraic`, `measureMsfpVirtualStop`,
`closedLoopFase2.test.ts`) e não é afetada por nada disso.

---

## 4. Acoplamento e interações (Fase 3 — implementado)

### 4.1 Elastância arterial efetiva e acoplamento V-A

```
Ea = Pes / SV
```
`Pes` = pressão tele-sistólica (aproximada, em regime de Windkessel simples, por
`P_ao` no fechamento da valva aórtica). `Ea` é geometricamente a inclinação da reta que
liga o ponto tele-sistólico do loop PV ao ponto `(EDV, 0)` no eixo de volume — é assim
que será desenhada sobreposta ao loop PV.

**Derivação completa a partir do Windkessel de 3 elementos (confirmado lendo
Sunagawa, Maughan, Burkhoff, Sagawa. Am J Physiol. 1983;245:H773-H780 na íntegra):**
`Ea` não é uma propriedade puramente arterial — ela mistura a impedância arterial
com a **partição do ciclo cardíaco entre sístole e diástole**, isto é, depende também
da FC. Os autores derivam (seções 3–4 do artigo, nossas Eq. 8–9 originais do artigo):
```
Ea = (Zc + Rp) / [ ts + τ·(1 − exp(−td/τ)) ]
```
onde `ts` = tempo de ejeção, `td` = intervalo diastólico (`td = T − ts`), e
`τ = Rp·Ca` (constante de tempo do decaimento diastólico da pressão arterial). Esta é
a forma **analítica/mecanicista** de `Ea`; `Ea = Pes/SV` (nossa definição operacional
acima) é a forma **empírica/gráfica**, algebricamente equivalente quando `Pes` é
aproximada pela pressão de fim de ejeção. Vamos implementar a forma empírica
(`Pes/SV`, direta do loop simulado) como o valor primário reportado na UI — é a que
generaliza sem alteração para os regimes com inertância e válvula não-ideal das fases
seguintes — mas documentamos a forma analítica aqui porque ela é o que torna `Ea`
**explicável** na UI (por que taquicardia isolada, sem mudar `Zc/Rp/Ca`, já desloca
`Ea`) e porque é a base do caso de validação analítico abaixo.

**Caso de validação analítica (fechado, sem precisar rodar o solver até
convergência) — a usar como teste automatizado da Fase 1:** o mesmo artigo deriva e
valida experimentalmente (8 ventrículos caninos isolados, `r = 0,985 ± 0,004`,
inclinação `1,00 ± 0,04`) a fórmula fechada do volume sistólico de acoplamento:
```
SV = (V_ED − V0) / (1 + Ea/Ees)
```
Isso nos dá exatamente o "caso analítico simples" que a Seção 6 do `MODEL.md`
(métricas/PVA) e a Seção 7 do `ARCHITECTURE.md` ainda deixavam como pendência: para
um conjunto fixo de parâmetros de VE (`Ees`, `V0`) e de Windkessel (`Zc, Rp, Ca`) e
FC, calculamos `Ea` pela fórmula acima, `SV` pela fórmula de acoplamento, e
comparamos com o `SV` medido no loop convergido do solver RK4 — tolerância a definir
empiricamente na Fase 1 (esperado poucos % de erro, já que a fórmula analítica usa a
aproximação retangular da área sistólica descrita no próprio artigo, não é exata
ponto-a-ponto). Isso vira um teste automatizado adicional na suíte da Fase 1, mais
forte que os testes qualitativos ("↑Rp → ↓SV") porque valida a **magnitude**, não só
a direção do efeito.

**Valores de referência caninos do mesmo estudo** (controle, para conferência de
ordem de grandeza — não usados como default humano): `Ees = 5,4 ± 1,0 mmHg/mL`,
`V0 = 8,2 ± 2,3 mL`, `ts = 160 ± 12 ms`, `Zc = 0,2 mmHg·s/mL`, `Rp = 3,0 mmHg·s/mL`,
`Ca = 0,4 mL/mmHg`. Razão `Zc/Rp ≈ 0,067` nesse estudo — nosso default
`Zc/Rp = 0,06/1,0 = 0,06` (Seção 7.1) fica muito próximo dessa razão observada,
reforçando que a proporção relativa entre `Zc` e `Rp` (mesmo em escala humana
diferente da canina) está bem calibrada.

`razão de acoplamento = Ea/Ees` — ótimo de eficiência energética classicamente descrito
perto de `Ea/Ees ≈ 1` (eficiência mecânica máxima), enquanto o débito máximo (não a
eficiência) ocorre em `Ea/Ees` um pouco menor (~0,5–1,0 conforme a fonte). Isso será
um dos pontos onde a UI vai mostrar explicitamente o trade-off eficiência-vs-débito,
não apenas um número. (Ver também Walley KR. "Left ventricular function: time-varying
elastance and left ventricular aortic coupling." Crit Care. 2016;20:270 — revisão que
sintetiza exatamente esse ponto, lida na íntegra nas primeiras páginas: eficiência
energética máxima exige `Ea` casado com `Ees`; sem esse casamento, mais energia é
gasta sem gerar trabalho mecânico útil.)

**Faixa normal humana consolidada de `Ea/Ees` (após conferir mais 2 fontes):**
Chantler, Lakatta, Najjar. "Arterial-ventricular coupling: mechanistic insights into
cardiovascular performance at rest and during exercise." J Appl Physiol.
2008;105:1342-1351 (lido integralmente) reporta `Ea/Ees = 1,0±0,36` em repouso,
homens e mulheres saudáveis pooled (`Ea=2,2±0,8`, `Ees=2,3±1,0 mmHg/mL`); Bastos,
Burkhoff et al. Eur Heart J. 2020;41:1286-1297 (lido nas primeiras 6 páginas) cita
"`Ea/Ees` varia ao redor de 0,6 em humanos" como a faixa normal de referência
clínica. **Não trato isso como contradição** — é a mesma variabilidade
metodológica/populacional que já vínhamos documentando para outros parâmetros
(técnica de medida, faixa etária da amostra); mantenho a faixa ampla já citada
(~0,6–1,2) como a referência primária do simulador, agora apoiada por três fontes
independentes (Burkhoff/Sagawa original, Chantler 2008, Bastos 2020) em vez de uma
só. Também útil para presets futuros (Fase 4, Chantler 2008 Tabela 1): IC sistólica
eleva `Ea/Ees` até 3-4× o normal (dessincronia franca); exercício fisiológico normal
**reduz** `Ea/Ees` para ~0,3 (contratilidade sobe desproporcionalmente mais que a
carga arterial) — relevante para o futuro "modo exercício"/estresse do simulador.

**Ressalva conceitual importante sobre o que `Ea` representa clinicamente (Jozwiak,
Millasseau, Richard, Monnet, Chemla et al. "Validation and Critical Evaluation of the
Effective Arterial Elastance in Critically Ill Patients." Crit Care Med.
2019;47:e317-e324, lido integralmente):** este estudo em pacientes de UTI reais
mostra algo conceitualmente importante — **`Ea` não deve ser tratado como sinônimo
de "pós-carga"**, apesar de ser comumente apresentado assim. Em 30 pacientes
ventilados, um bolus de 500 mL salina **aumentou** a pressão tele-sistólica (`Pes`,
o índice clássico de pós-carga na visão "cardiocêntrica") mas **não mudou** (ou
reduziu) `Ea`, porque o SV subiu o suficiente para compensar no denominador — a taxa
de concordância direcional entre `ΔEa` e `ΔPes` foi de apenas 57% (praticamente
acaso, `κ=0,18`). Isso acontece porque `Ea` está matematicamente muito acoplado à
RVS (`r=0,89` neste estudo) e ao próprio SV, não é uma medida "pura" de pós-carga
independente de pré-carga/débito. **Implicação para a UI do simulador:** vamos
rotular `Ea` explicitamente como **"elastância arterial efetiva / índice de
acoplamento V-A"**, não como "pós-carga" — a pós-carga propriamente dita continua
sendo melhor representada por `Pes`/PAS (já no painel de métricas) e por `Rp`
diretamente. `Ea` é o índice certo para a razão de acoplamento com `Ees` e para a
energética (Seção 6), não um substituto de `Rp`/`Pes` como "afterload". Essa
distinção evita um erro conceitual comum na literatura clínica que citamos.
Complementarmente, o mesmo estudo valida `Ea ≈ 0,9×PAS_femoral/SV` como estimativa
de beira-leito (com PAS **femoral**, não radial — a amplificação de pressão sistólica
do centro para a periferia é menor no fêmur, viés médio +8% vs. até +25% no radial),
e dá um valor humano de referência em UTI: `Ea = 1,73±0,62 mmHg/mL`.

**Validação em humanos (não só cão) — Kelly, Ting, Yang, Liu, Maughan, Chang, Kass.
"Effective Arterial Elastance as Index of Arterial Vascular Load in Humans."
Circulation. 1992;86:513-521, lido integralmente):** esse é o artigo que estende o
formalismo de `Ea` de Sunagawa (canino, isolado) para pacientes humanos reais — 10
sujeitos cateterizados (4 jovens normotensos, 6 idosos hipertensos), com impedância
aórtica medida diretamente (padrão-ouro, `Ea(Z)` pela fórmula completa do Windkessel
de 3 elementos) comparada contra a aproximação simples `Ea(PV) = Pes/SV` que é
exatamente a que escolhemos como definição operacional primária. Resultado: as duas
são **quase idênticas** mesmo em vasculatura humana rígida/hipertensa —
`Ea(PV) = 0,98·Ea(Z) + 0,17` (`r² = 0,98`, `n = 33` medidas sob várias condições de
carga). Isso remove a maior fragilidade que essa aproximação tinha na minha nota
anterior (validada só em modelos e corações isolados de cão) — **agora está validada
diretamente em humanos, incluindo justamente a população mais "difícil" (idosos
hipertensos, onde a onda de pulso e a complacência reduzida poderiam quebrar a
aproximação)**.

Dois achados adicionais úteis para presets futuros (Fase 4, hipertensão/
envelhecimento vascular) e para a tabela de parâmetros:
- `Ea(PV)` excede a resistência média normalizada pelo ciclo (`RT/T`) em até
  **22–25%** nos hipertensos idosos (vs. ~14% com pré-carga reduzida) — ou seja, olhar
  só para `Rp` (resistência média) **subestima sistematicamente** a carga real sobre o
  ventrículo em vasculatura rígida; é `Ea`, não `Rp` isolado, que captura esse efeito
  pulsátil adicional. Reforça por que o simulador expõe `Ea` como métrica derivada
  separada de `Rp`, não como sinônimo.
- Valores humanos reais de referência (Tabela 1 do artigo, útil para conferir a ordem
  de grandeza dos nossos defaults de Windkessel, Seção 7.1): jovens normotensos —
  RVS ≈ 1228 dyn·s·cm⁻⁵ (≈0,92 mmHg·s/mL), `Ca ≈ 1,65±0,64 mL/mmHg`; idosos
  hipertensos — RVS ≈ 2097 dyn·s·cm⁻⁵ (≈1,57 mmHg·s/mL), `Ca ≈ 1,0±0,22 mL/mmHg`.
  **Nosso default `Rp = 0,95 mmHg·s/mL`, `Ca = 1,2 mL/mmHg` (Seção 7.1) cai quase
  exatamente entre esses dois grupos humanos reais** — outra confirmação direta de
  que os defaults "normais" estão bem calibrados (o ajuste fino de 1,0→0,95 na
  calibração empírica da Fase 1 manteve essa posição intermediária).
- Estimativa prática de `Pes` a partir de pressão arterial de rotina (útil como
  utilitário de apresentação, não input do solver):
  `Pes ≈ (2·PAS + PAD)/3` (nota: é o inverso do peso usual de PAM,
  `(PAS+2·PAD)/3`) prediz `Ea(PV)` bem (`r²=0,96`) sem precisar do loop PV completo —
  pode virar um cálculo auxiliar exibido na UI ao lado do `Ea` "de verdade" do solver,
  para o usuário comparar com o que uma calculadora de beira-leito daria a partir de
  PAS/PAD.

**Fonte:** Sunagawa K, Maughan WL, Burkhoff D, Sagawa K. "Left ventricular
interaction with arterial load studied in isolated canine ventricle." Am J Physiol.
1983;245:H773-H780 (lido integralmente); Kelly RP, Ting CT, Yang TM, Liu CP, Maughan
WL, Chang MS, Kass DA. "Effective arterial elastance as index of arterial vascular
load in humans." Circulation. 1992;86:513-521 (lido integralmente); Sunagawa K,
Maughan WL, Sagawa K. "Optimal arterial resistance for the maximal stroke work
studies in isolated canine left ventricle." Circ Res. 1985; Burkhoff D, Sagawa K.
"Ventricular efficiency predicted by an analytical model." Am J Physiol. 1986; Walley
KR. Crit Care. 2016;20:270; e a extensão pedagógica em Deranged Physiology,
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

**Decisão de modelagem — D7 (septo como mola linear, não TVE completa):**
havia duas opções defensáveis para representar a elastância septal: (a) uma
TVE septal completa, com o mesmo gerador `e(t)` do VE/VD (mais fiel aos
modelos Beyar/Santamore originais, captura diferença sístole/diástole); ou
(b) uma "mola" linear simples, `Ees_spt` constante. Implementamos (b) —
`v_spt` resolvido por Newton-Raphson a cada estágio do RK4 a partir do
balanço `P_VE(V_VE−v_spt) − P_VD(V_VD+v_spt) − Ees_spt·v_spt = 0`
(estritamente monotônico em `v_spt`, raiz única garantida). Trade-off
explícito: (b) não diferencia interação sistólica de diastólica por
construção — mas o deslocamento diastólico agudo que este mecanismo existe
para capturar (Glantz & Parmley 1978, abaixo) ocorre de qualquer forma,
porque é a carga do VD que muda predominantemente em diástole, não uma
propriedade do septo que dependeria da fase do ciclo. `src/core/interdependence.ts`.

**Nota de calibração (investigação empírica):** `Ees_spt` baixo (testado até
~5 mmHg/mL) deixa o septo absorver o gradiente de pressão VE-VD *normal* de
cada batimento (não só sobrecargas anormais — a diferença de pressão
sistólica VE/VD é fisiologicamente enorme, ~100 vs. ~25 mmHg), produzindo
deslocamentos de dezenas de mL e instabilidade numérica. Calibrado para
`Ees_spt=80` (faixa 10–300) — mantém PAS/PAD/DC/EF e SV_VE≈SV_VD dentro de
~1% dos valores calibrados da Fase 2 no regime normal (interdependência
quase inerte), engajando visivelmente sob sobrecarga de volume do VD.

**Confirmação importante da prioridade da Fase 3 (Glantz & Parmley. "Factors which
affect the diastolic pressure-volume curve." Circ Res. 1978;42(2):171-180, lido
integralmente):** esta é uma revisão clássica que testa sistematicamente **5
mecanismos candidatos** para deslocamentos agudos (batimento a batimento) da curva
diastólica P-V — geometria (hipertrofia/dilatação), elasticidade muscular,
relaxamento incompleto, engurgitamento coronariano, e **interação
ventricular/pericárdio** — contra dados experimentais de múltiplos grupos
independentes. Conclusão dos autores: **relaxamento incompleto e engurgitamento
coronariano não são mecanismos significativos** para deslocamentos agudos (extensas
evidências experimentais contrárias, inclusive medindo relaxamento completo por
volta do fim da diástole mesmo em isquemia); mudanças de elasticidade muscular são
importantes só em mudanças **crônicas** (fibrose pós-infarto, semanas); geometria
(hipertrofia/dilatação) também é um mecanismo **crônico**, não agudo. **A
interação ventricular direita-esquerda mediada pelo septo, amplificada pela restrição
pericárdica, é identificada como o mecanismo dominante para deslocamentos agudos e
reversíveis da curva diastólica** — confirmado por múltiplos grupos independentes com
técnicas diferentes (Bemis, Elzinga, Santamore, Taylor, Laks, todos citados no
artigo). Isso **confirma diretamente, com evidência experimental convergente e
anterior a qualquer um dos modelos computacionais que citamos**, que a arquitetura da
Fase 3 (septo de 3 paredes + pericárdio) está mirando exatamente o mecanismo certo —
não é um refinamento incremental, é *o* mecanismo dominante segundo essa literatura.
**Calibração quantitativa útil:** Spotnitz & Kaiser (citado no artigo) mediram que
remover o pericárdio **reduz a rigidez aparente da curva P-V do VE por
aproximadamente metade** — dá uma magnitude alvo concreta para calibrar `P0p`/`λp`
na Fase 3 (a contribuição pericárdica deve ser da mesma ordem de grandeza que a
contribuição miocárdica intrínseca, não um efeito pequeno).

**Implicação direta para `LIMITATIONS.md`:** como as Fases 1–2 ainda não têm
septo/pericárdio, o simulador **não reproduzirá deslocamentos agudos e reversíveis
da curva diastólica** em resposta a mudanças isoladas de carga do VD (ex.: bolus de
fluido, PEEP alto, embolia pulmonar aguda) até a Fase 3 — é exatamente o mesmo ponto
já registrado a partir do Pak et al. 1996 no lote anterior, agora com uma segunda
fonte, mais antiga e mais sistemática, confirmando que não é um efeito de nicho.

### 4.3 Pericárdio

```
P_peri = P0p · (exp[(V_cardíaco_total − V0p)/λp] − 1)      se V_cardíaco_total > V0p, senão ≈0
```
somada às pressões transmurais de todas as quatro câmaras (o pericárdio envolve o
coração inteiro, não uma câmara isolada — `V_cardíaco_total` é a soma dos volumes das
quatro câmaras + septo). É o mecanismo de tamponamento e de equalização diastólica
(quando `P_peri` domina, todas as pressões diastólicas convergem para valores
próximos). Ver a nota de calibração acima (Spotnitz & Kaiser, via Glantz & Parmley
1978): a contribuição pericárdica normal já é ~50% da rigidez diastólica aparente
total, não um efeito marginal — importante para não subestimar `P0p`/`λp` default.

**Fonte:** formalismo padrão de restrição pericárdica em modelos de câmara variável no
tempo (mesma família funcional da EDPVR, aplicada ao saco pericárdico) — usado em
Burkhoff/HARVI e descrito em Deranged Physiology, "Cardiac tamponade"; Glantz &
Parmley. Circ Res. 1978;42(2):171-180 (lido integralmente, ver acima).

**Decisão de modelagem — D8 (`λp` recalibrado 10× mais suave que o
documentado):** o par originalmente especificado (`P0p=0,2`, `λp=0,02`, mesma
ordem de grandeza da EDPVR de câmara individual) desestabiliza o RK4 de passo
fixo assim que o volume cardíaco total ultrapassa `V0p` por uma margem
modesta — investigado isolando cada mecanismo novo da Fase 3 (interdependência
septal, pericárdio, suavização de válvula): só o pericárdio, isolado, já
reproduz a instabilidade, mesmo com o septo quase rígido. A causa é
estrutural, não um bug pontual: a exponencial do pericárdio soma **os 4
volumes de câmara simultaneamente** (ao contrário da EDPVR, que depende só do
volume da própria câmara), criando um acoplamento com contribuição em todas
as 4 equações de estado a partir do mesmo termo — um Jacobiano
qualitativamente mais "rígido" que qualquer EDPVR isolada. `λp` recalibrado
para `200` (Seção 7.3) mantém a derivada da exponencial dentro do regime que
o RK4 integra establemente, ao custo de um sinal fisiológico mais gradual do
que a calibração original daria (não "explosivo" a partir de um certo
volume). Efeito colateral relacionado: sob restrição pericárdica os
gradientes atrioventriculares ficam comprimidos perto de zero, expondo o
"canto" do modelo de válvula diodo (Seção 2.1) — daí a suavização introduzida
em `valves.ts` (ver `LIMITATIONS.md`).

`pericardialEffusionMl` (slider de tamponamento) soma-se ao volume cardíaco
total como volume "extra" comprimindo o coração — não participa da dinâmica
de fluxo do circuito (não é sangue circulante). Faixa do slider 0–500 mL —
até a Fase 4 era limite numérico (o RK4 divergia acima disso mesmo com
`λp` recalibrado), corrigido na raiz por `guardFlow` (Seção 6/decisão D10;
testado estável até 1000 mL, ver nota de calibração em `params.ts`) — a
faixa do slider permanece 0–500 mL por já ser um derrame clinicamente
extremo, suficiente para demonstrar tamponamento qualitativamente
(`closedLoopFase3.test.ts`).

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

**Nota de implementação — onde `Pth` entra nas equações de fluxo:** átrios,
ventrículos e a vasculatura pulmonar (`V_pa`, `V_pv`) são intratorácicos;
`V_ao` e `V_sv` (o grosso das árvores arterial/venosa sistêmicas) são
tratados como extratorácicos (simplificação — a raiz da aorta e a veia cava
proximal são tecnicamente intratorácicas, mas a maior parte de cada leito não
é). Isso significa que só os **dois fluxos que cruzam a fronteira torácica**
— retorno venoso (`V_sv → AD`) e ejeção aórtica (VE `→` `V_ao`) — precisam
somar `Pth` no lado intratorácico para ficar na mesma referência atmosférica
do lado extratorácico; os demais fluxos (mitral, tricúspide, pulmonar,
`qPulmPeripheral`, `qPulmVenous`, `qSystemic`) conectam dois pontos do mesmo
referencial e `Pth` cancela identicamente na diferença de pressão. É esse
mecanismo — não uma alteração direta da relação P-V da câmara — que faz
`↑Pth` reduzir o retorno venoso efetivo mesmo com o solver integrando as
relações ESPVR/EDPVR em termos transmurais. `src/core/circulation.ts`.

`Pth` modo PEEP implementado como degrau constante puro (não uma forma de
onda retangular com componente inspiratório adicional) — a simplificação que
o próprio MODEL.md já autorizava ("suficiente para o teste de validação
pedido"). Modo espontâneo: cosseno elevado (`Pth = baseline −
amplitude·(1−cos(2π·f_resp·t))/2`), sempre ≤ baseline, mais negativo na
inspiração. `pthAmplitude` default = 0 (inerte) para preservar o regime
calibrado nas Fases 1/2 quando o usuário não mexe no controle de ventilação.

**Nota de calibração — fragilidade sob PEEP, investigada na Fase 3 e
corrigida na raiz na Fase 4:** aplicar PEEP a partir de um estado
*recém-criado* (volumes iniciais, não convergidos) costumava produzir um
transiente inicial grande o bastante para derrubar o RK4 nos primeiros
~0,2 s, independente da magnitude do PEEP (mesmo 3 mmHg falhava) — o
retorno venoso revertia abruptamente antes de o AD acumular volume
suficiente para absorver o choque; a partir de um estado já em regime
estável, PEEP=15 mmHg também desestabilizava. **Corrigido por `guardFlow`**
(Seção 6/decisão D10, Fase 4) — testado estável mesmo no pior caso (PEEP=15
a partir de um estado recém-criado, ver teste de regressão em
`closedLoopFase3.test.ts`).

**Nota de implementação — segunda curva no loop P-V (fechando a pendência
registrada ao fim da Fase 3):** o worker publica `Pth` como um 6º canal por
amostra (`protocol.ts`, `CHANNEL_COUNT=6`) — suficiente para a UI
reconstruir a pressão "medida" de qualquer câmara (transmural + Pth) sem
precisar de canais extras por câmara. `drawPvLoop` (`canvasPvLoop.ts`)
desenha as duas curvas sobrepostas: a transmural (traço sólido, o que o
solver usa) e a medida (tracejado, transmural+Pth) — coincidem exatamente
quando `Pth=0` (default) e divergem visualmente ao ligar PEEP/ventilação
espontânea, verificado visualmente via Playwright (PEEP=10 a partir de
regime estável mostra claramente as duas curvas separadas, mais acentuado
no VD que no VE). ESPVR/EDPVR de referência continuam desenhadas só na
versão transmural (são propriedades intrínsecas da câmara, não fazem
sentido "medidas").

### 4.5 Suporte circulatório mecânico (Fase 6 — implementado)

PROMPT.md Seção 8 (tabela de fases) descreve o requisito em uma frase:
"cada dispositivo como fonte/dreno de fluxo com sua própria curva P-Q" —
opcional no texto original, tornado obrigatório por emenda de escopo
aprovada após a Fase 1 (ver "Emendas ao escopo original" no topo deste
documento). Três dispositivos, `src/core/devices.ts`:

**IABP (balão intra-aórtico) — contrapulsação.** Ao contrário de Impella/
ECMO, o IABP não é uma fonte/dreno de *fluxo de sangue* — é um balão que
infla e desinfla dentro do próprio compartimento aórtico, deslocando
volume sem participar da circulação. Modelado como um termo de volume
"virtual" somado à equação de pressão do compartimento arterial sistêmico:

```
V_balão(t) = V_max · (1 − e(t))
P_ao = (V_ao − V_ao,unstressed + V_balão(t)) / Ca
```

usando a mesma `e(t)` já calculada para a ativação ventricular (double-Hill
ou seno, Seção 1.4) como sincronismo: `e(t)` baixo (diástole) → balão
inflado (`V_balão` alto) → `P_ao` aumentada (augmentation diastólica,
melhora perfusão coronariana); `e(t)` alto (sístole) → balão desinflado →
sem acréscimo de pressão (redução da pós-carga que o VE enxerga no início
da ejeção). Como `V_balão` nunca entra em `derivatives()`, não há
nenhum efeito na conservação de volume de sangue — é puramente um termo de
pressão, testado (`devices.test.ts`) para produzir o sinal esperado: ↑PAD
com o balão ligado.

**Impella — bomba axial VE→Ao.** Fonte/dreno de fluxo real, contornando a
valva aórtica:

```
Q_impella = max(0, Q0 − k·(P_ao − P_ve))
```

Curva P-Q linear simplificada (não a curva exata de nenhum fabricante) —
fluxo máximo `Q0` a gradiente zero, caindo conforme a pós-carga (`P_ao`)
sobe em relação à pressão de sucção (`P_ve`); `max(0, ...)` porque a bomba
não reverte de sentido. Entra em `derivatives()` como um termo adicional
nas equações do VE e do compartimento arterial sistêmico (drena o VE,
alimenta a aorta) — ver topologia em `circulation.ts`. Testado: ↑PAM e
↓EDV do VE (descarga ventricular) com a bomba ligada sob função
ventricular comprometida.

**ECMO VA (veno-arterial).** Mesma forma de curva P-Q do Impella, mas
drenando o compartimento venoso sistêmico e devolvendo ao arterial
sistêmico — contorna o coração inteiro:

```
Q_ecmo = max(0, Q0 − k·(P_ao − P_sv))
```

Testado: sustenta PAM substancialmente mais alta que a bomba nativa
sozinha sob falência quase completa (`Ees_VE`/`Ees_VD` muito reduzidos) —
o cenário em que o ECMO é clinicamente indicado, não hemodinâmica normal.

**Proteção contra volume negativo (`guardFlow`, Seção 6/decisão D10):**
`Q_impella`/`Q_ecmo` passam pelo mesmo `guardFlow` que protege os 8 fluxos
do circuito — como ambos são sempre `≥0` por construção (`max(0,...)`),
`guardFlow` só precisa proteger o lado "fonte" (VE para o Impella, `V_sv`
para o ECMO), nunca reverte de sentido.

**Simplificações deliberadas, registradas (ver `LIMITATIONS.md`):**
constante `k` (inclinação da curva P-Q) é uma aproximação didática linear,
não a curva de nenhum dispositivo comercial específico; nenhuma interação
entre dispositivos é modelada além da soma direta de seus fluxos (ex.:
Impella + IABP simultâneos apenas somam seus efeitos, sem nenhuma
interação hemodinâmica adicional entre eles); a métrica `co` do painel
continua medindo só o débito **nativo** (via valva aórtica) — não inclui
`Q_impella`/`Q_ecmo`, então com um desses dispositivos ligado o débito
total de perfusão é maior do que o `co` exibido sugere (registrado como
simplificação, não corrigido nesta fase: exibir débito total exigiria uma
métrica nova, `co_total = co + Q_impella_médio + Q_ecmo_médio`, fora do
escopo desta fase).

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
| Ees, Ea, Ea/Ees | ver Seções 1.2 e 4.1. **`Ea` é rotulado na UI como "elastância arterial efetiva / acoplamento V-A", nunca como "pós-carga"** — pós-carga já é representada por `Pes`/PAS e por `Rp` diretamente (ver ressalva em 4.1, Jozwiak et al. 2019) |
| SW (trabalho sistólico) | área do loop PV fechado = `∮ P dV` |
| PVA | `SW + PE`, `PE` = energia potencial = área do triângulo entre a reta ESPVR, a EDPVR e a vertical no ponto tele-sistólico (região abaixo da ESPVR e acima da EDPVR, à esquerda do ponto tele-sistólico) |
| MVO2 | `a·PVA + b` (2 parâmetros, forma primária estabelecida por regressão — Suga/Hayashi/Shirahata 1981); decomposição opcional de `b` em termo basal + termo dependente de contratilidade fica atrás de flag pedagógica — ver nota abaixo |
| Eficiência mecânica | `SW / PVA` |

**PVA — método de cálculo:** área do polígono fechado do loop (via fórmula do
"shoelace"/Gauss sobre os pontos amostrados do ciclo) para SW, mais a área do triângulo
`(V0_ESPVR-ish, 0) — (EDV, Ped(EDV)) — (ESV, Pes(ESV))` para PE, calculada
analiticamente a partir das retas/curvas ESPVR e EDPVR, não por integração numérica
separada (evita erro de dupla discretização). **Validação:** dois casos analíticos
independentes, não um só — (1) caso geométrico interno, com ESPVR e EDPVR
linearizadas e `e(t)` triangular simples, onde a área total pode ser calculada à mão
(regressão solver vs. fórmula fechada); (2) caso fisiológico externo — a fórmula de
acoplamento `SV=(V_ED−V0)/(1+Ea/Ees)` de Sunagawa et al. 1983 (Seção 4.1), que
valida não o cálculo de área em si mas a magnitude do `SV` que alimenta EDV/ESV e,
por consequência, PVA. Os dois entram na suíte de testes da Fase 1/4 (ver
`ARCHITECTURE.md` Seção 7).

**MVO2 — atualizado após leitura integral de Suga, Hayashi, Shirahata. "Ventricular
systolic pressure-volume area as predictor of cardiac oxygen consumption." Am J
Physiol. 1981;240:H39-H44** (o artigo que efetivamente estabelece a regressão
Vo2-PVA — Suga 1979 acima é sobre um tópico relacionado mas diferente, ver nota de
correção de referência ao final desta seção):

```
MVO2 (mL O2/batimento) = a · PVA (mmHg·mL/batimento) + b
```

**Constantes medidas (canino, 10 corações, dados isovolumétricos + ejetantes
agrupados — Tabela 1 do artigo):** `a = 1,64 × 10⁻⁵ (±0,15 ×10⁻⁵ SE) mL O2/(mmHg·mL)`,
`b = 0,015 (±0,002 SE) mL O2/batimento`. Correlação `r² ≈ 0,92` (92% da variância de
MVO2 explicada linearmente por PVA). Num grupo maior (13 corações, 15-22 kg), a média
foi `a = 1,53 × 10⁻⁵` — não estatisticamente diferente.

**Confirmação cruzada independente (Khalafbeigui, Suga, Sagawa. "Left ventricular
systolic pressure-volume area correlates with oxygen consumption." Am J Physiol.
1979;237:H566-H569, lido integralmente — este é na verdade o artigo *original* que
estabeleceu a relação Vo2-PVA, dois anos antes do Suga/Hayashi/Shirahata 1981 acima,
com parcial sobreposição de amostra):** os mesmos 13 corações (15-22 kg) do grupo
maior citado acima aparecem aqui com o resultado completo: `a = (1,53 ± 0,14)×10⁻⁵
mL O2/(mmHg·mL)`, `b = 0,019 ± 0,003 mL O2/batimento`, `r = 0,92 ± 0,016` (médias de
13 corações) — **essencialmente idêntico** ao valor do grupo de 13 cães citado no
artigo de 1981, como esperado (mesmo programa de pesquisa, dados sobrepostos). Dois
pontos que isso reforça:
- **A ausência de correlação entre o intercepto `b` e a contratilidade (`Ees`) foi
  testada e confirmada de forma independente também aqui** ("None of these were
  statistically significantly correlated with the magnitude of the slope or the
  MVO2-axis intercept", testando `Ees`, peso do coração, FC, fluxo coronariano). Duas
  fontes primárias independentes (1979 e 1981) chegando à mesma conclusão negativa
  torna a nossa decisão de tratar a decomposição de 3 termos como não-suportada (item
  1 abaixo) mais sólida, não é só uma leitura isolada de um artigo.
- **Decisão de default revisada:** como o valor `a≈1,53×10⁻⁵` aparece de forma
  replicada em ambos os artigos (13 cães, 1979 e 1981) enquanto `1,64×10⁻⁵` vem de um
  subconjunto menor (10 corações, só no artigo de 1981), vou usar o valor
  **replicado** como default de `params.ts`: `a = 1,53×10⁻⁵ mL O2/(mmHg·mL)`,
  `b = 0,017 mL O2/batimento` (média simples dos dois interceptos replicados, 0,015 e
  0,019 — ambos próximos, sem motivo para preferir um a outro). Isso substitui os
  valores do parágrafo anterior como default final na Seção 7.3.

**Tensão real na literatura sobre a decomposição de 3 termos (registrada, não
resolvida por mim escolhendo um lado):** Bastos, Burkhoff et al. Eur Heart J.
2020;41:1286-1297 (revisão clínica moderna, lida nas primeiras 6 páginas) mostra,
na Fig. 4B, exatamente a decomposição de 3 termos que o prompt original pediu —
MVO2 = metabolismo basal + ciclagem de Ca²⁺ (ambos independentes de PVA, formando o
intercepto) + desacoplamento actina-miosina (proporcional a PVA) — e afirma no texto
que "mudanças na contratilidade ventricular geralmente se devem a mudanças na
ciclagem de cálcio e causam mudanças concomitantes no intercepto da relação
MVO2-PVA". Isso é **mecanisticamente plausível e é o que revisões/livros-texto
modernos ensinam**, mas está em tensão direta com o que as duas fontes primárias que
citei acima (Khalafbeigui 1979, Suga/Hayashi/Shirahata 1981) efetivamente **mediram**
— nenhuma das duas achou correlação estatisticamente significativa entre o
intercepto e `Ees` num único conjunto de corações com contratilidade fixa. Provável
explicação de por que não há contradição real: dentro de um único coração com
background inotrópico estável (o desenho dos dois estudos primários), a variação
residual do intercepto entre batimentos é dominada por ruído de medida, não pela
pequena diferença de custo de Ca²⁺ que só aparece ao comparar **entre** estados
inotrópicos diferentes (como sugere a observação piloto com epinefrina, já citada
acima). **Decisão mantida:** a forma de 2 parâmetros continua sendo a primária no
`params.ts` (é o que tem suporte de regressão direto); a decomposição de 3 termos
continua como flag pedagógica opcional — agora documentada como tendo apoio
mecanístico moderno razoável (Bastos 2020), só não apoio estatístico direto nos
dados originais que estabeleceram a relação.

**Duas correções importantes em relação à minha nota anterior (que era mais cautelosa
do que precisava, mas também simplificava demais em outro ponto):**

1. **A forma robustamente estabelecida por regressão é de 2 parâmetros
   (`a·PVA + b`), não 3.** O prompt original pede
   `MVO2 = a·PVA + b·(componente PVA-independente) + basal` (3 termos, separando
   explicitamente um termo "PVA-independente mas dependente de contratilidade" do
   metabolismo basal puro). O próprio Suga 1981 **testou** essa hipótese — se o
   intercepto `b` correlacionaria com `Ees` (contratilidade) — e **não encontrou
   correlação estatisticamente significativa** entre o intercepto de Vo2 e `Ees`,
   nem entre o intercepto e o peso do VE, nos dados principais do estudo. Há uma
   observação não-publicada citada no artigo (epinefrina quase dobrando `Ees`
   causou um pequeno deslocamamento do intercepto, ~0,01 mL O2/batimento) que os
   próprios autores tratam como preliminar, não como achado estabelecido. **Decisão:**
   vou implementar a forma de 2 parâmetros como a relação primária e cientificamente
   apoiada (`a·PVA + b`), e expor a decomposição de 3 termos do prompt como uma
   **opção pedagógica avançada, atrás de flag**, deixando claro na UI que a
   separação `b_basal` vs. `b_contratilidade-dependente` é uma elaboração didática
   sem suporte direto de regressão neste conjunto de dados — não vou apresentar como
   se fosse tão validada quanto o termo `a·PVA`.
2. **As constantes numéricas agora têm uma fonte primária citável diretamente**
   (antes eu tinha decidido não fixar nenhum número por falta de confiança de
   memória). `a = 1,64×10⁻⁵ mL O2/(mmHg·mL)` e `b = 0,015 mL O2/batimento` são os
   defaults de `params.ts`, **explicitamente rotulados como "canino, VE isolado
   ~64 g, não normalizado por massa/BSA humana"** — o valor absoluto de MVO2 em mL
   O2/min que a UI mostra deve ser lido como ilustrativo da relação, não como medida
   quantitativa de um paciente. Eficiência mecânica de referência do mesmo estudo:
   eficiência Vo2→PVA cresce de 0 a ~30% conforme PVA vai de 0 a ~3000 mmHg·mL/batimento
   (a reta de regressão corre paralela à linha de isoeficiência de 40%, sem nunca
   alcançá-la); eficiência mecânica convencional (trabalho externo/Vo2) é da ordem de
   **~⅔ da eficiência Vo2→PVA** (porque, num batimento ejetante típico, o trabalho
   externo é ~⅔ do PVA total) — dá uma eficiência mecânica de referência de **~20%**
   em batimento ejetante ordinário, valor citado como comparável a outros mamíferos.
- Conversão de energia confirmada na fonte: `1 mmHg·mL = 1,333×10⁻⁴ J` — vai para
  `units.ts` junto das conversões de resistência.

**Nota sobre a fragilidade do PVA como "toda a energia contrátil":** Suga 1979 (Am J
Physiol. 1979;236:H494-H497, lido integralmente) mostra que a energia potencial do
PVA **não é 100% conversível em trabalho externo** mesmo em condições ideais — no
máximo ~70% (68±5% no estudo, com velocidade de esvaziamento diastólico ótima
~55 mL/s), o restante fica preso por elasticidade em série/viscoelasticidade da
parede. Isso não muda a fórmula `PVA = SW + PE` (que é uma definição geométrica de
área, não uma afirmação sobre conversibilidade), mas é uma ressalva física importante
sobre o que "PE" representa — vai para `LIMITATIONS.md`: o modelo assume implicitamente
que toda a "energia potencial" geométrica do triângulo ESPVR-EDPVR é energia contrátil
disponível, quando fisiologicamente uma fração dela nunca é extraída como trabalho
mesmo sob condições experimentais ótimas.

**Nota de correção de referência:** minha citação original desta seção apontava só
Suga 1979 (Am J Physiol 236:H498-H505) para a relação MVO2-PVA. Esse artigo (que li na
íntegra agora, é outro dentro do mesmo número da revista, H494-H497, sobre trabalho
mecânico externo a partir do relaxamento ventricular) **não é** o artigo que estabelece
a regressão Vo2-PVA — é o Suga, Hayashi, Shirahata 1981 acima. Mantenho ambos como
referências (são fisiologicamente complementares — um define PVA/energia potencial, o
outro correlaciona PVA com Vo2), mas a citação principal para as **constantes
numéricas de MVO2** passa a ser corretamente o artigo de 1981.

**Status de implementação (Fase 4)** — `src/core/metrics.ts`:

- **SW** implementado exatamente como especificado (shoelace sobre o traçado
  amostrado do ciclo fechado, `shoelaceArea`). Duas amostragens independentes
  convergem para o mesmo valor (validado em `cycleMetricsTracker.test.ts`,
  <5% de diferença): offline via `recordBeat` (um período exato, fecha
  sozinho em regime periódico — qualquer fase de partida serve, não precisa
  de alinhamento à fronteira de ciclo) e streaming via `CycleMetricsTracker`
  (acumulador O(1) por passo, fechando o polígono contra a 1ª amostra do
  ciclo corrente — necessário porque o worker em tempo real não pode manter
  um buffer longo só para recalcular métricas a cada batimento).
- **PE** implementado por **integral analítica fechada** de `Pes(V)−Ped(V)`
  entre `V0` (intercepto da ESPVR) e `ESV` — mais preciso que a aproximação
  triangular original desta seção (usa as curvas reais, não uma reta
  linearizando a EDPVR), sem custo de integração numérica separada:
  `∫Pes = Ees/2·(ESV−V0)² + alpha/3·(ESV−V0)³`,
  `∫Ped = P0/λ·[e^{λ(ESV−V0d)} − e^{λ(V0−V0d)}] − P0·(ESV−V0)`, `PE = ∫Pes − ∫Ped`
  (clampada em 0 se `ESV<V0`). **Validação:** cruzada contra quadratura
  numérica independente (regra de Simpson) em `pvaValidation.test.ts`, com e
  sem a ESPVR não-linear — não o caso geométrico "à mão" originalmente
  esboçado nesta seção (a forma fechada acima já É a versão exata do
  cálculo manual, então validar contra Simpson é o cruzamento independente
  que importa), mais um caso sintético (retângulo/triângulo com área
  conhecida) para o SW/shoelace em si.
- **MVO2/eficiência** implementados exatamente como especificado (forma de 2
  parâmetros `a·PVA+b`, defaults replicados `a=1,53×10⁻⁵`/`b=0,017`, ver
  `params.ts`). Decomposição de 3 termos **não implementada** (permanece
  como possível flag pedagógica futura, não decidida).
- **Ea** agora calculado com o `Pes` **verdadeiro** (pressão do VE no
  instante de volume mínimo do ciclo), não mais só a aproximação PAS usada
  pelo teste de validação analítica da Fase 1 (que continua usando PAS,
  ver `effectiveArterialElastance` — os dois usos coexistem, documentado no
  comentário da função).
- **τ (Weiss)** implementado como **regressão log-linear com assíntota de
  pressão zero** — simplificação sobre o método clássico (que ajusta um
  terceiro parâmetro `P∞` não-nulo por regressão não-linear). Duas versões,
  por necessidade de engenharia, não por escolha de modelagem: a offline
  (`tauWeiss`, usa o traçado completo de `recordBeat`) janela estritamente
  entre o volume mínimo do ciclo e a primeira amostra em que o volume volta
  a subir (abertura da mitral) — o relaxamento isovolumétrico "de livro";
  a streaming (`CycleMetricsTracker`, usada pelo worker em tempo real) não
  pode "olhar para trás" para achar o mínimo de volume antes de decidir
  onde a janela começa, então usa o **pico de pressão sistólica** do ciclo
  como início (detectável em tempo real) — isso inclui um pedaço da ejeção
  tardia além do relaxamento isovolumétrico estrito, uma imprecisão
  adicional aceita para manter o cálculo O(1) por passo.
- **Presets clínicos** — `src/core/presets.ts`, 18 no total: os 16 itens
  separados por "·" do `PROMPT.md` Seção 6, com "insuficiência aórtica
  aguda vs. crônica" desdobrado em 2 presets selecionáveis (17), mais o
  diurético/diálise aprovado como emenda (18). Cada preset é um conjunto
  completo de overrides sobre `defaultParams()` (não deltas incrementais),
  reaplicado de uma vez (não em rampa) diretamente no reset, e reaplicando
  o cenário inteiro de forma reprodutível. **Nota histórica de
  engenharia:** 3 presets (choque séptico, diurético/diálise, PEEP alto)
  inicialmente não podiam aplicar sua perturbação completa
  instantaneamente a partir do reset — empurrava momentaneamente o AD
  abaixo de zero, mesmo já a partir de um estado assentado — e precisaram
  de uma aplicação em duas etapas (assentar, depois aplicar em rampa
  curta). Essa fragilidade foi corrigida na **causa raiz** por `guardFlow`
  (decisão D10 abaixo) — os 3 presets voltaram a aplicar de uma vez, como
  os demais 15. Validado em `presets.test.ts` (todos os 18 presets,
  estabilidade de 30 batimentos).
- **Reta de Ea no loop P-V** — `canvasPvLoop.ts`, segmento clássico de
  Sunagawa de `(EDV,0)` a `(ESV,Pes)`, só no painel do VE. **Bug real
  encontrado e corrigido durante a verificação visual desta fase:**
  `computeAutoViewBox` garantia a visibilidade da ESPVR/EDPVR avaliando a
  ESPVR em `V=EDV` (em vez de perto do `ESV`, onde ela de fato encontra a
  alça) — `Pes(EDV)` é uma extrapolação bem além da faixa fisiologicamente
  relevante (a câmara nunca fica tão rígida naquele volume, está ejetando
  durante toda a faixa), o que inflava a escala vertical do painel em
  2-3× e espremia a alça real num punhado de pixels. Corrigido avaliando
  ESPVR perto do ESV e EDPVR perto do EDV (a porção extrapolada de cada
  curva ainda é desenhada, só sai do topo do canvas via clipping normal).

---

## 7. Parâmetros — tabela default/faixa/fonte

Convertida para `params.ts` a partir da Fase 1 (apenas o subconjunto usado em cada
fase é efetivamente exposto na UI daquela fase; a tabela completa já está aqui para
não ter que revalidar fontes depois).

### 7.1 Ventrículo esquerdo (ativo desde a Fase 1)

| Parâmetro | Símbolo | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|---|
| Elastância sistólica máxima | Ees_VE | 2,4 | 0,3–5,0 | mmHg/mL | Dentro de 1 DP do dado humano direto de cateterismo (normal 2,2±1,4 mmHg/mL — Pak, Maughan, Baughman, Kass. Circulation. 1996;94:52-60); valor exato ajustado durante a implementação da Fase 1 (`code/src/core/params.ts`) para que o regime estável caia nas faixas normais de PAS/PAD/DC/EF em conjunto com os demais defaults — ver nota de calibração ao final desta seção |
| Intercepto de volume ESPVR | V0_VE | 10 | −20–40 | mL | Convenção usada em modelos de câmara TVE (Burkhoff-style); tipicamente pequeno e positivo |
| Escala EDPVR | P0_VE | 0,12 | 0,03–0,6 | mmHg | Ajustado para que EDP fique ~8–12 mmHg em EDV ~120 mL no caso normal — ver nota de calibração abaixo |
| Rigidez EDPVR | λ_VE | 0,024 | 0,010–0,060 | 1/mL | Calibrado entre o normal humano medido (`λ≈0,010`) e ~3,4× isso em HFpEF (`λ≈0,034`) — Zile, Baicu, Gaasch. N Engl J Med. 2004;350:1953-1959, valores humanos diretos (ver Seção 1.3) |
| Volume de referência EDPVR | V0d_VE | 5 | −10–20 | mL | Convenção de câmara descarregada |
| τ (relaxamento isovolumétrico, Weiss) | — (derivado) | 35–59 | ms | **Métrica derivada de `e(t)`, não input direto** — 35±10 ms normal / 59±14 ms HFpEF (Zile 2004, humano); o slider "Lusitropia" da UI controla `τ2`/`m2` da double-Hill (Seção 1.4), e `τ` responde como consequência |
| Frequência cardíaca | FC | 75 | 30–200 | bpm | Padrão clínico |
| Constante Tsys | k | 0,358 | 0,28–0,42 | s^0.5 | **Corrigido na implementação da Fase 1** — o valor original documentado aqui (`k=0,17`) continha um erro aritmético: `0,17·√0,8 ≈ 0,152s`, não os `Tsys≈0,32s` que o texto afirmava. `k=0,358` é o valor que de fato dá `Tsys≈0,32s` em FC=75, consistente com o tempo de ejeção do VE fisiológico normal (~280–320ms) — ver D3. Descoberto ao rodar o solver: com `k=0,17` a sístole ficava curta demais e a EF não passava de ~48% |
| Double-Hill m1 | m1 | 1,3 | 1,0–2,0 | — | Stergiopulos et al. |
| Double-Hill m2 | m2 | 27 | 15–40 | — | Stergiopulos et al. |
| Zc | Zc | 0,06 | 0,02–0,15 | mmHg·s/mL | ~1/10 de Rp típico — impedância característica aórtica (Westerhof) |
| Complacência arterial sistêmica | Ca | 1,2 | 0,5–3,0 | mL/mmHg | Confirmado entre jovens normotensos humanos (`Ca≈1,65 mL/mmHg`) e idosos hipertensos (`Ca≈1,0 mL/mmHg`) — Kelly et al. Circulation. 1992;86:513-521, dados humanos diretos (ver Seção 4.1) |
| Resistência periférica | Rp | 0,95 | 0,4–3,0 | mmHg·s/mL | Confirmado entre jovens normotensos humanos (RVS≈1228 dyn·s·cm⁻⁵≈0,92 mmHg·s/mL) e idosos hipertensos (RVS≈2097 dyn·s·cm⁻⁵≈1,57 mmHg·s/mL) — Kelly et al. 1992, dados humanos diretos; ajuste fino de 1,0→0,95 na calibração empírica da Fase 1 |
| Reservatório venoso simplificado (só Fase 1) | Cv_simplificado | 50 | 20–100 | mL/mmHg | Placeholder de fechamento local de circuito — substituído na Fase 2 pelo compartimento venoso completo |

**Nota de calibração — resolvida na implementação da Fase 1 (era "aberta" na
Fase 0):** os defaults acima (já atualizados na tabela) foram ajustados empiricamente
rodando o solver e medindo o regime estável, não fixados a priori. Valores finais:
`Ees_VE=2,4`, `Rp=0,95`, `k=0,358` (corrigido, ver acima), volumes iniciais do circuito
local `V_VE=120`, `V_ao=90`, `V_ven=150` mL. Resultado no regime estável (defaults):
PAS/PAD/PAM = 114/71/94 mmHg, EDV/ESV = 136/59 mL, SV = 76,5 mL, EF = 56%,
DC = 5,7 L/min — todos dentro das faixas de referência (PAS 100–130, PAD 60–85,
DC 4–7 L/min, EF 55–70%), verificado por teste automatizado
(`src/core/__tests__/steadyStateNormal.test.ts`). A fórmula fechada de acoplamento
V-A (Sunagawa et al. 1983, Seção 4.1) prevê o SV medido com <3,3% de erro nesses
defaults, subindo para <10% sob afterload/contratilidade alterados — validado em
`src/core/__tests__/analyticalValidation.test.ts`.

### 7.2 Demais câmaras e compartimentos (Fase 2 — circuito fechado completo)

| Parâmetro | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|
| Ees_VD | 0,6 | 0,2–1,5 | mmHg/mL | VD normalmente ~1/3 da contratilidade do VE (câmara de baixa pressão) — Deranged Physiology, "RV function" |
| Ees_AE, Ees_AD | 0,4 / 0,3 | 0,1–1,0 | mmHg/mL | Contratilidade atrial, ordem de grandeza bem menor que a ventricular |
| Rv (resistência venosa sistêmica) | 0,075 | 0,02–0,2 | mmHg·s/mL | Pequena fração de Rp — a maior parte da queda pressórica é pré-capilar; ajustado (0,05→0,075) na calibração empírica da Fase 2 (ver nota abaixo) |
| Rp pulmonar | 0,1 | 0,03–0,4 | mmHg·s/mL | ~1/8–1/10 da Rp sistêmica — leito pulmonar de baixa resistência |
| Ca pulmonar | 4,0 | 2,0–8,0 | mL/mmHg | Leito pulmonar de alta complacência |
| AV delay | 0,12 | 0,0–0,16 | s | Ver Seção 1.5; 0 permite simular perda de sincronismo AV |
| Volume sanguíneo circulante do circuito (soma dos 8 compartimentos) | 3600 | — | mL | Ver nota de calibração abaixo — mesma simplificação já assumida na Fase 1 (não é a volemia anatômica completa de ~5000 mL; é o volume "efetivo" que faz este circuito simplificado de 8 compartimentos operar nas faixas fisiológicas normais) |
| V_unstressed sistêmico venoso basal (`svUnstressedBase`) | 2700 | 1500–4000 | mL | A maior parte do volume não estressado está no leito venoso sistêmico (Rothe 1983) |
| V_unstressed venoso pulmonar basal (`pvUnstressedBase`) | 150 | 0–400 | mL | Leito pulmonar tem volume não-estressado bem menor que o sistêmico |

**Nota de calibração — Fase 2 (varredura empírica, `src/core/__tests__` +
scripts de sweep descartados após uso, mesma metodologia da Fase 1):** ao
fechar o circuito (Seção 3.2–3.4), os defaults herdados da Fase 1 (`Rv=0,05`,
`V_sv` inicial = 3200 mL) produziam um regime estável claramente hipervolêmico
— PAS/PAD/PAM ≈ 211/134/174 mmHg, DC ≈ 10,3 L/min, EDV ≈ 238 mL — porque o
circuito fechado retorna volume ao VE de forma mais eficiente do que o
reservatório simplificado da Fase 1 fazia (o retorno venoso agora passa por
átrio direito → VD → pulmão → átrio esquerdo em vez de um único reservatório
de complacência grande absorvendo pressão). Investigado antes de re-tunar:
o gradiente PAM−PVC ≈ DC×Rp já bastava para explicar a maior parte do excesso
de pressão (DC ~2× o esperado), então o problema raiz é volume/retorno venoso
em excesso, não uma resistência mal calibrada isoladamente. Corrigido
reduzindo o volume inicial do compartimento venoso sistêmico (3200→2600 mL,
volume total do circuito 4200→3600 mL) e aumentando `Rv` (0,05→0,075) para
reduzir o retorno venoso na mesma proporção que o excesso de DC observado.
Resultado no regime estável (defaults finais): PAS/PAD/PAM = 128/81/106 mmHg,
DC = 6,12 L/min, EF = 56% (VE) / 62% (VD), SV_VE ≈ SV_VD (81,6 vs 81,7 mL,
<1% de diferença — verificado em `closedLoopFase2.test.ts`), PAP
sistólica/diastólica/média = 21/8/14 mmHg, PVC ≈ 9,3 mmHg, PCP (proxy) ≈ 4,2
mmHg — todos dentro ou próximos das faixas de referência clássicas, exceto
PCP, que fica abaixo do intervalo normal costumeiro (6–12 mmHg); não foi
forçado para dentro da faixa porque fazer isso exigia reduzir
`pvUnstressedBase` o bastante para também empurrar PAS/DC para fora de faixa
(compartimentos acoplados) — registrado como uma limitação conhecida do
ajuste atual, não corrigido às cegas (ver `LIMITATIONS.md`).

### 7.3 Válvulas (ativo desde a Fase 1, lesões expostas na UI na Fase 4), pericárdio/interdependência/torácico (Fase 3), MVO2 (Fase 4)

| Parâmetro | Default | Faixa | Unidade | Fonte |
|---|---|---|---|---|
| R_forward (cada válvula nativa) | 0,003–0,01 | 0,001–5,0 | mmHg·s/mL | Baixo = valva pouco obstrutiva; ↑↑ simula estenose severa |
| R_regurg (cada válvula) | 1000 (≈ competente) | 0,05–1000 | mmHg·s/mL | ↓ = regurgitação mais severa |
| L (inertância aórtica) | 0,0005–0,001 | 0,0001–0,005 | mmHg·s²/mL | Faixa usada em modelos lumped-parameter para reproduzir dP/dt e formato de onda de fluxo realistas — ainda não implementada (ver LIMITATIONS.md) |
| Ees_spt (rigidez septal) | 80 | 10–300 | mmHg/mL | Decisão D7 — calibrado empiricamente na Fase 3, ver Seção 4.2 |
| P0p (pericárdio) | 0,2 | 0,05–1,0 | mmHg | Fator de escala da exponencial pericárdica |
| λp (pericárdio) | 200 | 100–400 | 1/mL | Decisão D8 — recalibrado 10× mais suave que o documentado originalmente (0,02); ver Seção 4.3 |
| V0p (pericárdio) | 450 | 200–700 | mL | Volume cardíaco total acima do qual o pericárdio começa a restringir |
| Efusão pericárdica | 0 | 0–500 | mL | Slider de tamponamento; faixa reduzida por estabilidade numérica, ver Seção 4.3 |
| Pth basal (modo espontâneo) | 0 | −10–+5 | mmHg | Referência atmosférica antes da oscilação respiratória |
| Amplitude de Pth (espontâneo) | 0 | 0–15 | mmHg | 0 = inerte por default; liga a oscilação respiratória via slider |
| PEEP (modo mecânico) | 0 | 0–30 | mmHg | Degrau constante; ver nota de calibração de fragilidade na Seção 4.4 |
| MVO2: coeficiente `a` | 1,53×10⁻⁵ | 1,3×10⁻⁵–2,0×10⁻⁵ | mL O2/(mmHg·mL) | Valor replicado em 2 fontes independentes (Khalafbeigui/Suga/Sagawa 1979 e Suga/Hayashi/Shirahata 1981, mesmos 13 corações caninos), ver Seção 6 |
| MVO2: intercepto `b` | 0,017 | 0,01–0,025 | mL O2/batimento | Média dos dois interceptos replicados (0,015 e 0,019). **Rotulado na UI como "canino, não normalizado por BSA humana"**; sem correlação estabelecida com Ees em nenhuma das duas fontes (ver Seção 6) |

---

## 8. Resumo das decisões de modelagem com trade-off explícito (D1–D16)

- **D1 — fator de conversão para dyn·s·cm⁻⁵ (revisado após feedback):** minha
  correção original estava incompleta — não é "1333, não 80", são **os dois, para
  duas convenções de unidade diferentes**, exatamente como você apontou:
  - Se a resistência já está na unidade canônica interna do simulador
    (`mmHg·s/mL`), o fator é **×1333**.
  - Se a resistência foi calculada do jeito clínico usual —
    `R = ΔP[mmHg] / DC[L/min]` — o resultado dessa conta está em `mmHg·min/L`
    (Unidade Wood), **não** em `mmHg·s/mL`, e o fator correto para chegar em
    `dyn·s·cm⁻⁵` a partir daí é **×80**. É exatamente essa forma
    (`ΔP[mmHg]/DC[L/min] × 80`) que aparece em toda calculadora clínica de RVS/RVP,
    e é dali que vem o ×80 do prompt original — não estava errado, estava aplicado à
    unidade errada no meu comentário anterior.
  - Consistência entre os dois: `1 mmHg·s/mL = 16,667 mmHg·min/L`, e
    `16,667 × 80 = 1333`. As duas constantes descrevem a mesma física.
  - **Na implementação:** o `core` do solver só manipula `mmHg·s/mL` (nunca
    `mmHg·min/L`) — é a unidade canônica de todo o documento. O utilitário de
    apresentação (`units.ts`) exporá duas funções de conversão para
    `dyn·s·cm⁻⁵`: uma a partir de `mmHg·s/mL` (×1333, para converter os
    parâmetros internos do solver) e outra a partir de `mmHg·min/L`/Unidade Wood
    (×80, para quando o usuário digitar uma RVS já calculada do jeito clínico
    direto de DC em L/min — ela primeiro converte para `mmHg·s/mL` dividindo por
    16,667, ou equivalentemente aplica ×80 direto para `dyn·s·cm⁻⁵` e depois
    ÷1333 para `mmHg·s/mL` — ambos os caminhos dão o mesmo resultado). A UI deixa
    explícito qual unidade de entrada está sendo usada em cada campo, para nunca
    haver ambiguidade sobre qual fator se aplica.
- **D2 — ESPVR linear vs. não-linear:** linear default, não-linear atrás de flag
  (Seção 1.2).
- **D3 — acoplamento Tsys–FC:** `Tsys = k·√(RR)` com τ1/τ2 derivados proporcionalmente
  a `Tsys`, não a `T` inteiro (Seção 1.4) — produz encurtamento diastólico
  desproporcional em taquicardia, fisiologicamente mais correto que escalar tudo por
  `T`.
- **D4 — escopo da inertância:** só na via de saída aórtica, não nas demais válvulas
  (Seção 2.2).
- **D5 — protocolo do Web Worker:** `postMessage`/`ArrayBuffer` transferível em vez
  de `SharedArrayBuffer` (ver `ARCHITECTURE.md` Seção 4) — evita dependência de
  headers COOP/COEP no host de deploy.
- **D6 — forma funcional da EDPVR, exponencial vs. sigmoidal (novo, após leitura de
  Pasipoularides 2013):** mantida a exponencial de 3 parâmetros como única forma do
  solver em todas as fases — é a pedida no prompt, é a padrão na literatura
  consolidada (Sagawa/Suga/Klotz), e a calibração contra dados humanos reais (Zile
  2004) confirma que reproduz a faixa normal→HFpEF corretamente sem precisar da
  complexidade adicional do modelo sigmoidal de 5 parâmetros (Seção 1.3).
- **D7 — septo interventricular como mola linear, não TVE completa (Fase 3):**
  ver Seção 4.2 para a derivação e o trade-off completo. Resumo: `Ees_spt`
  constante mantém o balanço de pressão estritamente monotônico (raiz única
  garantida no Newton-Raphson) e captura o deslocamento diastólico agudo que
  interessa (Glantz & Parmley 1978) sem precisar sincronizar a rigidez septal
  com a fase do ciclo — ao custo de não diferenciar interação sistólica de
  diastólica.
- **D8 — `λp` do pericárdio recalibrado 10× mais suave que o documentado
  originalmente (Fase 3):** ver Seção 4.3 para a investigação completa.
  Resumo: `P0p=0,2`/`λp=0,02` (valores originais) desestabilizam o RK4 de
  passo fixo porque a exponencial pericárdica acopla os 4 volumes de câmara
  simultaneamente (diferente de qualquer EDPVR isolada) — `λp=200` mantém a
  derivada dentro do regime integrável, ao custo de um sinal mais gradual.
- **D9 — τ de Weiss com assíntota zero, e duas janelas de cálculo diferentes
  (offline vs. streaming) (Fase 4):** ver Seção 6, "Status de implementação".
  Resumo: assíntota-zero é uma simplificação sobre o método clássico
  (3 parâmetros); a versão streaming usada pelo worker em tempo real não
  pode "olhar para trás" para achar o volume mínimo do ciclo antes de
  decidir onde a janela de regressão começa, então usa o pico de pressão
  sistólica como proxy — inclui um pedaço da ejeção tardia, imprecisão
  aceita pela restrição de ser O(1) por passo.
- **D10 — `guardFlow`: piso físico por fluxo em V=0, correção de causa raiz
  para a família inteira de fragilidades de "compartimento drenado abaixo
  de zero" (Fase 4, `circulation.ts`):** substitui a mitigação por rampa
  descrita na Seção 6 para os 3 presets (choque séptico, diurético/diálise,
  PEEP alto) e explica retroativamente por que a investigação da Fase 3
  (pericárdio + tônus venoso/PEEP) só conseguiu *mitigar*, nunca eliminar,
  a instabilidade análoga documentada lá.
  - **Diagnóstico:** a hipótese inicial foi erro de discretização do RK4
    perto de uma descontinuidade (mudança de parâmetro/bolus instantânea) —
    **testada e refutada**: sub-passos até 50× mais finos reproduziam o
    *mesmo* overshoot exato (até a 3ª casa decimal), provando que a própria
    solução exata da EDO se comporta assim sob um degrau grande o
    bastante, não é artefato numérico. A causa real: um fluxo dirigido só
    por gradiente de pressão não tem, por si só, nenhum piso físico em
    V=0 — só a fraca realimentação de pressão de uma câmara muito
    complacente (o AD, em particular) se opõe a isso, e pode não ser
    rápida o bastante.
  - **Correção:** `guardFlow` multiplica cada um dos 8 fluxos do circuito
    por um fator suave (`V/(V+ε)`, `ε=0,1 mL`) baseado no volume do
    compartimento que aquele fluxo está efetivamente drenando (fonte
    depende do sentido do fluxo) — inerte em qualquer volume fisiológico
    normal (>>0,1 mL), ativo só perto de V=0. Aplicado ao **fluxo**, não à
    derivada de estado já somada — essencial para preservar a conservação
    de volume por construção (o mesmo valor guardado entra com sinais
    opostos nas duas derivadas de estado que aquele fluxo afeta).
  - **Validado (regressão em `closedLoopFase3.test.ts`/`presets.test.ts`):**
    `venousTone=1,0` + efusão pericárdica de 1000 mL simultaneamente, e
    PEEP=15 mmHg a partir de um estado recém-criado — ambos piores que
    qualquer coisa testada estável antes — agora são estáveis. Os 18
    presets aplicam de uma vez, sem rampa.
  - **O que `guardFlow` não corrigia (mecanismo diferente):** a válvula
    mitral/pulmonar com `R_forward→0` extremo continuava instável — ali a
    condutância explode para `+∞` e produz `NaN` direto, não um fluxo
    finito drenando um compartimento além de V=0. Corrigido
    separadamente — ver D11 abaixo.
- **D11 — piso de resistência dentro de `valveFlow`, correção de causa raiz
  para a válvula mitral/tricúspide/pulmonar sem `Zc` em série (Seção 2,
  `valves.ts`):** a via aórtica tem `Zc` somado em série (Seção 3.3), o
  que por construção nunca deixa a resistência efetiva cair abaixo do
  mínimo de `Zc` — é por isso que `R_forward→0` no slider aórtico já era
  estável (`instability.test.ts`). As vias mitral, tricúspide e pulmonar
  não têm um elemento em série análogo (nenhum `Zc` fisiológico
  documentado para elas), então `1/R_forward` divergia para `Infinity`
  sem limite conforme `R→0`; no instante em que `ΔP` cruza zero — o que
  acontece normalmente a cada ciclo, exatamente o caso que a suavização
  sigmoide de `valves.ts` existe para tratar — `0 × Infinity` produzia
  `NaN` direto, sem chance de o detector de instabilidade (Seção 5.3)
  sequer ver um estado divergindo primeiro.
  - **Diferença de `guardFlow` (D10):** `guardFlow` impede um fluxo *finito*
    de drenar um compartimento além de V=0; aqui o problema é o cálculo do
    próprio fluxo deixar de ser finito. Mesma filosofia (piso físico direto
    na grandeza primitiva), mecanismo diferente e complementar.
  - **Correção:** `RESISTANCE_FLOOR_MMHG_S_PER_ML=1e-4` aplicado a
    `R_forward`/`R_regurg` dentro da própria `valveFlow`, antes de
    inverter — 10× menor que o mínimo permitido pelos sliders
    (`params.ts`, `min=0,001`), portanto **inerte para qualquer valor
    alcançável pela UI** (confirmado por igualdade numérica em toda a
    faixa documentada, `valves.test.ts`); só passa a agir para valores
    patológicos inalcançáveis pela UI.
  - **Validado:** `valves.test.ts` (a função isolada — `R=0`/`ΔP=0` deixa
    de produzir `NaN`, inércia na faixa válida) e `instability.test.ts`
    (mitral e pulmonar agora permanecem estáveis por 20 mil passos com
    `R_forward→0` ou `=0`, no mesmo padrão da via aórtica). Suíte completa
    (80 testes) sem regressão.
- **D12 — cruzamento em X do diagrama de Guyton por forma fechada, não por
  clamp dinâmico (Seção 3.5, `guyton.ts`):** a pendência registrada ao fim
  da Fase 2. Duas tentativas anteriores (clampar `V_sv` para as duas
  curvas; clampar `V_AD` diretamente) tinham problemas reais — não só de
  engenharia — descritos em detalhe na Seção 3.5. Causa raiz: ambas
  tentavam medir a curva de retorno *dinamicamente*, com a câmara atrial
  de verdade participando do clamp; o experimento clássico de Guyton
  desvia (bypassa) o coração e os pulmões inteiramente, então a
  complacência do AD nunca deveria ter entrado na conta.
  - **Correção:** modelado o bypass explicitamente — um circuito
    resistivo-capacitivo linear de 2 nós (`V_ao`, `V_sv`, `Rp`) mais uma
    fonte de pressão externa (`PVC`, via `Rv`, reinjetada em `V_ao`) —,
    resolvido em forma fechada (3 equações lineares, 3 incógnitas),
    substituindo a simulação dinâmica por ponto por uma única resolução
    algébrica por ponto varrido. Estritamente decrescente em `PVC` por
    construção, não por ajuste numérico.
  - **Trade-off aceito:** o intercepto de fluxo zero desta curva ("mean
    systemic filling pressure", sistêmico apenas — Ao+Sv) é uma grandeza
    diferente, por construção, de `computeMsfpAlgebraic` (que soma os 4
    compartimentos vasculares — mais próxima de "mean circulatory filling
    pressure"). Não é uma inconsistência: são duas grandezas
    fisiologicamente distintas (Rothe 1993 documenta a distinção na
    literatura), cada uma correta para o que mede.
  - **Validado:** curva de retorno estritamente decrescente (propriedade
    algébrica exata); intercepto de fluxo zero em faixa fisiológica
    plausível; cruzamento em X real (não-nulo) dentro de uma faixa
    fisiológica de PVC; desloca-se na direção certa (↑PVC, ↑fluxo) sob
    venoconstrição — mesma direção clínica de um vasoconstritor
    (`guytonConsistency.test.ts`). Não se exige (nem se espera) que o
    cruzamento reproduza ponto a ponto o DC/PVC exatos da malha fechada
    intacta — é uma projeção simplificada em 2 curvas de um sistema de
    dimensão maior, a mesma ressalva da literatura clássica sobre essa
    construção.
- **D13 — largura de suavização das válvulas (`VALVE_SMOOTH_MMHG`)
  recalibrada de 0,1 para 0,01 mmHg (Seção 2, `valves.ts`):** investigando
  dois bugs relatados pelo usuário (loop "irregular" sob choque séptico;
  reta de Ea aparentemente ausente), instrumentação direta revelou que,
  mesmo no preset **default/normal** (sem nenhuma patologia), o gradiente
  mitral verdadeiro passa por uma janela de ~200-300ms a cada batimento
  (fim do relaxamento isovolumétrico/início do enchimento) em que `|ΔP|`
  fica na casa de 0,1-0,5 mmHg — a MESMA ordem de grandeza da largura de
  suavização original (introduzida na Fase 3 para o caso pericárdio/
  tamponamento). Nessa janela o blend sigmoide fica longe de 0 ou 1 (não
  "quase fechado" como deveria fisiologicamente), produzindo um fluxo
  retrógrado espúrio de vários mL/s — visível como um "bico"/reentrância
  no canto inferior do loop. Sob combinações mais extremas (taquicardia +
  hipotensão) o mesmo mecanismo reabria espuriamente a válvula aórtica
  durante a diástole.
  - **Correção:** `0,01` (10× menor) — reduz o volume espúrio total numa
    janela de ~800ms de ~0,8 mL para ~0,001 mL, testado; inerte para o
    caso que motivou `0,1` (`closedLoopFase3.test.ts` permanece estável,
    junto com toda a suíte). Não usei um valor ainda menor (`0,001`,
    também testado estável) para manter margem da mesma "quina" que
    motivou a suavização originalmente.
  - **Achado relacionado, corrigido separadamente (`presets.ts`):** o
    preset "Choque séptico" tinha `svUnstressedBase=3400` — testado
    isoladamente (sem os outros 3 overrides do preset), esse valor sozinho
    já colapsa o sistema para um equilíbrio numericamente estável mas
    fisiologicamente degenerado (SV≈2 mL, PAM≈1 mmHg — sem NaN/volume
    negativo, então invisível para `presets.test.ts` na época, que só
    checava `report.stable`). Causa raiz diferente da suavização de
    válvula: o volume total de sangue do modelo não tem margem para 700 mL
    a mais de volume não-estressado de uma vez sem esvaziar quase toda a
    pré-carga. Recalibrado para `2900` (mesma direção clínica, +200 mL
    sobre o default) — converge para PAM≈49/SV≈48 mL/DC≈5,6 L/min (padrão
    de "warm shock": hipotenso, taquicárdico, ainda claramente
    perfundindo). `presets.test.ts` ganhou uma segunda suíte
    ("plausibilidade fisiológica") que checa `SV > 15 mL` para todos os 18
    presets, especificamente para pegar essa classe de bug no futuro.
- **D14 — ESV = fim VERDADEIRO da sístole (fechamento da valva de saída),
  não o mínimo global de volume do ciclo (`core/metrics.ts#findTrueEndSystoleIdx`,
  aplicado em `computeBeatMetrics`, `updateCycleMetricsTracker`,
  `tauWeiss` e na reta de Ea em `canvasPvLoop.ts`):** achado direto do
  usuário testando "Insuficiência mitral aguda" — a reta de Ea "sumida" e
  EF/DC implausíveis (93%/18,9 L/min). Causa raiz: `esv = minOf(vVe)`
  (mínimo global) é equivalente ao fim da ejeção **só** para uma valva
  competente — sob refluxo severo (`mitralRRegurg`/`aorticRRegurg`
  baixos), o vazamento continua drenando a câmara bem depois do
  fechamento da valva de saída, e o mínimo global acaba marcando um ponto
  bem mais tardio, de pressão quase nula (ESV≈13 mL em vez dos ≈64 mL
  reais). `valveLesions.test.ts` já documentava essa ressalva desde a
  Fase 4 (`findAorticValveWindow`, só ali) — nunca tinha sido propagada
  para o código de produção que o usuário via de fato.
  - **Correção:** `findTrueEndSystoleIdx` generaliza o mesmo algoritmo do
    teste (a partir do fim da diástole, acha a primeira amostra em que a
    câmara "abre" — `pChamber ≥ pDownstream` — depois a primeira em que
    "fecha" de novo) para as duas câmaras (aórtica para o VE, pulmonar
    para o VD), com fallback pro mínimo global se a valva nunca "abrir"
    (não deveria acontecer em regime normal). Versão streaming
    (`updateCycleMetricsTracker`) implementa a mesma lógica em O(1) por
    amostra (2 booleanos + o valor travado por câmara, rearmados a cada
    novo máximo de volume) — exigiu adicionar `pVd` como parâmetro novo
    (só faltava esse, o resto das pressões já era recebido).
  - **Inerte para valvas competentes:** para o preset default e a maioria
    dos outros, os dois métodos coincidem a menos de ~0,001 mL — só
    `steadyStateNormal.test.ts` sentiu (EF caiu de exatamente 0,55 para
    0,549994, cruzando um limite que já vivia exatamente na borda; ver
    nota no próprio teste). `presets.test.ts`/`valveLesions.test.ts`/
    `analyticalValidation.test.ts` continuam passando sem ajuste.
  - **Validado:** "Insuficiência mitral aguda" recalculado — ESV 13→64 mL,
    EF 93%→68%, DC 18,9→13,8 L/min (ainda elevado, esperado — SV do loop
    inclui o volume regurgitante, ressalva já documentada em
    `LIMITATIONS.md`), Ea passa a ser um número real em vez de quase-zero,
    e a reta de Ea volta a ficar visível no painel.
- **D15 — Rótulo de fase cai de "isovolumétrica/o" quando a janela não é
  mais isovolumétrica de fato (`render/canvasPvLoop.ts#computeVePhaseLandmarks`):**
  achado direto do usuário testando "Insuficiência mitral aguda" com
  screenshot — o loop perdia tanto a contração QUANTO o relaxamento
  isovolumétricos, mas os dois trechos continuavam rotulados como tal.
  Investigação: checar só os dois ENDPOINTS do volume da janela (diferença
  `|vs[toIdx]-vs[fromIdx]|`) é enganoso — sob IM severa o volume cai de
  ~64 para ~13 mL e volta a subir até ~65 mL dentro da mesma janela
  nominal de "relaxamento isovolumétrico"; os extremos ficam parecidos
  (diferença ≈1 mL) mas o percurso no meio é de ~52 mL. Corrigido medindo
  a EXCURSÃO (`max-min` de todas as amostras na janela, não só as pontas)
  — `windowExcursion()` — e trocando o rótulo para "Contração (refluxo
  mitral)"/"Relaxamento (refluxo mitral)" quando a excursão passa de
  2 mL (bem acima do resíduo numérico de uma valva competente, ~1 mL de
  referência usado em `valveLesions.test.ts`/`metrics.ts`).
  - **Achado intermediário corrigido antes de publicar:** a primeira
    versão rotulava o lado do relaxamento como "(refluxo aórtico)" (nome
    da fase → nome da valva "óbvio"). Verificação visual (Playwright,
    screenshot do preset "Insuficiência mitral aguda" — MR pura, valva
    aórtica competente) mostrou esse rótulo dispando ali mesmo assim, o
    que é logicamente impossível se a causa fosse aórtica. Investigação:
    o MESMO vazamento retrógrado mitral (VE→AE) não é "gated" pelo
    fechamento da valva aórtica — continua ativo enquanto `pVe` exceder
    `pAe`, o que abrange tanto a janela de IVC (`pVe` subindo até `pAo`)
    quanto o início da janela nominal de "IVR" (`pVe` ainda alta logo após
    o fechamento aórtico, antes de cair abaixo de `pAe`). Testado
    isoladamente: insuficiência aórtica PURA (`aorticRRegurg` de 0,15 até
    quase refluxo livre, 0,01) nunca relabela nenhuma das duas janelas;
    insuficiência mitral PURA relabela sempre as DUAS. Ou seja, neste
    modelo a perda de caráter isovolumétrico em qualquer uma das janelas
    só é causada, na prática, pela valva mitral — corrigido trocando o
    rótulo do lado do relaxamento para "(refluxo mitral)" também.
  - **Assimetria estrutural conhecida do lado aórtico, documentada e não
    corrigida:** por que insuficiência aórtica isolada nunca relabela,
    mesmo severa — o lado da contração (`aoOpenIdx`, cruzamento de pressão
    `pVe>=pAo`) não tem como ser afetado por refluxo aórtico (o gradiente
    de pressão aponta na direção errada durante essa janela). O lado do
    relaxamento tecnicamente poderia ser afetado (refluxo aórtico
    VE←aorta ativo enquanto `pAo>pVe` logo após o fechamento), mas
    `mitralOpenIdx` (fim da janela nominal de "IVR") é detectado por um
    limiar de VOLUME (`vs[i]>esv+1`), porque o ring buffer não publica a
    pressão atrial esquerda (só `pAo`/`pVd`, ver comentário no topo da
    função) para fazer o mesmo cruzamento de pressão do outro lado. Sob
    insuficiência aórtica o volume sobe de forma suave e contínua a partir
    do fechamento aórtico (verificado por inspeção direta da trajetória
    amostra-a-amostra — sem platô), então a janela sempre se fecha assim
    que acumula ~1 mL de subida — por construção, a excursão medida nunca
    passa muito de ~1 mL, não importa quão severo seja o refluxo aórtico.
    Corrigir isso propriamente exigiria publicar a pressão atrial esquerda
    no protocolo do worker/ring buffer para detectar a abertura mitral por
    cruzamento de pressão, fora do escopo desta correção (ver
    `LIMITATIONS.md`). Regressão em `render/__tests__/canvasPvLoop.test.ts`
    (cobre MR pura relabelando as duas janelas e AR pura não relabelando
    nenhuma).
- **D16 — Recalibração do preset "Choque cardiogênico"
  (`core/presets.ts`):** achado direto do usuário — o preset produzia
  PAS/PAD/PAM=182/72/123 mmHg (faixa HIPERTENSIVA) e DC=7,1 L/min
  (supranormal), fisiologicamente incoerente com "choque" (débito baixo).
  Investigação por isolamento de parâmetro (mesma metodologia de D13):
  `venousTone=0,6` isolado já produzia PAS/PAD/PAM=252/165/211 e SV=156 mL
  — o tônus venoso desloca volume não-estressado→estressado sem mudar o
  volume total (`circulation.ts#unstressedEffective`), e em 0,6 (60% de
  `svUnstressedBase`=2700 default) injeta ~1600 mL de pré-carga extra; via
  Frank-Starling isso mais que compensa a queda de `Ees_VE`, produzindo
  débito supranormal em vez de baixo. `Rp` isolado também elevava
  PAD/PAM mais do que reduzia o DC nesse regime. Sweep sistemático
  (`venousTone` 0→0,6, depois `Ees_VE` 1,0→0,3 com `Rp`/`venousTone` bem
  mais modestos) mostrou que reduzir a contratilidade de forma mais
  severa — mantendo a compensação neuro-hormonal discreta em vez de
  dominante — reproduz o quadro clínico esperado.
  - **Correção:** `Ees_VE` 1,0→0,4, `Rp` 1,4→1,15, `venousTone` 0,6→0,15
    (heartRate mantido em 105). Converge para PAS/PAD/PAM=81/64/72 mmHg
    (hipotenso), EDV=265/ESV=232/SV=33 mL (VE dilatado e congesto), EF=12%
    (falência sistólica severa), DC=3,46 L/min (baixo débito) — verificado
    estável em assentamento de 200 batimentos (vs. 30 padrão) para
    descartar colapso lento não visível a curto prazo. Continua passando
    `presets.test.ts` (estabilidade + plausibilidade fisiológica, SV>15).

---

## 9. Referências (consolidado)

**Lidas integralmente nos PDFs fornecidos (marcadas ✅ — usadas para corrigir/reforçar
o texto acima, não só citadas de memória):**

1. ✅ Sagawa K. "The ventricular pressure-volume diagram revisited." Circ Res.
   1978;43(5):677-687. Fonte primária da Eq. `Pes=Ees(V−Vd)`, da ressalva sobre
   `Vd` variar nos primeiros ~80ms de sístole, e da escala canino→humano de `Ees`
   usada para confirmar nosso default de `Ees_VE`.
2. ✅ Suga H. "External mechanical work from relaxing ventricle." Am J Physiol.
   1979;236(3):H494-H497. Fonte da definição de PVA (SW + energia potencial) e da
   ressalva de que só ~68±5% (máx. ~70%) dessa energia potencial é de fato
   conversível em trabalho externo mesmo em condições experimentais ótimas.
3. ✅ Suga H, Hayashi T, Shirahata M. "Ventricular systolic pressure-volume area as
   predictor of cardiac oxygen consumption." Am J Physiol. 1981;240(1):H39-H44.
   Fonte primária das constantes `a`/`b` de MVO2 usadas em `params.ts` (Seção 7.3) e
   da decisão de tratar a forma de 2 parâmetros como primária (Seção 6).
4. ✅ Sunagawa K, Maughan WL, Burkhoff D, Sagawa K. "Left ventricular interaction
   with arterial load studied in isolated canine ventricle." Am J Physiol.
   1983;245(5):H773-H780. Fonte da derivação analítica de `Ea` a partir do
   Windkessel de 3 elementos, da fórmula fechada `SV=(V_ED−V0)/(1+Ea/Ees)` (agora
   nosso caso de validação analítica da Fase 1), e dos valores caninos de
   `Zc/Rp/Ca` usados para conferir a razão `Zc/Rp` do nosso default.
5. ✅ Walley KR. "Left ventricular function: time-varying elastance and left
   ventricular aortic coupling." Crit Care. 2016;20:270. Revisão que sintetiza (sem
   dado numérico novo usado aqui) o racional de casamento `Ea≈Ees` para eficiência
   energética máxima — conferida contra o texto original, conceito parafraseado.
6. ✅ Zile MR, Baicu CF, Gaasch WH. "Diastolic Heart Failure — Abnormalities in
   Active Relaxation and Passive Stiffness of the Left Ventricle." N Engl J Med.
   2004;350(19):1953-1959. Fonte da calibração humana direta de `λ_VE` (normal vs.
   HFpEF) e de `τ` (Weiss) usadas em `params.ts` (Seções 1.3 e 7.1), e da ressalva
   sobre pressão diastólica medida vs. corrigida por relaxamento incompleto.
7. ✅ Kelly RP, Ting CT, Yang TM, Liu CP, Maughan WL, Chang MS, Kass DA. "Effective
   Arterial Elastance as Index of Arterial Vascular Load in Humans." Circulation.
   1992;86(2):513-521. Fonte da validação humana (não só canina) de
   `Ea(PV)=Pes/SV≈Ea(Z)`, e dos valores humanos de `Rp`/`Ca` usados para confirmar os
   defaults de Windkessel (Seções 4.1 e 7.1).
8. ✅ Khalafbeigui F, Suga H, Sagawa K. "Left ventricular systolic pressure-volume
   area correlates with oxygen consumption." Am J Physiol. 1979;237(5):H566-H569.
   Artigo original (pré-1981) que estabelece a relação Vo2-PVA; fonte da
   confirmação cruzada independente das constantes `a`/`b` de MVO2 e da ausência de
   correlação `b`-vs-`Ees` (Seção 6).
9. Pasipoularides A. "Right and left ventricular diastolic pressure–volume
   relations: a comprehensive review." J Cardiovasc Transl Res. 2013;6(2):239-252.
   Lido nas primeiras ~5 páginas (revisão de 23 páginas, não integral ainda) — fonte
   da decisão D6 (modelo sigmoidal de EDPVR como alternativa documentada, não
   adotada) e da distinção relaxamento-ativo/enchimento-passivo usada para explicar
   por que nosso `e(t)` já captura parcialmente esse efeito por construção.
10. ✅ Pak PH, Maughan WL, Baughman KL, Kass DA. "Marked Discordance Between Dynamic
    and Passive Diastolic Pressure-Volume Relations in Idiopathic Hypertrophic
    Cardiomyopathy." Circulation. 1996;94(1):52-60. Fonte de calibração humana de
    `Ees_VE` e `λ_VE` por 4 fenótipos (normal/HCM/LVH-HTN/DCM, Seções 1.2/1.3) e do
    achado sobre discordância batimento-único vs. EDPVR passiva verdadeira
    (relevante para `LIMITATIONS.md` e para um futuro preset de HCM).
11. ✅ Glantz SA, Parmley WW. "Factors which affect the diastolic pressure-volume
    curve." Circ Res. 1978;42(2):171-180. Fonte da confirmação de que interação
    ventricular/pericárdio é o mecanismo dominante de deslocamentos agudos da curva
    diastólica (Seção 4.2/4.3, prioridade da Fase 3), da calibração quantitativa
    pericárdica (Spotnitz & Kaiser, ~50% da rigidez diastólica aparente), e do
    esclarecimento de que `λ` é rigidez de câmara, não propriedade pura do músculo
    (Seção 1.3).
12. ✅ Chantler PD, Lakatta EG, Najjar SS. "Arterial-ventricular coupling:
    mechanistic insights into cardiovascular performance at rest and during
    exercise." J Appl Physiol. 2008;105:1342-1351. Fonte da faixa normal humana
    consolidada de `Ea/Ees` e dos dados de referência por idade/sexo/hipertensão/IC
    (Seção 4.1), úteis para presets futuros e um eventual modo de exercício.
13. ✅ Jozwiak M, Millasseau S, Richard C, Monnet X, Mercado P, Dépret F,
    Alphonsine JE, Teboul JL, Chemla D. "Validation and Critical Evaluation of the
    Effective Arterial Elastance in Critically Ill Patients." Crit Care Med.
    2019;47:e317-e324. Fonte da ressalva conceitual de que `Ea` não deve ser
    rotulado como "pós-carga" na UI (Seção 4.1/6), validada em pacientes de UTI
    reais.
14. ✅ Bastos MB, Burkhoff D, Maly J, Daemen J, den Uil CA, Ameloot K, Lenzen M,
    Mahfoud F, Zijlstra F, Schreuder JJ, Van Mieghem NM. "Invasive left ventricle
    pressure–volume analysis: overview and practical clinical implications." Eur
    Heart J. 2020;41(12):1286-1297. Lido nas primeiras 6 páginas (revisão de 12).
    Fonte da faixa ampliada de `τ` normal (Seção 1.3), da nota sobre sucção
    diastólica precoce não capturada pelo modelo (`LIMITATIONS.md`), e da
    decomposição de 3 termos de MVO2 usada em revisões modernas (Seção 6).
15. Kass DA, Yamazaki T, Burkhoff D, Maughan WL, Sagawa K. "Determination of left
    ventricular end-systolic pressure-volume relationships by the conductance
    (volume) catheter technique." Circulation. 1986;73(3):586-595. Lido nas
    primeiras 3 páginas — metodologia clássica de medida de ESPVR por cateter de
    condutância; confirma alta linearidade/reprodutibilidade da ESPVR (r²=0,98) e
    valores caninos de `Ees`/`V0` consistentes com os já citados (Sagawa 1978,
    Sunagawa 1983) — sem mudança de conteúdo do modelo, citado por completude.
16. ✅ Kuhtz-Buschbeck JP, Drake-Holland A, Noble MIM, Lohff B, Schaefer J.
    "Rediscovery of Otto Frank's contribution to science." J Mol Cell Cardiol.
    2018;119:96-103. Artigo histórico/biográfico (traduções comentadas de Otto
    Frank, 1895–1914) — sem números novos para o modelo; fonte da nota histórica
    sobre a base empírica (Suga & Yamakoshi 1977) de tratar a ESPVR como uma única
    reta válida para contrações isovolumétricas e ejetantes (Seção 1.2).

**Demais referências (citadas por conhecimento de formalismo consolidado; ainda não
verificadas contra o PDF primário — sinalizadas para revisão à medida que mais artigos
forem enviados, ou antes do trecho de código correspondente ser escrito):**

17. Suga H, Sagawa K, Shoukas AA. Circ Res. 1973;32:314-322 (formalismo TVE original).
18. Sagawa K, Maughan L, Suga H, Sunagawa K. *Cardiac Contraction and the
    Pressure-Volume Relationship*. Oxford University Press, 1988.
19. Klotz S, Dickstein ML, Burkhoff D. Nat Protoc. 2007;2(9):2152-2158 (single-beat
    EDPVR) — coeficientes de regressão ainda a confirmar contra a fonte antes de
    codificar essa parte.
20. Klotz S et al. Am J Physiol Heart Circ Physiol. 2006;291:H403-H412.
21. Stergiopulos N, Meister JJ, Westerhof N — formalização double-Hill de e(t).
22. Westerhof N, Lambert JW, Noordergraaf A. J Appl Physiol. 1971 (Windkessel).
23. Westerhof N, Lankhaar JW, Westerhof BE. Med Biol Eng Comput. 2009 (revisão
    Windkessel).
24. Guyton AC. Physiol Rev. 1955 (curvas de retorno venoso/função cardíaca).
25. Rothe CF. Physiol Rev. 1983 (capacitância venosa, volume não estressado).
26. Sunagawa K, Maughan WL, Sagawa K. Circ Res. 1985 (resistência arterial ótima —
    artigo irmão do item 4 acima, ainda não lido na íntegra).
27. Burkhoff D, Sagawa K. Am J Physiol. 1986 (eficiência ventricular).
28. Santamore WP, Burkhoff D. Am J Physiol. 1991 (interdependência ventricular).
29. Beyar R, Dong SJ, Smith ER, et al. Am J Physiol. 1993 (modelo de septo).
30. Kass DA, Beyar R et al. Circulation. 1987 (Ees single-beat clínico).
31. Deranged Physiology (Alex Yartsev) — capítulos de Cardiovascular System citados
    ao longo do documento (PV loops, Ees, EDPVR, retorno venoso, interdependência
    ventricular, efeitos da ventilação mecânica). Consultado para calibrar faixas de
    valores e sequência pedagógica; conceitos parafraseados, não copiados.
32. EMCrit/PulmCrit — episódios com Daniel Burkhoff sobre loops P-V e suporte
    circulatório mecânico; conteúdo de choque/fluidos/VD. Consultado para calibrar
    a ênfase clínica dos presets (Fase 4) e a lista de "o que intensivista quer ver".
    Conceitos parafraseados.
33. Rothe CF. "Mean circulatory filling pressure: its meaning and measurement."
    J Appl Physiol. 1993;74(2):499-509 — distinto do item 25 (Rothe 1983, sobre
    capacitância venosa); usado na Seção 3.5/decisão D12 para a distinção entre
    "mean systemic filling pressure" (sistêmico, o intercepto da curva de
    retorno derivada aqui) e "mean circulatory filling pressure" (todos os
    compartimentos vasculares, o que `computeMsfpAlgebraic` calcula) — conceito
    citado de memória, não verificado contra o PDF primário.

**Nota de processo:** o item 9 (Pasipoularides 2013) e o item 14 (Bastos/Burkhoff
2020) só foram lidos parcialmente — reconfirmar se mais detalhe for necessário além
do já incorporado. Os itens 19, 21 e 31–32 serão **reconfirmados via busca web ou
PDF primário** no início da implementação de cada parte correspondente (curva de
Klotz na Fase 2, presets clínicos na Fase 4), em vez de agora. Os demais itens não
marcados ✅ (17, 18, 20, 22–30) são formalismo matemático padrão amplamente
reproduzido em múltiplas fontes secundárias que já verifiquei com confiança
suficiente para virar código, e ficarão sujeitos a nova conferência se algum dos
próximos PDFs anexados os cobrir diretamente.
