-- Bucket público "exercise-gifs" (5 mil imagens de exercício que o app exibe): hoje QUALQUER usuário logado, até cliente, envia,
-- sobrescreve e APAGA arquivo de qualquer pasta. A leitura continua pública (o app e o portal do cliente mostram os GIFs).
--
-- Escrita passa a valer só na pasta do próprio usuário, que é como o app já grava (`<id do usuário>/<arquivo>`; todos os arquivos
-- existentes estão em pastas assim). Para ENVIAR é preciso ter perfil profissional (cliente não hospeda arquivo num bucket
-- público). A equipe científica, que cuida do catálogo, também atualiza e apaga em qualquer pasta.
--
-- A migração falha o deploy se sobrar política de escrita nesse bucket sem a conferência de pasta.

drop policy if exists "Auth upload exercise gifs" on storage.objects;
drop policy if exists "Auth update exercise gifs" on storage.objects;
drop policy if exists "Auth delete exercise gifs" on storage.objects;
drop policy if exists "GIFs: profissional envia na propria pasta" on storage.objects;
drop policy if exists "GIFs: dono ou curadoria atualiza" on storage.objects;
drop policy if exists "GIFs: dono ou curadoria apaga" on storage.objects;

create policy "GIFs: profissional envia na propria pasta" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exercise-gifs'
    and (auth.uid())::text = (storage.foldername(name))[1]
    and exists (select 1 from public.profiles pr where pr.user_id = auth.uid())
  );

create policy "GIFs: dono ou curadoria atualiza" on storage.objects for update to authenticated
  using (bucket_id = 'exercise-gifs' and ((auth.uid())::text = (storage.foldername(name))[1] or (select public.eh_equipe_cientifica())))
  with check (bucket_id = 'exercise-gifs' and ((auth.uid())::text = (storage.foldername(name))[1] or (select public.eh_equipe_cientifica())));

create policy "GIFs: dono ou curadoria apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'exercise-gifs' and ((auth.uid())::text = (storage.foldername(name))[1] or (select public.eh_equipe_cientifica())));

do $$
begin
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%exercise-gifs%'
       and (coalesce(qual, '') || coalesce(with_check, '')) not ilike '%foldername%'
  ) then
    raise exception 'ainda há política de escrita em exercise-gifs sem a conferência da pasta do usuário';
  end if;
end $$;
