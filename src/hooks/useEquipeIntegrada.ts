import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLenteAtiva } from '@/hooks/useLenteAtiva';
import type { PerfilProfissional } from '@/hooks/useLenteAtiva';
import { useMinhaClinica } from '@/hooks/useMinhaClinica';
import { FILTRO_SO_PROFISSIONAL } from '@/utils/voiceAssessment/origemAvaliacao';
import {
  FONTES_DA_EQUIPE, ROTULO_DA_FONTE, areaDoPerfil, cobertura, destaquesDeLinhas, itensDaEquipe, paraVoce, porAssunto, registroDoItem,
  visiveisPara,
} from '@/lib/equipe/visaoIntegrada';
import type {
  AreaProfissional, Destaque, FonteDaEquipe, FontesDaEquipe, ItemDaEquipe, LinhaDaEquipe,
} from '@/lib/equipe/visaoIntegrada';

// As fontes são lidas por este contrato: várias tabelas não estão em types.ts (defasado) e ele tipa só o que a tela lê.
interface Consulta extends PromiseLike<{ data: unknown; error: { message: string } | null }> {
  select(colunas: string): Consulta;
  eq(coluna: string, valor: string | boolean): Consulta;
  in(coluna: string, valores: readonly string[]): Consulta;
  or(filtro: string): Consulta;
  order(coluna: string, opcoes?: { ascending?: boolean; nullsFirst?: boolean }): Consulta;
  limit(quantas: number): Consulta;
}
interface BancoSoLeitura {
  from(tabela: string): Consulta;
}

// A única escrita desta tela: o destaque "importante para outras áreas" (tabela destaques_equipe). Só mexe nas
// marcações da própria pessoa; o banco confere (RLS) que o registro é dela.
interface Escrita extends PromiseLike<{ error: { message: string } | null }> {
  eq(coluna: string, valor: string): Escrita;
}
interface BancoDeDestaques {
  from(tabela: 'destaques_equipe'): {
    insert(linha: Record<string, unknown>): Escrita;
    update(valores: Record<string, unknown>): Escrita;
    delete(): Escrita;
  };
}

// A tela resume o que há de mais recente em cada fonte; mais velho que isso fica no prontuário.
const LIMITE_POR_FONTE = 30;

interface Leitura {
  tabela: string;
  colunas: string;
  ordem: string;
  filtro?: (c: Consulta) => Consulta;
}

const LEITURAS: Record<FonteDaEquipe, Leitura> = {
  // O relato que o próprio cliente fez no portal não é avaliação de profissional.
  avaliacoesVoz: {
    tabela: 'avaliacoes_voz', colunas: 'id, terapeuta_id, queixa_principal, classificacao_severidade, perfil_profissional, created_at',
    ordem: 'created_at', filtro: (c) => c.or(FILTRO_SO_PROFISSIONAL),
  },
  notas: {
    tabela: 'notas_prontuario', colunas: 'id, terapeuta_id, tipo, titulo, descricao, created_at', ordem: 'created_at',
    filtro: (c) => c.in('tipo', ['avaliacao_profissional', 'analise_angular']),
  },
  examesPresenciais: { tabela: 'exames_presenciais', colunas: 'id, terapeuta_id, tipo, resumo, data_exame, created_at', ordem: 'data_exame' },
  protocolos: {
    tabela: 'protocolos', colunas: 'id, terapeuta_id, titulo, descricao, objetivo_geral, status, created_at', ordem: 'created_at',
    filtro: (c) => c.in('status', ['ativo', 'rascunho']),
  },
  diretrizes: {
    tabela: 'diretrizes_profissionais', colunas: 'id, terapeuta_id, area, titulo, objetivo, enviada_portal, created_at, updated_at', ordem: 'updated_at',
  },
  planosAlimentares: {
    tabela: 'planos_alimentares', colunas: 'id, terapeuta_id, titulo, objetivo, calorias_alvo, aprovado, created_at', ordem: 'created_at',
  },
  planosTreino: {
    tabela: 'planos_treino', colunas: 'id, terapeuta_id, titulo, objetivo, nivel, frequencia_semanal, restricoes, aprovado, created_at', ordem: 'created_at',
  },
  anamneseNutricional: { tabela: 'nutricao_anamnese', colunas: 'id, terapeuta_id, respostas, updated_at', ordem: 'updated_at' },
  composicao: {
    tabela: 'body_composition', colunas: 'id, terapeuta_id, date, weight_kg, body_fat_pct, muscle_mass_kg, visceral_fat, bmi, source, created_at', ordem: 'date',
  },
  antropometria: {
    tabela: 'antropometria', colunas: 'id, terapeuta_id, data_medicao, peso_kg, imc, gordura_pct, massa_magra_kg, cintura_cm, created_at', ordem: 'data_medicao',
  },
  sinaisVitais: {
    tabela: 'sinais_vitais', colunas: 'id, terapeuta_id, medido_em, pa_sistolica, pa_diastolica, fc, temperatura, spo2, glicemia, created_at', ordem: 'medido_em',
  },
  diagnosticos: {
    tabela: 'diagnosticos_paciente', colunas: 'id, terapeuta_id, cid_codigo, cid_descricao, ativo, data_diagnostico, created_at', ordem: 'created_at',
    filtro: (c) => c.eq('ativo', true),
  },
  prescricoes: { tabela: 'prescricoes_paciente', colunas: 'id, terapeuta_id, itens, data_emissao, created_at', ordem: 'data_emissao' },
  examesImportados: {
    tabela: 'exames_importados', colunas: 'id, terapeuta_id, tipo, status, data_exame, created_at', ordem: 'data_exame',
    filtro: (c) => c.eq('status', 'processado'),
  },
  escalas: {
    tabela: 'escalas_psicologia', colunas: 'id, terapeuta_id, tipo_escala, pontuacao_total, classificacao, severidade, data_aplicacao, created_at', ordem: 'data_aplicacao',
  },
  questionarios: { tabela: 'questionarios_clinicos', colunas: 'id, terapeuta_id, instrumento, escore, classificacao, created_at', ordem: 'created_at' },
  testes: {
    tabela: 'testes_funcionais_paciente', colunas: 'id, terapeuta_id, tipo_teste, resultado, unidade, classificacao, data_teste, created_at', ordem: 'data_teste',
  },
  myid: {
    tabela: 'myid_avaliacoes', colunas: 'id, status, created_at, updated_at', ordem: 'created_at', filtro: (c) => c.eq('status', 'concluido'),
  },
};

export interface LeituraDaEquipe {
  fontes: FontesDaEquipe;
  // Texto de cada fonte que não deu para ler ("as escalas de psicologia"); as demais continuam valendo.
  falhas: string[];
}

/**
 * Lê, para um cliente, o que cada área registrou. Cada fonte é independente: se uma falha (rede, permissão), entra em
 * `falhas` e as outras seguem. Quem pode ver o quê é decidido pelo banco (RLS): colegas só leem depois do aceite do
 * cliente ao atendimento em equipe. Nada é gravado aqui.
 */
export async function lerFontesDaEquipe(pacienteId: string): Promise<LeituraDaEquipe> {
  const banco = supabase as unknown as BancoSoLeitura;
  const fontes: FontesDaEquipe = {};
  const falhas: string[] = [];

  const resultados = await Promise.allSettled(
    FONTES_DA_EQUIPE.map(async (fonte) => {
      const { tabela, colunas, ordem, filtro } = LEITURAS[fonte];
      let consulta = banco.from(tabela).select(colunas).eq('paciente_id', pacienteId);
      if (filtro) consulta = filtro(consulta);
      const { data, error } = await consulta.order(ordem, { ascending: false, nullsFirst: false }).limit(LIMITE_POR_FONTE);
      if (error) throw new Error(error.message);
      return Array.isArray(data) ? (data as LinhaDaEquipe[]) : [];
    }),
  );

  resultados.forEach((r, n) => {
    const fonte = FONTES_DA_EQUIPE[n];
    if (r.status === 'fulfilled') fontes[fonte] = r.value;
    else falhas.push(ROTULO_DA_FONTE[fonte]);
  });

  return { fontes, falhas };
}

export const CHAVE_EQUIPE_INTEGRADA = 'equipe-integrada';
export const CHAVE_DESTAQUES_EQUIPE = 'destaques-equipe';
const LIMITE_DE_DESTAQUES = 500;

async function lerDestaques(pacienteId: string): Promise<LinhaDaEquipe[]> {
  const banco = supabase as unknown as BancoSoLeitura;
  const { data, error } = await banco
    .from('destaques_equipe')
    .select('fonte, registro_id, areas, marcado_por')
    .eq('paciente_id', pacienteId)
    .limit(LIMITE_DE_DESTAQUES);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as LinhaDaEquipe[]) : [];
}

// O que as linhas da tela precisam para mostrar e mexer nos destaques.
export interface KitDeDestaques {
  destaques: ReadonlyMap<string, Destaque>;
  visualizadorId: string;
  // Há mais de um profissional ativo na clínica? Sozinho, a marcação só passa a valer quando alguém entrar.
  emEquipe: boolean;
  salvar(item: ItemDaEquipe, areas: readonly AreaProfissional[]): Promise<void>;
  remover(item: ItemDaEquipe): Promise<void>;
}

export function useEquipeIntegrada(pacienteId: string) {
  const { user, authReady } = useAuth();
  const { data: lente } = useLenteAtiva();
  const { data: clinica } = useMinhaClinica();

  const qc = useQueryClient();

  const leitura = useQuery({
    queryKey: [CHAVE_EQUIPE_INTEGRADA, user?.id ?? null, pacienteId],
    enabled: authReady && !!user && !!pacienteId,
    staleTime: 15_000,
    queryFn: () => lerFontesDaEquipe(pacienteId),
  });

  const chaveDestaques = useMemo(() => [CHAVE_DESTAQUES_EQUIPE, user?.id ?? null, pacienteId], [user?.id, pacienteId]);
  const lidos = useQuery({
    queryKey: chaveDestaques,
    enabled: authReady && !!user && !!pacienteId,
    staleTime: 15_000,
    queryFn: () => lerDestaques(pacienteId),
  });
  const destaques = useMemo(() => destaquesDeLinhas(lidos.data ?? []), [lidos.data]);

  const visualizadorId = user?.id ?? '';
  const meuPerfil: PerfilProfissional | null = lente?.id ?? null;
  const emEquipe = (clinica?.membros.filter((m) => m.status === 'ativo' && areaDoPerfil(m.perfil) !== null).length ?? 0) > 1;

  const resultado = useMemo(() => {
    const perfilDosAutores: Record<string, PerfilProfissional | null> = {};
    for (const m of clinica?.membros ?? []) {
      if (m.user_id && areaDoPerfil(m.perfil)) perfilDosAutores[m.user_id] = m.perfil as PerfilProfissional;
    }
    if (visualizadorId && meuPerfil) perfilDosAutores[visualizadorId] = meuPerfil;
    const visiveis = visiveisPara(itensDaEquipe(leitura.data?.fontes ?? {}, { visualizadorId, perfilDosAutores }), visualizadorId);
    return {
      visiveis,
      cobertura: cobertura(visiveis),
      paraVoce: paraVoce(visiveis, meuPerfil, visualizadorId, destaques),
      porAssunto: porAssunto(visiveis),
    };
  }, [leitura.data, clinica, visualizadorId, meuPerfil, destaques]);

  // Quem já tem marcação troca as áreas; quem não tem, cria. Depois relê, para a tela refletir o que o banco aceitou.
  const salvar = useCallback(async (item: ItemDaEquipe, areas: readonly AreaProfissional[]) => {
    const { fonte, registroId } = registroDoItem(item);
    const tabela = (supabase as unknown as BancoDeDestaques).from('destaques_equipe');
    const resposta = destaques.has(item.id)
      ? await tabela.update({ areas }).eq('paciente_id', pacienteId).eq('fonte', fonte).eq('registro_id', registroId)
      : await tabela.insert({ paciente_id: pacienteId, fonte, registro_id: registroId, areas });
    await qc.invalidateQueries({ queryKey: chaveDestaques });
    if (resposta.error) throw new Error(resposta.error.message);
  }, [destaques, pacienteId, qc, chaveDestaques]);

  const remover = useCallback(async (item: ItemDaEquipe) => {
    const { fonte, registroId } = registroDoItem(item);
    const resposta = await (supabase as unknown as BancoDeDestaques)
      .from('destaques_equipe').delete().eq('paciente_id', pacienteId).eq('fonte', fonte).eq('registro_id', registroId);
    await qc.invalidateQueries({ queryKey: chaveDestaques });
    if (resposta.error) throw new Error(resposta.error.message);
  }, [pacienteId, qc, chaveDestaques]);

  const kitDeDestaques: KitDeDestaques = useMemo(
    () => ({ destaques, visualizadorId, emEquipe, salvar, remover }),
    [destaques, visualizadorId, emEquipe, salvar, remover],
  );

  return {
    ...resultado,
    perfil: meuPerfil,
    // Mais de um profissional ativo na clínica: vale explicar que o que os colegas escreveram depende do aceite do cliente.
    emEquipe,
    kitDeDestaques,
    falhas: [...(leitura.data?.falhas ?? []), ...(lidos.isError ? ['os destaques'] : [])],
    carregando: leitura.isLoading,
    erro: leitura.isError,
  };
}
