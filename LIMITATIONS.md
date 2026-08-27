# LIMITATIONS.md — O que este modelo não captura

Este documento lista, com honestidade, o que o simulador **não** reproduz —
seja por escopo ainda não implementado (fases futuras) ou por simplificação
deliberada do formalismo de parâmetros concentrados. Ver `MODEL.md` para as
premissas fisiológicas completas e `PROMPT.md` Seção 9 para o requisito
original deste arquivo.

> **Disclaimer.** Ferramenta educacional. Não validada para decisão clínica
> em pacientes individuais.

## Escopo ainda não implementado (fases futuras, não são "erros" da Fase 1/2/3)

- **Lesões valvares (estenose, insuficiência), inertância aórtica (`L`)** —
  Fase 4 (estrutura do diodo-resistor já suporta `R_regurg` finito e
  `R_forward` alto; a UI e os presets que os exercitam ainda não existem).
- **Curva de Klotz / estimativa single-beat de EDPVR** — não implementada;
  os coeficientes de regressão exatos ainda não foram confirmados contra a
  fonte primária (MODEL.md Seção 1.3). A EDPVR paramétrica (`P0`, `λ`,
  `V0d`) é a única representação usada pelo solver em todas as fases.
- **PVA, MVO2, eficiência mecânica completos, presets clínicos, exportação
  PNG/CSV** — Fase 4/5.
- **Diagrama de Guyton — cruzamento em X das curvas e painel de UI.**
  Investigado a fundo (ver MODEL.md 3.5, nota "atualizado após investigação
  na Fase 3"): a construção clássica exige varrer a PVC (pressão do átrio
  direito, a jusante) e obter uma curva de retorno *decrescente* cruzando
  uma curva de função cardíaca *crescente*. Duas tentativas de implementar
  isso neste modelo lumped esbarraram em problemas reais, não só de
  engenharia: clampar o compartimento venoso sistêmico (a montante) faz as
  duas curvas subirem juntas, nunca se cruzando; clampar o átrio direito
  diretamente (a jusante, a variável fisiologicamente certa) exige, na
  faixa de PVC normal (~0–3 mmHg), volumes atriais de ~340 mL — muito além
  da faixa de enchimento fisiológico (~50–90 mL) para a qual a EDPVR do AD
  foi calibrada — o que infla o débito cardíaco artificialmente. **O que
  ficou implementado e testado:** `sweepCardiacFunctionCurve` sozinha é
  fiel à malha fechada (clampar `V_sv` no valor real de convergência
  reproduz o DC real e a PVC real com <1% de erro cada, ver
  `guytonConsistency.test.ts`). **O que continua sem solução:** o
  cruzamento em X propriamente dito e, por consequência, o painel visual
  do diagrama completo — resolver isso direito provavelmente exige um
  controlador que ajuste `V_sv` para manter a PVC *média por batimento* no
  alvo (não um clamp instantâneo de volume), preservando o
  enchimento/esvaziamento atrial normal a cada ciclo. `findGuytonCrossing`
  existe e funciona algebricamente, mas não há hoje um par de curvas que
  produza um cruzamento fisiologicamente significativo para alimentá-lo. A
  MSFP em si (algébrica e por parada virtual) não é afetada por nada disso
  — segue implementada e testada desde a Fase 2.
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

## Simplificações deliberadas do formalismo (relevantes em qualquer fase)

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

O caminho da **válvula aórtica** tem `Zc` em série, que atua como um piso
natural de resistência mesmo quando `R_forward→0` — testado explicitamente
(`instability.test.ts`) e confirmado estável. O caminho da **válvula
mitral** não tem elemento em série análogo: com `R_forward` extremamente
baixo (muito abaixo da faixa documentada em `params.ts`, `min=0.001`), o
RK4 de passo fixo diverge e a checagem de instabilidade (MODEL.md 5.3)
detecta e reporta o problema de forma estruturada — não silenciosamente.
Isso **não ocorre com os sliders na faixa documentada** (a UI não permite
valores fora de `min`/`max`), mas é uma fragilidade a ter em mente ao
calibrar presets futuros que envolvam resistência valvar muito baixa.

**Fase 2:** o Windkessel pulmonar de 2 elementos (`MODEL.md` 3.3) não tem
`Zc` — logo a **válvula pulmonar**, como a mitral, também não tem elemento
em série protegendo-a de `R_forward→0` extremo. Não coberto ainda por um
teste dedicado análogo a `instability.test.ts` (que hoje só exercita
mitral/aórtica); mesma ressalva de "não ocorre dentro da faixa documentada
dos sliders" se aplica.

**Fase 3 — pericárdio + tônus venoso/PEEP altos, investigado e mitigado
(mas não eliminado):** durante a implementação da interdependência
ventricular, o RK4 de passo fixo divergia (volume negativo astronômico,
até `~1e28` mL) sob combinações de `venousTone` alto (≥0,6) com o
pericárdio ativo, e também sob PEEP aplicado a partir de um estado
recém-criado. Investigação (documentada em detalhe em `MODEL.md` 4.2–4.4,
decisões D7/D8):
- Um bug real foi encontrado e corrigido no *fallback* de bisseção do
  solver septal (guarda de sinal invertida para uma função estritamente
  decrescente) — mas isso **não** era a causa principal da instabilidade.
- A causa raiz é estrutural: a exponencial do pericárdio soma os 4 volumes
  de câmara simultaneamente (diferente de qualquer EDPVR isolada, que só
  depende do volume da própria câmara), criando um acoplamento
  qualitativamente mais "rígido" para o RK4 explícito. Confirmado isolando
  cada mecanismo novo da Fase 3 — só o pericárdio, isolado (com o septo
  quase rígido), já reproduz a instabilidade.
- Um efeito colateral relacionado: sob restrição pericárdica os gradientes
  atrioventriculares ficam comprimidos perto de zero, expondo o "canto" do
  modelo de válvula diodo (mesma família de fragilidade documentada acima
  para mitral/pulmonar) — daí a suavização de condutância introduzida em
  `valves.ts` (blend sigmoide em ±0,1 mmHg em torno de `ΔP=0`).
- Mitigação aplicada: `λp` recalibrado 10× mais suave (200, não 0,02),
  `pericardialEffusionMl` com faixa reduzida para 0–500 mL, e a suavização
  de válvula acima. Isso resolveu a instabilidade para o **espaço de
  parâmetros coberto pela suíte de testes** (venousTone até 1,0 sem
  efusão; efusão até 300 mL sem tônus alto; PEEP até 10 mmHg a partir de um
  estado assentado).
- **Continua fragilizado (não resolvido, apenas fora da faixa exercitada
  pelos testes/sliders):** PEEP=15 mmHg mesmo a partir de um estado
  assentado; efusão pericárdica acima de ~500–550 mL; a combinação
  simultânea de `venousTone≈1,0` **e** efusão grande. `peepLevel` e
  `pericardialEffusionMl` têm faixas de slider reduzidas especificamente
  para manter o usuário dentro da região verificada estável, mas a fronteira
  exata não foi mapeada exaustivamente — um recalibração futura mais fina
  (possivelmente com passo de integração adaptativo perto de restrição
  pericárdica alta, em vez de só reduzir `λp` globalmente) fica como
  trabalho futuro caso essa faixa precise ser ampliada.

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
