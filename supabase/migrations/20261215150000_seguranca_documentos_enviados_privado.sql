-- PDFs e mídias que o profissional manda pelo WhatsApp são documentos de saúde. O bucket "whatsapp-media" era público e a política
-- "WA media public read" deixava QUALQUER pessoa, sem login, listar todos os arquivos de todos os profissionais (a API de listagem do
-- storage passa por essa política; só abrir o endereço de um arquivo já conhecido não passa).
--
-- 1) Bucket NOVO e PRIVADO "documentos-enviados": só o dono da pasta (o profissional logado, pasta = id dele) envia, lê e apaga. Quem
--    recebe o documento abre por um link ASSINADO, com prazo (o front gera na hora de enviar).
-- 2) Bucket antigo "whatsapp-media": continua público de propósito, por enquanto. Os PDFs já mandados (e a mídia da caixa de entrada)
--    foram para clientes por link direto e fechar o bucket faria esses links pararem de abrir. Aqui só some a LISTAGEM aberta a todos:
--    o dono passa a listar e ler só a própria pasta. O fechamento total do bucket antigo fica para quando os links antigos vencerem.
--
-- A migração falha o deploy se sobrar leitura aberta a visitante no bucket antigo ou se o bucket novo ficar público.

insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos-enviados', 'documentos-enviados', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "Documentos enviados: dono envia" on storage.objects;
create policy "Documentos enviados: dono envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos-enviados' and (auth.uid())::text = (storage.foldername(name))[1]);

drop policy if exists "Documentos enviados: dono le" on storage.objects;
create policy "Documentos enviados: dono le" on storage.objects for select to authenticated
  using (bucket_id = 'documentos-enviados' and (auth.uid())::text = (storage.foldername(name))[1]);

drop policy if exists "Documentos enviados: dono apaga" on storage.objects;
create policy "Documentos enviados: dono apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'documentos-enviados' and (auth.uid())::text = (storage.foldername(name))[1]);

drop policy if exists "WA media public read" on storage.objects;
drop policy if exists "WA media owner read" on storage.objects;
create policy "WA media owner read" on storage.objects for select to authenticated
  using (bucket_id = 'whatsapp-media' and (auth.uid())::text = (storage.foldername(name))[1]);

do $$
begin
  if exists (select 1 from storage.buckets where id = 'documentos-enviados' and public) then
    raise exception 'documentos-enviados precisa ser privado';
  end if;
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
       and ('public' = any (roles) or 'anon' = any (roles))
       and (qual is null or qual ilike '%whatsapp-media%' or qual ilike '%documentos-enviados%')
  ) then
    raise exception 'ainda há leitura aberta a visitante nos buckets de documentos enviados';
  end if;
end $$;
