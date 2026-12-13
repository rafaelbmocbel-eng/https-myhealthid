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
  o texto pode (e deve) dizer isso.

## O que está no ar hoje e não cobre isso

Nenhum texto atual menciona atendimento em equipe. Dois pontos dizem o contrário
do que o prontuário compartilhado faz:

- Termo (longo) — "Seus dados pessoais NÃO serão compartilhados com terceiros, exceto…"
  e "Os dados serão utilizados **exclusivamente** para…".
- Política de Privacidade §5 — só o "profissional de saúde vinculado a você" tem acesso.

Por isso os textos precisam mudar **antes** de convidar profissionais reais para
uma clínica. Hoje não há clínica em produção.

## Redação proposta (ainda NÃO aplicada)

### Termo de consentimento — troca do item 3

```
3. QUEM TEM ACESSO AOS SEUS DADOS
Seu atendimento é interdisciplinar: profissionais de saúde de diferentes áreas
trabalham em conjunto no seu cuidado. Para que cada um enxergue você como uma
pessoa única, e não apenas a sua queixa, os profissionais da equipe que cuida de
você consultam o seu histórico clínico, cada um dentro da sua área de atuação.
A recepção e a administração não têm acesso ao seu histórico clínico.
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
  cuidado. A recepção e a administração não têm acesso ao histórico clínico;".
- Atualizar a data de "Última atualização".

### Termos curtos de uma linha (cadastro rápido)

"Autorizo o tratamento dos meus dados pessoais e de saúde para o meu cuidado em
saúde, inclusive por profissionais de outras áreas que participem do meu
atendimento, conforme a LGPD."

## Onde aplicar quando o Rafael aprovar

- `src/components/prontuario/TermoConsentimentoLGPD.tsx` e
  `src/components/paciente/PacienteConsentimentoLGPD.tsx` — as duas têm o mesmo
  texto duplicado; ideal é uma constante única. Subir a versão do termo para `1.1`.
- `src/pages/Aplicacoes.tsx` (termo curto e `lgpd_versao`) e
  `src/pages/Pacientes.tsx` (dois termos curtos e `lgpd_versao`).
- `src/pages/Privacidade.tsx` (e a data em `Termos.tsx`, se mudar).
- O texto já assinado de cada cliente fica como foi assinado (versão 1.0).

## Para o advogado / DPO decidir

1. Quem é o **controlador** quando há uma clínica com vários profissionais — hoje
   a política tem só o campo em branco `[RAZÃO SOCIAL / NOME DO RESPONSÁVEL]`.
2. Clientes que já assinaram a versão 1.0 precisam de **novo aceite** antes de
   outros profissionais lerem o histórico deles?
3. O acesso é da equipe inteira, não por cliente. Vale **registrar quem leu o quê**
   (trilha de acesso) para poder responder ao titular?
