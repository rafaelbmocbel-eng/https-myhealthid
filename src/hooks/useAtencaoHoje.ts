import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  LIMITES_ATENCAO,
  montarListaDeAtencao,
  separarDispensados,
  type AgendamentoDaLista,
  type AvaliacaoDaLista,
  type ClienteEmAtencao,
  type DispensaDaLista,
  type PacienteDaLista,
  type SessaoDoControle,
} from '@/lib/atencaoHoje';

// Lotes pequenos: cada resposta fica abaixo do limite de 1.000 linhas da API, mesmo com clientes que vêm toda semana.
const TAMANHO_DO_LOTE = 40;
const DIA_EM_MS = 86_400_000;
const JANELA_DA_AGENDA_EM_DIAS = LIMITES_ATENCAO.diasSemSessaoMax + 10;
const JANELA_DO_MYID_EM_DIAS = 540;

interface RespostaDaBusca<T> {
  data: T[] | null;
  error: { message: string } | null;
}

interface DadosDaAtencao {
  pacientes: PacienteDaLista[];
  avaliacoes: AvaliacaoDaLista[];
  agendamentos: AgendamentoDaLista[];
  sessoes: SessaoDoControle[];
  dispensas: DispensaDaLista[];
}

async function emLotes<T>(
  ids: string[],
  buscar: (lote: string[]) => PromiseLike<RespostaDaBusca<T>>,
): Promise<T[]> {
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += TAMANHO_DO_LOTE) lotes.push(ids.slice(i, i + TAMANHO_DO_LOTE));
  const respostas = await Promise.all(lotes.map(lote => buscar(lote)));
  const todos: T[] = [];
  for (const r of respostas) {
    if (r.error) throw new Error(r.error.message);
    todos.push(...(r.data ?? []));
  }
  return todos;
}

// A tabela e a função do "Já vi" nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoComDispensas {
  from(tabela: 'atencao_dispensadas'): {
    select(colunas: string): {
      eq(coluna: string, valor: string): {
        gt(coluna: string, valor: string): PromiseLike<RespostaDaBusca<DispensaDaLista>>;
      };
    };
    delete(): {
      eq(coluna: string, valor: string): {
        in(coluna: string, valores: string[]): PromiseLike<{ error: { message: string } | null }>;
      };
    };
  };
  rpc(
    funcao: 'dispensar_atencao',
    argumentos: { p_paciente: string; p_motivos: string[] },
  ): PromiseLike<{ error: { message: string } | null }>;
}
const bancoComDispensas = supabase as unknown as BancoComDispensas;

async function buscarDispensas(profissionalId: string): Promise<DispensaDaLista[]> {
  const resposta = await bancoComDispensas
    .from('atencao_dispensadas')
    .select('paciente_id, motivos, expira_em')
    .eq('profissional_id', profissionalId)
    .gt('expira_em', new Date().toISOString());
  if (resposta.error) throw new Error(resposta.error.message);
  return resposta.data ?? [];
}

async function buscarDados(profissionalId: string): Promise<DadosDaAtencao> {
  const agora = Date.now();
  const desde = (dias: number) => new Date(agora - dias * DIA_EM_MS).toISOString();

  const { data: clientes, error } = await supabase
    .from('pacientes')
    .select('id, nome, sobrenome')
    .eq('terapeuta_id', profissionalId)
    .eq('ativo', true);
  if (error) throw new Error(error.message);
  const pacientes: PacienteDaLista[] = clientes ?? [];
  const ids = pacientes.map(p => p.id);

  const [avaliacoesBrutas, agendamentosBrutos, sessoesBrutas, dispensas] = await Promise.all([
    emLotes(ids, lote => supabase
      .from('avaliacoes_identidade')
      .select('id, paciente_id, created_at, myid_score, red_flags')
      .in('paciente_id', lote)
      .not('myid_score', 'is', null)
      .gte('created_at', desde(JANELA_DO_MYID_EM_DIAS))),
    emLotes(ids, lote => supabase
      .from('agendamentos')
      .select('id, paciente_id, data_inicio, status')
      .in('paciente_id', lote)
      .gte('data_inicio', desde(JANELA_DA_AGENDA_EM_DIAS))),
    emLotes(ids, lote => supabase
      .from('controle_sessoes')
      .select('paciente_id, data_sessao, status')
      .in('paciente_id', lote)
      .in('status', ['realizada', 'falta'])
      .gte('data_sessao', desde(JANELA_DA_AGENDA_EM_DIAS))),
    buscarDispensas(profissionalId),
  ]);

  const avaliacoes: AvaliacaoDaLista[] = [];
  for (const a of avaliacoesBrutas) {
    if (a.paciente_id) avaliacoes.push({ ...a, paciente_id: a.paciente_id });
  }
  const agendamentos: AgendamentoDaLista[] = [];
  for (const a of agendamentosBrutos) {
    if (a.paciente_id) agendamentos.push({ ...a, paciente_id: a.paciente_id });
  }
  const sessoes: SessaoDoControle[] = [];
  for (const s of sessoesBrutas) {
    if (s.paciente_id) sessoes.push({ ...s, paciente_id: s.paciente_id });
  }

  return { pacientes, avaliacoes, agendamentos, sessoes, dispensas };
}

export function useAtencaoHoje() {
  const { user, authReady } = useAuth();
  const qc = useQueryClient();
  const chave = useMemo(() => ['atencao-hoje', user?.id] as const, [user?.id]);

  const consulta = useQuery({
    queryKey: chave,
    queryFn: () => buscarDados(user!.id),
    enabled: authReady && !!user,
    staleTime: 60_000,
  });

  const { lista, visiveis, escondidos, totalAtivos } = useMemo(() => {
    const dados = consulta.data;
    if (!dados) return { lista: [], visiveis: [], escondidos: [], totalAtivos: 0 };
    const agora = new Date();
    const montada = montarListaDeAtencao(dados, agora);
    const separada = separarDispensados(montada, dados.dispensas, agora);
    return { lista: montada, ...separada, totalAtivos: dados.pacientes.length };
  }, [consulta.data]);

  const mudarDispensas = useCallback((trocar: (atuais: DispensaDaLista[]) => DispensaDaLista[]) => {
    qc.setQueryData<DadosDaAtencao>(chave, anterior => (
      anterior ? { ...anterior, dispensas: trocar(anterior.dispensas) } : anterior
    ));
  }, [qc, chave]);

  const dispensar = useMutation({
    mutationFn: async (cliente: ClienteEmAtencao) => {
      const motivos = cliente.motivos.map(m => m.assinatura);
      const { error } = await bancoComDispensas.rpc('dispensar_atencao', { p_paciente: cliente.pacienteId, p_motivos: motivos });
      if (error) throw new Error(error.message);
      return { cliente, motivos };
    },
    onSuccess: ({ cliente, motivos }) => {
      const expira = new Date(Date.now() + LIMITES_ATENCAO.diasDispensa * DIA_EM_MS).toISOString();
      mudarDispensas(atuais => [
        ...atuais.filter(d => d.paciente_id !== cliente.pacienteId),
        { paciente_id: cliente.pacienteId, motivos, expira_em: expira },
      ]);
    },
  });

  const desfazer = useMutation({
    mutationFn: async (pacienteIds: string[]) => {
      const resposta = await bancoComDispensas
        .from('atencao_dispensadas')
        .delete()
        .eq('profissional_id', user!.id)
        .in('paciente_id', pacienteIds);
      if (resposta.error) throw new Error(resposta.error.message);
      return pacienteIds;
    },
    onSuccess: pacienteIds => {
      const voltam = new Set(pacienteIds);
      mudarDispensas(atuais => atuais.filter(d => !voltam.has(d.paciente_id)));
    },
  });

  return {
    carregando: consulta.isLoading,
    erro: consulta.isError,
    tentarDeNovo: () => { void consulta.refetch(); },
    totalAtivos,
    lista,
    visiveis,
    escondidos,
    dispensar: (cliente: ClienteEmAtencao) => dispensar.mutate(cliente),
    dispensando: dispensar.isPending ? dispensar.variables?.pacienteId ?? null : null,
    erroAoDispensar: dispensar.isError,
    desfazerTodos: () => desfazer.mutate(escondidos.map(c => c.pacienteId)),
    desfazendo: desfazer.isPending,
  };
}
