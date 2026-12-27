-- Plano Clínica: o administrador muda o nome da clínica em Minha Clínica.
--  * clinicas.nome: quem altera é o administrador (política "Dono gerencia sua clinica"); a equipe toda lê
--    (política "Membros leem sua clinica"). O nome não fica em branco e tem até 80 caracteres.
-- Tudo aditivo; o nome que a clínica tem hoje continua valendo.

alter table public.clinicas drop constraint if exists clinicas_nome_tamanho;
alter table public.clinicas add constraint clinicas_nome_tamanho check (length(btrim(nome)) between 1 and 80);
