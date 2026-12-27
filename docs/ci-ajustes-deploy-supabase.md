# Ajustes de CI do deploy do Supabase

Registro dos ajustes do workflow `.github/workflows/supabase-deploy.yml`. Os itens 1 a 3 são de outubro de 2026, quando o envio de
alterações em `.github/workflows` era recusado e o Rafael aplicava à mão (editor do GitHub → lápis → colar → Commit): o item 1 já foi
resolvido e os itens 2 e 3 seguem como sugestão, ainda não aplicada. Em 27/12/2026 o envio do workflow já funciona, e os itens 4 a 6 foram
aplicados direto.

## 1. Token do Supabase inválido (acontece agora)

O deploy de 18/10/2026 (run #264) aplicou as migrações, mas o passo **Deploy edge functions** falhou com
`unexpected list functions status 401: Invalid access token`. Enquanto isso não for resolvido, nenhuma edge function nova é publicada
(a migração do módulo `aplicacoes` não depende disso).

Como resolver: Supabase → Account → Access Tokens → gerar um token novo → GitHub → Settings → Secrets and variables → Actions →
`SUPABASE_ACCESS_TOKEN` → Update secret. Nunca cole o token em conversa, issue ou commit.

## 2. Um deploy por vez (concorrência)

Logo abaixo do bloco `on:` acrescente:

```yaml
concurrency:
  group: supabase-deploy
  cancel-in-progress: false
```

Efeito: dois envios seguidos não rodam migrações ao mesmo tempo; o segundo espera o primeiro terminar (sem cancelar).

Situação em 27/12/2026: ainda não aplicado.

## 3. Funções publicadas uma a uma

Troque o passo "Deploy edge functions" por:

```yaml
      - name: Deploy edge functions (uma a uma)
        run: |
          falhas=0
          for dir in supabase/functions/*/; do
            nome=$(basename "$dir")
            [ -f "$dir/index.ts" ] || continue
            echo "Publicando $nome..."
            supabase functions deploy "$nome" --remote=zxulglbcxehqplxainmz || { echo "FALHOU: $nome"; falhas=$((falhas+1)); }
          done
          echo "Funções com falha: $falhas"
          [ "$falhas" -eq 0 ]
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_PROJECT_ID: zxulglbcxehqplxainmz
```

Efeito: uma função com erro não impede as outras de serem publicadas, e o log diz qual falhou (o job ainda termina em falha se alguma
falhou, para você notar).

Situação em 27/12/2026: ainda não aplicado (o passo atual publica todas de uma vez, com `supabase functions deploy --remote=<ref> --yes`).

## 4. Importar dados a cada deploy — REMOVIDO em 27/12/2026

O passo "Import data (psql)" reaplicava todo `supabase/data/*.sql` **a cada push** que tocasse `supabase/migrations`,
`supabase/functions` ou `supabase/data`. Os dois arquivos (`import_pacientes.sql`, `import_agendamentos.sql`, ~200 registros de março a
maio) tinham sido importados uma vez, e o passo causava dois problemas:

- os `ALTER TABLE ... DISABLE ROW LEVEL SECURITY` (já retirados dos arquivos) deixavam a segurança por linha de `pacientes`, `profiles` e
  `agendamentos` desligada por ~15 s a cada deploy (medido no deploy de 26/10/2026, run #269);
- os `INSERT ... ON CONFLICT (id) DO NOTHING` **recriavam** qualquer registro importado que tivesse sido apagado depois (cliente excluído,
  consulta removida): o que foi editado ficava, o que foi apagado voltava. Também davam erro de chave estrangeira em agendamentos de
  clientes que já não existem (visto de novo no deploy de 27/12/2026).

**O que foi feito (decisão do Rafael, 27/12/2026):** o bloco `Import data (psql)` e o gatilho `supabase/data/**` saíram de
`.github/workflows/supabase-deploy.yml`. O workflow agora só dispara com `supabase/migrations/**` ou `supabase/functions/**` (ou na mão) e
faz: instalar o CLI, ligar o projeto, `db push` e publicar as funções. Os dois arquivos foram **apagados do repositório** no mesmo dia
(também decisão do Rafael): os dados já estão no banco, não há o que importar. Uma cópia continua no histórico do Git (o último commit que
os contém é `202594a1`) até o repositório ficar privado.

## 5. Função que sai do repositório continua no servidor — passo "Remove retired edge functions" (27/12/2026)

`supabase functions deploy` só publica o que existe em `supabase/functions/`. Apagar a pasta de uma função **não** a tira do servidor: ela
continua publicada até alguém apagá-la. Por isso o workflow tem, depois de "Deploy edge functions", o passo **Remove retired edge
functions**, que apaga os nomes da variável `aposentar` (hoje vazia: não há nada a aposentar). Já foram apagadas do servidor, a pedido do
Rafael em 27/12/2026:

- `emitir-nota-fiscal`: o emissor de nota fiscal antigo (ver `docs/notas-fiscais-controle.md`).
- `auto-messages`, `evidence-precompute-resumos`, `myid-analysis` e `validar-myid-token`: código que a faxina de 16/07/2026 (commit
  `8934e71c`) tirou do repositório e que ficou publicado no servidor. Antes de apagar foi conferido que nenhum código, agendamento ou
  função do banco as chamava e que não houve chamada nas 24 horas anteriores. O código de cada uma continua no histórico do Git, no commit
  anterior ao da faxina (por exemplo `git show 8934e71c^:supabase/functions/myid-analysis/index.ts`); para publicar de novo, restaure a pasta.

Para cada nome o passo roda `supabase functions delete NOME --remote=<ref> --yes`. Se o comando falha, confere a lista do servidor (pelo
nome inteiro, sem confundir com nomes parecidos): sem o nome ali, a função já tinha saído e o passo segue (rodar de novo não faz mal); com
o nome ali, o passo falha para você notar.

**Trava:** um nome da lista que ainda tem pasta em `supabase/functions/` nunca é apagado (o passo avisa e segue). Assim um erro de
digitação na lista não derruba função em uso, e um nome antigo pode voltar a ser usado: basta recriar a pasta.

Para aposentar uma função: apague a pasta em `supabase/functions/`, ponha o nome em `aposentar` (vários nomes separados por espaço) e envie
junto; com o deploy verde, o nome pode sair da lista (o registro das já apagadas fica aqui). O `SUPABASE_ACCESS_TOKEN` já precisa poder
escrever em funções para publicar, então serve também para apagar.

Se só o arquivo do workflow mudar, o GitHub não dispara o deploy (o gatilho olha `supabase/migrations/**` e `supabase/functions/**`):
rode o workflow na mão (Actions, Deploy Supabase, Run workflow).

## 6. Opções do CLI trocadas por `--remote` (27/12/2026)

O log do deploy avisava que `--db-url` e `--project-ref` saem na versão 4 do CLI. O workflow instala o CLI na versão `latest`, então a
versão 4 quebraria o deploy sem aviso. A pedido do Rafael, em 27/12/2026:

- `supabase db push --db-url "$SUPABASE_DB_URL"` virou `supabase db push --remote="$SUPABASE_DB_URL"` (a mesma URL do banco; `--remote`
  aceita referência do projeto, ramo ou URL);
- `supabase functions deploy --project-ref "<ref>"` virou `supabase functions deploy --remote=<ref>`;
- `supabase link --project-ref` ficou como está (o CLI não avisa nada sobre ele, e o passo não é fatal).

Antes de trocar, a opção nova foi ensaiada com o CLI 3.8.0 numa base local descartável: aplica só o que falta, responde "up to date" quando
não há nada pendente e uma migração com erro para o deploy (saída 1) sem deixar a migração pela metade. Depois o workflow foi rodado na mão
(Actions, Deploy Supabase, Run workflow) para confirmar no GitHub.
