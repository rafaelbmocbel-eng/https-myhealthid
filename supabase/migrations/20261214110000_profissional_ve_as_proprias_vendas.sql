-- Pedido do Rafael: cada profissional acompanha o quanto vendeu no mês, inclusive na clínica.
-- Antes, na clínica, só o administrador lia as vendas. Agora o profissional LÊ as vendas em que ele é o terapeuta
-- (as que ele registrou e as que a Recepção registrou por ele). Alterar, cancelar e apagar venda da clínica continua
-- só com o administrador e a Recepção (políticas e travas de 20261214100000 seguem valendo).
drop policy if exists "Terapeutas veem suas vendas" on public.vendas;
create policy "Terapeutas veem suas vendas" on public.vendas for select to authenticated
  using (auth.uid() = terapeuta_id);
