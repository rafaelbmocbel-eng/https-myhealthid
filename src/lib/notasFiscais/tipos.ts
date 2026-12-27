export type SituacaoDaNota = 'falta' | 'emitida' | 'nao_precisa';

export type MotivoSemNota = 'ja_coberta' | 'combinado_contabilidade' | 'valor_devolvido' | 'outro';

/** Uma cobrança paga do mês, como o servidor devolve (campos sem valor não vêm). */
export interface CobrancaDoMes {
  venda_id: string;
  numero: number;
  /** Dia da venda no horário de Brasília, 'AAAA-MM-DD'. */
  data: string;
  cliente?: string;
  servico: string;
  valor: number;
  forma: string;
  profissional_id: string;
  profissional: string;
  situacao: SituacaoDaNota;
  numero_nota?: string;
  /** Dia em que a nota foi emitida, 'AAAA-MM-DD'. */
  data_emissao?: string;
  motivo?: MotivoSemNota;
  observacao?: string;
  /** Só vem na planilha, quando a pessoa liga a opção. */
  cpf?: string;
}

export interface NotasDoMes {
  /** Primeiro dia do mês, 'AAAA-MM-01'. */
  mes: string;
  clinica_toda: boolean;
  itens: CobrancaDoMes[];
  a_receber: { qtd: number; valor: number };
}

export interface PlanilhaDoMes {
  mes: string;
  /** Nome da clínica (ou da pessoa, quando atende sozinha) para o título da planilha. */
  nome: string;
  clinica_toda: boolean;
  itens: CobrancaDoMes[];
}

export interface MesSemNota {
  mes: string;
  qtd: number;
  valor: number;
}

export interface ResumoDasNotasPendentes {
  iniciou: boolean;
  meses: MesSemNota[];
}

/** Situação já anotada de uma venda (a que não aparece na lista está em "falta"). */
export interface NotaAnotada {
  venda_id: string;
  situacao: Exclude<SituacaoDaNota, 'falta'>;
  numero_nota: string | null;
  data_emissao: string | null;
  motivo: MotivoSemNota | null;
}
