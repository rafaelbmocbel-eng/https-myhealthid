# Diretrizes — Visão integrada da equipe

A aba **Diretrizes** do perfil do cliente tem três visões, no seletor do topo:

- **Visão integrada** (abre primeiro): junta o que cada área da saúde
  registrou sobre o cliente, para quem olha enxergar o conjunto.
- **Por profissional**: tudo o que uma área registrou, em grupos
  (veja abaixo).
- **Planos**: o que já existia (uma sub-aba por área, com "Liberar/enviar ao
  portal"). Nada mudou lá. Abre direto nos Planos quando o link tem `protocolo`
  ou `sub=planos` (botões "Ver diretriz" e a abertura de um protocolo).

O fluxo do cliente no portal **não muda**: ele continua vendo só o que o
profissional liberou em "Planos".

## O que a Visão integrada mostra

1. **Quem já avaliou este cliente — N de 6 áreas.** Fisioterapia, Nutrição,
   Medicina, Odontologia, Psicologia e Educação física, com quantos registros e a
   data do último. Área sem registro aparece como "Sem avaliação de X ainda".
2. **Para você, \<profissão\>.** Até 6 itens de *outras* áreas que costumam pesar
   na conduta de quem olha. Primeiro o que o autor **destacou** para a área de
   quem olha (veja "Importante para outras áreas"); depois a regra fixa por
   profissão (`INTERESSE_POR_PERFIL` em `src/lib/equipe/visaoIntegrada.ts`), um
   item por fonte e área (o mais recente).
3. **Por assunto.** Dor e função · Corpo e composição · Alimentação, sono e
   energia · Mente e emoção · Saúde geral e exames. Mostra os 3 mais recentes de
   cada, com "Ver todos".

## O que a visão "Por profissional" mostra

Seis botões, um por área (Fisioterapia, Nutrição, Medicina, Odontologia,
Psicologia, Educação física), cada um com a contagem de registros. Abre na área de
quem olha; se ela estiver vazia, na primeira área que tem registro. Na visão
integrada, o cartão de uma área que já tem registro é um botão que leva direto para
cá, nessa área; a área escolhida fica guardada enquanto a aba Diretrizes está aberta.

Para a área escolhida: "N registros · último em dd/mm/aaaa" e os registros em
quatro grupos, na mesma ordem sempre (só aparece o grupo que tem registro): **Avaliações**
(avaliações, anamneses, MyID), **Planos e diretrizes** (protocolos, diretrizes,
planos alimentares e de treino), **Exames, testes e escalas** e **Medidas e saúde
geral** (bioimpedância, sinais vitais, diagnósticos, prescrições). Dentro do grupo,
o mais recente primeiro; 5 por grupo, com "Ver todos". Sem registro: "Sem avaliação
de X ainda".

Usa exatamente os mesmos dados, o mesmo filtro de rascunhos e a mesma leitura
(`useEquipeIntegrada`) da visão integrada: nada novo no banco.

## Importante para outras áreas (destaque)

Quem escreveu um registro **já liberado** pode marcá-lo como importante para
outras áreas. Em cada linha de um registro seu aparece "Destacar para outras
áreas"; abre a lista das outras 5 áreas, o autor marca as que quiser e salva.

- **A sugestão é uma regra fixa, não IA.** As áreas já vêm marcadas conforme o
  tipo de registro (a mesma tabela `INTERESSE_POR_PERFIL`); o autor desmarca ou
  acrescenta. Sem nenhuma área marcada, não salva.
- **Só o autor marca** (o banco confere que o registro é dele), e só
  registro liberado: rascunho, registro de colega e MyID do cliente não têm o
  botão. Cada pessoa edita ou tira apenas a própria marcação.
- **Todos veem** a marcação, como "Importante para Fisio, Médico", em qualquer
  linha. Para a área marcada, o registro passa na frente no "Para você".
- A marcação **não muda nem libera o registro**: guarda só qual registro
  (fonte + id) e as áreas, na tabela `destaques_equipe`. Não há texto livre.
- O cliente não lê essa tabela.
- Se a clínica tem um só profissional, a caixa avisa que a marcação passa a valer
  quando outro profissional entrar.

## De onde vêm os dados

Os registros são só lidos, uma consulta por fonte (os 30 registros mais recentes de cada),
sempre do cliente aberto. Se uma fonte falhar, a tela avisa qual e mostra o resto.
Quem pode ler o quê continua sendo decidido pelo banco (acesso da equipe só depois
do aceite do atendimento em equipe, ver `docs/lgpd-cuidado-interdisciplinar.md`).

| Assunto | Fontes |
| --- | --- |
| Dor e função | avaliações por voz (sem o relato do próprio cliente no portal), notas de avaliação profissional e análise angular, exames presenciais, protocolos, diretrizes de fisioterapia/educação física, planos de treino, testes funcionais, questionários |
| Corpo e composição | bioimpedância (`body_composition`), antropometria |
| Alimentação, sono e energia | planos alimentares, anamnese nutricional, questionários de sono |
| Mente e emoção | escalas de psicologia, diretriz de psicologia, questionários de saúde mental |
| Saúde geral e exames | sinais vitais, diagnósticos ativos (um item só), prescrições (nomes dos medicamentos), exames importados processados, diretrizes de medicina/odontologia, MyID concluído, PAR-Q |

A "avaliação presencial" em `notas_prontuario` **não** entra: ela repete a
avaliação por voz em texto longo.

## Quem é a área de cada registro

Pela profissão de quem escreveu (`minha_clinica_equipe` + a lente de quem está
olhando). Se não der para saber, vale a área padrão da fonte (ex.: sinais vitais →
Medicina, bioimpedância → Nutrição).

## Rascunhos

Entra o que está liberado (diretriz enviada ao portal, plano aprovado, protocolo
ativo) e os **rascunhos de quem está olhando**, marcados "Rascunho seu". Rascunho
de colega não é listado. Registros que não têm rascunho no app (exames, sinais
vitais, avaliações) entram sempre.

## Arquivos

- `src/lib/equipe/visaoIntegrada.ts` — regras puras (testadas em
  `src/test/visaoIntegrada.test.ts`).
- `src/hooks/useEquipeIntegrada.ts` — leitura das fontes e dos destaques, montagem
  e as duas únicas escritas (marcar e tirar destaque).
- `supabase/migrations/20261220100000_destaques_equipe.sql` e
  `supabase/tests/database/31_destaques_equipe.test.sql` — tabela, regras de acesso e
  teste de banco dos destaques.
- `src/components/diretrizes/VisaoIntegrada.tsx` e `VisaoPorProfissional.tsx` — as
  duas telas; `ItensDaEquipe.tsx` tem as peças que elas dividem (etiqueta da área e
  linha de um registro). Testes em `src/test/visaoIntegradaTela.test.tsx`.
- `src/components/diretrizes/DiretrizesPlanosHub.tsx` — o seletor Visão
  integrada / Por profissional / Planos (`abrirEm`) e a área escolhida.

## Próximos passos (não feitos)

- O autor marcar "importante para outras áreas" num registro (a IA só sugere).
- "Cronologia da equipe" (todos os registros numa linha do tempo só).
- Abrir o registro completo a partir da linha.
