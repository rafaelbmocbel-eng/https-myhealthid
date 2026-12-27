# Assistente virtual da agenda (equipe da clínica e profissionais)

Ajuda quem cuida de uma agenda a achar cliente, ver horário livre, marcar, remarcar, cancelar e preparar mensagem. Existem dois escopos:
**a clínica** (administrador e Recepção, agenda de todos os profissionais) e **o profissional** (só a própria agenda e os próprios clientes, com ou sem clínica).
Este arquivo guarda o que o Rafael decidiu e o que já existe. **As etapas 1 e 2 (consultar e preparar marcação, remarcação ou cancelamento para a pessoa confirmar) estão prontas.** O assistente aparece como **balão flutuante** (ícone ✨ no canto) em todas as telas do profissional, com conversa por texto ou **por voz**; também existe em tela cheia em `/assistente` (`/assistente-clinica` continua funcionando) e no botão "Assistente" da Agenda.

## Decisões do Rafael

- **IA:** a mesma chave Gemini que o app já usa (conta **paga**; o plano grátis do Google pode usar o conteúdo para melhorar
  produto e tem limite baixo, por isso não serve). Modelo leve (o do bot, `gemini-3.1-flash-lite`). Cada conversa custa
  menos de R$ 0,01.
- **Quem decide é o servidor, não a IA.** A IA só entende o pedido e escreve o texto. Busca de cliente, horário livre e
  conflito de horário são feitos no banco, com as mesmas regras da agenda.
- **Nome igual ou parecido pede confirmação.** O assistente lista os candidatos só com dado administrativo (final do telefone,
  profissional, última consulta) e pergunta qual é antes de marcar. O mesmo aviso vale ao cadastrar cliente novo (cadastro
  duplicado).
- **Custo por clínica:** usa a medição que o app já tem (`logUsoIA`, tabela `ai_usage_log`), com teto por clínica.

## Um endereço por clínica, vários setores

Decisão do Rafael (15/12): cada clínica atende **num endereço só** (o cadastrado em Minha Clínica, coluna `clinicas.endereco`),
e as agendas de todos os profissionais são desse endereço. O que divide o espaço são os **setores**: musculação, pilates,
hidroterapia, consultórios médicos, nutrição etc. No banco e no código o setor se chama "local" (`clinica_locais`,
`agendamentos.local_id`); na tela é sempre "setor". O endereço por setor não é mais usado.

- O administrador cadastra os setores e diz em quais cada profissional atende (Minha Clínica).
- Quem atende em mais de um setor precisa dizer o setor ao marcar (o servidor devolve `local_obrigatorio`); com um setor só,
  ele é preenchido sozinho. Quem não tem setor marcado pode usar qualquer setor ativo.
- O assistente pergunta o setor quando faltar e pode filtrar horários livres por setor ("tem horário na hidroterapia?").

Na Agenda da clínica (administrador e recepção):

- **Horários livres:** com 2 ou mais setores ativos aparece o filtro "Setor" (manda `p_local` para `clinica_horarios_livres`; sem
  filtro a chamada não leva setor). Ao lado do nome de cada profissional aparecem os setores em que ele tem horário
  (`locais` devolvido pelo servidor em cada horário). Ao clicar num horário, o setor filtrado já vem escolhido no formulário.
- **Marcar:** o formulário mostra o setor só quando há setor possível. Por horário livre valem os setores que o servidor
  listou para aquele horário; na marcação manual, os setores ativos em que o profissional atende. Com mais de um e nenhum
  escolhido o botão "Marcar" fica desligado. O servidor confere de novo (`local_obrigatorio`, `profissional_fora_do_local`).
  Trocar o profissional limpa o setor escolhido.
- **Remarcar:** só muda o setor se a pessoa mudar. Marcação num setor que foi desativado continua aparecendo e pode ser remarcada
  sem trocar de setor. Marcação antiga sem setor, de profissional com mais de um setor, pede para escolher.
- **Agenda do dia:** cada marcação mostra "Setor X"; com 2 ou mais setores ativos há abas "Todos os setores / cada setor".

## Nome da clínica

Pedido do Rafael (27/12): o administrador muda o nome da clínica em Minha Clínica (cartão "Nome da clínica", logo abaixo do
topo). Só o administrador vê o campo e consegue gravar (política "Dono gerencia sua clinica"); a equipe lê o nome no topo da
página. O banco exige de 1 a 80 letras (`clinicas_nome_tamanho`, migração `20261227130000`); a tela tira espaços das pontas,
junta espaços repetidos e não deixa salvar em branco. Se o banco não alterar linha nenhuma (quem não é o administrador), a tela
avisa "Só o administrador da clínica pode mudar o nome".

O nome da clínica (`clinicas.nome`, mostrado a toda a equipe e no convite) **não é** o nome dos PDFs: esse é a "Razão social"
de Configurações > Clínica (`config_clinica.razao_social`, de cada profissional). Os dois ficam separados porque a razão
social é o nome legal da empresa.

## Etapas

1. **Só leitura:** achar cliente, próximas consultas, horários livres por profissional e por setor.
2. **Prepara e a pessoa confirma:** marcar, remarcar e cancelar. O assistente monta, mostra o resumo e só grava depois do "ok".
3. **Mensagem de WhatsApp:** escreve o rascunho, mostra quem vai receber e só envia depois do "ok". Envio em massa continua
   pelo fluxo de campanhas que já existe. WhatsApp **por clínica** é uma entrega posterior.
4. **Autonomia (opcional):** desligada por padrão, com limites e desfazer.

## Regras de segurança e LGPD

- Roda com o login de quem está usando (as regras de acesso do banco valem; o assistente não vê mais que a pessoa vê).
- Para a IA vai **só dado administrativo**: nome, telefone, horário, profissional, setor. Nada clínico (prontuário, queixa,
  exame, medicação).
- Todo pedido fica registrado: quem pediu, o quê e o que foi gravado.
- Nada é gravado nem enviado sem confirmação humana (etapas 2 e 3).
- Cliente só é marcado pela clínica se já aceitou o termo atual do atendimento em equipe (o banco só carimba a clínica no cliente
  que aceitou). Se não aceitou, o assistente avisa e manda pedir o aceite.

## O que já existe no servidor (migração `20261215100000`)

- `clinica_horarios_livres(profissional, local, de, ate, limite)`: horários livres de quem atende, por profissional e local.
  Regras da agenda: dias da semana (objeto ou lista), turnos do dia ou horário corrido, duração + intervalo, vagas por horário,
  bloqueio fecha o horário, cancelado libera, conflito por **sobreposição** (o bot atual olha só o início), fuso de São Paulo,
  nunca horário que já passou. Período até 32 dias, até 500 linhas. Não devolve dado de cliente.
- `clinica_agendar_para(profissional, cliente, inicio, local, tipo, observacoes)`: marca no horário livre com trava por
  profissional, confere cliente da clínica, cliente já ocupado no mesmo horário, e exige o local quando o profissional atende em
  mais de um (a mesma regra da tela da agenda). Avisa o profissional.
- Quem chama: administrador ou Recepção (`clinica_que_agendo()`). Profissional comum, quem atende sozinho e visitante são barrados.

## Nome igual ou parecido (migração `20261215110000`)

- `clinica_clientes_parecidos(nome, sobrenome, ignorar, limite)`: lista os clientes **da clínica de quem chama** com nome igual ou
  parecido, até 20 por consulta. Quem chama: administrador, Recepção ou profissional que atende (quem atende sozinho e visitante
  são barrados). Devolve só cadastro administrativo: nome, telefone, nascimento, profissional, ativo/inativo, situação do cadastro.
- A comparação tira acento e "da/de/do/das/dos/e" e diz o motivo: `igual`, `grafia_parecida` (uma letra errada, nome com 4+
  letras), `nome_a_mais_ou_a_menos` (o menor tem 2+ nomes), `iniciais` ("Maria A Silva") e `outra_ordem`. Um nome só ("Ana") só casa
  com outro igual, para não listar todas as Anas. Ordem do resultado: igual, escrita parecida, nome a mais ou a menos, inicial,
  outra ordem.
- Na tela: ao cadastrar cliente novo (cadastro completo e rápido em Pacientes, e o cadastro rápido em Aplicações) abre o aviso
  "Já existe cliente com esse nome / Existe cliente com nome parecido", com os dados para reconhecer a pessoa. O profissional escolhe
  "Voltar e conferir" ou "É outra pessoa, cadastrar". O aviso nunca trava o cadastro: quem atende sozinho, falha de rede ou
  espera maior que 4 segundos seguem sem aviso. Editar cliente que já existe não confere nome.
- O assistente vai usar a mesma função para perguntar "qual destes?" antes de marcar.

## O assistente (migração `20261215130000`, função de borda `assistente-clinica`, tela `/assistente-clinica`)

**Quem usa:** administrador e Recepção (`clinica_que_agendo()`). Profissional comum vê um aviso e um link para a Agenda da clínica.

**Como funciona um pedido**

1. A tela manda a mensagem (até 2000 letras) e as últimas falas da conversa para a função `assistente-clinica`, com o login de quem está usando.
2. A função abre o pedido no banco (`assistente_iniciar_pedido`). É aqui que o teto é conferido. Se estourou, a IA nem é chamada.
3. A IA (`gemini-3.1-flash-lite`, mesma chave `GEMINI_API_KEY`) recebe a data de hoje, a equipe e os setores, e pode chamar 7 ferramentas:
   `buscar_cliente`, `clientes_parecidos`, `agenda_do_periodo`, `horarios_livres` e as três que só preparam: `propor_marcacao`, `propor_remarcacao`
   e `propor_cancelamento`. Cada ferramenta chama a função
   do banco que já existe (as mesmas regras da agenda). No máximo 6 voltas, 4 ferramentas por volta, 3 propostas por pedido e 100 segundos.
4. `propor_marcacao`, `propor_remarcacao` e `propor_cancelamento` **não mexem na agenda**: guardam uma proposta (`clinica_assistente_acoes`,
   vale 15 minutos) e a tela mostra um cartão. Marcação: cliente, profissional, dia e hora, setor e tipo. Remarcação: cliente,
   profissional ("Anterior → Novo" quando troca), **De** e **Para**, setor. Cancelamento: cliente, profissional, quando, setor.
5. Só o botão **"Confirmar marcação"**, **"Confirmar remarcação"** ou **"Confirmar cancelamento"** (feito pela pessoa, na tela) chama
   `assistente_confirmar_acao`. Marcação usa `clinica_agendar_para` com todas as conferências da agenda (conflito, setor, cliente da
   clínica, termo aceito). Remarcação e cancelamento são descritos abaixo. Se algo mudou nesse meio tempo, a proposta fica como
   "falhou" e o cartão explica. "Descartar" chama `assistente_cancelar_acao`.
6. A função de borda não tem a chave de serviço e **nunca** confirma nem cancela proposta; só o login da pessoa faz isso.

**Remarcar e cancelar (migração `20261215190000`, teste `26_assistente_remarcar_cancelar.test.sql`)**

- Funções do banco (só para quem está logado; fechadas ao anônimo): `assistente_propor_remarcacao(pedido, consulta, novo_início,
  profissional?, setor?)` e `assistente_propor_cancelamento(pedido, consulta)`. A restrição de `tipo` das propostas agora aceita
  `marcar`, `remarcar` e `cancelar`.
- **Só mexe em consulta** que é da clínica, está **confirmada ou pendente**, **ainda não passou** e **tem cliente** que é da clínica.
  Bloqueio, compromisso sem cliente, consulta que já passou, cancelada, concluída ou com falta o assistente não toca: o banco recusa e a
  IA manda a pessoa mexer direto na Agenda da clínica.
- **Remarcar** usa as mesmas regras de horário livre da marcação (grade do profissional, ocupação por sobreposição, setor, cliente sem
  outra consulta no mesmo horário) e pode trocar o profissional e/ou o setor. Se nada mudaria (mesmo profissional, horário e setor),
  devolve `sem_mudanca`.
- **Na hora de confirmar** o banco trava a consulta e **confere tudo de novo**: se o profissional ou o horário da consulta mudaram desde
  a proposta, devolve `consulta_mudou` (nada é alterado); se o horário novo foi ocupado, `horario_indisponivel`; se o cliente já tem
  outra consulta, `cliente_ocupado`. Só então remarca (muda profissional, início, fim e setor) ou cancela (`status = 'cancelado'`),
  como a Agenda da clínica já faz.
- **Aviso à equipe:** o profissional da consulta recebe uma notificação (`consulta_remarcada_pela_equipe` ou
  `consulta_cancelada_pela_equipe`); na troca de profissional avisa o novo e o antigo. Quem confirmou não é avisado de si mesmo, e uma
  falha na notificação não desfaz a remarcação.
- **Limite conhecido:** um horário novo que se sobrepõe ao da própria consulta não é listado como livre (ex.: adiantar 30 minutos
  numa consulta de 60). O assistente propõe outro horário livre.
- A IA não escreve o resumo do cartão (cliente, profissional, horários): quem escreve é o banco, com os dados da consulta.

**O que a IA vê:** só dado administrativo. De cliente: nome, final do telefone (4 últimos dígitos), ano de nascimento, se está ativo,
profissional. Da agenda: horário, profissional, cliente, situação e setor. Nunca e-mail, convênio, observações, valores, título de
consulta, telefone inteiro nem nada clínico. Erro técnico desconhecido não vai para a IA.

**Limites (decididos para proteger o custo; quem muda é só o administrador do sistema)**

- **300 pedidos por dia por clínica** (`clinicas.assistente_limite_diario`, de 0 a 5000; dia contado no horário de São Paulo). O
  administrador da clínica **não** consegue mudar esse número (o banco recusa).
- **60 pedidos por hora por pessoa.**
- Máximo de 10 propostas pendentes por pessoa.

**Registro de auditoria**

- `clinica_assistente_pedidos`: quem pediu, quando, a mensagem (até 500 letras), quais ferramentas foram usadas, tokens e erro.
- `clinica_assistente_acoes`: cada proposta, com os parâmetros, o resumo, o estado (`proposta`, `executada`, `cancelada`, `falhou`, `expirada`).
- Cada um vê as próprias linhas; o administrador da clínica vê as da clínica. Ninguém grava direto: só pelas funções do banco.
- O uso de IA também entra em `ai_usage_log` (`logUsoIA("assistente-clinica", …)`).
- **Prazo de guarda: 12 meses** (decisão do Rafael, 15/12/2026). A mensagem do pedido pode conter nome de cliente, e o resumo de cada
  proposta guarda o nome do cliente. Todo dia, às 03:17 de Brasília (06:17 UTC), o agendador do banco (`pg_cron`, job
  `assistente-apagar-registros-antigos`) chama `assistente_apagar_registros_antigos()`, que apaga os pedidos e as propostas com mais de
  12 meses (dia contado a partir de agora, não do início do dia). A consulta que uma proposta marcou continua na agenda: a proposta só
  aponta para ela. Uma proposta recente de um pedido apagado fica, só sem o vínculo com o pedido. A função devolve quantos pedidos e
  propostas apagou e só roda pelo agendador ou pelo administrador do sistema; nem o administrador da clínica nem o app a chamam.
  Teste: `supabase/tests/database/21_assistente_limpeza.test.sql`. Para mudar o prazo, é uma nova migração trocando o `interval '12 months'`.
  O texto da Política de Privacidade ainda não cita o assistente nem esse prazo: texto jurídico só com o OK do Rafael.

**O que a tela faz**

- Exemplos clicáveis, Enter envia, Shift+Enter quebra linha, máximo de 2000 letras.
- Cartão de confirmação com contagem de validade, estados "marcada/remarcada/cancelada", "descartada" e "recusada" (com o motivo em português).
  O botão de cancelamento é vermelho. Propostas antigas, sem o campo `acao`, são tratadas como marcação.
- Depois de marcar, remarcar ou cancelar, atualiza a agenda e os horários livres da clínica.
- O assistente avisa quando o nome é igual ou parecido (`clientes_parecidos`) antes de propor a marcação, e lembra que ainda precisa
  confirmar quando a IA dá a entender que já marcou.

## O assistente do profissional (migração `20261215210000`, mesma função de borda e mesma tela)

Pedido do Rafael em 15/12/2026: "Quero esse assistente para os profissionais também". Vale para quem atende em clínica **e** para quem atende sozinho
(hoje quase todos os usuários do app atendem sozinhos). A tela é a mesma (`/assistente`); ela escolhe o escopo pelo papel: administrador e
Recepção falam com a agenda da clínica, qualquer outro profissional fala com a própria agenda.

- **Quem usa:** quem tem perfil de profissional (`public.profiles`), que é o mesmo critério da `ProfessionalGuard`. Quem não tem perfil recebe `so_profissional` (42501).
  O administrador e a Recepção continuam no escopo da clínica (`clinica_que_agendo()` vem primeiro).
- **O que enxerga:** só os clientes do próprio profissional (`pacientes.terapeuta_id = auth.uid()`) e só a agenda dele (`terapeuta_id = auth.uid()`). Não há
  `profissional_id` para escolher. A consulta **continua com ele**: o assistente não passa consulta para outro profissional.
- **Funções do banco (todas só para quem entrou, o banco confere o perfil por dentro):** `assistente_meus_clientes`, `assistente_meus_parecidos`,
  `assistente_minha_agenda` (até 62 dias; a IA pede até 14), `assistente_meus_horarios`; propostas `assistente_propor_marcacao_propria`,
  `assistente_propor_remarcacao_propria` e `assistente_propor_cancelamento_propria`. A confirmação é a mesma `assistente_confirmar_acao`, que olha o escopo
  da proposta e confere tudo de novo na hora de gravar (horário, cliente, setor, `consulta_mudou`).
- **Setor:** quem atende em clínica segue as regras da própria Agenda (um setor entra sozinho; mais de um precisa dizer qual; setor onde não atende é recusado).
  Quem atende sozinho não tem setor.
- **Teto:** 100 pedidos por dia **por pessoa** (dia de São Paulo; o da clínica continua 300 por clínica), mais os 60 por hora e as 10 propostas esperando que já valiam para todos.
- **Série (consultas recorrentes):** remarcar ou cancelar muda **só aquela sessão**. A IA é instruída a avisar, o resumo da proposta traz `em_serie` e o cartão mostra
  "Consulta de uma série: muda só esta sessão, as outras continuam como estão". Para mexer na série toda, o profissional usa a Agenda.
- **Sem avisos a ninguém:** o profissional mexeu na própria agenda, então a proposta não gera notificação (a da clínica avisa o profissional da consulta).
- **Registro:** pedidos e propostas do profissional ficam **sem clínica** (`clinica_id` nulo, `escopo = 'proprio'`). Só o próprio profissional lê; o administrador da clínica
  **não** vê, nem os de quem é da clínica dele. Os mesmos 12 meses de guarda valem.
- **Dado que vai para a IA:** o mesmo que no escopo da clínica (nome, final do telefone, ano de nascimento nos "parecidos", horário e setor). Agora isso vale para os clientes de
  cada profissional. **A Política de Privacidade ainda não cita o assistente nem os 12 meses**: texto jurídico só com o OK do Rafael.
- **Testes:** `supabase/tests/database/27_assistente_profissional.test.sql` (estrutura, teto, leituras, propostas, confirmação, remarcar, cancelar, registro);
  os testes 20 e 26 foram ajustados ao novo comportamento (o profissional comum agora abre pedido no escopo próprio, e não confirma proposta da clínica).
- **Ainda não existe (profissional):** o aviso de série nos cartões do escopo da clínica, rascunho de WhatsApp e autonomia.

## Balão flutuante e voz (pedido do Rafael em 15/12/2026)

- **Onde:** `BalaoDoAssistente`, montado dentro do `AppLayout`. No celular o balão fica no canto de baixo à direita, logo acima da barra de navegação; no computador fica no canto de baixo à direita. O botão "+" de ações rápidas do celular (Novo Paciente, Nova Avaliação, Agenda Hoje, Eventos) foi retirado a pedido do Rafael em 16/12/2026; no computador as ações rápidas continuam no topo da tela.
  Não aparece em `/crm`, `/pacientes…` e `/configuracoes…` (cobriria o campo de mensagem e as barras de salvar) nem em `/assistente` (a própria conversa).
- **Painel:** abre uma janela de conversa sem sair da página (celular: quase tela cheia; computador: 400×600). Esc ou X fecham; o botão de setas (⤢) abre em tela cheia;
  "Conversa nova" limpa a conversa. **A conversa e o painel aberto sobrevivem à troca de página** (a conversa mora em `lib/clinica/balaoDoAssistente.ts`, fora das telas).
- **Voz:** toca no microfone e fala o pedido. Para enviar sem tocar em mais nada, a pessoa **termina com "por favor, faça isso"** (também vale "faça isso, por favor", "por favor, pode fazer isso" e variações com "faz");
  tocar de novo no microfone (o quadrado) continua enviando. A frase só vale no **fim** do que foi dito (`lib/clinica/fraseDeEnvio.ts`): no meio do pedido ela é parte do pedido. Enquanto grava, a tela olha o texto
  que já foi transcrito ao vivo; ao ver a frase no fim, para a gravação, e o pedido segue **sem** a frase. Sem a transcrição ao vivo (navegador sem Web Audio) só vale o quadrado, e a tela avisa só isso.
  Se a pessoa disser apenas a frase, nada é enviado e o assistente explica. A frase só **envia o pedido**: confirmar a marcação continua sendo o clique em Confirmar no cartão (confirmar por voz não existe).
  É o mesmo ditado que o app já usa em outras telas (`useSpeechToText`): a gravação é cortada nas pausas e
  transcrita pela função `transcrever-audio` (Whisper no Groq, com o Gemini de reserva), que **só devolve o texto e não guarda o áudio**. O texto transcrito vai como pedido e aparece
  na conversa, então a pessoa vê o que foi entendido. Nada muda na agenda sem o clique em Confirmar no cartão, então um erro de transcrição não vira consulta marcada.
  Sem suporte a gravação no aparelho o microfone some e o texto continua funcionando.
- **Dado que sai do aparelho por voz:** o áudio, com o que a pessoa falar (nomes de clientes, por exemplo), vai para o Groq/Gemini só para virar texto. A Política de Privacidade ainda não cita isso: texto jurídico só com o OK do Rafael.
- **Ainda não existe:** a resposta em voz alta (o assistente responde só por escrito).
- **Testes:** `src/test/balaoDoAssistente.test.tsx` (onde aparece, painel, conversa que continua, voz); a conversa em si é o componente `ConversaDoAssistente`, usado também pela tela cheia.

**Ainda não existe:** rascunho de WhatsApp (precisa do WhatsApp por clínica) e autonomia. Também ainda não existem "concluir" e
"marcar falta" pelo assistente.

## Frase de envio, respostas com as possibilidades e nomes mal ouvidos (pedidos do Rafael em 16/12/2026)

- **Erro meu, desfeito no mesmo dia (16/12/2026):** achando que a frase final demorava a ser ouvida, o assistente passou a cortar a fala em trechos curtos (`PERFIL_PEDIDO`, primeira pausa a partir de 1,5 s).
  Os registros da função `transcrever-audio` mostraram o efeito: os trechos enviados ao Whisper caíram de 4–6 s para cerca de 1 s e os textos viraram palavras soltas e inventadas
  (um pedido falado chegou ao assistente como "Póntumar, kata. E Todo mundo voou…"). Trecho curto não dá contexto ao Whisper: ele erra nome próprio e inventa. **O assistente volta a gravar como o ditado do resto do app**
  (`PERFIL_DITADO`: trechos de 4 s ou mais, cortados na pausa), e há um teste que impede o corte curto de voltar. A espera até a frase ser ouvida é de, no máximo, uns 4 s mais a ida ao servidor.
- **Voz errando nome:** a transcrição pode trocar, cortar ou separar nomes em palavras comuns. A instrução do assistente (regra 14 na clínica, 15 do profissional) manda **tentar cada parte do nome** (`buscar_cliente`), usar `clientes_parecidos`,
  listar candidatos como possibilidades e, se não achar, dizer o que entendeu e pedir para repetir só o nome ou digitar. Nunca prepara marcação para nome que não bateu com certeza.
  **Não foi feito** (de propósito): passar nomes de clientes ao Whisper como "vocabulário" para ele acertar os nomes. Isso mandaria dados de clientes ao serviço de transcrição, além do áudio, e precisa do OK do Rafael (e da Política de Privacidade).
- **Frase de envio mais larga** (`lib/clinica/fraseDeEnvio.ts`): além de "por favor, faça isso" e "faça isso, por favor", vale "faça isto", "faça isso aí", "faça isso agora", "poderia fazer isso" e fechar com "obrigado(a)".
  Continua valendo só no **fim**: "para fazer isso por favor" (sem "pode/poderia") e a frase no meio do pedido não enviam.
- **Frase escrita ou ditada pelo teclado do celular:** terminar o texto da caixa com a frase também envia, depois de 1,2 s sem mudar o texto (`ESPERA_DA_FRASE_ESCRITA_MS`), para não cortar quem ainda escreve
  ("…por favor, faça isso amanhã às 9h" não envia). O pedido sai sem a frase; só a frase, sem pedido, não envia nada. Enviar pelo botão ou pelo Enter continua igual e cancela essa espera.
- **Possibilidades:** quando o pedido está incompleto ou tem mais de um caminho, o assistente **não responde só com uma pergunta**: consulta as ferramentas e lista as possibilidades reais, numeradas, no formato `1. texto`
  (regra "POSSIBILIDADES" em `_shared/assistente-clinica.ts`, regra 13 na clínica e 14 do profissional): horários livres do dia quando falta a hora, clientes com nome igual ou parecido, profissionais com horário livre
  (só na clínica), setores, consultas possíveis ao remarcar ou cancelar, e o que ele sabe fazer quando o pedido é vago ou algo que ele não faz. No máximo 6 por resposta.
- **Botões:** a tela transforma essa lista em botões (`opcoesDaResposta`, em `lib/clinica/assistente.ts`: só vale lista numerada a partir do 1, em ordem, com 2 ou mais linhas; no máximo 8). Tocar envia
  `Opção N: texto`. Só a **última** resposta mostra botões. Por voz, a pessoa diz o número ("a 2", "a segunda"): a lista vai no histórico da conversa e a instrução manda entender pela lista anterior.
- **O que não dá para testar daqui:** o comportamento real do modelo (se ele sempre segue o formato). Os testes automáticos cobrem o texto das instruções e a tela; ver o modelo respondendo exige um login de verdade.
- **Testes:** `src/test/assistentePossibilidades.test.tsx` (lista, botões, frase escrita, corte da voz), `fraseDeEnvio.test.ts` e `assistenteClinicaServidor.test.ts` (instruções).

## O administrador que também atende escolhe a agenda (migração `20261216090000`)

Caso real (16/12/2026): a cliente antiga do Rafael (termo 1.0) não aparecia no assistente. Pela regra de 14/12 (`20261214160000`), só ganhava o carimbo da clínica quem tinha aceitado o termo atual (1.1), e o
assistente do administrador usava só a agenda da clínica, que lê só cliente carimbado. **Depois disso o Rafael decidiu que todo cliente de quem atende pertence à clínica** (migração `20261216100000`, abaixo): os clientes
antigos dele foram trazidos para a clínica, e a escolha de agenda continua valendo (ex.: profissional que entrou depois e ainda não incluiu os clientes dele).

- `assistente_iniciar_pedido(p_mensagem, p_escopo default null)`: o escopo pode ser escolhido. `'clinica'` exige ser administrador ou recepção; `'proprio'` exige perfil de profissional; outro valor dá `escopo_invalido`.
  Sem escolha vale o critério de antes (administrador e recepção na clínica, os demais na agenda própria). A assinatura antiga (só a mensagem) saiu; a função de borda continua chamando só com a mensagem quando não há escolha.
- Só o **administrador que atende** (`clinicas.dono_atende`) tem as duas opções na tela: um seletor **Minha agenda | Clínica toda** no balão e na tela cheia. Abre em **Minha agenda**. A escolha fica guardada no aparelho
  (`lib/clinica/escopoEscolhido.ts`) e trocar começa uma conversa nova. Recepção, profissional e administrador que não atende não veem seletor e o pedido nem leva o escopo.
- Em **Minha agenda** o administrador acha os clientes dele (inclusive os antigos), com a mesma comparação de nomes do escopo da clínica ("Letícia Martins" acha "Letícia Saraiva Martins"), e marca na agenda dele.
  A consulta recebe o carimbo da clínica pelo gatilho de sempre (aparece na agenda da clínica); marcar consulta não muda o carimbo do cliente.
- Os tetos são separados: a agenda própria conta 100 pedidos por dia por pessoa; o teto da clínica só conta pedidos do escopo da clínica.
- Limite conhecido: em Minha agenda a consulta do administrador sai sem setor (ele não é profissional com setores); para marcar com setor, use Clínica toda.
- Testes: `supabase/tests/database/28_assistente_escolha_de_escopo.test.sql` e o bloco "administrador que também atende" em `src/test/balaoDoAssistente.test.tsx`.

## Todos os clientes na clínica, prontuário só com o aceite (migração `20261216100000`)

Decisão do Rafael (16/12/2026): "todos os clientes serão da clínica, eles podem ter origem de profissionais, porém uma vez que entrarem no aplicativo da clínica eles serão todos da clínica. Quando outro profissional
entrar no prontuário, o cliente deve dar o aceite do LGPD."

- **Pertencer à clínica** (`pacientes.clinica_id`) vale para todo cliente de quem atende na clínica, tenha ou não aceitado o termo atual. O carimbo não espera mais o aceite (cadastro novo, troca de profissional).
  É isso que o assistente do escopo **Clínica toda**, a lista de clientes da clínica, a busca de nomes parecidos e a recepção enxergam: só cadastro administrativo.
- **Ler o prontuário** (cadastro completo e histórico clínico) por outro profissional continua exigindo o aceite do termo 1.1: `ids_clientes_da_minha_clinica()` e a política de leitura de `pacientes` ganharam essa condição.
  O próprio profissional lê sempre os clientes dele; o aceite abre a leitura da equipe (pelo portal, ou "Aceitou comigo agora" no perfil do cliente).
- A carga única: a migração trouxe para a clínica os clientes e as consultas futuras do administrador que atende (`clinica_trazer_clientes_do_administrador`, função interna, que pula e conta quem der erro em vez de derrubar a migração).
  Para quem entrar depois, `incluir_meus_clientes_na_clinica()` faz o mesmo e devolve `{clientes, atendimentos, sem_termo}` (`sem_termo` = clientes que ainda precisam do aceite para a equipe ler).
- Testes: `supabase/tests/database/29_clientes_na_clinica_aceite_equipe.test.sql`.

## Falta

- ~~Agenda da clínica na tela~~ — feita: aba "Horários livres" na Agenda da clínica (filtro por profissional e período; marca pela função do servidor).
- ~~Setores na Agenda da clínica~~ — feito (filtro em Horários livres, escolha do setor ao marcar e remarcar, setor e abas na agenda do dia).
- ~~Busca de cliente com aviso de nome parecido~~ — feita (servidor e aviso no cadastro).
- ~~Endpoint do assistente com ferramentas, registro de uso e teto por clínica~~ — feito (etapas 1 e 2).
- ~~Tela do assistente~~ — feita.
- ~~Remarcar e cancelar pelo assistente~~ — feito (o assistente propõe, a pessoa confirma, o banco confere de novo).
- ~~Rotina para apagar pedidos antigos do registro~~ — feita (12 meses, todo dia às 03:17 de Brasília).
- ~~Assistente para o profissional (própria agenda, com ou sem clínica)~~ — feito.
- Texto da Política de Privacidade sobre o assistente e os 12 meses (precisa do OK do Rafael).
- Rascunho de mensagem de WhatsApp com aprovação (etapa 3, depende do WhatsApp por clínica).
- O bot de WhatsApp do cliente (`whatsapp-bot-reply`) tem a conferência de horário mais fraca (olha só o início, marca sempre 60
  min e não confere de novo na hora de gravar). Vale trocar pela função do servidor quando o WhatsApp por clínica entrar.
