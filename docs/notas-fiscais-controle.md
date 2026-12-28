# Notas fiscais do mês: controle e planilha da contabilidade

Pedido do Rafael (27/12/2026). O desenho (tela principal, as duas folhas, a janela da planilha, a planilha em si, o mês sem
cobranças e os dois avisos) foi mostrado antes de construir e aprovado ("Pode construir").

**A ideia:** o app **não emite** a nota fiscal e **não confere** se ela existe. Ele mostra, mês a mês, as cobranças **pagas** (vendas e
sessões avulsas pagas, ver "O que entra na lista"), deixa
a pessoa anotar **o número e a data da nota que ela mesma emitiu** (ou o motivo de a cobrança **não precisar** de nota) e entrega a
**planilha do mês** para a contabilidade. Emitir a nota continua sendo feito pelo site da prefeitura ou pela contabilidade.

## Quem usa

Só o **administrador da clínica** ou quem **atende sozinho** (mesma regra do cadastro fiscal: `dono_do_cadastro_fiscal()`; no front,
`useEhDonoFiscal`). Profissional membro e recepção:

- não veem o item "Notas fiscais" no menu, nem o cartão na tela Hoje, nem a etiqueta em Minhas vendas;
- se abrirem o endereço `/notas-fiscais` à mão, leem "Esta página é do administrador da clínica." e nada é pedido ao servidor;
- no servidor, qualquer função daqui responde `so_o_administrador`.

## O que entra na lista

O dinheiro do app mora em **dois lugares** e a lista lê os dois (ajuste de 28/12/2026; antes só lia as vendas):

1. **Vendas** (`vendas`): venda rápida, venda de **pacote**, cobrança de pacote feita em "Como foi a cobrança?". Entra a venda
   **paga** (`status = 'confirmado'`) com **valor maior que zero**. O **mês** é o da `data_venda`, no horário de Brasília.
2. **Sessões pagas** (`controle_sessoes`): a **sessão avulsa** cobrada em "Como foi a cobrança?" (Pix, cartão ou dinheiro) grava o
   valor **só na sessão**, não cria venda. Entra a sessão com `status_pagamento = 'pago'` e `valor_cobrado` maior que zero. Quem
   marca a sessão como paga em **Financeiro › A receber** e o **lote do convênio** também gravam nesse mesmo lugar. O **mês** é o
   do **recebimento** (`data_recebimento`; se faltar, o da sessão), no horário de Brasília. Aparece como **Sessão avulsa** (ou
   **Sessão (convênio)** quando a forma é convênio), sem "Venda nº" (a planilha deixa a célula em branco).
   - O pacote entra **uma vez só**, pela venda. A sessão do pacote tem valor zero e **não** entra.
   - Sessão **sem cobrança** (isenta), a que ainda está **a receber** e a **falta** não entram.
   - Convênio entra **sessão por sessão** (o app não sabe se a nota é do cliente ou do convênio). Se a nota for do convênio, a
     pessoa marca **Não precisa › Já coberta por outra nota** (ou "Combinado com a contabilidade").
   - Forma de pagamento da sessão: a de recebimento; se não houver, a de pagamento; se nenhuma, "Não informada".
   - **Fora da lista:** o livro de pagamentos manuais (`pagamentos_paciente`, vazio hoje): contar ali de novo duplicaria o que já
     está nas sessões e nas vendas.
- Venda **A receber** entra quando o pagamento for confirmado. O rodapé da tela avisa quantas ainda estão em "A receber" (vendas e
  sessões realizadas com valor a receber, no mês da venda e no da sessão).
- Se uma cobrança com nota anotada depois for cancelada ou voltar para "A receber", ela **sai da lista** (a anotação continua guardada).
- Excluir uma **venda** que tem anotação de nota é **bloqueado** pelo banco (`on delete restrict`); o app explica: "Esta venda tem a
  situação da nota anotada. Desfaça isso em Notas fiscais antes de excluir a venda." Já a anotação de uma **sessão** vai embora junto
  com a sessão (`on delete cascade`): desmarcar o atendimento ou excluir o cliente nunca fica travado por causa de nota.
- A mesma cobrança não entra duas vezes: o servidor já recusa cobrar de novo a mesma sessão (`ja_registrada`). Se, mesmo assim,
  alguém lançar uma venda à mão e a sessão paga para o mesmo atendimento, a segunda aparece na lista e pode ser dispensada com
  **Já coberta por outra nota**.

## Onde aparece

| Onde | O que mostra |
|---|---|
| Menu › **Notas fiscais** (logo depois de "Minhas vendas"), rota `/notas-fiscais` (`?mes=AAAA-MM`) | A tela principal. |
| Tela **Hoje** | Cartão "Notas fiscais de dezembro · Faltam 3 notas · R$ 1.500,00" (ícone âmbar, toque abre o mês). |
| **Minhas vendas** e **Caixa do dia** | Etiqueta **Falta nota / Com nota / Não precisa** em cada cobrança paga, só para quem controla as notas (administrador ou quem atende sozinho). Ela **tomou o lugar** do botão "Emitir nota", que nunca funcionou (`integracao_pendente`) e foi apagado do código: em Minhas vendas desde o primeiro envio e na Caixa do dia desde 27/12/2026. A **Caixa do dia** mostra vendas **e** as sessões avulsas pagas hoje (desde 28/12/2026, ver `docs/cobranca-e-pacotes.md`), cada uma com a sua etiqueta; **Minhas vendas** mostra vendas **e** as sessões avulsas pagas **do próprio profissional** no mês (também desde 28/12/2026), com a mesma etiqueta. Tocar na etiqueta abre o mês da cobrança: da venda, pela `data_venda` (a mesma que o servidor usa); da sessão, pelo momento do recebimento. Na Caixa, a recepção continua sem ver nada de nota. Componente: `src/components/notas/EtiquetaDaNotaDaVenda.tsx`; regra de quem entra: `precisaDeNota` em `regras.ts`. |

O cartão da tela Hoje (`lembreteDeNotas`):

- soma o **mês atual e o anterior**; com falta nos dois, o título fica "Notas fiscais de novembro e dezembro" e o toque abre o **mês
  mais antigo** com falta;
- só aparece **depois que a pessoa anotou a primeira nota** (`iniciou`): quem ainda não usa o controle, ou não precisa de nota, não
  recebe cobrança nenhuma;
- some quando não falta nota.

## A tela principal

1. Cabeçalho com voltar, ícone e **Notas fiscais do mês**; seletor de mês ("Dezembro 2026"); a seta para frente não passa do mês atual.
2. **Profissional** (todos os profissionais ou um) — só para o administrador que vê a clínica toda. Quem atende sozinho não vê o
   seletor nem o nome do profissional nas linhas.
3. **Como funciona** (cartão recolhido). Abre sozinho só em mês sem cobranças e enquanto a pessoa não tocou em **Entendi** (a escolha
   fica no aparelho: `localStorage` `notas-fiscais:como-funciona-visto`). **Não sei se preciso de nota** abre a mensagem para a
   contabilidade.
4. **Total do mês**: "Cobrado e pago em dezembro", valor, número de cobranças, barra de proporção e legenda (Falta nota / Com nota /
   Não precisa, com contagem e valor).
5. Abas **Todas · Falta nota · Com nota · Não precisa**, cada uma com a contagem.
6. Listas por situação, **Falta nota primeiro**, cada grupo da cobrança mais **recente** para a mais antiga. Cabeçalho do grupo:
   "Falta nota · 3 cobranças · R$ 1.500,00". Cada linha: cliente, serviço, "dd/MM · forma · profissional", valor e etiqueta.
   - **Falta nota**: botões **Anotar nota** (principal) e **Não precisa**.
   - **Com nota**: "Nota nº 1042 · emitida em 23/12" e **Editar**.
   - **Não precisa**: "Motivo: …" e **Desfazer** (a cobrança volta para "Falta nota").
7. Cartão **Planilha para a contabilidade** (botão "Baixar planilha de dezembro") e a nota de rodapé: "Só aparecem cobranças já
   pagas. As N que estão em “A receber” entram aqui quando o pagamento for confirmado." Com um profissional escolhido, o rodapé
   não conta as "A receber" (o servidor conta a clínica toda) e diz "Há R$ X em “A receber” na clínica toda.".
8. **Mês sem cobranças pagas**: "Nenhuma cobrança paga em dezembro", três passos (marcar a sessão como Atendida na Agenda, responder
   "Como foi a cobrança?", voltar e anotar o número), botões **Ir para a Agenda** e **Registrar uma venda**, e o cartão **Antes de
   emitir: fale com a contabilidade** com a mensagem pronta e o botão **Copiar mensagem**.

### Folhas

- **Anotar nota emitida**: *Número da nota* (até 40 letras e números), *Data de emissão* (já vem a de hoje; não aceita depois de hoje
  nem antes de 2000, nem dia que não existe), *Observação* (opcional, até 300 letras). Fala claro: "O app não emite nem confere a
  nota: só guarda o número e a data que você digitar." Ao **Editar**, abre com o que já estava guardado e ganha **Remover esta
  anotação** (confirmação em dois toques), que chama `nota_desfazer`.
- **Esta cobrança não precisa de nota**: motivos **Já coberta por outra nota**, **Combinado com a contabilidade**, **Valor devolvido
  ao cliente**, **Outro motivo**. Nenhum vem marcado ("Escolha o motivo."). "Quem decide se precisa de nota é você e a sua
  contabilidade. O app só guarda o motivo e quem marcou."

## A planilha (.xlsx)

Janela de tela cheia **Planilha para a contabilidade**:

- *Todas as cobranças pagas do mês · N* ou *Só as que faltam nota · N*;
- **Incluir o CPF do cliente** — **desligado** de início, com a ajuda "O CPF é dado pessoal e sai do app dentro da planilha. Ligue só
  se a contabilidade precisar. Onde o cliente não tem CPF cadastrado, a célula fica em branco.";
- **Como fica**: prévia de 3 linhas ("Mostrando 3 de 8 linhas."), o nome do arquivo (`controle-de-notas-AAAA-MM.xlsx`) e o botão
  **Baixar planilha · N cobranças** (desligado quando não há nada); "O app guarda quem baixou a planilha e quando."

O arquivo tem duas abas:

- **Cobranças** — título com o nome da clínica (quem atende sozinho, o próprio nome), subtítulo com o mês e o recorte ("Dezembro de 2026 · cobranças pagas · gerada em
  27/12/2026"), cabeçalho na linha 4 (congelado, com filtro), uma linha por cobrança, linha **Total**. Colunas: *Data da cobrança · Venda nº · Cliente · CPF (só se ligado) · Serviço · Valor (R$) · Forma de pagamento ·
  Profissional · Situação da nota · Nº da nota · Data da nota · Observação*. *Venda nº* fica em branco na sessão avulsa. Cobrança sem nota que "não precisa" traz o **motivo** na
  coluna Observação. A célula da situação é colorida (verde, âmbar, cinza).
- **Resumo** — três tabelas (por situação, por forma de pagamento, por profissional), cada uma com o Total.

Como é feito: o arquivo é escrito à mão no formato OOXML com o **JSZip que o app já tinha** (nenhuma biblioteca nova). Datas são
datas de verdade do Excel (`dd/mm/aaaa`), valores têm duas casas, número da nota e CPF são **texto** (zeros à esquerda ficam) e
**texto que começa com `=`, `+`, `-` ou `@` nunca vira fórmula**. Foi aberto no LibreOffice e lido pelo openpyxl para conferir.

## Privacidade

- O **CPF do cliente só sai do banco** pela função `notas_planilha()` e **somente quando a pessoa liga a opção**. A tela principal nunca
  recebe CPF. Mesmo que o servidor mandasse, o front-end descarta o CPF quando a opção está desligada (`montarPlanilha`).
- **Cada download fica registrado** em `notas_planilhas_baixadas` (quem baixou, quando, mês, profissional, "só faltando", "incluiu
  CPF", quantas linhas). A pessoa lê só o próprio registro.
- A planilha **sai do app** e vai para a contabilidade: a **política de privacidade deve citar a contabilidade como operadora** que
  recebe os dados. Pendente para o Rafael e a revisão jurídica; **não publicar texto jurídico sem o OK do Rafael**.

## Banco

Migração `20261227190000_notas_fiscais_controle.sql` (teste de banco `50_notas_fiscais_controle.test.sql`, 117 verificações) e, por cima
dela, `20261228120000_notas_fiscais_das_sessoes_pagas.sql` (teste `52_notas_fiscais_das_sessoes_pagas.test.sql`, 120 verificações, que
cobra a sessão pelo fluxo real `registrar_cobranca_sessao`):

- `vendas_nota` — uma linha por **cobrança**: ou `venda_id` (`on delete restrict`) ou `sessao_id` (`on delete cascade`), nunca os dois
  nem nenhum (`vendas_nota_de_uma_cobranca`); cada um é único. Chave própria `id`. `situacao` (`emitida` | `nao_precisa`),
  `numero_nota`, `data_emissao`, `motivo`, `observacao`, `marcado_por`, `marcado_em`. Restrições garantem que cada situação tem
  só os campos dela. Sem política e sem permissão direta: só as funções abaixo mexem. O nome da tabela vem da primeira versão, que só
  tinha vendas.
- `notas_planilhas_baixadas` — o registro de downloads (acima).
- Funções (`security definer`, só `authenticated`): `notas_do_mes(p_mes)`, `nota_anotar(p_venda, p_numero, p_data_emissao,
  p_observacao)`, `nota_nao_precisa(p_venda, p_motivo)`, `nota_desfazer(p_venda)`, `notas_das_vendas(p_ids)` (etiqueta em Minhas
  vendas e na Caixa do dia), `notas_pendentes_resumo()` (cartão da tela Hoje) e `notas_planilha(p_mes, p_profissional, p_somente_faltando,
  p_incluir_cpf)` (registra o download; recusa lista vazia com `nada_para_baixar`). O parâmetro `p_venda` e o campo `venda_id` do
  retorno guardam **o id da cobrança** (da venda ou da sessão); a lista traz `origem` (`venda` | `sessao`) e a sessão não traz `numero`.
  `notas_das_vendas` (etiqueta de Minhas vendas e da Caixa do dia) aceita **o id de uma venda ou o de uma sessão paga**; para a sessão, a
  primeira coluna devolve o id da sessão (a mesma convenção de `venda_id` acima). Quem não é o dono fiscal da cobrança recebe lista vazia.
- Erros em português na tela (`mensagemDeErro` em `src/lib/clinica/agendaClinica.ts`): `so_o_administrador`, `venda_nao_encontrada`
  ("Não encontrei essa cobrança…": a mesma resposta para cobrança que não existe e para cobrança de outra pessoa), `venda_nao_paga`
  ("Só cobranças pagas entram no controle de notas…"), `numero_nota_invalido`,
  `data_nota_invalida`, `observacao_longa`, `motivo_invalido`, `mes_invalido`, `lista_grande_demais`, `nada_para_baixar`.

## Código

- Regras puras (testadas sem tela): `src/lib/notasFiscais/` — `tipos.ts`, `meses.ts` (mês como texto `AAAA-MM-01`, sem depender do fuso
  do aparelho), `regras.ts` (totais em centavos, grupos, abas, formulário, lembrete), `contabilidade.ts` (mensagem à contabilidade),
  `planilha.ts` (linhas, colunas, resumo), `xlsx.ts` (o arquivo).
- Dados: `src/hooks/useNotasFiscais.ts` (React Query; só consulta para o administrador/solo), `src/hooks/useEhDonoFiscal.ts`.
  Quem mexe em dinheiro refaz a lista na hora (`invalidarAsNotas`): `useRegistrarCobranca`, **Financeiro › A receber** e o lote do convênio.
- Telas: `src/pages/NotasFiscais.tsx`, `src/components/notas/*`, `src/components/hoje/NotasFiscaisNaHoje.tsx`; a etiqueta fica em
  `src/pages/MinhasVendas.tsx`, `src/components/clinica/LinhaDaSessaoEmMinhasVendas.tsx`, `src/components/clinica/CaixaDoDia.tsx` e
  `src/components/clinica/LinhaDaSessaoNoCaixa.tsx`.
- Testes: `notasFiscaisRegras`, `notasFiscaisXlsx`, `notasFiscaisTela`, `notasFiscaisNaHoje`, `minhasVendasNotas`, `minhasVendasSessoes`,
  `caixaDoDiaNotas`, `caixaDoDiaSessoes`,
  `barraDeBaixoProfissional` (item do menu só para quem controla as notas) em `src/test/`.

## O que ficou de fora de propósito

- **Emitir a nota** (integração com prefeitura/emissor): não existe. O botão antigo **Emitir nota** saiu de Minhas vendas e, em 27/12/2026
  (decisão do Rafael), também da **Caixa do dia**. No mesmo dia foram **apagados do código**: `BotaoNotaFiscal.tsx`, o cartão **Nota fiscal**
  de Minhas vendas (`ConfigNotaFiscal.tsx`, com CNPJ, inscrição municipal, chave do emissor e a chave "Liberar o botão Emitir nota"),
  `src/lib/notaFiscal.ts` e o teste `notaFiscal.test.tsx`. O último commit que os contém é `202594a1`.
  Ainda em 27/12/2026 (decisão do Rafael) saiu também **a parte do servidor**, que nunca emitiu nada (o adaptador do emissor,
  `_shared/emissor-nfse.ts`, nunca foi concluído: `ADAPTADOR_PRONTO = false`) e estava **vazia em produção** (conferido no mesmo dia: 0 cadastros
  fiscais, 0 chaves de emissor, 0 notas, nenhuma chamada à função, nenhum agendamento que a citasse): a função de borda `emitir-nota-fiscal`, as
  tabelas `nota_fiscal_config` e `notas_fiscais` e as funções `nota_fiscal_config_ler`, `nota_fiscal_config_salvar` e
  `nota_fiscal_config_salvar_token`. Tabelas e funções saem pela migração `20261227210000_remove_emissor_nota_fiscal_antigo.sql`, que **para sem
  apagar nada** se alguma das duas tabelas tiver linhas; a função de borda sai pelo passo **Remove retired edge functions** do deploy do Supabase
  (ver `docs/ci-ajustes-deploy-supabase.md`). O último commit que contém o emissor antigo é `d7d690c9`.
  **Ficam** `dono_do_cadastro_fiscal()` e `emissor_da_venda()`, da migração `20261214130000_nota_fiscal_preparacao.sql` (que continua no
  histórico): o controle novo usa as duas. Não apague.
- **Conferir se a nota existe** ou se o número está certo: o app só guarda o que foi digitado.
- **`pagamentos_paciente`** (livro de pagamentos manuais, vazio hoje) não entra na lista, para não contar duas vezes.
- Decidir pelo cliente se a nota do **convênio** é do convênio: a sessão de convênio paga aparece na lista e a pessoa dispensa.
- Aviso por WhatsApp ou e-mail de nota faltando: só o cartão na tela Hoje.
