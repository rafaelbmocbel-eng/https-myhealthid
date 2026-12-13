// Texto e versão do termo de consentimento LGPD. A regra de redação está em docs/lgpd-cuidado-interdisciplinar.md:
// o acesso da equipe se justifica pelo cuidado interdisciplinar do cliente, nunca por "dados da clínica".
// O servidor repete o termo curto e a versão (edge register-patient e a função
// salvar_cadastro_paciente_autenticado); src/test/lgpdTermo.test.ts barra qualquer diferença entre eles.
export const TERMO_LGPD_VERSAO = '1.1';

export const TERMO_LGPD_CURTO =
  'Autorizo o tratamento dos meus dados pessoais e de saúde para o meu cuidado em saúde, inclusive por profissionais de outras áreas que participem do meu atendimento, conforme a LGPD.';

export const TERMO_LGPD_PADRAO = `TERMO DE CONSENTIMENTO PARA TRATAMENTO DE DADOS PESSOAIS

Em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 - LGPD), este termo visa obter o seu consentimento livre, informado e inequívoco para o tratamento dos seus dados pessoais.

1. DADOS COLETADOS
Serão coletados e tratados os seguintes dados pessoais:
• Dados de identificação: nome, CPF, data de nascimento, gênero, endereço, telefone, e-mail
• Dados de saúde: histórico clínico, avaliações físicas, evolução terapêutica, dados de dor, funcionalidade, scores de avaliação
• Dados de uso: registros de sessões, diários de saúde, respostas a questionários

2. FINALIDADE DO TRATAMENTO
Os dados serão utilizados exclusivamente para:
• Prestação de serviços de saúde e acompanhamento terapêutico
• Cuidado interdisciplinar, para considerar a sua individualidade em todas as áreas que participam do seu atendimento
• Registro e manutenção de prontuário clínico conforme legislação vigente
• Comunicação sobre agendamentos, lembretes e orientações
• Análise de evolução clínica e elaboração de relatórios de tratamento

3. QUEM TEM ACESSO AOS SEUS DADOS
Seu atendimento é interdisciplinar: profissionais de saúde de diferentes áreas trabalham em conjunto no seu cuidado. Para que cada um enxergue você como uma pessoa única, e não apenas a sua queixa, os profissionais da equipe que cuida de você consultam o seu histórico clínico, cada um dentro da sua área de atuação. Quem atua apenas na recepção ou na administração não tem acesso ao seu histórico clínico.
Seus dados pessoais NÃO serão compartilhados com ninguém fora do seu cuidado, exceto:
• Quando necessário para cumprimento de obrigação legal ou regulatória
• Mediante nova autorização específica do titular
• Para proteção da vida ou da incolumidade física do titular ou de terceiro

4. ARMAZENAMENTO E SEGURANÇA
Os dados serão armazenados em ambiente digital seguro, com criptografia e controles de acesso, pelo prazo mínimo de 20 anos conforme exigência do CFM/COFFITO para prontuários de saúde.

5. DIREITOS DO TITULAR
Você tem direito a:
• Confirmar a existência de tratamento de seus dados
• Acessar, corrigir ou atualizar seus dados
• Solicitar anonimização, bloqueio ou eliminação de dados desnecessários
• Revogar este consentimento a qualquer momento
• Solicitar portabilidade dos dados

6. REVOGAÇÃO
Este consentimento pode ser revogado a qualquer momento, mediante solicitação formal ao profissional responsável, sem prejuízo da legalidade do tratamento realizado anteriormente.`;
