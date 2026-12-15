-- ganhar_xp aceitava QUALQUER chave: o cliente chamava a função com chaves inventadas e ganhava até 150 XP por chave, sem teto
-- (provado: 150, 300, 450...). XP vira recompensa (`recompensas_resgates`), então isso era brinde de graça.
--
-- Agora a função só aceita os tipos de evento que o app realmente credita (prefixo da chave antes do primeiro ":"), limita o XP de
-- cada tipo ao valor que o app usa e trava um teto de XP por cliente por dia (fuso de São Paulo). Passou do teto, o evento é recusado
-- sem erro (o app dispara e esquece). Quem pode creditar continua igual: o próprio cliente ou o terapeuta dono.
--
--   tipo        quem credita                                    máximo por evento
--   diario      diário do cliente (1x por dia)                  10
--   treino      treino do dia concluído (1x por dia)            15
--   treino-ia   sessão do plano de treino de IA (por dia)       25
--   desafio     desafio do dia da avaliação (1x por dia)        20
--   missao      missão de saúde do dia                          20
--   meta        meta da semana                                  100
--
-- O teto diário (800) fica acima do pior dia legítimo (todas as missões + treinos + as 4 metas da semana no mesmo dia, ~570).
-- A linha do cliente é travada durante a conta para duas chamadas ao mesmo tempo não passarem juntas do teto.

create or replace function public.ganhar_xp(p_paciente_id uuid, p_chave text, p_xp integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c_teto_diario constant integer := 800;
  v_tipo text;
  v_max integer;
  v_xp integer;
  v_total integer;
  v_hoje integer;
  v_autorizado boolean;
begin
  -- Só o próprio paciente ou o terapeuta dono podem creditar.
  select exists (
    select 1 from public.pacientes
    where id = p_paciente_id and (user_id = auth.uid() or terapeuta_id = auth.uid())
  ) into v_autorizado;
  if not v_autorizado then
    return jsonb_build_object('creditado', false, 'erro', 'nao_autorizado');
  end if;

  v_tipo := split_part(coalesce(p_chave, ''), ':', 1);
  v_max := case v_tipo
    when 'diario' then 10
    when 'treino' then 15
    when 'treino-ia' then 25
    when 'desafio' then 20
    when 'missao' then 20
    when 'meta' then 100
    else null
  end;
  if v_max is null or position(':' in p_chave) = 0 or length(p_chave) > 120 then
    return jsonb_build_object('creditado', false, 'erro', 'chave_invalida');
  end if;

  v_xp := least(greatest(coalesce(p_xp, 0), 0), v_max);
  if v_xp = 0 then
    return jsonb_build_object('creditado', false, 'erro', 'parametros');
  end if;

  -- Trava a linha do cliente: a soma do dia e o crédito abaixo acontecem sem outra chamada no meio.
  select coalesce(xp_total, 0) into v_total from public.pacientes where id = p_paciente_id for update;

  select coalesce(sum(xp), 0) into v_hoje
    from public.xp_eventos
   where paciente_id = p_paciente_id
     and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if v_hoje + v_xp > c_teto_diario then
    return jsonb_build_object('creditado', false, 'erro', 'limite_diario', 'xp_total', v_total);
  end if;

  insert into public.xp_eventos (paciente_id, chave, xp)
  values (p_paciente_id, p_chave, v_xp)
  on conflict (paciente_id, chave) do nothing;

  if not found then
    return jsonb_build_object('creditado', false, 'xp_total', v_total);
  end if;

  update public.pacientes
     set xp_total = coalesce(xp_total, 0) + v_xp
   where id = p_paciente_id
  returning xp_total into v_total;

  return jsonb_build_object('creditado', true, 'xp', v_xp, 'xp_total', v_total);
end;
$$;
