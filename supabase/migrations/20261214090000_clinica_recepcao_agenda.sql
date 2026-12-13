-- PLANO CLÍNICA — a Recepção marca pelos profissionais (decisão do Rafael, 13/12/2026).
--
--  * a Recepção lê, marca e remarca a agenda dos profissionais da própria clínica, como o administrador já faz;
--  * só marca para quem ATENDE na clínica (profissional, ou o administrador que atende) e só com cliente da clínica;
--  * não lê nada clínico: a tabela pacientes continua fechada; o cadastro (nome, telefone) vem pelas funções abaixo,
--    que nunca devolvem texto clínico;
--  * não apaga agendamento (para cancelar, muda o status), igual ao administrador.
-- Tudo aditivo: as políticas do administrador e do profissional não mudam.

-- Clínica em que quem está logado é da Recepção (ativo); nula para quem não é.
create or replace function public.clinica_que_recepciono()
returns uuid language sql stable security definer set search_path = public as $$
  select m.clinica_id from public.clinica_membros m
   where m.user_id = auth.uid() and m.status = 'ativo' and m.papel = 'recepcao'
   limit 1
$$;
revoke all on function public.clinica_que_recepciono() from public, anon;
grant execute on function public.clinica_que_recepciono() to authenticated;

-- Clínica cuja agenda quem está logado cuida: a que administra ou, se for da Recepção, a dela.
create or replace function public.clinica_que_agendo()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(public.clinica_que_administro(), public.clinica_que_recepciono())
$$;
revoke all on function public.clinica_que_agendo() from public, anon;
grant execute on function public.clinica_que_agendo() to authenticated;

-- Quem pode receber marcação na clínica: profissional ativo, ou o administrador que também atende.
create or replace function public.atende_na_clinica(p_user uuid, p_clinica uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.clinica_membros m
     where m.user_id = p_user and m.clinica_id = p_clinica and m.status = 'ativo' and m.papel = 'profissional'
  ) or exists (
    select 1 from public.clinicas c where c.id = p_clinica and c.dono_user_id = p_user and c.dono_atende
  )
$$;
revoke all on function public.atende_na_clinica(uuid, uuid) from public, anon;
grant execute on function public.atende_na_clinica(uuid, uuid) to authenticated;

-- Marcação sem cliente (nome avulso) ou com cliente desta clínica.
create or replace function public.cliente_da_clinica(p_paciente uuid, p_clinica uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_paciente is null
      or exists (select 1 from public.pacientes p where p.id = p_paciente and p.clinica_id = p_clinica)
$$;
revoke all on function public.cliente_da_clinica(uuid, uuid) from public, anon;
grant execute on function public.cliente_da_clinica(uuid, uuid) to authenticated;

drop policy if exists "Recepcao le a agenda da clinica" on public.agendamentos;
create policy "Recepcao le a agenda da clinica" on public.agendamentos for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_recepciono()));

-- O carimbo clinica_id vem do gatilho a partir do profissional; a checagem roda sobre a linha já carimbada.
drop policy if exists "Recepcao marca pelos profissionais" on public.agendamentos;
create policy "Recepcao marca pelos profissionais" on public.agendamentos for insert to authenticated
  with check (
    clinica_id is not null and clinica_id = (select public.clinica_que_recepciono())
    and public.atende_na_clinica(terapeuta_id, clinica_id)
    and public.cliente_da_clinica(paciente_id, clinica_id)
  );

drop policy if exists "Recepcao remarca a agenda da clinica" on public.agendamentos;
create policy "Recepcao remarca a agenda da clinica" on public.agendamentos for update to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_recepciono()))
  with check (
    clinica_id is not null and clinica_id = (select public.clinica_que_recepciono())
    and public.atende_na_clinica(terapeuta_id, clinica_id)
    and public.cliente_da_clinica(paciente_id, clinica_id)
  );

-- Cadastro dos clientes da clínica: o mesmo do administrador, agora também para a Recepção (sem texto clínico).
create or replace function public.clinica_clientes(p_busca text default null, p_limite int default 50, p_deslocamento int default 0)
returns table (
  id uuid, nome text, sobrenome text, email text, telefone text, ativo boolean,
  terapeuta_id uuid, profissional_nome text, convenio_id uuid, plano_saude text, cadastro_status text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_agendo();
  v_busca text := nullif(public.normaliza_nome_cliente(btrim(coalesce(p_busca, ''))), '');
  v_digitos text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  return query
    select p.id, p.nome, p.sobrenome, p.email, p.telefone, p.ativo, p.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           p.convenio_id, p.plano_saude, p.cadastro_status, p.created_at
      from public.pacientes p
      left join public.profiles pr on pr.user_id = p.terapeuta_id
     where p.clinica_id = v_clinica
       and (v_busca is null
            or strpos(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, ''), v_busca) > 0
            or (length(v_digitos) >= 4 and strpos(regexp_replace(coalesce(p.telefone, ''), '\D', '', 'g'), v_digitos) > 0))
     order by p.nome, p.sobrenome, p.id
     limit least(greatest(coalesce(p_limite, 50), 1), 200)
    offset greatest(coalesce(p_deslocamento, 0), 0);
end; $$;
revoke all on function public.clinica_clientes(text, int, int) from public, anon;
grant execute on function public.clinica_clientes(text, int, int) to authenticated;

-- Agenda da clínica num período, com o nome do cliente e do profissional (a Recepção não lê a tabela pacientes).
create or replace function public.clinica_agenda(p_inicio timestamptz, p_fim timestamptz)
returns table (
  id uuid, terapeuta_id uuid, profissional_nome text, paciente_id uuid, cliente_nome text, cliente_telefone text,
  titulo text, data_inicio timestamptz, data_fim timestamptz, status text, tipo_atendimento text, observacoes text,
  local_id uuid
)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_agendo();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  if p_fim <= p_inicio or p_fim - p_inicio > interval '62 days' then raise exception 'periodo_invalido' using errcode = '22023'; end if;
  return query
    select a.id, a.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           a.paciente_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           p.telefone,
           a.titulo, a.data_inicio, a.data_fim, a.status, a.tipo_atendimento, a.observacoes, a.local_id
      from public.agendamentos a
      left join public.pacientes p on p.id = a.paciente_id
      left join public.profiles pr on pr.user_id = a.terapeuta_id
     where a.clinica_id = v_clinica
       and a.data_inicio < p_fim and a.data_fim > p_inicio
     order by a.data_inicio, a.id;
end; $$;
revoke all on function public.clinica_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function public.clinica_agenda(timestamptz, timestamptz) to authenticated;
