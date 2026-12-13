-- Termo LGPD v1.1: o consentimento passa a dizer que o cuidado é interdisciplinar.
--
-- Decisão do Rafael: no LGPD não se diz que os dados são "para a clínica"; o serviço é interdisciplinar e isso é o que trata
-- melhor a individualidade do cliente (docs/lgpd-cuidado-interdisciplinar.md). O termo curto que o cliente marca ao completar
-- o cadastro no portal agora tem o mesmo texto e a mesma versão do front (src/lib/lgpd/termo.ts) e da edge function
-- register-patient. A função é a mesma de 20261103120000; só mudam a versão e o texto gravados. Termos já aceitos não são
-- tocados: cada um fica como foi assinado.

create or replace function public.salvar_cadastro_paciente_autenticado(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_paciente_id uuid;
  v_terapeuta_id uuid;
  v_status_anterior text;
  v_lgpd_anterior timestamptz;
  v_lgpd boolean := coalesce((p_data->>'lgpd_aceite')::boolean, false);
begin
  if v_uid is null then
    raise exception 'nao_autenticado';
  end if;
  if not v_lgpd then
    raise exception 'lgpd_obrigatorio';
  end if;

  select id, terapeuta_id, cadastro_status, lgpd_aceite_em
    into v_paciente_id, v_terapeuta_id, v_status_anterior, v_lgpd_anterior
  from public.pacientes
  where user_id = v_uid
  limit 1;

  if v_paciente_id is null then
    raise exception 'paciente_nao_vinculado';
  end if;

  update public.pacientes set
    nome = coalesce(nullif(p_data->>'nome',''), nome),
    sobrenome = coalesce(nullif(p_data->>'sobrenome',''), sobrenome),
    telefone = coalesce(nullif(p_data->>'telefone',''), telefone),
    cpf = coalesce(nullif(p_data->>'cpf',''), cpf),
    data_nascimento = coalesce(nullif(p_data->>'data_nascimento','')::date, data_nascimento),
    genero = coalesce(nullif(p_data->>'genero',''), genero),
    cep = coalesce(nullif(p_data->>'cep',''), cep),
    endereco = coalesce(nullif(p_data->>'endereco',''), endereco),
    endereco_numero = coalesce(nullif(p_data->>'endereco_numero',''), endereco_numero),
    endereco_complemento = coalesce(nullif(p_data->>'endereco_complemento',''), endereco_complemento),
    bairro = coalesce(nullif(p_data->>'bairro',''), bairro),
    cidade = coalesce(nullif(p_data->>'cidade',''), cidade),
    uf = coalesce(nullif(p_data->>'uf',''), uf),
    queixa_principal = coalesce(nullif(p_data->>'queixa_principal',''), queixa_principal),
    alergias = coalesce(nullif(p_data->>'alergias',''), alergias),
    medicamentos_uso = coalesce(nullif(p_data->>'medicamentos_uso',''), medicamentos_uso),
    condicoes_preexistentes = coalesce(nullif(p_data->>'condicoes_preexistentes',''), condicoes_preexistentes),
    contato_emergencia_nome = coalesce(nullif(p_data->>'contato_emergencia_nome',''), contato_emergencia_nome),
    contato_emergencia_telefone = coalesce(nullif(p_data->>'contato_emergencia_telefone',''), contato_emergencia_telefone),
    contato_emergencia_parentesco = coalesce(nullif(p_data->>'contato_emergencia_parentesco',''), contato_emergencia_parentesco),
    lgpd_aceite_em = coalesce(lgpd_aceite_em, now()),
    lgpd_versao = coalesce(lgpd_versao, '1.1'),
    cadastro_status = 'completo',
    updated_at = now()
  where id = v_paciente_id;

  if v_terapeuta_id is not null and v_lgpd_anterior is null then
    begin
      insert into public.termos_consentimento (paciente_id, terapeuta_id, tipo, versao, texto_termo, aceito, data_aceite)
      values (
        v_paciente_id, v_terapeuta_id, 'lgpd', '1.1',
        'Autorizo o tratamento dos meus dados pessoais e de saúde para o meu cuidado em saúde, inclusive por profissionais de outras áreas que participem do meu atendimento, conforme a LGPD.',
        true, now());
    exception when others then
      raise warning 'salvar_cadastro_paciente_autenticado: termo LGPD nao registrado (%)', sqlerrm;
    end;
  end if;

  if v_terapeuta_id is not null and v_status_anterior is distinct from 'completo' then
    begin
      insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
      values (
        v_terapeuta_id,
        'paciente_completou_cadastro',
        '✅ Paciente completou o cadastro',
        'O paciente terminou de preencher os dados completos.',
        '/pacientes/' || v_paciente_id,
        jsonb_build_object('paciente_id', v_paciente_id, 'source', 'portal_autenticado'));
    exception when others then
      raise warning 'salvar_cadastro_paciente_autenticado: aviso ao profissional nao registrado (%)', sqlerrm;
    end;
  end if;

  return jsonb_build_object('ok', true, 'paciente_id', v_paciente_id);
end;
$$;

revoke execute on function public.salvar_cadastro_paciente_autenticado(jsonb) from public, anon;
grant execute on function public.salvar_cadastro_paciente_autenticado(jsonb) to authenticated;
