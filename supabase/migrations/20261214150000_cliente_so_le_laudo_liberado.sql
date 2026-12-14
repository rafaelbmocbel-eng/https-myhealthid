-- O cliente lê as próprias notas do prontuário, menos o laudo postural ainda em revisão: os achados da foto são
-- hipóteses até o profissional confirmar no exame físico e liberar. Antes isso só era escondido na tela.
drop policy if exists "Pacientes leem próprias notas" on public.notas_prontuario;

create policy "Pacientes leem próprias notas" on public.notas_prontuario for select
  using (
    exists (select 1 from public.pacientes p where p.id = notas_prontuario.paciente_id and p.user_id = auth.uid())
    and (tipo is distinct from 'laudo_postural' or jsonb_typeof(dados_extras -> 'liberado') = 'object')
  );
