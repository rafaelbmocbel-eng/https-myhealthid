# Assistente virtual da equipe da clínica

Ajuda quem cuida da agenda da clínica (administrador e Recepção) a achar cliente, ver horário livre, marcar e preparar mensagem.
Este arquivo guarda o que o Rafael decidiu e o que já existe no servidor. **Ainda não há tela do assistente.**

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

## Falta


- ~~Agenda da clínica na tela~~ — feita: aba "Horários livres" na Agenda da clínica (filtro por profissional e período; marca pela função do servidor).
- ~~Setores na Agenda da clínica~~ — feito (filtro em Horários livres, escolha do setor ao marcar e remarcar, setor e abas na agenda do dia).
- ~~Busca de cliente com aviso de nome parecido~~ — feita (servidor e aviso no cadastro).
- Endpoint do assistente (função de borda) com a ferramenta de cada etapa, registro de uso e teto por clínica.
- Tela do assistente.
- O bot de WhatsApp do cliente (`whatsapp-bot-reply`) tem a conferência de horário mais fraca (olha só o início, marca sempre 60
  min e não confere de novo na hora de gravar). Vale trocar pela função do servidor quando o WhatsApp por clínica entrar.
