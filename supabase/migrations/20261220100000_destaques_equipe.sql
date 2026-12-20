-- "Importante para outras áreas": quem escreveu um registro (avaliação, plano, exame, sinais vitais...) marca que ele pesa na
-- conduta de outras áreas da saúde. A marcação é só um aviso na Visão integrada da aba Diretrizes: não muda o registro, não o
-- libera para o cliente e não dá acesso a ninguém. Guarda só a referência (qual registro) e para quais áreas.
--
-- Quem lê: quem atende o cliente (equipe_atende_paciente: os próprios clientes e, depois do aceite do termo, os da clínica).
-- Quem marca: só o autor do registro (confere por dentro, na tabela do registro). Cada um altera/apaga só a própria marcação.
-- O cliente não lê esta tabela. Apagar o cliente apaga as marcações dele (on delete cascade).
-- Reverter: `drop table public.destaques_equipe; drop function public._destaque_e_do_autor(text, text, uuid);`

create table if not exists public.destaques_equipe (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  -- Mesma chave da tela (src/lib/equipe/visaoIntegrada.ts): fonte do registro + id do registro. Os diagnósticos ativos são
  -- um item só na tela, por isso registro_id = 'ativos'.
  fonte text not null,
  registro_id text not null,
  areas text[] not null,
  marcado_por uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint destaques_equipe_fonte_valida check (fonte in (
    'avaliacoesVoz', 'notas', 'examesPresenciais', 'protocolos', 'diretrizes', 'planosAlimentares', 'planosTreino',
    'anamneseNutricional', 'composicao', 'antropometria', 'sinaisVitais', 'diagnosticos', 'prescricoes', 'examesImportados',
    'escalas', 'questionarios', 'testes'
  )),
  constraint destaques_equipe_registro_curto check (char_length(registro_id) between 1 and 64),
  constraint destaques_equipe_areas_validas check (
    cardinality(areas) between 1 and 6
    and areas <@ array['fisioterapia', 'nutricao', 'medicina', 'odontologia', 'psicologia', 'educacao_fisica']::text[]
  ),
  constraint destaques_equipe_um_por_registro unique (paciente_id, fonte, registro_id)
);

create index if not exists destaques_equipe_paciente_idx on public.destaques_equipe (paciente_id);

alter table public.destaques_equipe enable row level security;

-- O usuário logado é o autor do registro? Só olha a tabela do registro, de uma lista fixa (nada vem de fora no nome da tabela).
create or replace function public._destaque_e_do_autor(p_fonte text, p_registro text, p_paciente uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tabela text;
  v_ok boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  if p_fonte = 'diagnosticos' then
    return p_registro = 'ativos' and exists (
      select 1 from public.diagnosticos_paciente d
       where d.paciente_id = p_paciente and d.terapeuta_id = auth.uid() and d.ativo
    );
  end if;

  v_tabela := case p_fonte
    when 'avaliacoesVoz' then 'avaliacoes_voz'
    when 'notas' then 'notas_prontuario'
    when 'examesPresenciais' then 'exames_presenciais'
    when 'protocolos' then 'protocolos'
    when 'diretrizes' then 'diretrizes_profissionais'
    when 'planosAlimentares' then 'planos_alimentares'
    when 'planosTreino' then 'planos_treino'
    when 'anamneseNutricional' then 'nutricao_anamnese'
    when 'composicao' then 'body_composition'
    when 'antropometria' then 'antropometria'
    when 'sinaisVitais' then 'sinais_vitais'
    when 'prescricoes' then 'prescricoes_paciente'
    when 'examesImportados' then 'exames_importados'
    when 'escalas' then 'escalas_psicologia'
    when 'questionarios' then 'questionarios_clinicos'
    when 'testes' then 'testes_funcionais_paciente'
    else null
  end;
  if v_tabela is null then
    return false;
  end if;

  begin
    execute format(
      'select exists (select 1 from public.%I t where t.id = $1::uuid and t.paciente_id = $2 and t.terapeuta_id = auth.uid())',
      v_tabela
    ) into v_ok using p_registro, p_paciente;
  exception when invalid_text_representation then
    return false; -- id que não é um uuid: não é de ninguém
  end;
  return coalesce(v_ok, false);
end;
$$;

revoke all on function public._destaque_e_do_autor(text, text, uuid) from public, anon;
grant execute on function public._destaque_e_do_autor(text, text, uuid) to authenticated;

-- Só leitura, inclusão, troca das áreas e exclusão. Nada de trocar o registro ou o autor de uma marcação existente.
revoke all on public.destaques_equipe from anon, authenticated;
grant select, insert, delete on public.destaques_equipe to authenticated;
grant update (areas) on public.destaques_equipe to authenticated;

-- Mesmo nome da leitura da equipe nas outras tabelas do histórico (o teste 13 confere). Cobre também os clientes do próprio
-- autor: equipe_atende_paciente = cliente do próprio profissional OU da clínica dele com o termo atual aceito.
drop policy if exists "Profissionais da clinica leem o historico do cliente" on public.destaques_equipe;
create policy "Profissionais da clinica leem o historico do cliente" on public.destaques_equipe for select to authenticated
  using (public.equipe_atende_paciente(paciente_id::text));

drop policy if exists "Autor marca destaque no proprio registro" on public.destaques_equipe;
create policy "Autor marca destaque no proprio registro" on public.destaques_equipe for insert to authenticated
  with check (
    marcado_por = auth.uid()
    and public.equipe_atende_paciente(paciente_id::text)
    and public._destaque_e_do_autor(fonte, registro_id, paciente_id)
  );

drop policy if exists "Quem marcou troca as areas do destaque" on public.destaques_equipe;
create policy "Quem marcou troca as areas do destaque" on public.destaques_equipe for update to authenticated
  using (marcado_por = auth.uid())
  with check (marcado_por = auth.uid());

drop policy if exists "Quem marcou apaga o destaque" on public.destaques_equipe;
create policy "Quem marcou apaga o destaque" on public.destaques_equipe for delete to authenticated
  using (marcado_por = auth.uid());
