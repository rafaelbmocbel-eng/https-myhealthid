-- O emissor de nota fiscal antigo saiu do banco (migração 20261227210000): as duas tabelas e as três funções de cadastro fiscal não existem
-- mais, e as duas funções que o controle das notas por venda usa continuam, com as mesmas travas de acesso.
begin;
select plan(11);

select ok(to_regclass('public.notas_fiscais') is null, 'a tabela de notas emitidas do emissor antigo não existe mais');
select ok(to_regclass('public.nota_fiscal_config') is null, 'a tabela de cadastro fiscal do emissor antigo não existe mais');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('nota_fiscal_config_ler', 'nota_fiscal_config_salvar', 'nota_fiscal_config_salvar_token')),
          0, 'as três funções do cadastro fiscal do emissor antigo não existem mais');

select ok(to_regprocedure('public.dono_do_cadastro_fiscal()') is not null, 'dono_do_cadastro_fiscal() continua');
select ok(to_regprocedure('public.emissor_da_venda(uuid, uuid)') is not null, 'emissor_da_venda(uuid, uuid) continua');
select ok(has_function_privilege('authenticated', 'public.dono_do_cadastro_fiscal()', 'execute'), 'quem está logado executa dono_do_cadastro_fiscal()');
select ok(not has_function_privilege('anon', 'public.dono_do_cadastro_fiscal()', 'execute'), 'visitante não executa dono_do_cadastro_fiscal()');
select ok(not has_function_privilege('authenticated', 'public.emissor_da_venda(uuid, uuid)', 'execute'), 'emissor_da_venda não é chamada direto por quem está logado');
select ok(not has_function_privilege('anon', 'public.emissor_da_venda(uuid, uuid)', 'execute'), 'emissor_da_venda não é chamada por visitante');

-- O controle novo segue de pé: as tabelas e as funções que dependem das duas funções que ficaram.
select ok(to_regclass('public.vendas_nota') is not null and to_regclass('public.notas_planilhas_baixadas') is not null, 'as tabelas do controle das notas por venda continuam');
select ok(to_regprocedure('public.notas_do_mes(date)') is not null and to_regprocedure('public.notas_pendentes_resumo()') is not null, 'as funções do controle das notas continuam');

select * from finish();
rollback;
