# Assinatura do profissional (Pix com ativação manual)

> Decisão do Rafael (23/12/2026): começar com **Pix e ativação à mão**, sem
> gateway de cartão. A tela foi aprovada em desenho antes de ser construída.
> Esta página é a especificação do que está no ar; não mude as regras sem
> decisão dele.

## Para quem é

Só para o **profissional** (Configurações › **Meu plano**). O cliente-paciente
não passa por aqui — o fluxo e os tiers dele estão em
`fluxo-cliente-e-tiers.md`. A página pública `/precos` não mudou.

## Planos e preços

Vêm da tabela `planos` (nada de valor fixo no código, exceto a regra do anual):

| Plano | Mensal | IA/mês | Observação |
|---|---|---|---|
| Essencial | R$ 197 | 60 | |
| Profissional | R$ 347 | 200 | "Mais escolhido" |
| Clínica | R$ 397 | 200 | até 20 profissionais; cada a mais R$ 197. **Não se paga sozinho**: o botão vira "Falar com a gente". |

- **Anual = 10 meses de preço** ("2 meses grátis"), cobrado de uma vez e
  ativando 12 meses.
- O valor é calculado **no servidor**, não na tela: a pessoa não consegue
  mandar um valor diferente.
- Um plano é "de clínica" se tiver `profissionais_inclusos` ou o módulo
  `multi_profissional`. O servidor recusa pedido de pagamento desse plano
  (`plano_de_clinica`).

## As quatro situações da tela

| Situação | Quando | O que mostra |
|---|---|---|
| **Em teste** | `status = trial` e `data_fim` no futuro | dias que faltam, o que acontece depois, uso de IA, "Escolher meu plano" |
| **Base grátis** | sem plano vigente | o que continua liberado (agenda e pacientes, MyID, prontuário) e o que precisa de plano; "nada foi apagado" |
| **Ativo** | plano pago vigente | vencimento, valor da renovação, histórico de pagamentos, "Renovar por Pix" (travado até 5 dias antes), "Trocar de plano" |
| **Vencendo / Vencido** | a 5 dias do fim, ou já vencido dentro da carência | aviso, "Renovar por Pix" liberado, até quando dá para renovar |

## Regras de tempo

- **Renovar** libera **5 dias antes** do vencimento (`DIAS_PARA_RENOVAR`).
- **Carência de 3 dias** depois do vencimento, **só para plano pago por Pix**
  (`status = ativa` e `origem = pix_manual`). Cortesia, fundador e teste não têm
  carência. Depois da carência o app volta à base grátis; **nada é apagado**.
- **Não existe botão de cancelar**: cancelar é não renovar.
- Renovação antecipada **continua a partir do vencimento atual**, sem perder dias.
- "Trocar de plano" **não tem crédito nem proporcional** (pendência de decisão).
- O aviso no topo do app (`TrialBanner`) mostra "Assinar agora" durante o teste
  e "Renovar" quando o plano pago está a 5 dias do fim ou vencido. Os dois abrem
  Meu plano. Pode ser fechado por um dia.

## Fluxo de pagamento

1. Profissional escolhe plano e período (Mensal | Anual).
2. Tela **Pagar com Pix**: resumo, QR Code, código copia-e-cola, recebedor,
   caixa "Li e aceito os termos de contratação" e, opcional, **comprovante**
   (JPG/PNG/WebP/PDF até 5 MB, guardado em bucket privado
   `comprovantes-assinatura`, na pasta da própria pessoa).
3. **Já paguei** só habilita com o aceite. Cria um pedido `aguardando`
   (`avisar_pagamento_plano`). Só pode haver **um aguardando por pessoa**.
4. A tela passa a mostrar **Aguardando confirmação** (confirmamos em até 1 dia
   útil) e esconde os botões de pagar.
5. No **Painel do dono › Pagamentos a confirmar** (endereço separado, com selo
   na aba; veja `docs/painel-do-dono.md`): o administrador confere o Pix no
   extrato e usa **Confirmar e ativar** ou **Recusar** (motivo obrigatório).
   - Antes de ativar, abre a pergunta **"Você viu este Pix no extrato?"**
     (proteção a mais em relação ao desenho, que previa um toque só).
   - Ativar cria/atualiza a assinatura com `origem = pix_manual`, `status = ativa`,
     por 1 ou 12 meses, e avisa a pessoa no app (notificação).
   - Recusar avisa a pessoa com o motivo.

## Chave Pix da plataforma (NÃO fica no código)

O repositório é público. A **chave Pix e o nome do recebedor ficam só no banco**,
na tabela `config_pix_plataforma`, que **nenhum usuário lê direto** (todos os
privilégios revogados). O administrador cadastra em **Administração › Chave Pix
para receber**. A tela de pagamento lê só por `pix_para_assinatura()`.

**Enquanto a chave não for cadastrada, o pagamento por Pix não funciona**
(a tela avisa "ainda não está disponível" e o servidor recusa o aviso com
`pix_nao_configurado`). É a trava que impede uso por pessoas reais antes de o
Rafael configurar.

## Texto jurídico — pendente

A caixa de aceite mostra `[texto a definir com o jurídico]`
(`TEXTO_DOS_TERMOS` em `src/lib/assinatura/planoProfissional.ts`). **Não
publicar texto jurídico sem o OK do Rafael.** O aceite é gravado
(`aceitou_termos_em`), mas o conteúdo dos termos ainda não existe.

## Receitas e vencimentos (Painel do dono)

Seção só de leitura, na aba **Receitas e vencimentos** do painel do dono
(`admin.myhealthid.com.br`). Nenhum botão dela muda o acesso de alguém.

- **Quem vê:** só o dono do app, depois do login em duas etapas (senha + código
  do celular, valendo 30 minutos). A Administração **não existe mais** dentro do
  app dos profissionais nem do cliente: a página, a rota `/admin` e a aba em
  Configurações foram retiradas, e o pacote publicado desses apps não contém o
  código do painel. No servidor, a função de borda `admin-metrics` e as funções do
  banco abaixo respondem só com a trava do painel aberta (`eh_dono_do_painel()`;
  erro 42501 `so_o_administrador_do_sistema` para quem não passa) e o anônimo nem
  tem permissão de chamá-las. Detalhes em `docs/painel-do-dono.md`.
- **Resumo:** "Recebido no mês" (Pix confirmados, pela data da confirmação no
  horário de Brasília; o anual entra inteiro no mês em que foi confirmado, e o
  MRR continua sendo a estimativa por mês), "Vencem em 7 dias", "A vencer em 30
  dias" (inclui os de 7 dias) e "Na carência" (venceu, mas o acesso ainda vale
  por 3 dias). Gráfico dos últimos 6 meses.
- **Aba Vencimentos:** grupos Na carência, Até 7 dias e 8 a 30 dias, com o valor
  da renovação (anual = 10 meses de preço) e se a pessoa já avisou o Pix; para
  quem avisou, "Abrir pagamento" rola até "Pagamentos a confirmar". Cortesia e
  fundador (sem data de fim) não entram.
- **Aba Pagamentos recebidos:** Pix confirmados e recusados dos últimos 12 meses,
  por mês, com subtotal, "renovação", "cobre até", motivo da recusa e "Ver
  comprovante" (link assinado de 5 minutos do balde privado). Meses mais antigos
  ficam recolhidos.
- **Lista de profissionais:** coluna "Plano até" (data e dias; âmbar até 7 dias,
  vermelho na carência), "· mensal/anual" ao lado do plano de quem paga, e filtro
  "Vencendo" (carência + até 30 dias, só plano pago por Pix).
- **Não existe:** lembrete automático e exportação para planilha (ficaram de fora
  de propósito; dá para acrescentar "Copiar lembrete" e "Copiar tabela").

Código: `src/lib/assinatura/receitas.ts` (regras puras),
`src/hooks/useReceitasVencimentos.ts`, `src/components/admin/ReceitasVencimentosCard.tsx`.

## Banco (migração `20261223120000_assinatura_profissional_pix_manual.sql`)

- `config_pix_plataforma` — chave, recebedor, cidade (uma linha só).
- `pedidos_pagamento_plano` — um pedido por aviso; `aguardando | confirmado | recusado`.
  RLS: a pessoa lê só os dela, o administrador lê todos; **sem escrita direta**.
- Bucket privado `comprovantes-assinatura`; políticas por pasta do usuário.
- `assinatura_vigente(status, origem, data_fim)` — a regra de vigência e carência,
  usada por `meu_plano_atual()` e `has_module_access()` (os módulos liberados
  seguem a mesma regra da tela).
- Funções (todas `SECURITY DEFINER`, fechadas ao anônimo): `admin_pix_config`,
  `admin_definir_pix`, `pix_para_assinatura`, `avisar_pagamento_plano`,
  `admin_pagamentos_plano`, `admin_confirmar_pagamento_plano`,
  `admin_recusar_pagamento_plano`.
- `admin-metrics` (edge function): MRR e "ativos" passam a ignorar plano vencido
  (com a mesma carência), para um Pix que venceu não contar para sempre.

Migração `20261223140000_receitas_vencimentos_admin.sql`:

- `pedidos_pagamento_plano.valido_ate` — até quando o plano ficou valendo depois
  da confirmação (preenchida por `admin_confirmar_pagamento_plano`; pedidos
  antigos ficam sem a data).
- `admin_pagamentos_recebidos(p_meses)` — Pix confirmados e recusados desde o
  início do mês de 12 meses atrás (aceita de 1 a 36), do mais novo ao mais antigo.
- `admin_vencimentos_plano()` — planos pagos por Pix ativos e vigentes que vencem
  em até 30 dias ou estão na carência; não lista quem já tem outro plano ativo que
  dura mais.
- `admin-metrics` devolve também o `periodo` (mensal/anual) do último Pix
  confirmado de cada profissional, para a coluna de plano da lista.

## Testes

- Banco: `supabase/tests/database/36_assinatura_profissional_pix_manual.test.sql`
  (75 verificações: privilégios, regras do aviso, fila, ativar, renovar antes e
  depois de vencer, carência, recusa, trava de plano de clínica, storage).
- Tela: `src/test/assinaturaProfissionalLib.test.ts` (regras puras e código Pix),
  `meuPlanoTela.test.tsx`, `adminPagamentosPlano.test.tsx`, `trialBannerAssinatura.test.tsx`.
- Banco (receitas e vencimentos): `37_receitas_vencimentos_admin.test.sql`
  (34 verificações: privilégios, só o dono, faixas de vencimento, exclusões,
  valor de renovação, janela de meses, "renovação", "cobre até" gravado na
  confirmação).
- Tela (receitas e vencimentos): `receitasLib.test.ts` (faixas, meses em Brasília,
  totais, gráfico, coluna "Plano até"), `adminReceitasVencimentos.test.tsx`
  (resumo, abas, comprovante, só leitura), `adminListaPlanoAte.test.tsx`
  (o que cada aba do painel mostra, coluna e filtro "Vencendo").

## Pendências (com o Rafael)

- Cadastrar a chave Pix e o recebedor no Painel do dono (cartão "Chave Pix para receber", aba Pagamentos a confirmar).
- Texto dos termos de contratação (jurídico).
- Confirmar o preço do plano Clínica (R$ 397 / 20 profissionais) e se ele
  continua só por contato.
- "Trocar de plano" sem crédito/proporcional; trocas no plano anual.
- Reembolso e nota fiscal da assinatura: nada definido ainda (só o texto jurídico
  falará disso).
