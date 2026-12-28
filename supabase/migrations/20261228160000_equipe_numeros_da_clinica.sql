-- Equipe da clínica 2/3: os números de cada pessoa da equipe, por período (pedido do Rafael, 28/12/2026: "não acompanho suas marcações
-- de agenda, seus clientes novos, avaliações feitas, vendas, porcentagem de vendas etc."). Só o administrador da clínica lê.
--
-- Só números do trabalho: quantas consultas, clientes e valores. Nada do prontuário (nem nome de cliente) sai daqui.
--
-- Regras (as mesmas das outras telas, para os números baterem):
--   * Consulta FEITA = atendimento concluído; FALTA = faltou; CANCELADA = cancelado; A FAZER = confirmado que ainda não aconteceu;
--     SEM BAIXA = confirmado de um dia anterior a hoje que ninguém concluiu nem marcou falta (o de hoje ainda pode ser baixado). Bloqueio de agenda e horário sem cliente não contam.
--   * AVALIAÇÃO feita = atendimento concluído do tipo primeira consulta ou reavaliação (o tipo vem do que a pessoa marcou na agenda).
--   * RECEBIDO = vendas confirmadas (pelo dia da venda) + sessões pagas na hora (pela regra da Caixa do dia: sem convênio, valor maior
--     que zero), as duas pelo horário de Brasília. A RECEBER = vendas pendentes. Nada é somado duas vezes: a sessão paga na hora não vira venda.
--   * CLIENTE da pessoa = da clínica e com ela como responsável. ATIVO = em acompanhamento (não encerrado, sem alta). NOVO = cadastrado no
--     período e não arquivado (cliente passado de outro profissional continua com a data de cadastro antiga e não conta como novo).
--   * O administrador que atende aparece na lista com TUDO o que ele fez (a clínica é a prática dele; o histórico anterior à clínica,
--     que não tem o carimbo clinica_id, entra). Os demais profissionais entram só a partir do dia em que aceitaram o convite: o que fizeram
--     antes de entrar na clínica não é da clínica e não aparece.
--   * A recepção aparece à parte, com o que ela registrou (vendas e cobranças de sessão). Esses valores JÁ estão no recebido de cada
--     profissional e não são somados de novo.
--
-- Reverter: drop function public.clinica_equipe_ficha(uuid, date, date); drop function public.clinica_equipe_resumo(date, date, boolean);
--           drop function public._equipe_numeros(uuid, timestamptz, timestamptz); drop function public._tem_horarios_de_atendimento(uuid);
--           drop function public._cliente_em_acompanhamento(public.pacientes);

-- Cliente em acompanhamento: o mesmo critério dos "Clientes que sumiram" (ativo, vínculo não encerrado, sem alta).
create or replace function public._cliente_em_acompanhamento(p public.pacientes)
returns boolean
language sql stable security definer set search_path = public as $$
  select p.ativo is not false
     and p.vinculo_encerrado_em is null
     and not exists (select 1 from public.clientes_alta ca where ca.paciente_id = p.id)
$$;
revoke all on function public._cliente_em_acompanhamento(public.pacientes) from public, anon, authenticated;

-- A pessoa já configurou ao menos um dia de atendimento? (sem isso ninguém consegue marcar com ela pela agenda da clínica)
create or replace function public._tem_horarios_de_atendimento(p_user uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.config_agenda c
     where c.terapeuta_id = p_user
       and ((jsonb_typeof(c.dias_semana) = 'array' and jsonb_array_length(c.dias_semana) > 0)
            or (jsonb_typeof(c.dias_semana) = 'object'
                and exists (select 1 from jsonb_each_text(c.dias_semana) d where d.value = 'true')))
  )
$$;
revoke all on function public._tem_horarios_de_atendimento(uuid) from public, anon, authenticated;

-- Uma linha por pessoa que atende na clínica (profissionais ativos e o administrador, se ele atende), com os números de [p_de, p_ate).
-- "desde" é o primeiro instante que conta para a pessoa (menos infinito para o administrador). Uso interno das duas telas abaixo.
create or replace function public._equipe_numeros(p_clinica uuid, p_de timestamptz, p_ate timestamptz)
returns table (
  user_id uuid, papel text, perfil text, nome text, aceito_em timestamptz, desde timestamptz, entrou_ha_dias int,
  tem_horarios boolean, registro_preenchido boolean, verificado boolean,
  feitas int, faltas int, canceladas int, a_fazer int, sem_baixa int, avaliacoes int,
  clientes_ativos int, clientes_novos int, clientes_com_termo int,
  vendas_qtd int, vendas_valor numeric, sessoes_qtd int, sessoes_valor numeric,
  pendentes_qtd int, a_receber numeric, vendas_canceladas int, recebido_clinica numeric
)
language sql stable security definer set search_path = public as $$
  with equipe as (
    select m.user_id, m.papel::text as papel, m.perfil_profissional::text as perfil, m.aceito_em, m.created_at,
           (m.papel = 'dono') as eh_dono,
           case when m.papel = 'dono' then '-infinity'::timestamptz else coalesce(m.aceito_em, m.created_at) end as desde
      from public.clinica_membros m
      join public.clinicas c on c.id = m.clinica_id
     where m.clinica_id = p_clinica and m.status = 'ativo'
       and (m.papel = 'profissional' or (m.papel = 'dono' and c.dono_atende))
  ),
  agenda as (
    select e.user_id,
           count(*) filter (where a.status = 'concluido')::int as feitas,
           count(*) filter (where a.status = 'faltou')::int as faltas,
           count(*) filter (where a.status = 'cancelado')::int as canceladas,
           count(*) filter (where a.status = 'confirmado' and a.data_fim >= now())::int as a_fazer,
           count(*) filter (where a.status = 'confirmado' and a.data_fim < v.inicio_hoje)::int as sem_baixa,
           count(*) filter (where a.status = 'concluido' and a.tipo_atendimento in ('primeira_consulta', 'reavaliacao'))::int as avaliacoes
      from equipe e
      cross join (select ((now() at time zone 'America/Sao_Paulo')::date)::timestamp at time zone 'America/Sao_Paulo' as inicio_hoje) v
      join public.agendamentos a on a.terapeuta_id = e.user_id and a.paciente_id is not null
     where a.data_inicio >= greatest(p_de, e.desde) and a.data_inicio < p_ate
     group by e.user_id
  ),
  clientes as (
    select e.user_id,
           count(*) filter (where public._cliente_em_acompanhamento(p))::int as ativos,
           count(*) filter (where p.ativo is not false and p.created_at >= greatest(p_de, e.desde) and p.created_at < p_ate)::int as novos,
           count(*) filter (where public._cliente_em_acompanhamento(p) and public.termo_lgpd_atual_aceito(p.lgpd_versao))::int as com_termo
      from equipe e
      join public.pacientes p on p.terapeuta_id = e.user_id and (p.clinica_id = p_clinica or (e.eh_dono and p.clinica_id is null))
     group by e.user_id
  ),
  vendas_ as (
    select e.user_id,
           count(*) filter (where v.status = 'confirmado')::int as confirmadas_qtd,
           coalesce(sum(v.valor_total) filter (where v.status = 'confirmado'), 0) as confirmadas_valor,
           count(*) filter (where v.status = 'pendente')::int as pendentes_qtd,
           coalesce(sum(v.valor_total) filter (where v.status = 'pendente'), 0) as pendentes_valor,
           count(*) filter (where v.status = 'cancelado')::int as canceladas_qtd
      from equipe e
      join public.vendas v on v.terapeuta_id = e.user_id
     where v.data_venda >= greatest(p_de, e.desde) and v.data_venda < p_ate
     group by e.user_id
  ),
  sessoes_ as (
    select e.user_id, count(*)::int as qtd, coalesce(sum(c.valor_cobrado), 0) as valor
      from equipe e
      join public.controle_sessoes c on c.terapeuta_id = e.user_id
     where public._sessao_no_caixa(c)
       and coalesce(c.data_recebimento, c.data_sessao) >= greatest(p_de, e.desde)
       and coalesce(c.data_recebimento, c.data_sessao) < p_ate
     group by e.user_id
  ),
  linhas as (
    select e.user_id, e.papel, e.perfil,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') as nome,
           e.aceito_em, e.desde, e.eh_dono, e.created_at,
           case when e.eh_dono or e.aceito_em is null then null
                else (now() at time zone 'America/Sao_Paulo')::date - (e.aceito_em at time zone 'America/Sao_Paulo')::date end as entrou_ha_dias,
           public._tem_horarios_de_atendimento(e.user_id) as tem_horarios,
           coalesce(nullif(btrim(coalesce(pr.registro_profissional, '')), ''), nullif(btrim(coalesce(pr.crefito, '')), '')) is not null as registro_preenchido,
           coalesce(pr.verificado, false) as verificado,
           coalesce(a.feitas, 0) as feitas, coalesce(a.faltas, 0) as faltas, coalesce(a.canceladas, 0) as canceladas,
           coalesce(a.a_fazer, 0) as a_fazer, coalesce(a.sem_baixa, 0) as sem_baixa, coalesce(a.avaliacoes, 0) as avaliacoes,
           coalesce(c.ativos, 0) as clientes_ativos, coalesce(c.novos, 0) as clientes_novos, coalesce(c.com_termo, 0) as clientes_com_termo,
           coalesce(v.confirmadas_qtd, 0) as vendas_qtd, coalesce(v.confirmadas_valor, 0) as vendas_valor,
           coalesce(s.qtd, 0) as sessoes_qtd, coalesce(s.valor, 0) as sessoes_valor,
           coalesce(v.pendentes_qtd, 0) as pendentes_qtd, coalesce(v.pendentes_valor, 0) as a_receber,
           coalesce(v.canceladas_qtd, 0) as vendas_canceladas
      from equipe e
      left join public.profiles pr on pr.user_id = e.user_id
      left join agenda a on a.user_id = e.user_id
      left join clientes c on c.user_id = e.user_id
      left join vendas_ v on v.user_id = e.user_id
      left join sessoes_ s on s.user_id = e.user_id
  )
  select l.user_id, l.papel, l.perfil, l.nome, l.aceito_em, l.desde, l.entrou_ha_dias,
         l.tem_horarios, l.registro_preenchido, l.verificado,
         l.feitas, l.faltas, l.canceladas, l.a_fazer, l.sem_baixa, l.avaliacoes,
         l.clientes_ativos, l.clientes_novos, l.clientes_com_termo,
         l.vendas_qtd, l.vendas_valor, l.sessoes_qtd, l.sessoes_valor,
         l.pendentes_qtd, l.a_receber, l.vendas_canceladas,
         coalesce(sum(l.vendas_valor + l.sessoes_valor) over (), 0) as recebido_clinica
    from linhas l
   order by l.eh_dono desc, l.created_at, l.user_id
$$;
revoke all on function public._equipe_numeros(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Tudo da tela "Equipe da clínica" para o período [p_inicio, p_fim] (datas de Brasília, no máximo 93 dias).
--   p_com_agenda_proxima: também conta as marcadas e os horários livres dos próximos 7 dias de cada pessoa (mais pesado; só o período atual precisa).
create or replace function public.clinica_equipe_resumo(p_inicio date, p_fim date, p_com_agenda_proxima boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_fim_proximos timestamptz := ((now() at time zone 'America/Sao_Paulo')::date + 7)::timestamp at time zone 'America/Sao_Paulo';
  v_de timestamptz;
  v_ate timestamptz;
  v_pessoas jsonb;
  v_recepcao jsonb;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_inicio is null or p_fim is null or p_fim < p_inicio or p_fim - p_inicio > 92
     or p_inicio < date '2000-01-01' or p_fim > date '2100-12-31' then
    raise exception 'periodo_da_equipe_invalido' using errcode = '22023';
  end if;
  v_de := p_inicio::timestamp at time zone 'America/Sao_Paulo';
  v_ate := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', n.user_id, 'papel', n.papel, 'perfil', n.perfil, 'nome', n.nome,
           'aceito_em', n.aceito_em, 'entrou_ha_dias', n.entrou_ha_dias,
           'tem_horarios', n.tem_horarios, 'registro_preenchido', n.registro_preenchido, 'verificado', n.verificado,
           'feitas', n.feitas, 'faltas', n.faltas, 'canceladas', n.canceladas, 'a_fazer', n.a_fazer,
           'sem_baixa', n.sem_baixa, 'avaliacoes', n.avaliacoes,
           'clientes_ativos', n.clientes_ativos, 'clientes_novos', n.clientes_novos, 'clientes_com_termo', n.clientes_com_termo,
           'vendas_qtd', n.vendas_qtd, 'vendas_valor', n.vendas_valor, 'sessoes_qtd', n.sessoes_qtd, 'sessoes_valor', n.sessoes_valor,
           'pendentes_qtd', n.pendentes_qtd, 'a_receber', n.a_receber, 'vendas_canceladas', n.vendas_canceladas,
           'proximos7', case when p_com_agenda_proxima then jsonb_build_object(
               'marcadas', (select count(*)::int from public.agendamentos a
                             where a.terapeuta_id = n.user_id and a.paciente_id is not null and a.status = 'confirmado'
                               and a.data_inicio >= now() and a.data_inicio < v_fim_proximos),
               'livres', (select count(*)::int from public.clinica_horarios_do_profissional(n.user_id, v_hoje, v_hoje + 6))) end,
           'combinado', case when n.papel = 'profissional' then public._combinado_json(v_clinica, n.user_id) end
         ) order by (n.papel = 'dono') desc, n.desde, n.user_id), '[]'::jsonb)
    into v_pessoas
    from public._equipe_numeros(v_clinica, v_de, v_ate) n;

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', m.user_id,
           'nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           'aceito_em', m.aceito_em,
           'vendas_qtd', coalesce(v.qtd, 0), 'vendas_valor', coalesce(v.valor, 0),
           'cobrancas_qtd', coalesce(s.qtd, 0), 'cobrancas_valor', coalesce(s.valor, 0)
         ) order by m.created_at, m.user_id), '[]'::jsonb)
    into v_recepcao
    from public.clinica_membros m
    left join public.profiles pr on pr.user_id = m.user_id
    left join lateral (
      select count(*)::int as qtd, coalesce(sum(x.valor_total), 0) as valor
        from public.vendas x
       where x.registrado_por = m.user_id and x.clinica_id = v_clinica and x.status in ('confirmado', 'pendente')
         and x.created_at >= greatest(v_de, coalesce(m.aceito_em, m.created_at)) and x.created_at < v_ate
    ) v on true
    left join lateral (
      select count(*)::int as qtd, coalesce(sum(c.valor_cobrado), 0) as valor
        from public.sessoes_cobranca_registro r
        join public.controle_sessoes c on c.id = r.sessao_id
       where r.registrado_por = m.user_id and c.clinica_id = v_clinica and public._sessao_no_caixa(c)
         and r.registrado_em >= greatest(v_de, coalesce(m.aceito_em, m.created_at)) and r.registrado_em < v_ate
    ) s on true
   where m.clinica_id = v_clinica and m.status = 'ativo' and m.papel = 'recepcao';

  return jsonb_build_object(
    'periodo', jsonb_build_object('inicio', p_inicio, 'fim', p_fim),
    'hoje', v_hoje,
    'pessoas', v_pessoas,
    'recepcao', v_recepcao
  );
end; $$;
revoke all on function public.clinica_equipe_resumo(date, date, boolean) from public, anon;
grant execute on function public.clinica_equipe_resumo(date, date, boolean) to authenticated;

-- A ficha de UMA pessoa no período: agenda (com as semanas), clientes, quantidades de registros, dinheiro e o combinado de pagamento.
create or replace function public.clinica_equipe_ficha(p_user uuid, p_inicio date, p_fim date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_de timestamptz;
  v_ate timestamptz;
  n record;
  v_semanas jsonb;
  v_sumidos int;
  v_exames int;
  v_evolucoes int;
  v_marcadas7 int;
  v_livres7 int;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_inicio is null or p_fim is null or p_fim < p_inicio or p_fim - p_inicio > 92
     or p_inicio < date '2000-01-01' or p_fim > date '2100-12-31' then
    raise exception 'periodo_da_equipe_invalido' using errcode = '22023';
  end if;
  v_de := p_inicio::timestamp at time zone 'America/Sao_Paulo';
  v_ate := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';

  select * into n from public._equipe_numeros(v_clinica, v_de, v_ate) x where x.user_id = p_user;
  if not found then raise exception 'pessoa_invalida' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('inicio', s.ini, 'fim', s.fim, 'feitas', s.feitas) order by s.ini), '[]'::jsonb)
    into v_semanas
    from (
      select p_inicio + 7 * k as ini, least(p_inicio + 7 * k + 6, p_fim) as fim,
             (select count(*)::int from public.agendamentos a
               where a.terapeuta_id = p_user and a.paciente_id is not null and a.status = 'concluido'
                 and a.data_inicio >= greatest(((p_inicio + 7 * k)::timestamp at time zone 'America/Sao_Paulo'), n.desde)
                 and a.data_inicio < ((least(p_inicio + 7 * k + 6, p_fim) + 1)::timestamp at time zone 'America/Sao_Paulo')) as feitas
        from generate_series(0, (p_fim - p_inicio) / 7) k
    ) s;

  select count(*)::int into v_sumidos
    from public._clientes_sumidos_lista(p_user, false) s
    join public.pacientes p on p.id = s.paciente_id
   where p.clinica_id = v_clinica or (n.papel = 'dono' and p.clinica_id is null);

  select count(*)::int into v_exames
    from public.exames_presenciais x
   where x.terapeuta_id = p_user and x.data_exame >= p_inicio and x.data_exame <= p_fim and x.created_at >= n.desde;

  select count(*)::int into v_evolucoes
    from public.notas_prontuario t
   where t.terapeuta_id = p_user and t.tipo = 'evolucao'
     and t.created_at >= greatest(v_de, n.desde) and t.created_at < v_ate;

  select count(*)::int into v_marcadas7
    from public.agendamentos a
   where a.terapeuta_id = p_user and a.paciente_id is not null and a.status = 'confirmado'
     and a.data_inicio >= now() and a.data_inicio < ((v_hoje + 7)::timestamp at time zone 'America/Sao_Paulo');
  select count(*)::int into v_livres7 from public.clinica_horarios_do_profissional(p_user, v_hoje, v_hoje + 6);

  return jsonb_build_object(
    'periodo', jsonb_build_object('inicio', p_inicio, 'fim', p_fim),
    'hoje', v_hoje,
    'pessoa', jsonb_build_object(
      'user_id', n.user_id, 'nome', n.nome, 'papel', n.papel, 'perfil', n.perfil,
      'aceito_em', n.aceito_em, 'entrou_ha_dias', n.entrou_ha_dias,
      'tem_horarios', n.tem_horarios, 'registro_preenchido', n.registro_preenchido, 'verificado', n.verificado),
    'agenda', jsonb_build_object(
      'feitas', n.feitas, 'faltas', n.faltas, 'canceladas', n.canceladas, 'a_fazer', n.a_fazer, 'sem_baixa', n.sem_baixa,
      'por_semana', v_semanas,
      'proximos7', jsonb_build_object('marcadas', v_marcadas7, 'livres', v_livres7)),
    'clientes', jsonb_build_object(
      'ativos', n.clientes_ativos, 'novos', n.clientes_novos, 'sumidos', v_sumidos, 'com_termo', n.clientes_com_termo),
    'registros', jsonb_build_object('avaliacoes', n.avaliacoes, 'exames', v_exames, 'evolucoes', v_evolucoes),
    'dinheiro', jsonb_build_object(
      'vendas_qtd', n.vendas_qtd, 'vendas_valor', n.vendas_valor, 'sessoes_qtd', n.sessoes_qtd, 'sessoes_valor', n.sessoes_valor,
      'pendentes_qtd', n.pendentes_qtd, 'a_receber', n.a_receber, 'vendas_canceladas', n.vendas_canceladas,
      'recebido_clinica', n.recebido_clinica),
    'combinado', case when n.papel = 'profissional' then public._combinado_json(v_clinica, p_user) end
  );
end; $$;
revoke all on function public.clinica_equipe_ficha(uuid, date, date) from public, anon;
grant execute on function public.clinica_equipe_ficha(uuid, date, date) to authenticated;
