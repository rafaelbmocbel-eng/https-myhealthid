import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useMinhaClinica } from '@/hooks/useMinhaClinica';
import { locaisParaAgendar, type LocalClinica, type VinculoLocal } from '@/lib/clinica/locais';

export interface LocaisDaClinica { locais: LocalClinica[]; vinculos: VinculoLocal[] }

/** Locais da clínica e em quais deles cada membro atende. A equipe toda lê; só o administrador altera (regra no banco). */
export function useLocaisDaClinica(clinicaId: string | undefined) {
  return useQuery<LocaisDaClinica>({
    queryKey: ['clinica-locais', clinicaId ?? null],
    enabled: !!clinicaId,
    staleTime: 60_000,
    queryFn: async () => {
      const [locais, vinculos] = await Promise.all([
        supabase.from('clinica_locais').select('id, clinica_id, nome, endereco, ativo').eq('clinica_id', clinicaId!).order('nome'),
        supabase.from('clinica_membro_locais').select('membro_id, local_id').eq('clinica_id', clinicaId!),
      ]);
      if (locais.error) throw locais.error;
      if (vinculos.error) throw vinculos.error;
      return { locais: locais.data ?? [], vinculos: vinculos.data ?? [] };
    },
  });
}

/** Para a Agenda: locais que o login pode escolher ao agendar. Vazio para quem atende sozinho (o campo some). */
export function useLocaisParaAgenda() {
  const { user } = useAuth();
  const { data: equipe } = useMinhaClinica();
  const clinicaId = equipe?.clinica.ativa ? equipe.clinica.id : undefined;
  const { data } = useLocaisDaClinica(clinicaId);
  const meuMembroId = equipe?.membros.find((m) => m.user_id === user?.id)?.id ?? null;
  const locais = data?.locais;
  const vinculos = data?.vinculos;
  const disponiveis = useMemo(() => locaisParaAgendar(locais ?? [], vinculos ?? [], meuMembroId), [locais, vinculos, meuMembroId]);
  return { clinicaId, locais: locais ?? [], disponiveis };
}

function mensagemDoErro(e: { code?: string; message?: string }): string {
  if (e.code === '23505') return 'Já existe um local com esse nome.';
  if (e.code === '42501') return 'Só o administrador da clínica pode fazer isso.';
  return e.message || 'Não consegui salvar agora. Tente de novo.';
}

/** Ações do administrador sobre os locais. Cada uma atualiza a lista na tela ao terminar. */
export function useGerirLocais(clinicaId: string) {
  const qc = useQueryClient();
  const atualizar = () => qc.invalidateQueries({ queryKey: ['clinica-locais', clinicaId] });
  const falhou = (e: { code?: string; message?: string }) => { throw new Error(mensagemDoErro(e)); };

  const criar = useMutation({
    mutationFn: async (v: { nome: string; endereco: string }) => {
      const { error } = await supabase.from('clinica_locais').insert({ clinica_id: clinicaId, nome: v.nome.trim(), endereco: v.endereco.trim() || null });
      if (error) falhou(error);
    },
    onSuccess: atualizar,
  });

  const mudar = useMutation({
    mutationFn: async (v: { id: string; nome?: string; endereco?: string | null; ativo?: boolean }) => {
      const { id, ...campos } = v;
      const { error } = await supabase.from('clinica_locais').update(campos).eq('id', id);
      if (error) falhou(error);
    },
    onSuccess: atualizar,
  });

  const apagar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('clinica_locais').delete().eq('id', id);
      if (error) falhou(error);
    },
    onSuccess: atualizar,
  });

  const alternarVinculo = useMutation({
    mutationFn: async (v: { membroId: string; localId: string; ligar: boolean }) => {
      if (v.ligar) {
        const { error } = await supabase.from('clinica_membro_locais').insert({ membro_id: v.membroId, local_id: v.localId, clinica_id: clinicaId });
        if (error) falhou(error);
      } else {
        const { error } = await supabase.from('clinica_membro_locais').delete().eq('membro_id', v.membroId).eq('local_id', v.localId);
        if (error) falhou(error);
      }
    },
    onSuccess: atualizar,
  });

  return { criar, mudar, apagar, alternarVinculo };
}
