-- Bucket público "exercise-gifs": todos LEEM (o app e o portal do cliente mostram os GIFs), mas só quem tem perfil profissional envia, e só
-- para a PRÓPRIA pasta. Atualizar e apagar: o dono da pasta ou a equipe científica. Cliente sem perfil não hospeda arquivo ali.
begin;
select plan(15);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prof.a@teste.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prof.b@teste.invalid'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'cliente.c@teste.invalid'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'curadoria.d@teste.invalid');
insert into public.profiles (user_id, nome, equipe_cientifica) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Prof A', false),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Prof B', false),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Curadoria D', true)
on conflict (user_id) do update set equipe_cientifica = excluded.equipe_cientifica;

insert into storage.objects (bucket_id, name, owner) values
  ('exercise-gifs', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/1.gif', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('exercise-gifs', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/1.gif', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('exercise-gifs', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/2.gif', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

create function public._pgtap_afetadas(comando text) returns int language plpgsql as $$
declare n int;
begin
  execute 'with x as (' || comando || ' returning 1) select count(*) from x' into n;
  return n;
end $$;

-- ── Visitante sem login ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'exercise-gifs'), 3, 'visitante lê (a leitura do bucket continua pública)');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exercise-gifs', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/plantado.gif') $$, '42501', null, 'visitante não envia');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'exercise-gifs' $$), 0, 'visitante não apaga');
reset role;

-- ── Cliente logado, sem perfil profissional (C) ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('exercise-gifs', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.gif', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') $$, '42501', null,
  'cliente não envia nem para a própria pasta');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'exercise-gifs' $$), 0, 'cliente não apaga nada');
select is(public._pgtap_afetadas($$ update storage.objects set name = name || 'x' where bucket_id = 'exercise-gifs' $$), 0, 'cliente não altera nada');
reset role;

-- ── Profissional A ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name, owner) values ('exercise-gifs', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/2.gif', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'A envia para a própria pasta');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('exercise-gifs', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/3.gif', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null,
  'A não envia para a pasta de B');
select is(public._pgtap_afetadas($$ update storage.objects set name = name where bucket_id = 'exercise-gifs' and name like 'bbbbbbbb-%' $$), 0, 'A não sobrescreve arquivo de B');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'exercise-gifs' and name like 'bbbbbbbb-%' $$), 0, 'A não apaga arquivo de B');
select is(public._pgtap_afetadas($$ update storage.objects set name = name where bucket_id = 'exercise-gifs' and name like 'aaaaaaaa-%' $$), 2, 'A atualiza os próprios arquivos');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'exercise-gifs' and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/2.gif' $$), 1, 'A apaga o próprio arquivo');
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'exercise-gifs' and name like 'bbbbbbbb-%'), 2, 'os arquivos de B seguem intactos depois das tentativas de A');

-- ── Equipe científica (D) ──
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ update storage.objects set name = name where bucket_id = 'exercise-gifs' and name like 'bbbbbbbb-%' $$), 2, 'a equipe científica atualiza em qualquer pasta');
select is(public._pgtap_afetadas($$ delete from storage.objects where bucket_id = 'exercise-gifs' and name = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/2.gif' $$), 1, 'e apaga em qualquer pasta');
reset role;

select * from finish();
rollback;
