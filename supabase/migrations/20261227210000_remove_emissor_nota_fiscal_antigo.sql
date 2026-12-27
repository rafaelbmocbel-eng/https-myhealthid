-- Tira do banco o emissor de nota fiscal antigo (decisão do Rafael em 27/12/2026). Ele nunca emitiu nada: o adaptador do emissor nunca foi
-- concluído e as duas tabelas estão vazias em produção (0 cadastros fiscais, 0 chaves, 0 notas). A função de borda emitir-nota-fiscal sai no
-- mesmo envio (ver o passo "Remove retired edge functions" do deploy do Supabase).
--
-- Ficam, de propósito, dono_do_cadastro_fiscal() e emissor_da_venda(uuid, uuid), criadas pela migração 20261214130000: o controle das notas
-- por venda (migração 20261227190000) usa as duas.

-- Trava: se alguém gravou algo nas tabelas depois da conferência, a migração para aqui e nada é apagado.
do $$
begin
  if to_regclass('public.notas_fiscais') is not null then
    if exists (select 1 from public.notas_fiscais) then
      raise exception 'emissor_antigo_com_dados: public.notas_fiscais tem linhas; nada foi apagado';
    end if;
  end if;
  if to_regclass('public.nota_fiscal_config') is not null then
    if exists (select 1 from public.nota_fiscal_config) then
      raise exception 'emissor_antigo_com_dados: public.nota_fiscal_config tem linhas; nada foi apagado';
    end if;
  end if;
end $$;

drop function if exists public.nota_fiscal_config_ler();
drop function if exists public.nota_fiscal_config_salvar(text, text, text, text, text, boolean, jsonb);
drop function if exists public.nota_fiscal_config_salvar_token(text);

-- Sem CASCADE de propósito: se algo ainda dependesse de uma das tabelas, a migração falha em vez de levar o dependente junto.
drop table if exists public.notas_fiscais;
drop table if exists public.nota_fiscal_config;
