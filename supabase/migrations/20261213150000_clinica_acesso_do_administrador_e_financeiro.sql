-- PLANO CLÍNICA, etapa 2 — o administrador enxerga e cuida da clínica; o financeiro é só dele.
--
-- Regras (decididas com o Rafael):
--  * o cliente é da clínica: o que nasce na clínica (cliente, atendimento, venda...) leva o carimbo clinica_id, escolhido
--    SÓ pelo banco a partir de quem grava (o cliente do app não consegue mandar nem trocar esse valor);
--  * o administrador (dono) lê e agenda pelos profissionais da própria clínica e cuida do financeiro dela;
--  * o prontuário e os dados clínicos NÃO ficam abertos para o administrador: a tabela pacientes continua só do profissional
--    responsável; o administrador vê o cadastro administrativo por uma função (clinica_clientes), sem texto clínico;
--  * todo profissional pode VENDER (gravar venda e atendimento), mas só o administrador lê, altera ou apaga o financeiro
--    da clínica: vendas, despesas, repasses, lista CASSI, pagamentos de cliente e a parte de recebimento do atendimento;
--  * quem atende sozinho (sem clínica) não muda em nada: sem carimbo, valem as mesmas regras de antes;
--  * um profissional atende em uma clínica só (o carimbo e o financeiro dependem disso).
-- Tudo aditivo, em uma transação: a migração só acrescenta colunas, funções, gatilhos e políticas; as políticas de
-- terapeuta do financeiro são recriadas com a mesma regra de antes MAIS a trava do carimbo.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1) Um profissional atende em uma clínica só
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create unique index if not exists clinica_membros_um_ativo_por_pessoa
  on public.clinica_membros (user_id) where status = 'ativo';

create or replace function public.aceitar_convite_clinica(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_conv public.clinica_convites%rowtype; v_cli public.clinicas%rowtype; v_ativos int; v_perfil public.perfil_profissional;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_conv from public.clinica_convites where token = p_token;
  if v_conv.id is null then raise exception 'convite_invalido'; end if;
  if v_conv.status <> 'pendente' or v_conv.expira_em <= now() then raise exception 'convite_expirado'; end if;
  select * into v_cli from public.clinicas where id = v_conv.clinica_id;
  if v_cli.id is null or not v_cli.ativa then raise exception 'clinica_indisponivel'; end if;

  if exists (select 1 from public.clinica_membros where clinica_id = v_cli.id and user_id = v_uid and status = 'ativo') then
    update public.clinica_convites set status = 'aceito', updated_at = now() where id = v_conv.id;
    return jsonb_build_object('clinica_id', v_cli.id, 'nome', v_cli.nome, 'ja_membro', true);
  end if;

  if exists (select 1 from public.clinica_membros where user_id = v_uid and status = 'ativo' and clinica_id <> v_cli.id) then
    raise exception 'ja_em_outra_clinica';
  end if;

  select count(*) into v_ativos from public.clinica_membros where clinica_id = v_cli.id and status = 'ativo';
  if v_ativos >= v_cli.limite_profissionais then raise exception 'limite_atingido'; end if;

  select perfil_profissional into v_perfil from public.profiles where user_id = v_uid;
  insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em)
    values (v_cli.id, v_uid, v_conv.papel, 'ativo', v_perfil, now())
    on conflict (clinica_id, user_id)
    do update set status = 'ativo', papel = excluded.papel, perfil_profissional = excluded.perfil_profissional, aceito_em = now(), updated_at = now();
  update public.clinica_convites set status = 'aceito', updated_at = now() where id = v_conv.id;
  return jsonb_build_object('clinica_id', v_cli.id, 'nome', v_cli.nome, 'ja_membro', false);
end; $$;


-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2) Carimbo clinica_id (colunas novas e índices só do que tem clínica)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
alter table public.controle_sessoes             add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.vendas                       add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.despesas                     add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.pacotes_sessoes              add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.pagamentos_paciente          add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.pagamentos_paciente_auditoria add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.repasse_config               add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;
alter table public.cassi_financeiro_clientes    add column if not exists clinica_id uuid references public.clinicas (id) on delete set null;

create index if not exists ix_pacientes_clinica               on public.pacientes (clinica_id, nome) where clinica_id is not null;
create index if not exists ix_agendamentos_clinica            on public.agendamentos (clinica_id, data_inicio) where clinica_id is not null;
create index if not exists ix_controle_sessoes_clinica        on public.controle_sessoes (clinica_id, data_sessao) where clinica_id is not null;
create index if not exists ix_vendas_clinica                  on public.vendas (clinica_id, data_venda) where clinica_id is not null;
create index if not exists ix_despesas_clinica                on public.despesas (clinica_id, data_despesa) where clinica_id is not null;
create index if not exists ix_pacotes_sessoes_clinica         on public.pacotes_sessoes (clinica_id) where clinica_id is not null;
create index if not exists ix_pagamentos_paciente_clinica     on public.pagamentos_paciente (clinica_id) where clinica_id is not null;
create index if not exists ix_pagamentos_auditoria_clinica    on public.pagamentos_paciente_auditoria (clinica_id) where clinica_id is not null;
create index if not exists ix_repasse_config_clinica          on public.repasse_config (clinica_id) where clinica_id is not null;
create index if not exists ix_cassi_financeiro_clientes_clinica on public.cassi_financeiro_clientes (clinica_id) where clinica_id is not null;

-- Clínica em que a pessoa atende hoje (no máximo uma, pelo índice acima). Só para uso dos gatilhos e das funções abaixo.
create or replace function public.clinica_do_profissional(p_user uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select m.clinica_id from public.clinica_membros m where m.user_id = p_user and m.status = 'ativo' limit 1
$$;
revoke all on function public.clinica_do_profissional(uuid) from public, anon, authenticated;

-- Clínica de que quem está logado é administrador (dono); nula para quem não é.
create or replace function public.clinica_que_administro()
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.clinicas c where c.dono_user_id = auth.uid() limit 1
$$;
revoke all on function public.clinica_que_administro() from public, anon;
grant execute on function public.clinica_que_administro() to authenticated;

-- O carimbo é decidido aqui, nunca pelo aplicativo: na criação vale a clínica de quem é o responsável (terapeuta_id); ao
-- trocar o responsável, vale a clínica do novo; em qualquer outra edição o valor não muda. As funções do banco que precisam
-- carimbar (incluir_meus_clientes_na_clinica) avisam pela configuração app.carimbo_clinica.
create or replace function public.carimbar_clinica()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif new.terapeuta_id is distinct from old.terapeuta_id then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif coalesce(current_setting('app.carimbo_clinica', true), '') <> 'sim' then
    new.clinica_id := old.clinica_id;
  end if;
  return new;
end; $$;
revoke all on function public.carimbar_clinica() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['pacientes', 'agendamentos', 'controle_sessoes', 'vendas', 'despesas', 'pacotes_sessoes',
                           'pagamentos_paciente', 'pagamentos_paciente_auditoria', 'repasse_config', 'cassi_financeiro_clientes']
  loop
    execute format('drop trigger if exists trg_carimbar_clinica on public.%I', t);
    execute format('create trigger trg_carimbar_clinica before insert or update of terapeuta_id, clinica_id on public.%I
                    for each row execute function public.carimbar_clinica()', t);
  end loop;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3) O administrador lê e cuida do que é da própria clínica
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Agenda: lê, agenda pelo profissional e remarca. (Não apaga; para cancelar muda-se o status.)
create policy "Administrador le a agenda da clinica" on public.agendamentos for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador agenda pelos profissionais" on public.agendamentos for insert to authenticated
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador remarca a agenda da clinica" on public.agendamentos for update to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));

-- Atendimentos realizados: lê e dá baixa no recebimento.
create policy "Administrador le os atendimentos da clinica" on public.controle_sessoes for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador atualiza os atendimentos da clinica" on public.controle_sessoes for update to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));

-- Financeiro e pacotes: o administrador cuida de tudo que é da clínica.
create policy "Administrador cuida das vendas da clinica" on public.vendas for all to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador cuida das despesas da clinica" on public.despesas for all to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador cuida dos pacotes da clinica" on public.pacotes_sessoes for all to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador cuida dos repasses da clinica" on public.repasse_config for all to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador cuida da lista CASSI da clinica" on public.cassi_financeiro_clientes for all to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador le os pagamentos da clinica" on public.pagamentos_paciente for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador atualiza os pagamentos da clinica" on public.pagamentos_paciente for update to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()))
  with check (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));
create policy "Administrador le a auditoria de pagamentos da clinica" on public.pagamentos_paciente_auditoria for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_administro()));

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4) Financeiro da clínica só do administrador: o profissional da clínica vende, mas não lê/altera/apaga
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Mesma regra de antes (auth.uid() = terapeuta_id) com a trava: linha de clínica só passa para o administrador dela.
-- Linha sem carimbo (quem atende sozinho, ou o que era pessoal antes de entrar na clínica) segue como sempre.

-- vendas: INSERT livre para o próprio profissional ("todos podem vender"); o resto, só com a trava.
drop policy if exists "Terapeutas gerenciam suas vendas" on public.vendas;
create policy "Terapeutas registram suas vendas" on public.vendas for insert to authenticated
  with check (auth.uid() = terapeuta_id);
create policy "Terapeutas veem suas vendas" on public.vendas for select to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas atualizam suas vendas" on public.vendas for update to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())))
  with check (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas apagam suas vendas" on public.vendas for delete to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

-- despesas (as quatro políticas existentes valem para o papel "public"; mantém).
drop policy if exists "Terapeutas veem suas despesas" on public.despesas;
drop policy if exists "Terapeutas criam suas despesas" on public.despesas;
drop policy if exists "Terapeutas atualizam suas despesas" on public.despesas;
drop policy if exists "Terapeutas deletam suas despesas" on public.despesas;
create policy "Terapeutas veem suas despesas" on public.despesas for select
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas criam suas despesas" on public.despesas for insert
  with check (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas atualizam suas despesas" on public.despesas for update
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())))
  with check (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas deletam suas despesas" on public.despesas for delete
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

-- repasses
drop policy if exists "Terapeuta gerencia repasses" on public.repasse_config;
create policy "Terapeuta gerencia repasses" on public.repasse_config for all to authenticated
  using (terapeuta_id = auth.uid() and (clinica_id is null or clinica_id = (select public.clinica_que_administro())))
  with check (terapeuta_id = auth.uid() and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

-- lista do financeiro CASSI
drop policy if exists "Profissional vê a lista do financeiro CASSI" on public.cassi_financeiro_clientes;
drop policy if exists "Profissional adiciona cliente à lista do financeiro CASSI" on public.cassi_financeiro_clientes;
drop policy if exists "Profissional lança no cliente da lista do financeiro CASSI" on public.cassi_financeiro_clientes;
drop policy if exists "Profissional tira cliente da lista do financeiro CASSI" on public.cassi_financeiro_clientes;
create policy "Profissional vê a lista do financeiro CASSI" on public.cassi_financeiro_clientes for select to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Profissional adiciona cliente à lista do financeiro CASSI" on public.cassi_financeiro_clientes for insert to authenticated
  with check (auth.uid() = terapeuta_id
    and (clinica_id is null or clinica_id = (select public.clinica_que_administro()))
    and exists (select 1 from public.pacientes p where p.id = cassi_financeiro_clientes.paciente_id and p.terapeuta_id = auth.uid()));
create policy "Profissional lança no cliente da lista do financeiro CASSI" on public.cassi_financeiro_clientes for update to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())))
  with check (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Profissional tira cliente da lista do financeiro CASSI" on public.cassi_financeiro_clientes for delete to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

-- pagamentos de cliente: as políticas do próprio cliente (portal) não mudam.
drop policy if exists "Terapeutas veem pagamentos" on public.pagamentos_paciente;
drop policy if exists "Terapeutas atualizam pagamentos" on public.pagamentos_paciente;
create policy "Terapeutas veem pagamentos" on public.pagamentos_paciente for select to authenticated
  using (terapeuta_id = auth.uid() and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));
create policy "Terapeutas atualizam pagamentos" on public.pagamentos_paciente for update to authenticated
  using (terapeuta_id = auth.uid() and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

drop policy if exists "Terapeuta vê auditoria dos próprios pagamentos" on public.pagamentos_paciente_auditoria;
create policy "Terapeuta vê auditoria dos próprios pagamentos" on public.pagamentos_paciente_auditoria for select to authenticated
  using (auth.uid() = terapeuta_id and (clinica_id is null or clinica_id = (select public.clinica_que_administro())));

-- Atendimento: o profissional registra a sessão e o que cobrou, mas não mexe depois no recebimento de uma linha da clínica.
create or replace function public.controle_sessoes_financeiro_so_administrador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.clinica_id is null or auth.uid() is null then return new; end if;
  if exists (select 1 from public.clinicas c where c.id = old.clinica_id and c.dono_user_id = auth.uid()) then return new; end if;
  if (new.valor_cobrado, new.forma_pagamento, new.status_pagamento, new.data_recebimento, new.forma_recebimento, new.observacao_pagamento, new.valor_guia)
     is distinct from
     (old.valor_cobrado, old.forma_pagamento, old.status_pagamento, old.data_recebimento, old.forma_recebimento, old.observacao_pagamento, old.valor_guia) then
    raise exception 'financeiro_so_administrador' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.controle_sessoes_financeiro_so_administrador() from public, anon, authenticated;
drop trigger if exists trg_controle_sessoes_financeiro_so_administrador on public.controle_sessoes;
create trigger trg_controle_sessoes_financeiro_so_administrador before update on public.controle_sessoes
  for each row execute function public.controle_sessoes_financeiro_so_administrador();

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 5) Cadastro dos clientes da clínica para o administrador (sem nenhum texto clínico) e inclusão dos clientes antigos
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.clinica_clientes(p_busca text default null, p_limite int default 50, p_deslocamento int default 0)
returns table (
  id uuid, nome text, sobrenome text, email text, telefone text, ativo boolean,
  terapeuta_id uuid, profissional_nome text, convenio_id uuid, plano_saude text, cadastro_status text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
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

-- Quem já tinha clientes antes de entrar na clínica decide trazê-los (o carimbo não é retroativo sozinho). Traz também os
-- atendimentos que ainda vão acontecer, para a agenda da clínica ficar completa; o financeiro de antes continua pessoal.
create or replace function public.incluir_meus_clientes_na_clinica()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_clinica uuid; v_clientes int; v_atendimentos int;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_do_profissional(v_uid);
  if v_clinica is null then raise exception 'sem_clinica'; end if;
  perform set_config('app.carimbo_clinica', 'sim', true);
  update public.pacientes set clinica_id = v_clinica where terapeuta_id = v_uid and clinica_id is null;
  get diagnostics v_clientes = row_count;
  update public.agendamentos set clinica_id = v_clinica where terapeuta_id = v_uid and clinica_id is null and data_fim >= now();
  get diagnostics v_atendimentos = row_count;
  perform set_config('app.carimbo_clinica', '', true);
  return jsonb_build_object('clientes', v_clientes, 'atendimentos', v_atendimentos);
end; $$;
revoke all on function public.incluir_meus_clientes_na_clinica() from public, anon;
grant execute on function public.incluir_meus_clientes_na_clinica() to authenticated;
