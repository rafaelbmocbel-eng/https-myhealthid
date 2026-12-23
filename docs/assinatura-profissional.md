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
5. Na **Administração › Pagamentos a confirmar** (fica no topo da página, com
   selo no menu de Configurações): o administrador confere o Pix no extrato e
   usa **Confirmar e ativar** ou **Recusar** (motivo obrigatório).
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

## Testes

- Banco: `supabase/tests/database/36_assinatura_profissional_pix_manual.test.sql`
  (75 verificações: privilégios, regras do aviso, fila, ativar, renovar antes e
  depois de vencer, carência, recusa, trava de plano de clínica, storage).
- Tela: `src/test/assinaturaProfissionalLib.test.ts` (regras puras e código Pix),
  `meuPlanoTela.test.tsx`, `adminPagamentosPlano.test.tsx`, `trialBannerAssinatura.test.tsx`.

## Pendências (com o Rafael)

- Cadastrar a chave Pix e o recebedor em Administração.
- Texto dos termos de contratação (jurídico).
- Confirmar o preço do plano Clínica (R$ 397 / 20 profissionais) e se ele
  continua só por contato.
- "Trocar de plano" sem crédito/proporcional; trocas no plano anual.
- Reembolso e nota fiscal da assinatura: nada definido ainda (só o texto jurídico
  falará disso).
