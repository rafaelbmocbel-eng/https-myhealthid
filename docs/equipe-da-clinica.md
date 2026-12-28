# Equipe da clínica: acompanhar quem atende, combinado de pagamento e aceite do termo

Pedido do Rafael (28/12/2026): depois de adicionar mais um profissional à clínica, ele não acompanhava "as marcações de agenda,
os clientes novos, as avaliações feitas, as vendas, a porcentagem de vendas" de cada pessoa. O desenho (visão da equipe, ficha da
pessoa, pedir o aceite do termo em lote) foi mostrado antes de construir e aprovado: "Pode fazer. Enquanto ao pagamento quero poder
escolher para cada profissional se será porcentagem, aluguel ou troca (por indicações de clientes)".

**A ideia:** uma área só do **administrador da clínica** com **números do trabalho** de cada pessoa da equipe, o **combinado de
pagamento** de cada profissional e uma tela para **pedir pelo WhatsApp o aceite do termo** dos clientes que ainda não aceitaram.
O app **não cobra nem paga ninguém** e **não mostra conteúdo do prontuário**: nem nome de cliente aparece nos números.

## Quem usa

Só o **administrador da clínica** (`papel = 'dono'` com clínica; no front, `useEhAdministradorDaClinica`). Profissional membro,
recepção e quem atende sozinho:

- não veem o item **Equipe da clínica** no menu (ícone `UsersRound`) nem o cartão **Acompanhar a equipe** em Minha Clínica;
- se abrirem o endereço à mão, leem "Esta página é do administrador da clínica." com o botão **Voltar para Hoje**, e **nenhuma
  pergunta** é feita ao servidor;
- no servidor, toda função daqui responde `so_o_administrador` (`42501`) a quem não administra uma clínica.

A busca global (`GlobalSearch`) **não** ganhou entrada para esta área, de propósito.

## Onde aparece

| Onde | O que mostra |
|---|---|
| Menu › **Equipe da clínica**, rota `/equipe-da-clinica` (`?p=hoje`, `?p=7dias`, `?mes=AAAA-MM`; sem nada = mês atual) | Visão geral da equipe. |
| Toque num cartão da pessoa, rota `/equipe-da-clinica/:userId` (mantém o período escolhido) | Ficha da pessoa, com o **Combinado de pagamento**. |
| Aviso "Pedir o aceite" ou botão **Pedir o aceite** na ficha, rota `/equipe-da-clinica/aceite-do-termo` (`?aba=`, `?filtro=`, `?prof=`) | Fila para pedir o aceite do termo pelo WhatsApp. |
| Minha Clínica › **Acompanhar a equipe › Abrir a equipe** | Atalho para a visão geral. |
| Minha Clínica, cartão logo abaixo do cabeçalho da clínica, **só para quem não é o administrador** | O **aviso ao profissional** sobre o que o administrador vê (seção "Aviso ao profissional", mais abaixo). |

## O que cada número quer dizer

As regras são as mesmas das outras telas, para os números baterem. O que entra em cada número é decidido **no servidor**
(migração `20261228160000`); a tela só soma, compara e escolhe o que mostrar (`src/lib/equipeDaClinica/regras.ts`).

| Número | Regra |
|---|---|
| **Consulta feita** | Atendimento **concluído** na agenda. |
| **Falta** | Atendimento em que o cliente faltou. **% de faltas** = faltas ÷ (feitas + faltas). |
| **Cancelada** | Atendimento cancelado. |
| **Por fazer** | Confirmado e que ainda não aconteceu. |
| **Sem baixa** | Confirmado de um **dia anterior a hoje** que ninguém concluiu nem marcou como falta (o de hoje ainda pode ser baixado). A tela avisa que os números ficam menores até a baixa ser dada. |
| **Avaliações feitas** | Atendimento concluído do tipo **primeira consulta** ou **reavaliação** (o tipo é o que a pessoa marcou na agenda). Enquanto a equipe marca quase tudo como retorno, este número parece baixo. |
| **Clientes novos** | Cadastrados no período, da pessoa, **não arquivados**. Cliente passado de outro profissional mantém a data antiga e não conta como novo. |
| **Clientes ativos** | Em acompanhamento: ativo, vínculo não encerrado e sem alta. |
| **Recebido** | **Vendas confirmadas** (pelo dia da venda) + **sessões cobradas na hora** (mesma regra da Caixa do dia: sem convênio, valor maior que zero), no horário de Brasília. Nada é somado duas vezes: a sessão paga na hora não vira venda. |
| **A receber** | Vendas pendentes. Não entra no recebido nem no ticket médio. |
| **Ticket médio** | Recebido ÷ (vendas confirmadas + sessões cobradas). |
| **Próximos 7 dias** | Consultas marcadas e horários livres; **agenda ocupada** = marcadas ÷ (marcadas + livres). A visão geral pede (`p_com_agenda_proxima = true`); o período de comparação não pede. |
| **Parte no recebido da equipe** | Recebido da pessoa ÷ recebido da equipe, em % inteiros que sempre fecham 100 (maior resto). |

Quem entra na lista e desde quando:

- o **administrador que atende** aparece com **tudo** o que fez (a clínica é a prática dele; o histórico anterior à clínica, sem o
  carimbo `clinica_id`, entra);
- os **demais profissionais** entram só a partir do dia em que **aceitaram o convite** (`aceito_em`): o que fizeram antes de
  entrar não é da clínica e não aparece;
- a **recepção** aparece à parte, com o que registrou (vendas e cobranças de sessão). Esses valores **já estão** no recebido de
  cada profissional e **não são somados de novo**. A recepção não tem ficha (não atende clientes).
- reservas feitas pela recepção **não** têm "quem criou" na agenda e, por isso, não dá para atribuí-las a quem marcou.

## A visão geral (`/equipe-da-clinica`)

1. **Período**: Hoje · 7 dias · Mês (com seta para o mês anterior e o próximo; o próximo fica desligado no mês atual). Endereço
   estranho cai no mês atual.
2. **Resumo do período**: Recebido pela equipe, Consultas feitas (com "N faltas (X%)"), Clientes novos, Avaliações feitas.
3. **Comparação** com o período de antes, do mesmo tamanho: no mês em andamento compara com o mês passado **só até o mesmo dia**
   ("+11% no recebido em relação a novembro, até o dia 28"); em 7 dias, com os 7 dias anteriores; em **Hoje** não compara.
   Se só a comparação falhar, os números do período continuam na tela, sem a frase.
4. **Próximos 7 dias**: "52 consultas marcadas · 34 horários livres".
5. **Quanto cada um recebeu**: barra dividida por pessoa. Sem nada recebido, a tela explica em vez de desenhar uma barra vazia.
6. **Precisa da sua atenção** (some quando não há pendência):
   - pessoa **sem horários de atendimento** (até 3 avisos, um por pessoa, com **Ver**; a partir de 4 vira um aviso só; para o próprio
     administrador, o botão **Configurar** leva a `/configuracoes`, onde ele abre **Agenda › Horários por Dia**);
   - consultas de dias anteriores **sem baixa** (até 3 pessoas, com **Ver**);
   - clientes **sem o aceite do termo atual** (botão **Pedir o aceite**).
7. **Pessoas da clínica**: um cartão por pessoa, do que recebeu mais para o que recebeu menos (empate: mais consultas feitas, depois
   a ordem do servidor, o administrador primeiro), com "(você)" no administrador e a recepção no fim. Etiquetas de cada pessoa:
   entrou há N dias (até 7), sem horários, % de faltas (amarela a partir de 20%), horários livres ou agenda cheia, registro
   profissional sem preencher ou sem verificar, termo novo (quantos clientes aceitaram) e o combinado de pagamento.
8. Equipe sem ninguém (nem recepção): "Ainda não há pessoas na equipe." com o botão **Ir para Minha Clínica**.

## A ficha da pessoa (`/equipe-da-clinica/:userId`)

Cabeçalho com nome, perfil, "desde" quando está na clínica e as etiquetas; depois, em cartões:

- **Primeiros passos** (só enquanto falta algo): convite aceito, registro profissional, horários de atendimento, registro
  verificado, primeiros clientes. Em "horários" há um **lembrete para copiar** com o primeiro nome da pessoa (se a área de
  transferência não deixar copiar, avisa e o texto continua na tela).
- **Agenda**: Feitas / Faltas / Canceladas / Por fazer, o aviso de **sem baixa**, as barras de consultas feitas **por semana**
  (só quando há mais de uma semana) e "Agenda N% ocupada" nos próximos 7 dias. Sem horários configurados, explica por que a agenda
  mostra zero.
- **Clientes**: ativos, novos, que sumiram, e "Aceitaram o termo atual: N de M". Botões **Pedir o aceite** (já filtrado por essa
  pessoa) e **Passar clientes** (Minha Clínica).
- **Avaliações e registros**: só quantidades (avaliações, exames e testes, evoluções escritas).
- **Dinheiro**: recebido, parte no recebido da equipe, vendas confirmadas, sessões cobradas na hora, a receber, ticket médio e
  vendas canceladas. Convênio fica de fora.
- **Combinado de pagamento** (não existe para o administrador consigo mesmo).

## Combinado de pagamento

O administrador escolhe, **para cada profissional**, um de três modelos (ou nenhum). É **só o controle dele**: o My Health ID
**não cobra nem paga ninguém** (a tela diz isso). Fica na tabela `clinica_combinados`, **separada** de `clinica_membros`, porque a
política "Membros leem equipe" deixa um colega ler a linha do outro e este dado é só do administrador. A tabela não tem política
nem permissão direta; só a função `clinica_definir_combinado` mexe nela. A coluna antiga `clinica_membros.comissao_percentual`
nunca foi usada e fica como está. O profissional **não** vê o próprio combinado (possível próximo passo).

| Modelo | Campos | O que a ficha mostra |
|---|---|---|
| **Porcentagem** | "Quanto fica com o profissional (%)", de 0 a 100 | A divisão do recebido do período: "Fica com o profissional (60%) · Fica com a clínica (40%)", em reais, em centavos fechados (meio centavo ou mais arredonda para cima para o profissional; o que sobra fica com a clínica). |
| **Aluguel** | Valor fixo por mês (R$), maior que zero | O valor mensal. O app **não registra** se o aluguel foi pago. |
| **Troca por indicações** | Meta de clientes novos por mês (opcional, inteiro de 1 a 1.000) | Quantos **clientes novos** a pessoa trouxe no período. Com meta e período de **um mês inteiro**, mostra "3 de 4 clientes novos" com barra (até 100%) e "meta atingida"; em Hoje e 7 dias só conta quantos vieram. |
| **Sem combinado** | — | Apaga o que estava salvo. |

Todos aceitam uma **observação** de até 300 letras. Detalhes de uso:

- aceita número do jeito brasileiro ("1.500,50", "60%", "R$ 800", "62,5");
- campo vazio, fora do limite ou fracionado mostra o motivo no campo e **não chama o servidor**; o servidor confere tudo de novo
  (`percentual_invalido`, `aluguel_invalido`, `meta_invalida`, `modelo_invalido`, `observacao_longa`);
- o botão **Salvar combinado** só liga quando há mudança de verdade; se o servidor recusar, a mensagem aparece e o que foi
  digitado continua nos campos;
- quando a pessoa sai da clínica, o combinado some junto (gatilho em `clinica_membros`).

"Porcentagem" foi entendida como a parte que **fica com o profissional** (a tela mostra as duas partes para não haver dúvida). Se
o Rafael quiser o contrário (porcentagem da clínica), é uma troca de rótulo e de conta em `combinado.ts`.

## Pedir o aceite do termo (`/equipe-da-clinica/aceite-do-termo`)

O aceite do **termo atual (v1.1)** é o que deixa a equipe ler o prontuário e receber um cliente de outro profissional. Hoje de
quase todos os clientes ele ainda falta, e o administrador precisa ver **quem** falta, **de quem** é o cliente e pedir pelo WhatsApp.

- Só entram **clientes em acompanhamento** (ativos, vínculo não encerrado, sem alta) cujo responsável atende na clínica. Cliente
  arquivado, encerrado ou com alta fica de fora. O que ainda não tem o carimbo da clínica entra só quando é cliente do próprio
  administrador (o aceite é o que coloca o cliente na clínica).
- **Resumo**: "Já aceitaram o termo atual: N de M" com barra, "Ativos sem aceite", "Desses, com telefone", "Com consulta marcada" e
  quantos pedidos foram enviados nos últimos 7 dias.
- Abas **Faltam aceitar** e **Já aceitaram** (quem já aceitou pode ser passado para outro profissional: link **Passar**). Filtros
  de quem falta: Todos os ativos, Com consulta marcada, Atendidos nos últimos 60 dias, Sem telefone (em "Já aceitaram" não há o
  de telefone); e um seletor de **profissional** (só aparece com mais de uma pessoa na lista). Tudo fica no endereço (`aba`,
  `filtro`, `prof`) e mudar um filtro desmarca a seleção.
- A lista vem **30 por vez** ("Mostrando 30 de 418 · ver mais"), dos atendidos mais recentemente para os mais antigos (é com quem
  o termo faz falta agora). O telefone **só vai para a tela de quem falta aceitar** e só aparece dentro da fila do WhatsApp, nunca
  na lista.
- **Marcar os 20 primeiros** pula quem não tem telefone e quem recebeu pedido há **menos de 7 dias** (para ninguém receber dois
  seguidos); essas linhas já vêm sem marca e explicam o porquê ("Sem telefone", "Pedido há 2 dias").
- **Pedir o aceite (N) pelo WhatsApp** abre uma **fila, um cliente por vez**: nome, telefone e a mensagem pronta com o primeiro
  nome. **Abrir o WhatsApp** abre a conversa **do aparelho de quem administra** (o servidor **não envia nada**) e só então anota
  "pedido enviado" para aquele cliente; **Pular este cliente** e **Parar por aqui** não anotam. Ao terminar: "Você abriu o
  WhatsApp para N clientes." (ou "Nenhum WhatsApp foi aberto."). Se o WhatsApp não abrir, a fila **não avança** e avisa; se abrir e
  o pedido não ficar anotado, avisa e segue.
- A mensagem é a que já existe (`mensagemPedidoDeAceite`, em `AtendimentoEmEquipeCard.tsx`): "Olá, {primeiro nome}! Atualizamos o
  termo de privacidade do seu atendimento. Agora o seu cuidado pode ser interdisciplinar, com profissionais de outras áreas da
  equipe que cuida de você. Para seguir, leia e dê o seu aceite no seu perfil: …" **Sem** dizer que os dados são "para a
  clínica" (regra do LGPD, ver `docs/lgpd-cuidado-interdisciplinar.md`).
- "Pedido enviado" é **só um registro** (quem pediu, quando, canal) na tabela `clinica_pedidos_aceite`; some junto com o cliente.
  Navegadores só deixam abrir uma janela por toque, por isso a fila é um cliente por vez.

## Aviso ao profissional (o que o administrador vê)

O profissional (e a recepção) precisa saber o que a administração enxerga do trabalho de cada pessoa. O Rafael aprovou o texto em
28/12/2026 ("Pode publicar o aviso") e ele é usado **sem mudar uma palavra**:

> Quem administra a clínica vê, de cada profissional, só números do trabalho: consultas, clientes novos, avaliações e valores.
> O conteúdo do prontuário não aparece.

- **Onde aparece:** em Minha Clínica, num cartão logo abaixo do cabeçalho da clínica, **só para quem não é o administrador**
  (`!equipe.clinica.sou_dono`). Quem entra por convite é levado para essa tela logo depois de aceitar. O administrador e quem
  ainda não tem clínica não veem o cartão. Não há aviso extra na tela de convite: ela segue sozinha para Minha Clínica em menos
  de 2 segundos, tempo curto demais para ler.
- **Onde fica o texto:** `src/lib/equipeDaClinica/aviso.ts` (`AVISO_AO_PROFISSIONAL`); o cartão é
  `src/components/clinica/AvisoAoProfissional.tsx`. É texto de privacidade: **só muda com o OK do Rafael**. O teste
  `minhaClinicaAvisoAoProfissional.test.tsx` guarda o texto aprovado e quebra se alguém mexer nele.
- **Não diz** que os dados são "para a clínica" (regra de LGPD do projeto; o teste também confere isso).
- **O que o aviso cobre:** os números desta área (consultas, clientes novos, avaliações e valores) e nada do prontuário. Se a
  área passar a mostrar outra coisa de cada pessoa, o aviso precisa ser revisto com o Rafael antes.

## Banco

| Função / tabela | Quem | O que faz |
|---|---|---|
| `clinica_definir_combinado(p_user, p_modelo, p_percentual, p_aluguel, p_meta, p_observacao)` | só o administrador | Grava, troca ou apaga (`'nenhum'`) o combinado; só para profissional ativo da clínica. |
| `clinica_equipe_resumo(p_inicio, p_fim, p_com_agenda_proxima)` | só o administrador | Uma linha por pessoa que atende, mais a recepção e o "hoje" do servidor. Período de até 93 dias (`periodo_da_equipe_invalido`). |
| `clinica_equipe_ficha(p_user, p_inicio, p_fim)` | só o administrador | A ficha de uma pessoa (`pessoa_invalida` se não atende na clínica). |
| `clinica_termo_resumo(p_profissional default null)` | só o administrador | Quantos aceitaram e quantos faltam (com telefone, com consulta, atendidos em 60 dias, sem pedido, pedidos em 7 dias) e a divisão por profissional (sempre inteira). |
| `clinica_clientes_termo(p_aba, p_filtro, p_profissional, p_limite 1–100, p_deslocamento)` | só o administrador | A lista paginada: `{ total, itens[] }`. Telefone só na aba `faltam`. |
| `clinica_registrar_pedido_aceite(p_paciente_ids uuid[])` | só o administrador | Anota "pedido enviado" e devolve quantos foram anotados. |
| tabelas `clinica_combinados`, `clinica_pedidos_aceite` | ninguém direto | RLS ligada **sem política** e sem permissão para `anon`/`authenticated`: só as funções acima mexem. |

Migrações: `20261228150000_equipe_combinado_de_pagamento.sql`, `20261228160000_equipe_numeros_da_clinica.sql`,
`20261228170000_equipe_aceite_do_termo_em_lote.sql` (cada uma traz o passo de **reverter** no cabeçalho). Testes de banco:
`55_equipe_combinado_de_pagamento.test.sql`, `56_equipe_numeros_da_clinica.test.sql`, `57_equipe_aceite_do_termo_em_lote.test.sql`.

## No front

- Regras puras (sem tela): `src/lib/equipeDaClinica/` (`tipos`, `periodos`, `regras`, `combinado`, `aceite`, `apresentacao`).
  `tipos.ts` **valida** a resposta do servidor; uma resposta que a tela não entende vira erro, nunca número errado.
- Leitura e escrita: `src/hooks/useEquipeDaClinica.ts` (as funções ainda não estão nos tipos gerados do Supabase, por isso a
  interface `BancoDaEquipe`) e `src/hooks/useEhAdministradorDaClinica.ts`.
- Telas: `EquipeDaClinica.tsx`, `EquipeDaPessoa.tsx`, `PedirAceiteDoTermo.tsx`; peças em `src/components/equipe/`.
- Rotas em `src/App.tsx` (a de `aceite-do-termo` vem **antes** de `:userId`), item de menu em `useItensDoMenu.ts`
  (`soParaAdministradorDaClinica`), atalho e aviso ao profissional em `MinhaClinica.tsx`, mensagens de erro em `agendaClinica.ts`.
- Testes: `equipeDaClinica{Tipos,Periodos,Regras,Combinado,Aceite,Apresentacao}.test.ts` (regras), `equipeDaClinicaTela.test.tsx`
  (visão geral, atenção, período, erros, ficha, combinado, recepção), `equipeDaClinicaAceiteTela.test.tsx` (aceite do termo e
  fila do WhatsApp), `minhaClinicaAtalhoDaEquipe.test.tsx`, `minhaClinicaAvisoAoProfissional.test.tsx` (aviso: texto exato, quem
  vê e quem não vê) e os casos novos de `barraDeBaixoProfissional.test.tsx` (menu).
  Dados inventados em `src/test/helpers/equipeDaClinicaFixture.ts`. Mutação nas regras e telas: 104 alterações propositais, todas
  pegas por algum teste, exceto uma **equivalente** (`e.resto > 0` em `partesDoRecebido`: as sobras somam um número inteiro, então a
  condição nunca muda o resultado).

## Limites desta entrega (para o Rafael decidir)

- **Aviso aos profissionais sobre o que o administrador vê**: publicado em 28/12/2026 com o texto que o Rafael aprovou (seção
  "Aviso ao profissional"). Ainda **não** aparece **antes** de a pessoa aceitar o convite: a tela de convite aceita sozinha e
  leva a Minha Clínica. Se o Rafael quiser que a pessoa leia e confirme **antes de entrar**, é uma tela nova no fluxo do convite
  e precisa de decisão do Rafael.
- **Troca por indicações**: o app **não tem** um campo de "quem indicou" entre profissionais e clínica. Por isso a troca conta, por
  padrão, os **clientes novos** da pessoa no período contra uma meta mensal opcional, mais uma observação livre. Se o Rafael
  quiser outro jeito de registrar indicações, é preciso combinar antes.
- **Aluguel**: o app guarda o valor combinado, não se foi pago.
- **Quanto sobra para a clínica** (soma de porcentagens, aluguéis e trocas) não existe ainda.
- O profissional **não vê o próprio combinado**.
- "Avaliações feitas" depende de a equipe marcar o **tipo** da consulta (primeira consulta ou reavaliação).
- O botão **Configurar** do aviso de horários só leva a `/configuracoes`: a aba é local da página e não é controlada pelo endereço.
- Vendas e sessões cobradas só aparecem a partir do momento em que existirem; sem movimento, os valores ficam em zero ou traço.
