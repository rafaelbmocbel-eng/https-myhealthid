-- Plano Clínica, etapa 3c: a lista de clientes de UM profissional, para o administrador escolher quais passar a outro.
--  * clinica_clientes_do_profissional(p_de, p_busca, p_limite, p_deslocamento): só o administrador. Traz exatamente os clientes
--    que clinica_passar_clientes aceitaria passar de p_de (os da clínica; e, quando p_de é o próprio administrador, também os
--    pessoais que ainda não estavam nela). Só cadastro administrativo, sem nenhum campo clínico, e quantas consultas futuras
--    com cliente iriam junto, para o administrador ver o efeito antes de confirmar.
--  * Busca e paginação iguais às de clinica_clientes (nome, sobrenome ou parte do telefone; até 200 por página).
-- Tudo aditivo.

create or replace function public.clinica_clientes_do_profissional(
  p_de uuid, p_busca text default null, p_limite int default 50, p_deslocamento int default 0)
returns table (id uuid, nome text, sobrenome text, telefone text, ativo boolean, consultas_futuras int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid := public.clinica_que_administro();
  v_busca text := nullif(public.normaliza_nome_cliente(btrim(coalesce(p_busca, ''))), '');
  v_digitos text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
begin
  if v_uid is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_de is null then raise exception 'valor_invalido'; end if;
  return query
    select p.id, p.nome, p.sobrenome, p.telefone, p.ativo,
           (select count(*)::int from public.agendamentos a
             where a.paciente_id = p.id and a.terapeuta_id = p_de and a.data_inicio > now() and a.status is distinct from 'cancelado')
      from public.pacientes p
     where p.terapeuta_id = p_de and (p.clinica_id = v_clinica or (p_de = v_uid and p.clinica_id is null))
       and (v_busca is null
            or strpos(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, ''), v_busca) > 0
            or (length(v_digitos) >= 4 and strpos(regexp_replace(coalesce(p.telefone, ''), '\D', '', 'g'), v_digitos) > 0))
     order by p.nome, p.sobrenome, p.id
     limit least(greatest(coalesce(p_limite, 50), 1), 200)
    offset greatest(coalesce(p_deslocamento, 0), 0);
end; $$;
revoke all on function public.clinica_clientes_do_profissional(uuid, text, int, int) from public, anon;
grant execute on function public.clinica_clientes_do_profissional(uuid, text, int, int) to authenticated;
