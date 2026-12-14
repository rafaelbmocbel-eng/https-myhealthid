-- Correção: a migração 20261214160000 mudou carimbar_clinica() para ler new.lgpd_versao, mas a mesma função também é o
-- gatilho de agendamentos, que não tem essa coluna: todo agendamento novo falhava. A agenda volta à função original e o
-- cadastro do cliente ganha a sua própria, com a regra do termo atual.

create or replace function public.carimbar_clinica()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif new.terapeuta_id is distinct from old.terapeuta_id then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif coalesce(current_setting('app.carimbo_clinica', true), '') <> 'sim' then
    new.clinica_id := old.clinica_id;
  end if;
  return new;
end; $function$;

create or replace function public.carimbar_clinica_paciente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_aceitou boolean := public.termo_lgpd_atual_aceito(new.lgpd_versao);
begin
  if tg_op = 'INSERT' then
    new.clinica_id := case when v_aceitou then public.clinica_do_profissional(new.terapeuta_id) end;
  elsif new.terapeuta_id is distinct from old.terapeuta_id then
    new.clinica_id := case when v_aceitou then public.clinica_do_profissional(new.terapeuta_id) end;
  elsif v_aceitou and old.clinica_id is null and not public.termo_lgpd_atual_aceito(old.lgpd_versao) then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif coalesce(current_setting('app.carimbo_clinica', true), '') <> 'sim' then
    new.clinica_id := old.clinica_id;
  end if;
  return new;
end; $function$;

drop trigger if exists trg_carimbar_clinica on public.pacientes;
create trigger trg_carimbar_clinica before insert or update of terapeuta_id, clinica_id, lgpd_versao on public.pacientes
  for each row execute function public.carimbar_clinica_paciente();
