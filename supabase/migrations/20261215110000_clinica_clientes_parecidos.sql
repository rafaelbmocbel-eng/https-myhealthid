-- Plano Clínica, etapa 3f: achar clientes da clínica com nome igual ou parecido, para avisar antes de cadastrar duas vezes
-- a mesma pessoa e para o assistente perguntar "qual destes?" antes de marcar.
--  * clinica_clientes_parecidos(p_nome, p_sobrenome, p_ignorar, p_limite): quem chama é da equipe da clínica (administrador,
--    recepção ou profissional que atende). Só olha os clientes da própria clínica e devolve só cadastro administrativo
--    (nome, telefone, nascimento, profissional, situação do cadastro), nada clínico. Até 20 por consulta.
--  * A comparação não depende de extensão: nomes já ficam em maiúsculo e sem acento (gatilho de 20261004120000); tira "da, de,
--    do, das, dos, e" e compara os nomes que sobram:
--      igual                    mesmos nomes, na mesma ordem ("Maria da Silva" = "Maria Silva")
--      grafia_parecida          mesmo número de nomes, cada um igual ou com uma letra errada/faltando/trocada (nomes com 4+ letras)
--      nome_a_mais_ou_a_menos   todos os nomes de um estão no outro, e o menor tem pelo menos dois nomes
--      iniciais                 primeiro e último iguais e os do meio batem, aceitando a inicial no lugar do nome ("Maria A Silva")
--      outra_ordem              os mesmos nomes em outra ordem
--    Um nome só (ex.: "Ana") só casa com outro igual: não lista todas as Anas da clínica.
-- Tudo aditivo.

create or replace function public.clinica_nome_tokens(p_texto text)
returns text[]
language sql immutable as $$
  select coalesce(array_agg(x.t order by x.ord), '{}'::text[])
    from unnest(string_to_array(public.normaliza_nome_cliente(coalesce(p_texto, '')), ' ')) with ordinality as x(t, ord)
   where x.t <> '' and x.t <> all (array['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'])
$$;

-- Verdadeiro quando os dois textos são iguais ou diferem por uma letra: trocada, a mais, a menos, ou duas vizinhas invertidas.
create or replace function public.clinica_uma_edicao(a text, b text)
returns boolean
language plpgsql immutable as $$
declare la int; lb int; i int := 1;
begin
  if a is null or b is null then return false; end if;
  if a = b then return true; end if;
  la := length(a); lb := length(b);
  if abs(la - lb) > 1 then return false; end if;
  while i <= la and i <= lb and substr(a, i, 1) = substr(b, i, 1) loop i := i + 1; end loop;
  if la = lb then
    if substr(a, i + 1) = substr(b, i + 1) then return true; end if;
    return i < la and substr(a, i, 1) = substr(b, i + 1, 1) and substr(a, i + 1, 1) = substr(b, i, 1)
           and substr(a, i + 2) = substr(b, i + 2);
  elsif la > lb then
    return substr(a, i + 1) = substr(b, i);
  end if;
  return substr(b, i + 1) = substr(a, i);
end $$;

-- Compara duas listas de nomes (já sem acento, maiúsculas e sem "da/de/..."). Devolve o motivo, ou nulo se não parecem a mesma pessoa.
create or replace function public.clinica_comparar_nomes(a text[], b text[])
returns text
language plpgsql immutable as $$
declare
  na int := coalesce(cardinality(a), 0);
  nb int := coalesce(cardinality(b), 0);
  i int;
  bate boolean;
begin
  if na = 0 or nb = 0 then return null; end if;
  if a = b then return 'igual'; end if;

  if na = nb and (select array_agg(x order by x) from unnest(a) x) = (select array_agg(x order by x) from unnest(b) x) then
    return 'outra_ordem';
  end if;

  if na = nb then
    bate := true;
    for i in 1..na loop
      if a[i] <> b[i] and not (length(a[i]) >= 4 and length(b[i]) >= 4 and public.clinica_uma_edicao(a[i], b[i])) then
        bate := false;
        exit;
      end if;
    end loop;
    if bate then return 'grafia_parecida'; end if;
  end if;

  if least(na, nb) >= 2 and (a <@ b or b <@ a) then return 'nome_a_mais_ou_a_menos'; end if;

  if na >= 2 and nb >= 2 and a[1] = b[1] and a[na] = b[nb] then
    bate := true;
    for i in 2..na - 1 loop
      if not exists (select 1 from unnest(b[2:nb - 1]) y
                      where y = a[i] or (length(y) = 1 and left(a[i], 1) = y) or (length(a[i]) = 1 and left(y, 1) = a[i])) then
        bate := false;
        exit;
      end if;
    end loop;
    if bate then
      for i in 2..nb - 1 loop
        if not exists (select 1 from unnest(a[2:na - 1]) y
                        where y = b[i] or (length(y) = 1 and left(b[i], 1) = y) or (length(b[i]) = 1 and left(y, 1) = b[i])) then
          bate := false;
          exit;
        end if;
      end loop;
    end if;
    if bate then return 'iniciais'; end if;
  end if;

  return null;
end $$;

create or replace function public.clinica_clientes_parecidos(
  p_nome text, p_sobrenome text default null, p_ignorar uuid default null, p_limite int default 10)
returns table (
  id uuid, nome text, sobrenome text, telefone text, data_nascimento date, ativo boolean,
  profissional_nome text, cadastro_status text, nivel text, motivo text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := coalesce(public.clinica_que_agendo(), public.clinica_que_atendo());
  v_q text[] := public.clinica_nome_tokens(btrim(coalesce(p_nome, '') || ' ' || coalesce(p_sobrenome, '')));
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_equipe_da_clinica' using errcode = '42501'; end if;
  if cardinality(v_q) = 0 then return; end if;
  return query
    select x.id, x.nome, x.sobrenome, x.telefone, x.data_nascimento, x.ativo, x.profissional_nome, x.cadastro_status,
           case when x.motivo = 'igual' then 'igual' else 'parecido' end,
           x.motivo
      from (
        select p.id, p.nome, p.sobrenome, p.telefone, p.data_nascimento, p.ativo,
               nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') as profissional_nome,
               p.cadastro_status,
               public.clinica_comparar_nomes(v_q, public.clinica_nome_tokens(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, ''))) as motivo
          from public.pacientes p
          left join public.profiles pr on pr.user_id = p.terapeuta_id
         where p.clinica_id = v_clinica and (p_ignorar is null or p.id <> p_ignorar)
      ) x
     where x.motivo is not null
     order by case x.motivo when 'igual' then 1 when 'grafia_parecida' then 2 when 'nome_a_mais_ou_a_menos' then 3
                            when 'iniciais' then 4 else 5 end,
              x.nome, x.sobrenome, x.id
     limit least(greatest(coalesce(p_limite, 10), 1), 20);
end; $$;

-- As três auxiliares são internas; só a função principal é chamada de fora (e só por quem está logado).
revoke all on function public.clinica_nome_tokens(text) from public, anon, authenticated;
revoke all on function public.clinica_uma_edicao(text, text) from public, anon, authenticated;
revoke all on function public.clinica_comparar_nomes(text[], text[]) from public, anon, authenticated;
revoke all on function public.clinica_clientes_parecidos(text, text, uuid, int) from public, anon;
grant execute on function public.clinica_clientes_parecidos(text, text, uuid, int) to authenticated;
