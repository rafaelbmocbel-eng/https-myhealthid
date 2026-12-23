-- "Clientes que sumiram" (app do profissional): quem está ativo e sem sessão há mais de 30 dias, "Alta" e "Chamar de volta".
--
-- A lista é montada na hora, só com os clientes do PRÓPRIO profissional (como o envio de campanha, que só entrega a cliente
-- do dono da campanha). "Sumiu" = a última sessão feita (agendamento concluído ou confirmado que já passou, ou sessão
-- realizada no controle de sessões: a mesma regra do painel "Atenção hoje") foi há mais de 30 dias e não há sessão marcada.
-- Quem nunca teve sessão não entra. Quem já recebeu "Alta" também não.
--
-- "Alta" não apaga nem desativa o cliente: só guarda que o profissional deu alta (tabela clientes_alta) e tira o cliente
-- desta lista. O profissional desfaz quando quiser.
--
-- "Chamar de volta" NÃO envia nada por conta própria: confere, de novo no servidor, quem pode receber (cliente do profissional,
-- na lista, com telefone, sem outra mensagem nossa nos últimos 30 dias) e cria a campanha no mesmo formato da aba Broadcast
-- (texto fixo, sem IA, só {nome}). Quem envia é a função agente-broadcast, que a tela chama em seguida: ela já recusa
-- cliente inativo ou sem vínculo, grava a mensagem na conversa do Zap e espera 5 s entre envios.
-- A trava de 30 dias olha os envios já feitos (agente_disparos: campanha e reengajamento automático).
--
-- Reverter:
--   drop function public.chamar_clientes_de_volta(uuid[], text), public.clientes_sumidos(),
--     public.dar_alta_cliente(uuid), public.desfazer_alta_cliente(uuid),
--     public._clientes_sumidos_lista(uuid, boolean), public._cartao_sequencia_perdida(uuid);
--   drop table public.clientes_alta;

create table if not exists public.clientes_alta (
  paciente_id uuid primary key references public.pacientes(id) on delete cascade,
  profissional_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alta_em timestamptz not null default now()
);

alter table public.clientes_alta enable row level security;
revoke all on public.clientes_alta from anon, authenticated;
grant select on public.clientes_alta to authenticated;

drop policy if exists "Profissional le as proprias altas" on public.clientes_alta;
create policy "Profissional le as proprias altas" on public.clientes_alta for select to authenticated
  using (profissional_id = auth.uid());

-- Quantos meses seguidos o cartão tinha quando a sequência acabou. Só conta sequência de 2 meses ou mais, que terminou
-- (mês sem carimbos completos, fora do mês atual e das pausas) e cujo último mês completo foi nos últimos 6 meses.
-- Devolve 0 se a sequência ainda está viva ou se não houve nenhuma.
create or replace function public._cartao_sequencia_perdida(p_paciente uuid)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mes_atual date := date_trunc('month', public._cartao_hoje())::date;
  v_limite date := (date_trunc('month', public._cartao_hoje()) - interval '6 months')::date;
  v_achou boolean := false;
  v_quebrou boolean := false;
  v_seq int := 0;
  r record;
begin
  for r in select * from public._cartao_meses(p_paciente, 12) loop
    if not v_achou then
      if r.mes < v_limite then
        exit;
      elsif r.completo then
        v_achou := true;
        v_seq := 1;
      elsif r.mes <> v_mes_atual and not r.pausado then
        v_quebrou := true;
      end if;
    elsif r.completo then
      v_seq := v_seq + 1;
    elsif r.pausado then
      continue;
    else
      exit;
    end if;
  end loop;
  if v_achou and v_quebrou and v_seq >= 2 then
    return v_seq;
  end if;
  return 0;
end;
$$;

create or replace function public._clientes_sumidos_lista(p_profissional uuid, p_com_sequencia boolean default true)
returns table (
  paciente_id uuid,
  nome text,
  sobrenome text,
  tem_telefone boolean,
  ultima_sessao date,
  dias int,
  pacote_restante int,
  sequencia_perdida int,
  ultimo_contato_em timestamptz,
  pode_chamar boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  meus as (
    select p.id, p.nome, p.sobrenome, nullif(btrim(coalesce(p.telefone, '')), '') as telefone
      from public.pacientes p
     where p.terapeuta_id = p_profissional
       and p.ativo is not false
       and p.vinculo_encerrado_em is null
       and not exists (select 1 from public.clientes_alta ca where ca.paciente_id = p.id)
  ),
  feitas as (
    select x.paciente_id, max(x.ts) as ultima
      from (
        select a.paciente_id, a.data_inicio as ts
          from public.agendamentos a
         where a.paciente_id in (select id from meus)
           and a.status in ('concluido', 'confirmado') and a.data_inicio < now()
        union all
        select c.paciente_id, c.data_sessao
          from public.controle_sessoes c
         where c.paciente_id in (select id from meus)
           and c.status = 'realizada' and c.data_sessao < now()
      ) x
     group by x.paciente_id
  )
  select m.id, m.nome, m.sobrenome, m.telefone is not null,
         (f.ultima at time zone 'America/Sao_Paulo')::date,
         (hoje.d - (f.ultima at time zone 'America/Sao_Paulo')::date)::int,
         (select nullif(sum(greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0)), 0)::int
            from public.pacotes_sessoes ps where ps.paciente_id = m.id and ps.status = 'ativo'),
         case when p_com_sequencia then nullif(public._cartao_sequencia_perdida(m.id), 0) end,
         (select max(d.created_at) from public.agente_disparos d
           where d.paciente_id = m.id and d.status = 'enviado' and d.gatilho in ('broadcast', 'reengajamento')),
         m.telefone is not null and not exists (
           select 1 from public.agente_disparos d
            where d.paciente_id = m.id and d.status = 'enviado' and d.gatilho in ('broadcast', 'reengajamento')
              and d.created_at > now() - interval '30 days'
         ) and not exists (
           select 1 from public.agente_broadcasts b
            where b.terapeuta_id = p_profissional and b.filtro ->> 'origem' = 'clientes_sumidos'
              and b.status in ('agendado', 'executando') and b.created_at > now() - interval '1 day'
              and m.id = any (b.paciente_ids)
         )
    from meus m
    join feitas f on f.paciente_id = m.id
    cross join hoje
   where (hoje.d - (f.ultima at time zone 'America/Sao_Paulo')::date) > 30
     and not exists (
       select 1 from public.agendamentos a
        where a.paciente_id = m.id and a.data_inicio >= now() and a.status not in ('cancelado', 'faltou', 'bloqueado')
     )
$$;

create or replace function public.clientes_sumidos()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_em_dia int;
  v_lista jsonb;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar.' using errcode = '42501';
  end if;

  select count(*)::int into v_em_dia
    from (
      select a.paciente_id
        from public.agendamentos a
        join public.pacientes p on p.id = a.paciente_id
       where p.terapeuta_id = auth.uid() and p.ativo is not false and p.vinculo_encerrado_em is null
         and a.status in ('concluido', 'confirmado') and a.data_inicio < now()
         and (a.data_inicio at time zone 'America/Sao_Paulo')::date >= (now() at time zone 'America/Sao_Paulo')::date - 30
      union
      select c.paciente_id
        from public.controle_sessoes c
        join public.pacientes p on p.id = c.paciente_id
       where p.terapeuta_id = auth.uid() and p.ativo is not false and p.vinculo_encerrado_em is null
         and c.status = 'realizada' and c.data_sessao < now()
         and (c.data_sessao at time zone 'America/Sao_Paulo')::date >= (now() at time zone 'America/Sao_Paulo')::date - 30
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'paciente_id', l.paciente_id,
           'nome', l.nome,
           'sobrenome', l.sobrenome,
           'tem_telefone', l.tem_telefone,
           'ultima_sessao', l.ultima_sessao,
           'dias', l.dias,
           'pacote_restante', l.pacote_restante,
           'sequencia_perdida', l.sequencia_perdida,
           'ultimo_contato_em', l.ultimo_contato_em,
           'pode_chamar', l.pode_chamar
         ) order by l.dias, l.nome), '[]'::jsonb)
    into v_lista
    from public._clientes_sumidos_lista(auth.uid(), true) l;

  return jsonb_build_object('em_dia', v_em_dia, 'sumidos', v_lista);
end;
$$;

create or replace function public.dar_alta_cliente(p_paciente uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pacientes p where p.id = p_paciente and p.terapeuta_id = auth.uid()) then
    raise exception 'Este cliente não é seu.' using errcode = '42501';
  end if;
  insert into public.clientes_alta (paciente_id, profissional_id, alta_em)
  values (p_paciente, auth.uid(), now())
  on conflict (paciente_id) do update set profissional_id = excluded.profissional_id, alta_em = excluded.alta_em;
end;
$$;

create or replace function public.desfazer_alta_cliente(p_paciente uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pacientes p where p.id = p_paciente and p.terapeuta_id = auth.uid()) then
    raise exception 'Este cliente não é seu.' using errcode = '42501';
  end if;
  delete from public.clientes_alta where paciente_id = p_paciente;
end;
$$;

-- Cria a campanha "Chamar de volta" só com quem pode receber. Devolve o id da campanha (nulo se ninguém pode) e os recusados.
create or replace function public.chamar_clientes_de_volta(p_paciente_ids uuid[], p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_ok uuid[];
  v_texto text := btrim(coalesce(p_texto, ''));
  v_recusados jsonb;
  v_campanha uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar.' using errcode = '42501';
  end if;
  if char_length(v_texto) = 0 or char_length(v_texto) > 1000 then
    raise exception 'texto_invalido' using errcode = '23514', hint = 'O texto precisa ter de 1 a 1000 caracteres.';
  end if;
  if regexp_replace(v_texto, '\{\s*nome\s*\}', '', 'gi') ~ '[{}]' then
    raise exception 'texto_invalido' using errcode = '23514', hint = 'Só a variável {nome} vale no texto.';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_paciente_ids, '{}')) x;
  if cardinality(v_ids) = 0 or cardinality(v_ids) > 50 then
    raise exception 'quantidade_invalida' using errcode = '23514', hint = 'Escolha de 1 a 50 clientes.';
  end if;

  select coalesce(array_agg(l.paciente_id), '{}') into v_ok
    from public._clientes_sumidos_lista(auth.uid(), false) l
   where l.paciente_id = any (v_ids) and l.pode_chamar;

  select coalesce(jsonb_agg(jsonb_build_object('paciente_id', q.id, 'motivo', q.motivo)), '[]'::jsonb) into v_recusados
    from (
      select i as id,
             case
               when l.paciente_id is null then 'fora_da_lista'
               when not l.tem_telefone then 'sem_telefone'
               else 'contatado_nos_ultimos_30_dias'
             end as motivo
        from unnest(v_ids) i
        left join public._clientes_sumidos_lista(auth.uid(), false) l on l.paciente_id = i
       where i <> all (v_ok)
    ) q;

  if cardinality(v_ok) = 0 then
    return jsonb_build_object('campanha_id', null, 'total', 0, 'recusados', v_recusados);
  end if;

  insert into public.agente_broadcasts (terapeuta_id, titulo, intencao, filtro, paciente_ids, status, total)
  values (auth.uid(), 'Chamar de volta: clientes que sumiram', v_texto,
          jsonb_build_object('personalizar_ia', false, 'origem', 'clientes_sumidos'),
          v_ok, 'agendado', cardinality(v_ok))
  returning id into v_campanha;

  return jsonb_build_object('campanha_id', v_campanha, 'total', cardinality(v_ok), 'recusados', v_recusados);
end;
$$;

revoke all on function public._cartao_sequencia_perdida(uuid) from public, anon, authenticated;
revoke all on function public._clientes_sumidos_lista(uuid, boolean) from public, anon, authenticated;
revoke all on function public.clientes_sumidos() from public, anon;
revoke all on function public.dar_alta_cliente(uuid) from public, anon;
revoke all on function public.desfazer_alta_cliente(uuid) from public, anon;
revoke all on function public.chamar_clientes_de_volta(uuid[], text) from public, anon;
grant execute on function public.clientes_sumidos() to authenticated;
grant execute on function public.dar_alta_cliente(uuid) to authenticated;
grant execute on function public.desfazer_alta_cliente(uuid) to authenticated;
grant execute on function public.chamar_clientes_de_volta(uuid[], text) to authenticated;
