-- Exames e testes num lugar só: o profissional revisa linha por linha o que pode ir para o laudo do cliente e para o histórico clínico.
-- O cliente vê só o que o profissional confirmou, e essa regra mora no banco:
--
--   * exames_presenciais.revisao (jsonb): a revisão do profissional, uma linha por achado:
--       { "v": 1, "por": <uuid>, "em": <data>, "linhas": [ { "chave", "titulo", "texto", "usar", "laudo", "historico", "levadoEm" } ] }
--     O texto confirmado (e editado) fica copiado aqui; o cliente nunca lê `dados`, só esse texto.
--   * Exame SEM revisão continua como era: visível ao cliente só se visivel_paciente = true (os já liberados antes desta migração
--     continuam visíveis "como estão"). Exame COM revisão sai da leitura direta do cliente e só chega pela função abaixo.
--   * public.exames_liberados_do_cliente(): devolve ao cliente só as linhas com usar = true E laudo = true, dos exames
--     presenciais revisados e das análises em vídeo (notas_prontuario, tipo analise_angular com revisão em dados_extras.revisao).
--   * As notas de análise angular (foto ou vídeo) ficam só para a equipe, como o laudo postural ainda em revisão (migração
--     20261214150000): o cliente lê delas apenas o que o profissional confirmou, pela função acima. O download do próprio histórico
--     (meu_historico_clinico) segue a mesma regra do portal.
--   * visivel_paciente passa a nascer FALSE: um exame novo aguarda a revisão do profissional.
--
-- Não muda: os motores de IA dos planos e a triagem de segurança continuam lendo `dados` e `resumo` completos (chave de serviço);
-- o profissional continua vendo e mudando só os próprios exames (política exames_presenciais_terapeuta_all).
-- Reverter: recriar a política exames_presenciais_paciente_select pela migração 20260720140000, a de notas pela 20261214150000 e a
--   função meu_historico_clinico pela 20261216110000; dropar as duas funções novas e a coluna revisao; voltar o padrão de visivel_paciente para true.

alter table public.exames_presenciais add column if not exists revisao jsonb;
alter table public.exames_presenciais drop constraint if exists exames_presenciais_revisao_objeto;
alter table public.exames_presenciais add constraint exames_presenciais_revisao_objeto
  check (revisao is null or jsonb_typeof(revisao) = 'object');
alter table public.exames_presenciais alter column visivel_paciente set default false;

-- O cliente lê direto só os exames já liberados no modelo antigo (sem revisão). Os revisados vêm pela função.
drop policy if exists exames_presenciais_paciente_select on public.exames_presenciais;
create policy exames_presenciais_paciente_select
  on public.exames_presenciais for select to authenticated
  using (
    visivel_paciente
    and revisao is null
    and exists (
      select 1 from public.pacientes p
      where p.id = exames_presenciais.paciente_id and p.user_id = auth.uid()
    )
  );

-- O cliente lê as próprias notas do prontuário, menos a análise angular (crua, é hipótese) e o laudo postural ainda em revisão.
drop policy if exists "Pacientes leem próprias notas" on public.notas_prontuario;
create policy "Pacientes leem próprias notas" on public.notas_prontuario for select
  using (
    exists (select 1 from public.pacientes p where p.id = notas_prontuario.paciente_id and p.user_id = auth.uid())
    and tipo is distinct from 'analise_angular'
    and (tipo is distinct from 'laudo_postural' or jsonb_typeof(dados_extras -> 'liberado') = 'object')
  );

-- Das linhas revisadas, só as confirmadas para o laudo do cliente (usar e laudo ligados e com texto), só com título e texto.
create or replace function public._exame_linhas_do_laudo(p_revisao jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('titulo', coalesce(l.x ->> 'titulo', ''), 'texto', btrim(l.x ->> 'texto')) order by l.ord),
    '[]'::jsonb)
  from jsonb_array_elements(
         case when jsonb_typeof(p_revisao -> 'linhas') = 'array' then p_revisao -> 'linhas' else '[]'::jsonb end
       ) with ordinality as l(x, ord)
  where l.x -> 'usar' = 'true'::jsonb
    and l.x -> 'laudo' = 'true'::jsonb
    and nullif(btrim(coalesce(l.x ->> 'texto', '')), '') is not null
$$;

-- O que o cliente logado enxerga dos exames revisados: só as linhas confirmadas para o laudo, nunca `dados` nem as outras linhas.
create or replace function public.exames_liberados_do_cliente()
returns table (origem text, id uuid, paciente_id uuid, tipo text, data_exame date, linhas jsonb)
language sql
stable
security definer
set search_path = public
as $$
  with eu as (
    select p.id from public.pacientes p where p.user_id = auth.uid()
  ),
  dos_exames as (
    select 'exame'::text as origem, e.id, e.paciente_id, e.tipo, e.data_exame, public._exame_linhas_do_laudo(e.revisao) as linhas
      from public.exames_presenciais e
     where e.paciente_id in (select id from eu) and e.revisao is not null
  ),
  dos_videos as (
    select 'nota'::text as origem, n.id, n.paciente_id, 'video'::text as tipo,
           (n.created_at at time zone 'America/Sao_Paulo')::date as data_exame,
           public._exame_linhas_do_laudo(n.dados_extras -> 'revisao') as linhas
      from public.notas_prontuario n
     where n.paciente_id in (select id from eu)
       and n.tipo = 'analise_angular'
       and n.dados_extras ->> 'metodo' in ('video_gesto', 'video_ponto_a_ponto')
       and n.dados_extras -> 'revisao' is not null
  )
  select t.origem, t.id, t.paciente_id, t.tipo, t.data_exame, t.linhas
    from (select * from dos_exames union all select * from dos_videos) t
   where jsonb_array_length(t.linhas) > 0
   order by t.data_exame desc, t.id
$$;

revoke all on function public._exame_linhas_do_laudo(jsonb) from public, anon, authenticated;
revoke all on function public.exames_liberados_do_cliente() from public, anon;
grant execute on function public.exames_liberados_do_cliente() to authenticated;

-- O download do próprio histórico passa a trazer as mesmas notas que o portal mostra: sem a análise angular (foto ou vídeo) e sem o
-- laudo postural que ainda não foi liberado. O resto da função é idêntico ao da migração 20261216110000.
create or replace function public.meu_historico_clinico()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_p public.pacientes%rowtype;
  v_j jsonb;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  select * into v_p from public.pacientes where user_id = v_uid limit 1;
  if v_p.id is null then raise exception 'sem_cadastro'; end if;
  v_j := to_jsonb(v_p);

  return jsonb_build_object(
    'gerado_em', now(),
    'cliente', jsonb_strip_nulls(jsonb_build_object(
      'nome', v_p.nome, 'sobrenome', v_p.sobrenome, 'cpf', v_p.cpf, 'data_nascimento', v_p.data_nascimento,
      'sexo', v_p.sexo, 'genero', v_p.genero, 'email', v_p.email, 'telefone', v_p.telefone,
      'endereco', v_p.endereco, 'endereco_numero', v_p.endereco_numero, 'endereco_complemento', v_p.endereco_complemento,
      'bairro', v_p.bairro, 'cidade', v_p.cidade, 'uf', v_p.uf, 'cep', v_p.cep,
      'contato_emergencia_nome', v_p.contato_emergencia_nome, 'contato_emergencia_parentesco', v_p.contato_emergencia_parentesco,
      'contato_emergencia_telefone', v_p.contato_emergencia_telefone, 'plano_saude', v_p.plano_saude,
      'queixa_principal', v_p.queixa_principal, 'alergias', v_p.alergias, 'medicamentos_uso', v_p.medicamentos_uso,
      'condicoes_preexistentes', v_p.condicoes_preexistentes, 'historico_clinico', v_j -> 'historico_clinico')),
    'notas', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', n.created_at, 'tipo', n.tipo, 'titulo', n.titulo, 'texto', n.descricao, 'autor', public._autor_do_registro(n.terapeuta_id)))
        order by n.created_at) from public.notas_prontuario n where n.paciente_id = v_p.id
          and n.tipo is distinct from 'analise_angular'
          and (n.tipo is distinct from 'laudo_postural' or jsonb_typeof(n.dados_extras -> 'liberado') = 'object')), '[]'::jsonb),
    'diagnosticos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', d.data_diagnostico, 'cid_codigo', d.cid_codigo, 'cid_descricao', d.cid_descricao, 'tipo', d.tipo,
        'ativo', d.ativo, 'observacao', d.observacao, 'autor', public._autor_do_registro(d.terapeuta_id)))
        order by d.data_diagnostico nulls last, d.created_at) from public.diagnosticos_paciente d where d.paciente_id = v_p.id), '[]'::jsonb),
    'atestados', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', a.data_inicio, 'dias_afastamento', a.dias_afastamento, 'cid_codigo', a.cid_codigo, 'cid_descricao', a.cid_descricao,
        'motivo', a.motivo, 'tipo', a.tipo, 'autor', public._autor_do_registro(a.terapeuta_id)))
        order by a.data_inicio nulls last, a.created_at) from public.atestados_medicos a where a.paciente_id = v_p.id), '[]'::jsonb),
    'prescricoes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', r.data_emissao, 'tipo', r.tipo, 'itens', r.itens, 'orientacoes', r.orientacoes, 'autor', public._autor_do_registro(r.terapeuta_id)))
        order by r.data_emissao nulls last, r.created_at) from public.prescricoes_paciente r where r.paciente_id = v_p.id), '[]'::jsonb),
    'documentos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', o.data_emissao, 'tipo', o.tipo, 'titulo', o.titulo, 'texto', o.conteudo, 'autor', public._autor_do_registro(o.terapeuta_id)))
        order by o.data_emissao nulls last, o.created_at) from public.documentos_emitidos o where o.paciente_id = v_p.id), '[]'::jsonb),
    'historia_de_vida', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', h.data_evento, 'tipo', h.tipo, 'titulo', h.titulo, 'texto', h.descricao, 'sistema_corporal', h.sistema_corporal,
        'severidade', h.severidade, 'resolvido', h.resolvido, 'autor', public._autor_do_registro(h.terapeuta_id)))
        order by h.data_evento nulls last, h.created_at) from public.historia_vida_paciente h where h.paciente_id = v_p.id), '[]'::jsonb),
    'testes_funcionais', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', t.data_teste, 'teste', t.tipo_teste, 'resultado', t.resultado, 'unidade', t.unidade, 'classificacao', t.classificacao,
        'observacao', t.observacao, 'autor', public._autor_do_registro(t.terapeuta_id)))
        order by t.data_teste nulls last, t.created_at) from public.testes_funcionais_paciente t where t.paciente_id = v_p.id), '[]'::jsonb),
    'sinais_vitais', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', s.medido_em, 'peso_kg', s.peso_kg, 'altura_cm', s.altura_cm, 'pa_sistolica', s.pa_sistolica, 'pa_diastolica', s.pa_diastolica,
        'fc', s.fc, 'spo2', s.spo2, 'temperatura', s.temperatura, 'glicemia', s.glicemia, 'observacoes', s.observacoes,
        'autor', public._autor_do_registro(s.terapeuta_id)))
        order by s.medido_em nulls last, s.created_at) from public.sinais_vitais s where s.paciente_id = v_p.id), '[]'::jsonb),
    'antropometria', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', m.data_medicao, 'peso_kg', m.peso_kg, 'altura_cm', m.altura_cm, 'imc', m.imc, 'gordura_pct', m.gordura_pct,
        'massa_magra_kg', m.massa_magra_kg, 'cintura_cm', m.cintura_cm, 'quadril_cm', m.quadril_cm, 'observacao', m.observacao,
        'autor', public._autor_do_registro(m.terapeuta_id)))
        order by m.data_medicao nulls last, m.created_at) from public.antropometria m where m.paciente_id = v_p.id), '[]'::jsonb),
    'exames', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', e.data_exame, 'tipo', e.tipo, 'dados', e.dados_extraidos, 'autor', public._autor_do_registro(e.terapeuta_id)))
        order by e.data_exame nulls last, e.created_at) from public.exames_importados e where e.paciente_id = v_p.id and e.erro is null), '[]'::jsonb),
    'evolucao_myid', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'data', v.data_registro, 'numero', v.numero_avaliacao, 'pontuacao', v.id_final, 'classificacao', v.classificacao, 'observacoes', v.observacoes))
        order by v.data_registro nulls last, v.created_at) from public.evolucao_paciente v where v.paciente_id = v_p.id), '[]'::jsonb),
    'termos_aceitos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'tipo', c.tipo, 'versao', c.versao, 'aceito', c.aceito, 'data', c.data_aceite))
        order by c.data_aceite nulls last, c.created_at) from public.termos_consentimento c where c.paciente_id = v_p.id), '[]'::jsonb)
  );
end; $function$;

revoke all on function public.meu_historico_clinico() from public, anon;
grant execute on function public.meu_historico_clinico() to authenticated;
