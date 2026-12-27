# Ajustes de CI do deploy do Supabase (para o Rafael aplicar à mão)

O ambiente do Claude não consegue enviar alterações em `.github/workflows` (o envio é recusado), então estes ajustes ficam aqui
para você aplicar pelo editor do GitHub (arquivo `.github/workflows/supabase-deploy.yml` → lápis → colar → Commit).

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
            supabase functions deploy "$nome" --project-ref "zxulglbcxehqplxainmz" || { echo "FALHOU: $nome"; falhas=$((falhas+1)); }
          done
          echo "Funções com falha: $falhas"
          [ "$falhas" -eq 0 ]
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_PROJECT_ID: zxulglbcxehqplxainmz
```

Efeito: uma função com erro não impede as outras de serem publicadas, e o log diz qual falhou (o job ainda termina em falha se alguma
falhou, para você notar).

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
functions**, com a lista dos nomes aposentados. A lista de hoje foi apagada do servidor a pedido do Rafael em 27/12/2026:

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

Para aposentar outra função: apague a pasta em `supabase/functions/`, acrescente o nome na lista do `for` desse passo e envie junto. O
`SUPABASE_ACCESS_TOKEN` já precisa poder escrever em funções para publicar, então serve também para apagar. Este passo usa `--remote`; os
passos mais antigos ainda usam `--project-ref` e `--db-url`, que o CLI avisa que saem na versão 4 (hoje só aparece como aviso no log).

Se só o arquivo do workflow mudar, o GitHub não dispara o deploy (o gatilho olha `supabase/migrations/**` e `supabase/functions/**`):
rode o workflow na mão (Actions, Deploy Supabase, Run workflow).
