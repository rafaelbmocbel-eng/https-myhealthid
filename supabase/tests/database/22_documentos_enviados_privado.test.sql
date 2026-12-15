-- PDFs e mídias mandados pelo WhatsApp (documentos de saúde). O bucket novo "documentos-enviados" é privado e cada profissional só envia,
-- lê e apaga a própria pasta. No bucket antigo "whatsapp-media" (público, links já enviados) a LISTAGEM aberta a visitante foi fechada:
-- visitante não lista nada; o dono lista só a própria pasta. Aqui conferimos as duas coisas, mais as políticas e o bucket em si.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prof.a@teste.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prof.b@teste.invalid');

insert into storage.buckets (id, name, public) values ('whatsapp-media', 'whatsapp-media', true)
  on conflict (id) do nothing;

insert into storage.objects (bucket_id, name, owner) values
  ('documentos-enviados', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdfs/1_laudo_a.pdf', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('documentos-enviados', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/pdfs/1_laudo_b.pdf', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('whatsapp-media', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdfs/0_antigo_a.pdf', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('whatsapp-media', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/pdfs/0_antigo_b.pdf', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

create function public._pgtap_afetadas(comando text) returns int language plpgsql as $$
declare n int;
begin
  execute 'with x as (' || comando || ' returning 1) select count(*) from x' into n;
  return n;
end $$;

-- ── O bucket e as políticas ──
select is((select public from storage.buckets where id = 'documentos-enviados'), false, 'documentos-enviados é privado (sem endereço público)');
select is((select file_size_limit from storage.buckets where id = 'documentos-enviados'), 26214400::bigint, 'documentos-enviados limita o arquivo a 25 MB');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
            and ('public' = any (roles) or 'anon' = any (roles))
            and (qual is null or qual ilike '%whatsapp-media%' or qual ilike '%documentos-enviados%')), 0,
  'nenhuma política de leitura aberta a visitante nos dois buckets de documentos');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'WA media public read'), 0,
  'a política antiga "WA media public read" não existe mais');

-- ── Visitante sem login ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'documentos-enviados'), 0, 'visitante não lista o bucket novo');
select is((select count(*)::int from storage.objects where bucket_id = 'whatsapp-media'), 0, 'visitante não lista mais o bucket antigo');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('documentos-enviados', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdfs/plantado.pdf') $$, '42501', null,
  'visitante não envia arquivo');
reset role;

-- ── Profissional A ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'documentos-enviados'), 1, 'A lê só a própria pasta no bucket novo');
select is((select name from storage.objects where bucket_id = 'documentos-enviados'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdfs/1_laudo_a.pdf', 'e é o arquivo dele');
select is((select count(*)::int from storage.objects where bucket_id = 'whatsapp-media'), 1, 'A lista só a própria pasta no bucket antigo');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner) values ('documentos-enviados', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdfs/2_novo.pdf', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  'A envia para a própria pasta');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('documentos-enviados', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/pdfs/2_invasao.pdf', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null,
  'A não envia para a pasta de B');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'documentos-enviados' and name like 'bbbbbbbb-%' $$), 0, 'A não apaga arquivo de B');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'documentos-enviados' and name like '%/2_novo.pdf' $$), 1, 'A apaga o próprio arquivo');
reset role;

-- ── Profissional B ──
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'documentos-enviados' and name like 'aaaaaaaa-%'), 0, 'B não vê arquivo de A no bucket novo');
select is((select count(*)::int from storage.objects where bucket_id = 'whatsapp-media' and name like 'aaaaaaaa-%'), 0, 'B não vê arquivo de A no bucket antigo');
reset role;

select is((select count(*)::int from storage.objects where bucket_id = 'documentos-enviados'), 2, 'os arquivos dos dois continuam lá depois das tentativas');
select is((select count(*)::int from storage.objects where bucket_id = 'whatsapp-media'), 2, 'e os do bucket antigo também (os links já enviados seguem abrindo)');

select * from finish();
rollback;
