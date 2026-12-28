// Equipe da clínica: o que o servidor devolve (funções clinica_equipe_resumo, clinica_equipe_ficha, clinica_termo_resumo,
// clinica_clientes_termo) e a leitura segura desses dados. O servidor decide o que entra em cada número; aqui só se apresenta.

export type PapelDaEquipe = 'dono' | 'profissional';
export type ModeloDoCombinado = 'porcentagem' | 'aluguel' | 'troca';

export interface Combinado {
  modelo: ModeloDoCombinado;
  /** Quanto fica com o profissional (0 a 100). Só no modelo "porcentagem". */
  percentual_profissional: number | null;
  /** Valor mensal que o profissional paga à clínica. Só no modelo "aluguel". */
  aluguel_mensal: number | null;
  /** Meta de clientes novos por mês. Só no modelo "troca", e é opcional. */
  meta_indicacoes: number | null;
  observacao: string | null;
  atualizado_em: string | null;
}

export interface PessoaDaEquipe {
  user_id: string;
  papel: PapelDaEquipe;
  perfil: string | null;
  nome: string | null;
  aceito_em: string | null;
  /** Dias desde que aceitou o convite; nulo para o administrador. */
  entrou_ha_dias: number | null;
  tem_horarios: boolean;
  registro_preenchido: boolean;
  verificado: boolean;
  feitas: number;
  faltas: number;
  canceladas: number;
  a_fazer: number;
  sem_baixa: number;
  avaliacoes: number;
  clientes_ativos: number;
  clientes_novos: number;
  clientes_com_termo: number;
  vendas_qtd: number;
  vendas_valor: number;
  sessoes_qtd: number;
  sessoes_valor: number;
  pendentes_qtd: number;
  a_receber: number;
  vendas_canceladas: number;
  /** Só vem quando a tela pede os próximos 7 dias. */
  proximos7: { marcadas: number; livres: number } | null;
  combinado: Combinado | null;
}

export interface PessoaDaRecepcao {
  user_id: string;
  nome: string | null;
  aceito_em: string | null;
  vendas_qtd: number;
  vendas_valor: number;
  cobrancas_qtd: number;
  cobrancas_valor: number;
}

export interface ResumoDaEquipe {
  periodo: { inicio: string; fim: string };
  hoje: string;
  pessoas: PessoaDaEquipe[];
  recepcao: PessoaDaRecepcao[];
}

export interface FichaDaPessoa {
  periodo: { inicio: string; fim: string };
  hoje: string;
  pessoa: Pick<PessoaDaEquipe, 'user_id' | 'nome' | 'papel' | 'perfil' | 'aceito_em' | 'entrou_ha_dias' | 'tem_horarios' | 'registro_preenchido' | 'verificado'>;
  agenda: {
    feitas: number;
    faltas: number;
    canceladas: number;
    a_fazer: number;
    sem_baixa: number;
    por_semana: Array<{ inicio: string; fim: string; feitas: number }>;
    proximos7: { marcadas: number; livres: number };
  };
  clientes: { ativos: number; novos: number; sumidos: number; com_termo: number };
  registros: { avaliacoes: number; exames: number; evolucoes: number };
  dinheiro: {
    vendas_qtd: number;
    vendas_valor: number;
    sessoes_qtd: number;
    sessoes_valor: number;
    pendentes_qtd: number;
    a_receber: number;
    vendas_canceladas: number;
    recebido_clinica: number;
  };
  combinado: Combinado | null;
}

export interface PessoaDoAceite {
  user_id: string;
  nome: string | null;
  perfil: string | null;
  papel: PapelDaEquipe;
  total: number;
  aceitaram: number;
  faltam: number;
}

export interface ResumoDoTermo {
  total: number;
  aceitaram: number;
  faltam: number;
  faltam_com_telefone: number;
  faltam_sem_telefone: number;
  faltam_com_consulta: number;
  faltam_atendidos_60_dias: number;
  faltam_sem_pedido: number;
  pedidos_ultimos_7_dias: number;
  por_profissional: PessoaDoAceite[];
}

export interface ClienteDoAceite {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  /** Só vem na aba de quem ainda falta aceitar. */
  telefone: string | null;
  tem_telefone: boolean;
  profissional_id: string;
  profissional_nome: string | null;
  aceito_em: string | null;
  ultima_sessao: string | null;
  proxima_sessao: string | null;
  ultimo_pedido_em: string | null;
}

export interface ListaDoAceite {
  total: number;
  itens: ClienteDoAceite[];
}

// ── Leitura segura ───────────────────────────────────────────────────────────────────────────────────────

type Objeto = Record<string, unknown>;

function ehObjeto(x: unknown): x is Objeto {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function texto(x: unknown): string | null {
  return typeof x === 'string' && x !== '' ? x : null;
}

function numero(x: unknown): number {
  const n = typeof x === 'string' ? Number(x) : x;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

function numeroOuNulo(x: unknown): number | null {
  if (x === null || x === undefined || x === '') return null;
  const n = typeof x === 'string' ? Number(x) : x;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function booleano(x: unknown): boolean {
  return x === true;
}

function lista(x: unknown): unknown[] {
  return Array.isArray(x) ? x : [];
}

const MODELOS: readonly string[] = ['porcentagem', 'aluguel', 'troca'];

export function lerCombinado(x: unknown): Combinado | null {
  if (!ehObjeto(x) || typeof x.modelo !== 'string' || !MODELOS.includes(x.modelo)) return null;
  return {
    modelo: x.modelo as ModeloDoCombinado,
    percentual_profissional: numeroOuNulo(x.percentual_profissional),
    aluguel_mensal: numeroOuNulo(x.aluguel_mensal),
    meta_indicacoes: numeroOuNulo(x.meta_indicacoes),
    observacao: texto(x.observacao),
    atualizado_em: texto(x.atualizado_em),
  };
}

function lerPapel(x: unknown): PapelDaEquipe {
  return x === 'dono' ? 'dono' : 'profissional';
}

function lerProximos7(x: unknown): { marcadas: number; livres: number } | null {
  return ehObjeto(x) ? { marcadas: numero(x.marcadas), livres: numero(x.livres) } : null;
}

function lerPessoa(x: unknown): PessoaDaEquipe | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.user_id);
  if (!id) return null;
  return {
    user_id: id,
    papel: lerPapel(x.papel),
    perfil: texto(x.perfil),
    nome: texto(x.nome),
    aceito_em: texto(x.aceito_em),
    entrou_ha_dias: numeroOuNulo(x.entrou_ha_dias),
    tem_horarios: booleano(x.tem_horarios),
    registro_preenchido: booleano(x.registro_preenchido),
    verificado: booleano(x.verificado),
    feitas: numero(x.feitas),
    faltas: numero(x.faltas),
    canceladas: numero(x.canceladas),
    a_fazer: numero(x.a_fazer),
    sem_baixa: numero(x.sem_baixa),
    avaliacoes: numero(x.avaliacoes),
    clientes_ativos: numero(x.clientes_ativos),
    clientes_novos: numero(x.clientes_novos),
    clientes_com_termo: numero(x.clientes_com_termo),
    vendas_qtd: numero(x.vendas_qtd),
    vendas_valor: numero(x.vendas_valor),
    sessoes_qtd: numero(x.sessoes_qtd),
    sessoes_valor: numero(x.sessoes_valor),
    pendentes_qtd: numero(x.pendentes_qtd),
    a_receber: numero(x.a_receber),
    vendas_canceladas: numero(x.vendas_canceladas),
    proximos7: lerProximos7(x.proximos7),
    combinado: lerCombinado(x.combinado),
  };
}

function lerRecepcao(x: unknown): PessoaDaRecepcao | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.user_id);
  if (!id) return null;
  return {
    user_id: id,
    nome: texto(x.nome),
    aceito_em: texto(x.aceito_em),
    vendas_qtd: numero(x.vendas_qtd),
    vendas_valor: numero(x.vendas_valor),
    cobrancas_qtd: numero(x.cobrancas_qtd),
    cobrancas_valor: numero(x.cobrancas_valor),
  };
}

function lerPeriodo(x: unknown): { inicio: string; fim: string } | null {
  if (!ehObjeto(x)) return null;
  const inicio = texto(x.inicio);
  const fim = texto(x.fim);
  return inicio && fim ? { inicio, fim } : null;
}

/** Resposta de clinica_equipe_resumo. Nulo quando não tem a forma esperada. */
export function lerResumoDaEquipe(dado: unknown): ResumoDaEquipe | null {
  if (!ehObjeto(dado)) return null;
  const periodo = lerPeriodo(dado.periodo);
  const hoje = texto(dado.hoje);
  if (!periodo || !hoje || !Array.isArray(dado.pessoas)) return null;
  return {
    periodo,
    hoje,
    pessoas: dado.pessoas.map(lerPessoa).filter((p): p is PessoaDaEquipe => p !== null),
    recepcao: lista(dado.recepcao).map(lerRecepcao).filter((p): p is PessoaDaRecepcao => p !== null),
  };
}

/** Resposta de clinica_equipe_ficha. Nulo quando não tem a forma esperada. */
export function lerFicha(dado: unknown): FichaDaPessoa | null {
  if (!ehObjeto(dado) || !ehObjeto(dado.pessoa) || !ehObjeto(dado.agenda) || !ehObjeto(dado.clientes)
    || !ehObjeto(dado.registros) || !ehObjeto(dado.dinheiro)) return null;
  const periodo = lerPeriodo(dado.periodo);
  const hoje = texto(dado.hoje);
  const id = texto(dado.pessoa.user_id);
  if (!periodo || !hoje || !id) return null;
  const { pessoa, agenda, clientes, registros, dinheiro } = dado;
  return {
    periodo,
    hoje,
    pessoa: {
      user_id: id,
      nome: texto(pessoa.nome),
      papel: lerPapel(pessoa.papel),
      perfil: texto(pessoa.perfil),
      aceito_em: texto(pessoa.aceito_em),
      entrou_ha_dias: numeroOuNulo(pessoa.entrou_ha_dias),
      tem_horarios: booleano(pessoa.tem_horarios),
      registro_preenchido: booleano(pessoa.registro_preenchido),
      verificado: booleano(pessoa.verificado),
    },
    agenda: {
      feitas: numero(agenda.feitas),
      faltas: numero(agenda.faltas),
      canceladas: numero(agenda.canceladas),
      a_fazer: numero(agenda.a_fazer),
      sem_baixa: numero(agenda.sem_baixa),
      por_semana: lista(agenda.por_semana).flatMap((s) => {
        if (!ehObjeto(s)) return [];
        const inicio = texto(s.inicio);
        const fim = texto(s.fim);
        return inicio && fim ? [{ inicio, fim, feitas: numero(s.feitas) }] : [];
      }),
      proximos7: lerProximos7(agenda.proximos7) ?? { marcadas: 0, livres: 0 },
    },
    clientes: {
      ativos: numero(clientes.ativos), novos: numero(clientes.novos),
      sumidos: numero(clientes.sumidos), com_termo: numero(clientes.com_termo),
    },
    registros: { avaliacoes: numero(registros.avaliacoes), exames: numero(registros.exames), evolucoes: numero(registros.evolucoes) },
    dinheiro: {
      vendas_qtd: numero(dinheiro.vendas_qtd),
      vendas_valor: numero(dinheiro.vendas_valor),
      sessoes_qtd: numero(dinheiro.sessoes_qtd),
      sessoes_valor: numero(dinheiro.sessoes_valor),
      pendentes_qtd: numero(dinheiro.pendentes_qtd),
      a_receber: numero(dinheiro.a_receber),
      vendas_canceladas: numero(dinheiro.vendas_canceladas),
      recebido_clinica: numero(dinheiro.recebido_clinica),
    },
    combinado: lerCombinado(dado.combinado),
  };
}

function lerPessoaDoAceite(x: unknown): PessoaDoAceite | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.user_id);
  if (!id) return null;
  return {
    user_id: id, nome: texto(x.nome), perfil: texto(x.perfil), papel: lerPapel(x.papel),
    total: numero(x.total), aceitaram: numero(x.aceitaram), faltam: numero(x.faltam),
  };
}

/** Resposta de clinica_termo_resumo. Nulo quando não tem a forma esperada. */
export function lerResumoDoTermo(dado: unknown): ResumoDoTermo | null {
  if (!ehObjeto(dado) || !Array.isArray(dado.por_profissional)) return null;
  return {
    total: numero(dado.total),
    aceitaram: numero(dado.aceitaram),
    faltam: numero(dado.faltam),
    faltam_com_telefone: numero(dado.faltam_com_telefone),
    faltam_sem_telefone: numero(dado.faltam_sem_telefone),
    faltam_com_consulta: numero(dado.faltam_com_consulta),
    faltam_atendidos_60_dias: numero(dado.faltam_atendidos_60_dias),
    faltam_sem_pedido: numero(dado.faltam_sem_pedido),
    pedidos_ultimos_7_dias: numero(dado.pedidos_ultimos_7_dias),
    por_profissional: dado.por_profissional.map(lerPessoaDoAceite).filter((p): p is PessoaDoAceite => p !== null),
  };
}

function lerClienteDoAceite(x: unknown): ClienteDoAceite | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.paciente_id);
  const profissional = texto(x.profissional_id);
  if (!id || !profissional) return null;
  return {
    paciente_id: id,
    nome: texto(x.nome) ?? '',
    sobrenome: texto(x.sobrenome),
    telefone: texto(x.telefone),
    tem_telefone: booleano(x.tem_telefone),
    profissional_id: profissional,
    profissional_nome: texto(x.profissional_nome),
    aceito_em: texto(x.aceito_em),
    ultima_sessao: texto(x.ultima_sessao),
    proxima_sessao: texto(x.proxima_sessao),
    ultimo_pedido_em: texto(x.ultimo_pedido_em),
  };
}

/** Resposta de clinica_clientes_termo. Nulo quando não tem a forma esperada. */
export function lerListaDoAceite(dado: unknown): ListaDoAceite | null {
  if (!ehObjeto(dado) || !Array.isArray(dado.itens)) return null;
  return {
    total: numero(dado.total),
    itens: dado.itens.map(lerClienteDoAceite).filter((c): c is ClienteDoAceite => c !== null),
  };
}
