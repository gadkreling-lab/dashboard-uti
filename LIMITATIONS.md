# LIMITATIONS.md — O que este modelo não captura

Este documento lista, com honestidade, o que o simulador **não** reproduz —
seja por escopo ainda não implementado (fases futuras) ou por simplificação
deliberada do formalismo de parâmetros concentrados. Ver `MODEL.md` para as
premissas fisiológicas completas e `PROMPT.md` Seção 9 para o requisito
original deste arquivo.

> **Disclaimer.** Ferramenta educacional. Não validada para decisão clínica
> em pacientes individuais.

## Escopo ainda não implementado (não são "erros" das fases entregues)

- **Inertância aórtica (`L`)** — MODEL.md 2.2 documenta a formulação, mas
  não está implementada em nenhuma fase (a via de saída aórtica continua
  puramente diodo-resistiva). Lesões valvares (estenose, insuficiência) já
  **estão** implementadas e expostas na UI desde a Fase 4 (sliders
  logarítmicos de `R_forward`/`R_regurg` por valva, `ControlsPanel.tsx`) —
  o que falta é só a inertância, não a lesão em si.
- **Curva de Klotz / estimativa single-beat de EDPVR** — não implementada;
  os coeficientes de regressão exatos ainda não foram confirmados contra a
  fonte primária (MODEL.md Seção 1.3). A EDPVR paramétrica (`P0`, `λ`,
  `V0d`) é a única representação usada pelo solver em todas as fases.
- **"Modos" steady-state/transitório como toggle dedicado de UI**
  (PROMPT.md 6) — não construído como um seletor de modo separado. Decisão
  de escopo, não pendência esquecida: a arquitetura já real-time (worker
  rodando continuamente, cada mudança de parâmetro visível já no próximo
  batimento) satisfaz substantivamente o requisito de "modo transitório"
  por construção — não há um estado "congelado" separado a mostrar. Ver
  `ARCHITECTURE.md` "Fase 5".
- **Diagrama de Guyton — cruzamento em X das curvas.** **Corrigido na
  raiz** (ver MODEL.md 3.5/decisão D12). Duas tentativas anteriores
  esbarraram em problemas reais, não só de engenharia: clampar o
  compartimento venoso sistêmico (a montante) para as duas curvas faz as
  duas subirem juntas, nunca se cruzando; clampar o átrio direito
  diretamente (a jusante) exige, na faixa de PVC normal (~0–3 mmHg),
  volumes atriais de ~340 mL — muito além da faixa fisiológica (~50–90 mL)
  para a qual a EDPVR do AD foi calibrada — inflando o débito cardíaco
  artificialmente. Causa raiz: as duas tentativas mediam a curva de
  retorno *dinamicamente*, com a câmara atrial de verdade participando do
  clamp — mas o experimento clássico de Guyton desvia (bypassa) o coração
  e os pulmões inteiramente (circuito extracorpóreo), então a complacência
  do AD nunca deveria ter entrado na conta. Modelado assim,
  `sweepVenousReturnCurve` deixou de ser uma simulação dinâmica e passou a
  resolver, em forma fechada, um circuito linear de 2 nós (`V_ao`, `V_sv`)
  — sem nenhum clamp de volume implausível, estritamente decrescente por
  construção. `sweepCardiacFunctionCurve` continua fiel à malha fechada
  (clampar `V_sv` no valor real de convergência reproduz o DC real e a PVC
  real com <1% de erro cada). O cruzamento em X (`findGuytonCrossing`)
  agora produz um ponto real dentro da faixa fisiológica de PVC, que se
  desloca na direção certa (↑PVC, ↑fluxo) sob venoconstrição — testado em
  `guytonConsistency.test.ts`. **Nota de escopo mantida (não é uma
  fragilidade):** o cruzamento não reproduz ponto a ponto o DC/PVC exatos
  da malha fechada intacta — é uma projeção simplificada em 2 curvas de um
  sistema de dimensão maior, a mesma ressalva que a literatura clássica já
  faz sobre essa construção (Rothe 1993 distingue a "mean systemic filling
  pressure" desta curva — sistêmico apenas — da "mean circulatory filling
  pressure" de `computeMsfpAlgebraic` — todos os 4 compartimentos
  vasculares; não são a mesma grandeza). **O que continua não
  implementado:** o painel visual de UI do diagrama completo — a
  infraestrutura de dados já existe e está testada, fica para quando
  houver demanda de uso real por ele. A MSFP em si (algébrica e por parada
  virtual) não foi afetada por nada disso — segue implementada e testada
  desde a Fase 2.
- **Perda de sincronismo AV / fibrilação atrial como modo dedicado** —
  `MODEL.md` 1.5 descreve uma alternativa mais realista (`Ees_atrial` cai
  para um residual, sem pico sincronizado) para além de simplesmente zerar
  o `avDelay`; essa alternativa não foi implementada — fica para quando o
  simulador tratar arritmias explicitamente.
- **TVE septal completa em vez da mola linear (`Ees_spt` constante).**
  Decisão D7 (`MODEL.md` 4.2/8) — trade-off explícito: a mola linear não
  diferencia interação sistólica de diastólica, o que uma elastância septal
  variável no tempo (mais fiel aos modelos Beyar/Santamore originais)
  capturaria melhor. Não implementado porque o deslocamento diastólico
  agudo que a Fase 3 precisa reproduzir (Glantz & Parmley 1978) já emerge
  da mola linear — fica como refinamento futuro se a validação qualitativa
  não for suficiente.
- **Rótulos "Contração/Relaxamento isovolumétrico" no painel do loop só
  caem sob insuficiência MITRAL — nunca sob insuficiência aórtica isolada,
  mesmo severa (D15, `MODEL.md` 8).** Fisiologicamente, o vazamento
  retrógrado mitral (VE→AE) não é "gated" pelo fechamento da valva
  aórtica — continua ativo enquanto `pVe` exceder `pAe`, o que abrange
  tanto a IVC quanto o início da janela nominal de "IVR"; por isso os
  DOIS rótulos caem sob insuficiência mitral (e o do lado do relaxamento
  corretamente diz "(refluxo mitral)", não "aórtico", apesar do nome da
  fase). Já a insuficiência aórtica, mesmo em graus extremos (testado até
  quase refluxo livre, `aorticRRegurg=0,01`), nunca derruba nenhum dos
  dois rótulos — limitação estrutural: o ring buffer publicado pelo
  worker (`protocol.ts`) não inclui a pressão atrial esquerda, então
  `canvasPvLoop.ts` não consegue detectar a abertura mitral (fim da
  janela nominal de "IVR") por cruzamento de pressão como faz para a
  abertura aórtica (`pVe>=pAo`) — usa em vez disso um limiar de VOLUME
  (`+1 mL` desde o fechamento aórtico). Sob refluxo aórtico o volume sobe
  de forma suave e contínua a partir desse ponto (sem platô detectável),
  então essa janela sempre se fecha assim que acumula ~1 mL, o que por
  construção nunca cruza o limiar de relabeling (2 mL). Corrigir isso
  exigiria publicar a pressão atrial esquerda no protocolo do worker/ring
  buffer — não feito nesta rodada por ser uma mudança de protocolo (não só
  de renderização) para uma questão de rótulo textual, não de física do
  modelo.

## Simplificações deliberadas do formalismo (relevantes em qualquer fase)

- **SV/DC do painel de métricas, sob lesão regurgitante (MR/AR), é o SV
  *total* do loop (EDV−ESV), não o SV *anterógrado efetivo*.** Corrigida
  a causa raiz do ESV em si (ver MODEL.md decisão D14 — `esv` agora usa o
  fim verdadeiro da sístole, fechamento da valva de saída, não mais o
  mínimo global de volume do ciclo, que sob refluxo severo marcava um
  ponto bem mais tardio e produzia EF/DC visivelmente implausíveis:
  93%/18,9 L/min sob "Insuficiência mitral aguda" antes da correção,
  68%/13,8 L/min depois). O que **continua** sendo uma simplificação
  consciente, não um bug: `EDV−ESV` é o volume total que o VE ejeta a
  cada batimento, parte pela valva aórtica (efetivo, perfunde o corpo) e
  parte de volta pela valva regurgitante (não perfunde nada) — o modelo
  não separa as duas frações, então DC continua **superestimando** a
  perfusão sistêmica real sob MR/AR severas. Uma métrica `co_forward`
  separada (medindo só o fluxo através da valva de saída competente)
  ficaria para trabalho futuro — mesmo padrão já registrado para o `co`
  não incluir o fluxo de Impella/ECMO (Fase 6, abaixo).
- **Suporte circulatório mecânico (Fase 6) usa curvas P-Q lineares
  didáticas, não a curva de nenhum fabricante específico.** `Q = max(0,
  Q0 − k·ΔP)` (MODEL.md 4.5) captura a assinatura qualitativa certa
  (fluxo caindo com o gradiente contra a bomba) mas não reproduz a forma
  exata da curva de um Impella/ECMO real — `Q0`/`k` são calibrados para a
  ordem de grandeza clínica certa (débito máximo, faixa de sensibilidade
  ao afterload), não para bater ponto a ponto com uma folha de
  especificação de fabricante.
- **Nenhuma interação hemodinâmica entre dispositivos além da soma direta
  de seus fluxos.** Ligar Impella + IABP simultaneamente, por exemplo,
  soma os dois efeitos independentemente — o modelo não captura nenhuma
  interação adicional entre eles (ex.: como a contrapulsação do IABP
  poderia mudar sutilmente o gradiente que o Impella "vê").
- **A métrica `co` (débito cardíaco) do painel de métricas continua
  medindo só o débito *nativo*, via valva aórtica — não inclui o fluxo de
  Impella/ECMO quando ligados.** Com um desses dispositivos ativo, a
  perfusão sistêmica total é maior do que `co` sugere. Registrado como
  simplificação consciente (MODEL.md 4.5): uma métrica `co_total`
  separada ficaria para trabalho futuro.
- **Nenhum reflexo barorreceptor/compensatório é modelado — `heartRate`,
  `venousTone` etc. são entradas manuais do slider, não variáveis
  controladas por realimentação.** Achado ao investigar um bug relatado
  pelo usuário (PEEP alto "com a curva ficando negativa"): arrastar o
  slider de PEEP (`peepLevel`, faixa 0-30 mmHg) bem acima do que qualquer
  preset usa (o preset "Efeito de PEEP alto" usa 10) produz uma queda
  **suave e monotônica** de pré-carga/DC conforme a pressão intratorácica
  positiva dificulta progressivamente o retorno venoso — fisiologicamente
  na direção certa, sem nenhum "salto"/instabilidade numérica até
  PEEP≈25 (onde o detector de instabilidade, MODEL.md 5.3, corretamente
  sinaliza divergência). O que o usuário viu: entre PEEP≈21 e ≈24, o
  sistema já colapsou para um ventrículo quase vazio (EDV≈10-20 mL) e,
  nesse regime degenerado, a pressão diastólica **transmural** (não a
  medida — essa continua positiva, ≈PEEP) cruza para valores levemente
  negativos (`-0,1` a `-0,0` mmHg) — sem nenhum paciente real com PEEP
  fazendo reflexo compensatório algum, essa combinação (PEEP muito alto +
  nenhuma taquicardia/venoconstrição reflexa para compensar, diferente dos
  presets de choque que explicitamente adicionam essas duas) é o
  esperado, não um artefato numérico. **Não corrigido** — é uma decisão de
  produto em aberto: (a) estreitar a faixa do slider de PEEP para algo
  clinicamente mais contido, (b) deixar como está (ferramenta didática
  para explorar o extremo, com a ressalva de que não há reflexo
  compensatório automático no modelo), ou (c) adicionar algum
  acoplamento reflexo simples. Registrado aqui para decisão explícita, não
  decidido unilateralmente.
- **`λ` (rigidez EDPVR) é uma rigidez de câmara, não uma propriedade pura
  do músculo.** Glantz & Parmley (1978) mostram, com um modelo mecânico
  derivado de primeiros princípios, que a curva P-V diastólica muda com
  geometria (hipertrofia, dilatação) mesmo sem nenhuma mudança na
  elasticidade intrínseca da parede. O simulador não separa essas duas
  contribuições — como a maior parte da literatura clínica que mede EDPVR
  num paciente também não separa.
- **Sucção diastólica precoce não é capturada.** Em enchimento sob
  recolhimento elástico (VE pequeno/hipovolêmico, estenose mitral), a
  pressão pode fisiologicamente cair abaixo de zero logo após a abertura
  da valva mitral. Nossa `Ped(V)` exponencial simples não produz pressão
  negativa nessa faixa por construção (Bastos/Burkhoff 2020, Fig. 3C).
- **A ESPVR trata contrações isovolumétricas e ejetantes como uma única
  reta.** É uma simplificação bem sustentada para o **ventrículo canino e
  humano** (Suga & Yamakoshi 1977) — mas não é universal: no coração de rã
  original de Otto Frank, essas duas curvas divergiam consideravelmente
  (Kuhtz-Buschbeck et al. 2018). Não é uma limitação prática para este
  projeto (o alvo é sempre fisiologia humana/mamífera), mas vale registrar
  que a simplificação tem uma base empírica específica, não é axiomática.
- **Nenhum "índice de rigidez" clínico é oferecido como estimativa de
  paciente real.** Glantz & Parmley (1978) mostram que qualquer parâmetro
  de rigidez ajustado a partir de um segmento curto de curva diastólica
  real varia significativamente conforme qual trecho é usado no ajuste —
  não é um número estável por coração. Isso não afeta o solver (`Ped(V)` é
  a curva-verdade que definimos, não um ajuste de dados ruidosos), mas
  significa que uma futura funcionalidade de "estime a EDPVR do seu
  paciente a partir deste ponto" precisaria comunicar essa incerteza
  explicitamente, não apresentar um número único como se fosse preciso.
- **Constantes de MVO2 são caninas, não humanas.** `a` e `b` (Seção 6 do
  MODEL.md) vêm de preparações caninas isoladas (Khalafbeigui/Suga/Sagawa
  1979; Suga/Hayashi/Shirahata 1981) e são rotuladas na UI como
  "calibração didática, não quantitativa" — o valor absoluto de MVO2 em mL
  O2/min não deve ser lido como medida de um paciente real.
- **PE (energia potencial do PVA) não é 100% conversível em trabalho, nem
  em condições ideais.** Suga 1979 (Am J Physiol 236:H494-H497) mostra que
  no máximo ~70% (68±5%) da energia potencial geométrica do triângulo
  ESPVR-EDPVR vira trabalho externo — o resto fica preso em
  elasticidade em série/viscoelasticidade da parede. `PVA = SW + PE`
  continua correta como definição geométrica de área (é isso que o
  simulador calcula), mas "PE" não deve ser lido como "energia contrátil
  100% disponível/desperdiçada" — é uma ressalva física sobre a
  interpretação, não um erro de cálculo.
- **τ (Weiss) usa assíntota de pressão zero, uma simplificação sobre o
  método clássico** (que ajusta um terceiro parâmetro `P∞` não-nulo por
  regressão não-linear) — MODEL.md 6/D9. Além disso, a versão em tempo real
  (usada pelo painel de métricas ao vivo) e a versão offline (usada nos
  testes de validação) usam **janelas de regressão diferentes**: a offline
  isola o relaxamento isovolumétrico estrito (do volume mínimo até a
  abertura da mitral); a streaming, por não poder "olhar para trás" para
  achar o volume mínimo antes de decidir onde a janela começa, ancora no
  pico de pressão sistólica — incluindo um pedaço da ejeção tardia. Os dois
  valores de τ mostrados (se algum dia exibidos lado a lado) podem
  divergir por essa razão de engenharia, não por erro numérico.
- **Volume circulante do circuito de 8 compartimentos (Fase 2) não é a
  volemia anatômica completa.** Total = 3600 mL (soma dos 8 compartimentos
  no estado inicial, conservado por construção — ver `MODEL.md` 7.2, nota
  de calibração), calibrado empiricamente para que PAS/PAD/PAM/DC/EF de
  ambos os lados caiam nas faixas normais — não representa os ~5000 mL de
  volume sanguíneo real de um adulto. Mesma simplificação já assumida (e já
  documentada aqui) desde o reservatório simplificado da Fase 1; só o
  número mudou de forma, não o princípio.
- **PCP (proxy) fica abaixo da faixa clínica normal nos defaults da Fase 2.**
  Pressão venosa pulmonar média em regime estável ≈ 4,2 mmHg, abaixo do
  intervalo de PCWP normal costumeiro (6–12 mmHg) — ver nota de calibração
  em `MODEL.md` 7.2. Não foi forçado para dentro da faixa porque os
  compartimentos são acoplados: reduzir `pvUnstressedBase` o bastante para
  subir a PCP também empurra PAS/PAD/DC para fora das respectivas faixas de
  referência simultaneamente. Registrado como fragilidade de calibração em
  aberto, não corrigido às cegas — um recalibração mais fina (possivelmente
  também ajustando `Cpv`/`RpPulm` juntos, não isoladamente) fica para uma
  fase futura ou para quando houver mais pressão de uso real sobre esse
  número específico.

## Fragilidade numérica conhecida

**Corrigida na raiz.** O caminho da **válvula aórtica** tem `Zc` em série,
que atua como um piso natural de resistência mesmo quando `R_forward→0` —
testado explicitamente (`instability.test.ts`) e confirmado estável. As
**válvulas mitral, tricúspide e pulmonar** não têm elemento em série
análogo (não há `Zc` fisiológico documentado para elas — MODEL.md 3.3/
7.3): com `R_forward` extremamente baixo (muito abaixo da faixa
documentada em `params.ts`, `min=0.001`), a condutância (`1/R_forward`)
divergia para `Infinity`, e no instante em que `ΔP` cruza zero — o que
acontece normalmente a cada ciclo, exatamente o caso que a suavização
sigmoide de `valves.ts` existe para tratar — `0 × Infinity` produzia `NaN`
direto, sem chance de o detector de instabilidade (MODEL.md 5.3) sequer
ver um estado divergindo primeiro.

Isso **não ocorria com os sliders na faixa documentada** (a UI nunca
permite valores fora de `min`/`max`), só era alcançável programaticamente
(testes, futuros presets extremos). Ainda assim, corrigido na raiz na
mesma sessão da Fase 6: `valveFlow` (`valves.ts`) agora aplica um piso
mínimo (`RESISTANCE_FLOOR_MMHG_S_PER_ML=1e-4`, 10× abaixo do `min=0.001`
dos sliders — inerte para qualquer valor alcançável pela UI) em
`R_forward`/`R_regurg` antes de inverter, garantindo que a condutância
nunca deixa de ser um número finito, para qualquer entrada (incluindo
`R=0` exato ou negativo). Diferente de `guardFlow` (que impede um fluxo
*finito* de drenar um compartimento além de V=0): aqui o piso protege o
próprio *cálculo* do fluxo, na função primitiva que o produz, não em quem
a chama — por isso protege as 3 vias sem `Zc` (mitral, tricúspide,
pulmonar) igualmente, sem precisar de um elemento em série por via. Testado
diretamente em `valves.test.ts` (a função isolada, incluindo o caso
`R=0`/`ΔP=0` que antes produzia `NaN`, e inércia comprovada em toda a
faixa documentada dos sliders) e em malha fechada em `instability.test.ts`
(mitral e pulmonar agora permanecem estáveis por 20 mil passos com
`R_forward→0` ou `=0`, no mesmo padrão já validado para a via aórtica).

**Fase 3 — pericárdio + tônus venoso/PEEP altos, investigado, mitigado e
depois corrigido na raiz (Fase 4):** durante a implementação da
interdependência ventricular, o RK4 de passo fixo divergia (volume
negativo astronômico, até `~1e28` mL) sob combinações de `venousTone` alto
(≥0,6) com o pericárdio ativo, e também sob PEEP aplicado a partir de um
estado recém-criado. Investigação (documentada em detalhe em `MODEL.md`
4.2–4.4, decisões D7/D8):
- Um bug real foi encontrado e corrigido no *fallback* de bisseção do
  solver septal (guarda de sinal invertida para uma função estritamente
  decrescente) — mas isso **não** era a causa principal da instabilidade.
- A causa raiz estrutural identificada na Fase 3: a exponencial do
  pericárdio soma os 4 volumes de câmara simultaneamente (diferente de
  qualquer EDPVR isolada, que só depende do volume da própria câmara),
  criando um acoplamento qualitativamente mais "rígido" para o RK4
  explícito. Confirmado isolando cada mecanismo novo da Fase 3 — só o
  pericárdio, isolado (com o septo quase rígido), já reproduz a
  instabilidade.
- Um efeito colateral relacionado: sob restrição pericárdica os gradientes
  atrioventriculares ficam comprimidos perto de zero, expondo o "canto" do
  modelo de válvula diodo (mesma família de fragilidade documentada acima
  para mitral/pulmonar) — daí a suavização de condutância introduzida em
  `valves.ts` (blend sigmoide em ±0,1 mmHg em torno de `ΔP=0`).
- Mitigação aplicada na Fase 3: `λp` recalibrado 10× mais suave (200, não
  0,02), `pericardialEffusionMl` com faixa reduzida para 0–500 mL, e a
  suavização de válvula acima.
- **Corrigido na raiz na Fase 4 por `guardFlow`** (`circulation.ts`,
  MODEL.md 6/D10): investigando uma fragilidade relacionada (AD sob
  presets clínicos, ver abaixo), foi identificado que a causa de fundo
  comum a *todos* esses episódios é a mesma — um fluxo dirigido só por
  gradiente de pressão pode, na solução exata da EDO (confirmado
  empiricamente: sub-passos até 50× mais finos não mudam o resultado, não
  é erro de discretização), continuar drenando um compartimento além de
  V=0 quando a realimentação de pressão local é fraca demais para conter o
  desequilíbrio a tempo. `guardFlow` aplica um piso físico direto em cada
  um dos 8 fluxos do circuito (não na derivada já somada, para preservar a
  conservação de volume por construção). **Resultado, testado e verificado
  (não é só a expectativa teórica):** `venousTone=1,0` + efusão pericárdica
  de 1000 mL simultaneamente, e PEEP=15 mmHg a partir de um estado
  recém-criado (o pior caso, pior que qualquer coisa testado antes), agora
  são estáveis — ver os dois testes de regressão em
  `closedLoopFase3.test.ts`. As faixas de slider (`peepLevel` até 30,
  `pericardialEffusionMl` até 500) continuam como estão por realismo
  clínico, não mais por limite numérico.

**Fase 4 — mudança de parâmetros/bolus grande e instantânea desestabilizava
o AD (corrigida na raiz pelo mesmo `guardFlow` acima):** ao implementar os
presets clínicos, 3 deles (choque séptico, diurético/diálise, PEEP alto)
produziam `negativeVolume` no AD (por margens minúsculas, centésimos de mL)
alguns passos depois de aplicar sua mudança completa de uma só vez — mesmo
já a partir de um estado periódico assentado. A investigação inicial
tentou refinar o passo de integração transitoriamente após uma perturbação
(hipótese: artefato de discretização) — **testado e descartado**: sub-passos
até 50× mais finos produziam exatamente o mesmo overshoot (até a terceira
casa decimal), provando que não era erro de discretização, e sim a própria
solução exata da EDO se comportando assim sob um degrau grande o bastante.
A correção real (`guardFlow`, ver acima) ataca o mecanismo físico
verdadeiro — nenhum fluxo pode mais drenar um compartimento abaixo de
zero, independente de quão grande ou instantânea seja a perturbação que o
originou. Com isso, os 3 presets voltaram a aplicar sua mudança de uma vez
só, como os demais 15 (não precisam mais da rampa de duas etapas que era
usada antes) — verificado em `presets.test.ts` e nos testes de regressão
citados acima.

## Fora de escopo em qualquer fase deste projeto (limitações estruturais do formalismo de parâmetros concentrados)

- **Autorregulação** (metabólica, miogênica) e **barorreflexo** — o
  simulador não ajusta `Rp`/FC/contratilidade automaticamente em resposta
  a mudanças de pressão; cada parâmetro é controlado diretamente pelo
  usuário.
- **Heterogeneidade regional** (isquemia segmentar, dissincronia de
  parede) — o modelo trata cada câmara como uma elastância única e
  uniforme, não uma malha de segmentos (diferente de análise de PV loops
  segmentares por cateter de condutância multi-eletrodo, ver Bastos/
  Burkhoff 2020, Fig. 5).
- **Mecânica de fibra** (comprimento de sarcômero, arquitetura de fibras,
  acoplamento excitação-contração) — o modelo opera inteiramente no nível
  de câmara (pressão-volume), não no nível de tecido/celular.
- **Reserva coronariana** — a perfusão coronariana não é modelada; `Ees`
  e a contratilidade não respondem a isquemia/hipóxia automaticamente
  (mudanças de contratilidade por isquemia só podem ser simuladas
  manualmente, ajustando `Ees_VE`).
