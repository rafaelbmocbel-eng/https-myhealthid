# Painel do dono (admin.myhealthid.com.br)

Área só do dono do My Health ID: assinaturas, receitas, vencimentos e pagamentos
a confirmar. **Não faz parte** do app dos profissionais nem do portal do cliente.

> Regra do Rafael: só o dono do app vê isso, e não pode estar dentro das
> plataformas. Por isso o painel é um app à parte, com entrada em duas etapas.

## O que o dono vê

Cinco abas: **Visão geral** (indicadores e gráficos), **Receitas e vencimentos**,
**Pagamentos a confirmar** (com a "Chave Pix para receber"), **Profissionais**
(lista com "Plano até", planos e preços, liberar plano, clínicas e vagas, links de
parceiros, tradução) e **Segurança** (celulares cadastrados).

## Como entra (duas etapas)

1. **E-mail e senha** da conta do dono (a mesma do app dos profissionais).
2. **Código de 6 números** do app autenticador no celular (Google Authenticator,
   Microsoft Authenticator, Authy…). Padrão TOTP, do próprio Supabase (MFA).

O painel **só abre por 30 minutos depois de cada código digitado**. Passou disso,
pede o código de novo, mesmo com a tela aberta. A contagem aparece no topo
("Duas etapas ativas · fecha em N min").

Primeira vez: a tela "Cadastre o seu celular" mostra o desenho para a câmera e a
chave para digitar à mão; o painel só abre depois do primeiro código certo. A
mesma tela recomenda cadastrar um **segundo celular** (aba Segurança).

## Onde a trava está (não é só a tela)

A tela escondida não protege nada sozinha. A decisão é do banco:

- `donos_do_app`: tabela fechada (RLS ligada, sem política, sem privilégio para
  `anon`/`authenticated`) com o e-mail do dono. É a **única** lista de donos; o
  e-mail não está mais no código do app.
- `eh_super_admin()`: só diz "este e-mail é o do dono" (vale com a senha; o dono
  também usa o app dos profissionais).
- `eh_dono_do_painel()`: dono **e** sessão no nível `aal2` **e** o código do
  celular (último `amr` com `method = 'totp'`) digitado há no máximo
  `painel_janela_segundos()` = 1800 s.
- As 11 funções do painel (`admin_clinicas`, `admin_planos_clinica`,
  `admin_definir_regra_clinica`, `admin_definir_vagas_clinica`, `admin_pix_config`,
  `admin_definir_pix`, `admin_pagamentos_plano`, `admin_confirmar_pagamento_plano`,
  `admin_recusar_pagamento_plano`, `admin_pagamentos_recebidos`,
  `admin_vencimentos_plano`) e as leituras de pedidos e comprovantes dos outros
  usam `eh_dono_do_painel()`.
- Funções de borda `admin-metrics` e `traduzir-biblioteca-batch`: perguntam ao
  banco (com o token da pessoa) em vez de comparar e-mail. `admin-metrics` responde
  403 "Digite o código do celular para continuar." quando o código venceu.
- `painel_estado()` devolve `{dono, codigo_valido, segundos_restantes}` para a
  tela decidir o que mostrar. `ids_das_contas_do_dono()` (só equipe científica)
  deixa a tela de chancela marcar a conta do dono sem lista de e-mails no navegador.

O app dos profissionais e o do cliente **não contêm** o código do painel: a rota
`/admin`, a página, a aba em Configurações e `src/lib/superAdmins.ts` foram
retirados (conferido no pacote publicado: nenhum arquivo com o e-mail do dono nem
com os nomes das funções do painel).

## Código

- Entrada do app separado: `index-admin.html`, `src/main-admin.tsx`,
  `src/AppAdmin.tsx`, `vite.config.admin.ts` (`npm run dev:admin`, porta 8082;
  `npm run build:admin` gera `dist-admin/`).
- Telas e regras em `src/admin/`: `painelEstado.ts` (qual tela mostrar, texto do
  tempo restante), `celulares.ts` (cadastrar, conferir código, listar, remover),
  `useSessaoDoPainel.ts` (sessão, revalidação ao vencer e ao voltar para a aba),
  `Entrada`, `Codigo`, `PrimeiraVez`, `CadastroDeCelular`, `PerdiCelular`,
  `SemAcesso`, `Seguranca`, `Painel`, `Quadro`, `CampoDeCodigo`.
- O conteúdo das abas reaproveita `src/pages/Admin.tsx` (prop `aba`) e os cartões
  de `src/components/admin/`; `useDonoDoApp` (`src/hooks/useIsSuperAdmin.ts`)
  só serve para o app dos profissionais não mostrar paywall ao dono.
- Banco: `20261223160000_painel_do_dono_duas_etapas.sql`.

"Sair" no painel encerra só este navegador (`signOut({ scope: 'local' })`): o dono
não é desconectado do app dos profissionais em outros aparelhos.

## Colocar no ar (feito uma vez)

1. **Projeto novo na Vercel**, mesmo repositório, com `Build Command`
   `npm run build:admin` e `Output Directory` `dist-admin`. O `vercel.json` já
   manda tudo para `/index.html`.
2. **Domínio** `admin.myhealthid.com.br` nesse projeto.
3. **DNS** no lugar onde o domínio foi registrado (o DNS do myhealthid.com.br
   **não** é da Vercel): um registro `CNAME` com nome `admin` apontando para o
   valor que a Vercel mostra para o projeto (costuma ser `cname.vercel-dns.com`).
4. **Cadastrar o celular logo que o endereço abrir**, e cadastrar dois.

## Perdi o celular

- Com **dois celulares** cadastrados: entra com o outro e remove o perdido em
  Segurança.
- Com **um só**: a pessoa que administra o Supabase remove o fator da conta do
  dono (API de administração `auth.admin.mfa.deleteFactor`, ou direto no banco,
  tabela `auth.mfa_factors`). Sessões que chegaram ao `aal2` por esse fator caem
  para `aal1`. Depois a tela "Cadastre o seu celular" aparece de novo. Não existe
  código de recuperação para usuários do projeto (os do Supabase são só para
  contas do painel do Supabase).

## Testes

- Banco: `38_painel_do_dono_duas_etapas.test.sql` (30 verificações: tabela fechada,
  as 11 funções, janela de 30 min — 29 passa, 31 fecha —, `aal1`, `aal2` sem
  código, `aal1` com código antigo no histórico, não-dono, `amr` malformado,
  `painel_estado`, pedidos e comprovantes, chancela continua valendo com a senha).
  Os testes 11, 12, 36 e 37 passaram a simular o dono com as duas etapas.
- Tela: `painelDonoEstado.test.ts` (regras puras e celulares), `painelDonoTelas.test.tsx`
  (cada tela), `useDonoDoApp.test.tsx`, `adminListaPlanoAte.test.tsx` (o que cada
  aba mostra), `configuracoesAbas.test.tsx` (Configurações não tem mais Admin).
- Conferido de ponta a ponta com respostas simuladas do servidor (entrada, código,
  primeira vez, "perdi o celular", sem acesso, painel, segurança, celular). **Não**
  foi testado contra o Supabase de produção.

## Pendências (com o Rafael)

- Criar o registro DNS e cadastrar os celulares (passos 3 e 4 acima).
