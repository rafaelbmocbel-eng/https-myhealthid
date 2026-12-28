// Dados inventados para os testes da Equipe da clínica. Nomes e números não são de ninguém.
import type {
  ClienteDoAceite, FichaDaPessoa, PessoaDaEquipe, PessoaDaRecepcao, ResumoDaEquipe, ResumoDoTermo,
} from '@/lib/equipeDaClinica/tipos';

export const ADMIN = '00000000-0000-4000-8000-0000000000a1';
export const MARINA = '00000000-0000-4000-8000-0000000000b1';
export const PAULO = '00000000-0000-4000-8000-0000000000b2';
export const RECEPCAO = '00000000-0000-4000-8000-0000000000c1';

export function pessoa(parcial: Partial<PessoaDaEquipe> = {}): PessoaDaEquipe {
  return {
    user_id: MARINA,
    papel: 'profissional',
    perfil: 'fisioterapeuta',
    nome: 'Marina Souza',
    aceito_em: '2026-09-02T12:00:00Z',
    entrou_ha_dias: 117,
    tem_horarios: true,
    registro_preenchido: true,
    verificado: true,
    feitas: 80,
    faltas: 8,
    canceladas: 1,
    a_fazer: 7,
    sem_baixa: 0,
    avaliacoes: 6,
    clientes_ativos: 96,
    clientes_novos: 7,
    clientes_com_termo: 96,
    vendas_qtd: 12,
    vendas_valor: 3540,
    sessoes_qtd: 38,
    sessoes_valor: 1780,
    pendentes_qtd: 1,
    a_receber: 150,
    vendas_canceladas: 1,
    proximos7: null,
    combinado: null,
    ...parcial,
  };
}

export function recepcao(parcial: Partial<PessoaDaRecepcao> = {}): PessoaDaRecepcao {
  return {
    user_id: RECEPCAO, nome: 'Carla Lima', aceito_em: '2026-10-01T12:00:00Z',
    vendas_qtd: 5, vendas_valor: 900, cobrancas_qtd: 8, cobrancas_valor: 640, ...parcial,
  };
}

export function resumoDaEquipe(parcial: Partial<ResumoDaEquipe> = {}): ResumoDaEquipe {
  return {
    periodo: { inicio: '2026-12-01', fim: '2026-12-31' },
    hoje: '2026-12-28',
    pessoas: [pessoa()],
    recepcao: [],
    ...parcial,
  };
}

export function ficha(parcial: Partial<FichaDaPessoa> = {}): FichaDaPessoa {
  return {
    periodo: { inicio: '2026-12-01', fim: '2026-12-31' },
    hoje: '2026-12-28',
    pessoa: {
      user_id: MARINA, nome: 'Marina Souza', papel: 'profissional', perfil: 'fisioterapeuta',
      aceito_em: '2026-09-02T12:00:00Z', entrou_ha_dias: 117, tem_horarios: true, registro_preenchido: true, verificado: true,
    },
    agenda: {
      feitas: 80, faltas: 8, canceladas: 1, a_fazer: 7, sem_baixa: 0,
      por_semana: [
        { inicio: '2026-12-01', fim: '2026-12-07', feitas: 19 },
        { inicio: '2026-12-08', fim: '2026-12-14', feitas: 22 },
        { inicio: '2026-12-15', fim: '2026-12-21', feitas: 21 },
        { inicio: '2026-12-22', fim: '2026-12-28', feitas: 18 },
      ],
      proximos7: { marcadas: 21, livres: 14 },
    },
    clientes: { ativos: 96, novos: 7, sumidos: 11, com_termo: 41 },
    registros: { avaliacoes: 6, exames: 3, evolucoes: 74 },
    dinheiro: {
      vendas_qtd: 12, vendas_valor: 3540, sessoes_qtd: 38, sessoes_valor: 1780,
      pendentes_qtd: 1, a_receber: 150, vendas_canceladas: 1, recebido_clinica: 18300,
    },
    combinado: null,
    ...parcial,
  };
}

export function resumoDoTermo(parcial: Partial<ResumoDoTermo> = {}): ResumoDoTermo {
  return {
    total: 418, aceitaram: 73, faltam: 345,
    faltam_com_telefone: 301, faltam_sem_telefone: 44, faltam_com_consulta: 52, faltam_atendidos_60_dias: 188,
    faltam_sem_pedido: 340, pedidos_ultimos_7_dias: 5,
    por_profissional: [
      { user_id: ADMIN, nome: 'Rafael Teste', perfil: 'fisioterapeuta', papel: 'dono', total: 322, aceitaram: 40, faltam: 282 },
      { user_id: MARINA, nome: 'Marina Souza', perfil: 'fisioterapeuta', papel: 'profissional', total: 96, aceitaram: 33, faltam: 63 },
    ],
    ...parcial,
  };
}

export function clienteDoAceite(parcial: Partial<ClienteDoAceite> = {}): ClienteDoAceite {
  return {
    paciente_id: '10000000-0000-4000-8000-000000000001',
    nome: 'ALFA',
    sobrenome: 'DA SILVA',
    telefone: '91988887777',
    tem_telefone: true,
    profissional_id: MARINA,
    profissional_nome: 'Marina Souza',
    aceito_em: null,
    ultima_sessao: '2026-11-12',
    proxima_sessao: null,
    ultimo_pedido_em: null,
    ...parcial,
  };
}

/** n clientes diferentes, com telefone e sem pedido, na ordem. */
export function clientes(n: number): ClienteDoAceite[] {
  return Array.from({ length: n }, (_, i) => clienteDoAceite({
    paciente_id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    nome: `CLIENTE${i + 1}`,
  }));
}
