-- Pasta privada dos exames do cliente (fotos do laudo postural, por enquanto).
-- Caminho: {paciente_id}/postural/{sessao_id}/{arquivo}
-- Quem abre: o profissional responsável pelo cliente e os profissionais da clínica que o atendem
-- (clinica_que_atendo() já exclui recepção e admin que não atende). O cliente só abre as fotos
-- de um laudo que o profissional já liberou.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exames-clientes', 'exames-clientes', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

create or replace function public.equipe_atende_paciente(p_paciente text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.pacientes p
     where p.id::text = p_paciente
       and (p.terapeuta_id = auth.uid()
            or p.id in (select public.ids_clientes_da_minha_clinica()))
  )
$$;

create or replace function public.cliente_ve_laudo_postural(p_paciente text, p_sessao text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
      from public.pacientes p
      join public.notas_prontuario n on n.paciente_id = p.id
     where p.id::text = p_paciente
       and p.user_id = auth.uid()
       and n.tipo = 'laudo_postural'
       and n.referencia_id::text = p_sessao
       and jsonb_typeof(n.dados_extras -> 'liberado') = 'object'
  )
$$;

revoke all on function public.equipe_atende_paciente(text) from public, anon;
revoke all on function public.cliente_ve_laudo_postural(text, text) from public, anon;
grant execute on function public.equipe_atende_paciente(text) to authenticated;
grant execute on function public.cliente_ve_laudo_postural(text, text) to authenticated;

drop policy if exists "Exames: equipe le" on storage.objects;
drop policy if exists "Exames: equipe envia" on storage.objects;
drop policy if exists "Exames: equipe atualiza" on storage.objects;
drop policy if exists "Exames: equipe remove" on storage.objects;
drop policy if exists "Exames: cliente le laudo liberado" on storage.objects;

create policy "Exames: equipe le" on storage.objects for select to authenticated
  using (bucket_id = 'exames-clientes' and public.equipe_atende_paciente((storage.foldername(name))[1]));

create policy "Exames: equipe envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'exames-clientes' and public.equipe_atende_paciente((storage.foldername(name))[1]));

create policy "Exames: equipe atualiza" on storage.objects for update to authenticated
  using (bucket_id = 'exames-clientes' and public.equipe_atende_paciente((storage.foldername(name))[1]))
  with check (bucket_id = 'exames-clientes' and public.equipe_atende_paciente((storage.foldername(name))[1]));

create policy "Exames: equipe remove" on storage.objects for delete to authenticated
  using (bucket_id = 'exames-clientes' and public.equipe_atende_paciente((storage.foldername(name))[1]));

create policy "Exames: cliente le laudo liberado" on storage.objects for select to authenticated
  using (
    bucket_id = 'exames-clientes'
    and (storage.foldername(name))[2] = 'postural'
    and public.cliente_ve_laudo_postural((storage.foldername(name))[1], (storage.foldername(name))[3])
  );
