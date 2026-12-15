-- Plano Clínica: uma clínica tem um endereço só (o cadastrado no app). As divisões dentro do espaço (musculação, pilates,
-- hidroterapia, consultórios, nutrição...) são os "setores", que já existem como clinica_locais; o endereço por setor deixa de ser usado.
--  * clinicas.endereco: texto livre, até 200 caracteres. Quem altera é o administrador (política "Dono gerencia sua clinica");
--    a equipe toda lê (política "Membros leem sua clinica"). Nada muda para quem atende sozinho.
-- Tudo aditivo.

alter table public.clinicas add column if not exists endereco text;
alter table public.clinicas drop constraint if exists clinicas_endereco_tamanho;
alter table public.clinicas add constraint clinicas_endereco_tamanho check (endereco is null or length(endereco) <= 200);
