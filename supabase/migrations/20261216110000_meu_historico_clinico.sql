-- O cliente leva o próprio histórico clínico para onde quiser (portabilidade, LGPD art. 18, V).
-- meu_historico_clinico(): devolve ao cliente logado a cópia do que está registrado sobre ele, com a data e o autor
-- (nome, profissão e registro no conselho) de cada registro. Só devolve o cadastro ligado à própria conta
-- (pacientes.user_id = auth.uid()): não recebe parâmetro, então ninguém pede o histórico de outra pessoa.
-- É cópia: nada sai do prontuário original. Não entram campos internos (token do portal, pontos, valores, observações
-- internas do profissional) nem arquivos (fotos e PDFs de exames); o PDF avisa isso ao cliente.
-- A tela decide o formato (PDF para ler/imprimir, JSON para computador); aqui só se monta o conteúdo.

create or replace function public._autor_do_registro(p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'nome', nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
    'profissao', p.perfil_profissional::text,
    'registro', nullif(btrim(coalesce(p.registro_profissional, '')), ''))
  from (select 1) x left join public.profiles p on p.user_id = p_uid
$$;
revoke all on function public._autor_do_registro(uuid) from public, anon, authenticated;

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
        order by n.created_at) from public.notas_prontuario n where n.paciente_id = v_p.id), '[]'::jsonb),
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
