# Painel "Quem precisa de atenção hoje"

Lista no fim da tela **Hoje** (abaixo das próximas sessões e dos atalhos) (`/hoje`, só profissional) com os clientes ativos do próprio profissional que merecem um olhar.
A lista não é gravada: é montada na tela, na hora, com o que o app já guarda. Quem decide a conduta é o profissional.

Código: regras em `src/lib/atencaoHoje.ts` (testadas em `src/test/atencaoHoje.test.ts`), consulta em
`src/hooks/useAtencaoHoje.ts`, tela em `src/components/hoje/PainelAtencaoHoje.tsx`, "Já vi" no banco em
`supabase/migrations/20261222120000_atencao_dispensadas.sql` (teste `supabase/tests/database/35_atencao_dispensadas.test.sql`).

## Os cinco motivos

| Motivo | Entra quando | Prazo mostrado | De onde vem |
|---|---|---|---|
| Sinal de alerta | O último MyID (com nota 0–100) tem pelo menos 1 sinal de alerta marcado e foi respondido nos últimos 120 dias | Ver hoje | `avaliacoes_identidade` (`red_flags`) |
| Piorou | A nota caiu 8 pontos ou mais desde a avaliação anterior (mesmo corte `MCID_MYID` da tela de evolução) | Ver esta semana | `avaliacoes_identidade` |
| Faltou e não remarcou | O último fato da agenda foi uma falta, nos últimos 60 dias, e não há sessão marcada depois | Ver esta semana | `agendamentos` e `controle_sessoes` |
| Sem sessão | Entre 30 e 90 dias sem sessão feita e sem sessão marcada | Acompanhar | `agendamentos` e `controle_sessoes` |
| Parou de evoluir | As últimas 3 avaliações variaram menos de 8 pontos cada e a nota ainda não é Excelente (85+) | Acompanhar | `avaliacoes_identidade` (regra `detectarEstagnacao`, em `src/utils/myid/estagnacao.ts`) |

Os cortes de tempo ficam todos em `LIMITES_ATENCAO` (`src/lib/atencaoHoje.ts`). Eles existem para a lista continuar útil: sem o teto de
90 dias, quem sumiu há meses lotaria o painel (esses clientes seguem na tela "Clientes que sumiram", em `/clientes-que-sumiram`).

- "Sessão marcada" = agendamento futuro que não esteja cancelado, faltou ou bloqueado.
- "Sessão feita" = agendamento `concluido` ou `confirmado` que já passou, ou sessão `realizada` no controle de sessões.
- Cliente que nunca teve sessão não entra em "Sem sessão".
- Só conta avaliação com nota do MyID-100 (`myid_score`); avaliação no formato antigo ou incompleta não gera motivo.

## Ordem e aparência

- "Ver hoje", depois "Ver esta semana", depois "Acompanhar". Dentro de cada grupo, o fato mais recente fica em cima.
- Cliente com mais de um motivo aparece uma vez só, com o mais urgente no título (ordem: alerta, piorou, faltou, sem sessão, parou) e os outros em "Também:".
- Mostra os 10 primeiros; o resto em "Ver todos". Chips filtram por motivo (um cliente pode contar em mais de um).
- Faltou → botão "Remarcar" (abre a agenda já com o cliente); os demais → "Abrir cliente" (alerta, piorou e parou abrem a aba do MyID).

## "Já vi"

- Esconde o cliente por **7 dias**. Guarda em `atencao_dispensadas` (uma linha por profissional e cliente) a "assinatura" de cada motivo da
  hora (ex.: `alerta:<id da avaliação>`, `faltou:<id do agendamento>`, `sem:<data da última sessão>`).
- O cliente **volta antes** se aparecer um motivo cuja assinatura não estava na marcação (por exemplo, um novo MyID com alerta ou uma nova falta).
- Só o próprio profissional lê e desfaz (RLS). Gravar é só pela função `dispensar_atencao`, que confere que o cliente é dele e usa o relógio do servidor.
- "Desfazer" apaga a marcação de todos os clientes escondidos naquele momento.

## Fora da primeira versão

- Botão "Mandar mensagem" (usaria o WhatsApp que já existe).
- Questionários com resultado grave (esperam os textos de urgência) e "cliente respondeu e você ainda não abriu".
- Administrador vê só os próprios clientes; não há opção "Clínica toda".
- A frase "o que mais pesou" do desenho (quais dimensões do MyID caíram) não entrou: a nota usa dimensões que não ficam gravadas uma a uma por avaliação.
