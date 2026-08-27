# LIMITATIONS.md — O que este modelo não captura

Este documento lista, com honestidade, o que o simulador **não** reproduz —
seja por escopo ainda não implementado (fases futuras) ou por simplificação
deliberada do formalismo de parâmetros concentrados. Ver `MODEL.md` para as
premissas fisiológicas completas e `PROMPT.md` Seção 9 para o requisito
original deste arquivo.

> **Disclaimer.** Ferramenta educacional. Não validada para decisão clínica
> em pacientes individuais.

## Escopo ainda não implementado (fases futuras, não são "erros" da Fase 1)

- **Átrios, VD, circulação pulmonar, compartimento venoso completo, volume
  estressado/não-estressado explícito** — Fase 2. A Fase 1 usa um
  reservatório venoso simplificado (`CvSimplificado`) só para fechar o
  circuito localmente; ele **não representa volemia real** nem a
  distinção estressado/não-estressado documentada em `MODEL.md` Seção 3.4.
- **Interdependência ventricular (septo de 3 paredes) e pericárdio** —
  Fase 3. Isso importa mais do que pode parecer: a literatura primária lida
  para este projeto (Glantz & Parmley 1978; Pak et al. 1996 — ver
  `MODEL.md` Seções 4.2/4.3) mostra que a interação ventricular mediada
  pelo septo, amplificada pela restrição pericárdica, é o **mecanismo
  dominante** para deslocamentos agudos e reversíveis da curva diastólica —
  mais importante que geometria, elasticidade muscular, relaxamento
  incompleto ou engurgitamento coronariano. **Até a Fase 3, o simulador não
  reproduz esses deslocamentos agudos** em resposta a mudanças isoladas de
  carga do VD (ex.: bolus de fluido alterando a interação V-V, PEEP alto,
  tamponamento, embolia pulmonar aguda) — a curva diastólica do VE isolado
  é, por construção, sempre igual à EDPVR paramétrica, nunca deslocada por
  efeitos de interação.
- **Pressão intratorácica / ventilação mecânica, separação
  transmural-medida** — Fase 3.
- **Lesões valvares (estenose, insuficiência), inertância aórtica (`L`)** —
  Fase 4 (estrutura do diodo-resistor já suporta `R_regurg` finito e
  `R_forward` alto; a UI e os presets que os exercitam ainda não existem).
- **Curva de Klotz / estimativa single-beat de EDPVR** — não implementada;
  os coeficientes de regressão exatos ainda não foram confirmados contra a
  fonte primária (MODEL.md Seção 1.3). A EDPVR paramétrica (`P0`, `λ`,
  `V0d`) é a única representação usada pelo solver em todas as fases.
- **PVA, MVO2, eficiência mecânica completos, presets clínicos, exportação
  PNG/CSV** — Fase 4/5.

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
- **Reservatório venoso simplificado da Fase 1 não é volemia real.** O
  volume total do circuito local (VE + Windkessel + reservatório) foi
  calibrado empiricamente para que PAS/PAD/DC/EF caiam nas faixas normais
  — não representa os ~5000 mL de volume sanguíneo real (esse conceito só
  existe a partir da Fase 2, com volume estressado/não-estressado
  explícito).

## Fragilidade numérica conhecida (Fase 1)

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
