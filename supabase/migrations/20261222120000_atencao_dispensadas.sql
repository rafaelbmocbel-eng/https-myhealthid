-- Painel "Quem precisa de atenção hoje" (tela Hoje do profissional): guarda só o "Já vi".
-- A lista em si não é gravada: ela é montada na tela, na hora, com o que o app já tem (MyID, agenda, sessões). Aqui fica
-- apenas a marcação de que o profissional já olhou aquele cliente, para o painel não insistir por 7 dias.
--
-- `motivos` guarda a "assinatura" de cada motivo que existia quando o profissional marcou (ex.: o id da avaliação com sinal
-- de alerta). Se depois surgir um motivo diferente, a tela volta a mostrar o cliente antes dos 7 dias.
--
-- Quem lê e apaga ("Desfazer"): só o próprio profissional. Quem grava: a função dispensar_atencao, que confere que o
-- cliente é do próprio profissional e usa o relógio do servidor para o prazo (a tela não escolhe a data).
-- Apagar o cliente ou o profissional apaga as marcações. O cliente não lê esta tabela.
-- Reverter: `drop function public.dispensar_atencao(uuid, text[]); drop table public.atencao_dispensadas;`

create table if not exists public.atencao_dispensadas (
  profissional_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  motivos text[] not null,
  dispensado_em timestamptz not null default now(),
  expira_em timestamptz not null default (now() + interval '7 days'),
  primary key (profissional_id, paciente_id),
  constraint atencao_dispensadas_motivos_validos check (
    cardinality(motivos) between 1 and 10
    and char_length(array_to_string(motivos, ',')) <= 600
  )
);

alter table public.atencao_dispensadas enable row level security;

revoke all on public.atencao_dispensadas from anon, authenticated;
grant select, delete on public.atencao_dispensadas to authenticated;

drop policy if exists "Profissional le as proprias marcacoes de ja vi" on public.atencao_dispensadas;
create policy "Profissional le as proprias marcacoes de ja vi" on public.atencao_dispensadas for select to authenticated
  using (profissional_id = auth.uid());

drop policy if exists "Profissional desfaz as proprias marcacoes de ja vi" on public.atencao_dispensadas;
create policy "Profissional desfaz as proprias marcacoes de ja vi" on public.atencao_dispensadas for delete to authenticated
  using (profissional_id = auth.uid());

create or replace function public.dispensar_atencao(p_paciente uuid, p_motivos text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar para marcar "Já vi".' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.pacientes p where p.id = p_paciente and p.terapeuta_id = auth.uid()
  ) then
    raise exception 'Este cliente não é seu.' using errcode = '42501';
  end if;

  insert into public.atencao_dispensadas (profissional_id, paciente_id, motivos, dispensado_em, expira_em)
  values (auth.uid(), p_paciente, p_motivos, now(), now() + interval '7 days')
  on conflict (profissional_id, paciente_id)
  do update set motivos = excluded.motivos, dispensado_em = excluded.dispensado_em, expira_em = excluded.expira_em;
end;
$$;

revoke all on function public.dispensar_atencao(uuid, text[]) from public, anon;
grant execute on function public.dispensar_atencao(uuid, text[]) to authenticated;
