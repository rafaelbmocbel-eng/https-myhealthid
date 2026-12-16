# LGPD — como falar do acesso da equipe aos dados do cliente

Decisão do Rafael (13/12/2026), válida para termo de consentimento, política de
privacidade, telas e mensagens que falem de LGPD:

> No LGPD **não** se diz que os dados são para a clínica. O serviço é
> interdisciplinar, e isso é o que trata melhor a individualidade do cliente.

## Regra de redação

- **A finalidade é o cuidado do cliente**, feito por uma equipe interdisciplinar
  que trabalha em conjunto. O motivo do acesso é enxergar a pessoa inteira, não
  apenas a queixa.
- **Nunca** escrever "seus dados pertencem/são da clínica", "a clínica tem acesso"
  ou "dados para a clínica". Quem acessa são **os profissionais de saúde que
  cuidam de você**, cada um dentro da sua área.
- Não prometer o que o sistema não faz. Hoje todo profissional da equipe lê o
  histórico de todos os clientes da equipe (decisão do Rafael); então o texto
  descreve "a equipe que cuida de você", e **não** "somente o profissional que
  te atende em cada consulta".
- Recepção e administrador só administrativo **não** leem o histórico clínico;
  o texto diz isso como "quem atua apenas na recepção ou na administração", porque
  o administrador que também atende lê o histórico como profissional.

## Situação: aplicado em 13/12/2026 (termo versão 1.1)

Antes, nenhum texto falava de atendimento em equipe, e dois diziam o contrário do
que o prontuário compartilhado faz ("NÃO serão compartilhados com terceiros" e só o
"profissional vinculado a você" tem acesso). O Rafael aprovou a redação abaixo e ela
está no ar. A fonte única do texto e da versão é `src/lib/lgpd/termo.ts`.

Quem mudar o termo precisa mudar **juntos**: esse arquivo, a edge function
`register-patient` e a função do banco `salvar_cadastro_paciente_autenticado`
(nova migração). `src/test/lgpdTermo.test.ts` barra qualquer diferença entre eles.

## Redação aplicada

### Termo de consentimento — troca do item 3

```
3. QUEM TEM ACESSO AOS SEUS DADOS
Seu atendimento é interdisciplinar: profissionais de saúde de diferentes áreas
trabalham em conjunto no seu cuidado. Para que cada um enxergue você como uma
pessoa única, e não apenas a sua queixa, os profissionais da equipe que cuida de
você consultam o seu histórico clínico, cada um dentro da sua área de atuação.
Quem atua apenas na recepção ou na administração não tem acesso ao seu histórico clínico.
Seus dados pessoais NÃO serão compartilhados com ninguém fora do seu cuidado, exceto:
• Quando necessário para cumprimento de obrigação legal ou regulatória
• Mediante nova autorização específica do titular
• Para proteção da vida ou da incolumidade física do titular ou de terceiro
```

No item 2 (finalidade), acrescentar: "• Cuidado interdisciplinar, para considerar
a sua individualidade em todas as áreas que participam do seu atendimento".

### Política de Privacidade

- §2.1: "Vínculo com os profissionais de saúde que cuidam de você, quando aplicável."
- §3: acrescentar "Permitir o cuidado interdisciplinar, para que os profissionais
  que atendem você considerem a sua individualidade como um todo;".
- §5: trocar o primeiro item por "**Profissionais de saúde que cuidam de você:**
  quando o seu atendimento é interdisciplinar, os profissionais da equipe têm
  acesso ao seu histórico clínico, cada um dentro da sua área, para o seu
  cuidado. Quem atua apenas na recepção ou na administração não tem acesso ao
  histórico clínico;".
- Atualizar a data de "Última atualização".

### Termo curto de uma linha (cadastro, portal e cadastro rápido)

"Autorizo o tratamento dos meus dados pessoais e de saúde para o meu cuidado em
saúde, inclusive por profissionais de outras áreas que participem do meu
atendimento, conforme a LGPD."

## Onde está aplicado

- Front: `src/lib/lgpd/termo.ts` (texto e versão) usado por `TermoConsentimentoLGPD`,
  `PacienteConsentimentoLGPD`, `Aplicacoes`, `Pacientes`, `CadastroCliente`,
  `CompletarCadastro` e `CompletarCadastroPortal`; `src/pages/Privacidade.tsx`.
- Servidor: `supabase/functions/register-patient/index.ts` e a migração
  `20261213240000_lgpd_termo_cuidado_interdisciplinar.sql`.
- O texto já assinado de cada cliente fica como foi assinado (versão 1.0).
- Não há tela de novo aceite: quem já tem termo aceito não é chamado de novo
  (ver pergunta 2 abaixo).

## Para o advogado / DPO decidir

1. Quem é o **controlador** quando há uma clínica com vários profissionais — hoje
   a política tem só o campo em branco `[RAZÃO SOCIAL / NOME DO RESPONSÁVEL]`.
2. Clientes que já assinaram a versão 1.0 precisam de **novo aceite** antes de
   outros profissionais lerem o histórico deles?
3. O acesso é da equipe inteira, não por cliente. Vale **registrar quem leu o quê**
   (trilha de acesso) para poder responder ao titular?

## Quem entra no atendimento em equipe (decisão do Rafael, 14/12/2026)

- O cliente só entra na equipe da clínica (os outros profissionais passam a ver o prontuário) **depois de aceitar o
  termo atual (1.1)**. Quem decide isso é o banco (`carimbar_clinica`, migração `20261214160000_equipe_so_com_termo_atual.sql`).
- **Clientes antigos** do profissional continuam só dele. Quando um deles for ser atendido por outro profissional, ele
  aceita o termo atualizado nesse momento. O aceite pode ser pelo portal (o perfil do cliente pede de novo quando o
  aceite é de versão antiga) ou registrado pelo profissional com o cliente ("Aceitou comigo agora", no perfil do
  cliente). O aceite grava em `termos_consentimento`, e o cliente entra na equipe sozinho.
- Passar um cliente para outro profissional exige o termo atual (`clinica_passar_clientes`).
- **Clientes novos** já entram aceitando o termo atual e vão direto para a equipe.
- Mudar a versão do termo exige mudar também `termo_lgpd_atual_aceito` no banco (o teste `lgpdTermo` confere).

## Cliente na clínica x equipe ler o prontuário (decisão do Rafael, 16/12/2026)

Esta seção **substitui** a regra de 14/12 acima no ponto do carimbo; o resto (aceite do termo atual, passar cliente) continua.

- **Todo cliente de quem atende na clínica pertence à clínica** (`pacientes.clinica_id`), tenha ou não aceitado o termo atual. Os clientes antigos do administrador que atende foram trazidos de uma vez (migração
  `20261216100000_clientes_na_clinica_e_aceite_para_a_equipe.sql`). A clínica enxerga só o cadastro administrativo (nome, contato, convênio), por funções próprias (`clinica_clientes` e a busca de nomes parecidos).
- **Outro profissional só lê o prontuário** (cadastro completo e histórico clínico) **depois de o cliente aceitar o termo atual (1.1)**. Quem decide é o banco: `ids_clientes_da_minha_clinica()` e a política de leitura de
  `pacientes` conferem `termo_lgpd_atual_aceito`. O profissional que atende o cliente lê sempre o dele.
- Para abrir o prontuário à equipe: o cliente aceita pelo portal, ou o profissional registra "Aceitou comigo agora" no perfil do cliente (cartão "Atendimento em equipe").
- Isto não muda o texto jurídico (termo, política de privacidade): nada novo foi publicado. A Política ainda precisa do OK do Rafael para citar o assistente, a retenção de 12 meses e o áudio da voz.

## O cliente leva o histórico dele (decisão do Rafael, 16/12/2026)

"O histórico clínico é muito importante: o cliente pode levar para onde quiser, mesmo onde não usam o My Health ID."

- **Portal do cliente, em Perfil → "Levar meu histórico"**: PDF (para ler e imprimir) e arquivo JSON (para computador). Quem gera é o banco
  (`meu_historico_clinico()`, migração `20261216110000_meu_historico_clinico.sql`): só devolve o cadastro ligado à própria conta
  (`pacientes.user_id = auth.uid()`), sem parâmetro. Cada registro leva a data e o autor (nome, profissão e registro no conselho).
- É **cópia**: o original continua guardado onde o cliente foi atendido (guarda legal do prontuário).
- **Entra**: cadastro e o que o cliente declarou de saúde, notas do prontuário, diagnósticos, atestados, prescrições, documentos emitidos,
  história de vida, testes funcionais, sinais vitais, medidas do corpo, exames (valores lidos), evolução do MyID e termos aceitos.
- **Não entra**: campos internos (token do portal, pontos, tipo de conta, observações internas do cadastro), financeiro, mensagens, agenda,
  e arquivos (fotos e PDFs de exames). O PDF e a tela avisam o cliente sobre os arquivos.
- Não depende do aceite do termo de equipe nem de o cliente continuar na clínica: é o dado do próprio cliente.
- **Ainda falta**: cópia para o cliente que não tem acesso ao portal (o profissional gera depois de confirmar quem é); link temporário para
  outro profissional ler sem conta; registro de cada cópia gerada; e o advogado conferir o que exatamente entra (por exemplo, anotações
  pessoais do profissional) e como identificar o cliente.
- **Exportar dados do profissional** (`/configuracoes/exportar`) leva só o que é dele: os clientes que atende e o que ele mesmo escreveu.
  O histórico de cliente de colega da clínica, que a equipe pode ler no aplicativo depois do aceite, não vai nesse arquivo.

