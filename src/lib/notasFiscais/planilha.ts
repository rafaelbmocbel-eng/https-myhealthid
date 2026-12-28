import { FORMAS_PAGAMENTO } from '@/lib/clinica/agendaClinica';
import { formatarData, mesPorExtenso, mesPorExtensoComMaiuscula, mesParaUrl } from './meses';
import { emCentavos, ordenarCobrancas, rotuloDoMotivo } from './regras';
import type { CobrancaDoMes, PlanilhaDoMes, SituacaoDaNota } from './tipos';

/** Como a situação aparece na coluna "Situação da nota" (na tela é "Com nota"). */
export const ROTULO_NA_PLANILHA: Record<SituacaoDaNota, string> = {
  falta: 'Falta nota',
  emitida: 'Nota emitida',
  nao_precisa: 'Não precisa',
};

const ORDEM_NO_RESUMO: readonly SituacaoDaNota[] = ['emitida', 'falta', 'nao_precisa'];

/** Formas que só a sessão paga traz (o recebimento de Financeiro → A receber e o lote do convênio); não são opções do cadastro de venda. */
const FORMAS_DA_SESSAO: Readonly<Record<string, string>> = {
  convenio: 'Convênio',
  outro: 'Outro',
  nao_informada: 'Não informada',
};

export function rotuloDaForma(id: string): string {
  return FORMAS_PAGAMENTO.find((f) => f.id === id)?.rotulo ?? FORMAS_DA_SESSAO[id] ?? id;
}

/** 11 números viram 000.000.000-00; qualquer outra coisa sai como está no cadastro. */
export function formatarCpf(texto: string | null | undefined): string {
  const t = (texto ?? '').trim();
  const digitos = t.replace(/\D/g, '');
  if (digitos.length !== 11) return t;
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

export function nomeDoArquivo(mes: string): string {
  return `controle-de-notas-${mesParaUrl(mes)}.xlsx`;
}

export interface LinhaDaPlanilha {
  /** 'AAAA-MM-DD' */
  data: string;
  /** Número da venda; vazio na sessão avulsa. */
  venda: number | null;
  cliente: string;
  cpf: string;
  servico: string;
  valor: number;
  forma: string;
  profissional: string;
  situacao: string;
  situacaoId: SituacaoDaNota;
  numeroDaNota: string;
  /** 'AAAA-MM-DD', ou vazio quando não há nota. */
  dataDaNota: string;
  observacao: string;
}

export function linhaDaPlanilha(c: CobrancaDoMes): LinhaDaPlanilha {
  return {
    data: c.data,
    venda: c.numero ?? null,
    cliente: c.cliente?.trim() ?? '',
    cpf: formatarCpf(c.cpf),
    servico: c.servico,
    valor: c.valor,
    forma: rotuloDaForma(c.forma),
    profissional: c.profissional,
    situacao: ROTULO_NA_PLANILHA[c.situacao],
    situacaoId: c.situacao,
    numeroDaNota: c.numero_nota ?? '',
    dataDaNota: c.data_emissao ?? '',
    // Quem não precisa de nota não tem observação: o motivo ocupa o lugar dela para a contabilidade ler.
    observacao: c.situacao === 'nao_precisa' ? rotuloDoMotivo(c.motivo) : (c.observacao ?? ''),
  };
}

export interface ColunaDaPlanilha {
  chave: Exclude<keyof LinhaDaPlanilha, 'situacaoId'>;
  titulo: string;
  largura: number;
  tipo: 'data' | 'inteiro' | 'texto' | 'valor' | 'situacao';
}

const COLUNAS: ReadonlyArray<ColunaDaPlanilha> = [
  { chave: 'data', titulo: 'Data da cobrança', largura: 17, tipo: 'data' },
  { chave: 'venda', titulo: 'Venda nº', largura: 10, tipo: 'inteiro' },
  { chave: 'cliente', titulo: 'Cliente', largura: 18, tipo: 'texto' },
  { chave: 'cpf', titulo: 'CPF', largura: 16, tipo: 'texto' },
  { chave: 'servico', titulo: 'Serviço', largura: 22, tipo: 'texto' },
  { chave: 'valor', titulo: 'Valor (R$)', largura: 13, tipo: 'valor' },
  { chave: 'forma', titulo: 'Forma de pagamento', largura: 18, tipo: 'texto' },
  { chave: 'profissional', titulo: 'Profissional', largura: 16, tipo: 'texto' },
  { chave: 'situacao', titulo: 'Situação da nota', largura: 17, tipo: 'situacao' },
  { chave: 'numeroDaNota', titulo: 'Nº da nota', largura: 11, tipo: 'texto' },
  { chave: 'dataDaNota', titulo: 'Data da nota', largura: 14, tipo: 'data' },
  { chave: 'observacao', titulo: 'Observação', largura: 28, tipo: 'texto' },
];

/** A coluna de CPF só existe quando a pessoa liga a opção: desligada, o CPF nem entra no arquivo. */
export function colunasDaPlanilha(incluirCpf: boolean): ColunaDaPlanilha[] {
  return COLUNAS.filter((c) => incluirCpf || c.chave !== 'cpf').map((c) => ({ ...c }));
}

export interface LinhaDoResumo {
  rotulo: string;
  situacaoId?: SituacaoDaNota;
  qtd: number;
  valor: number;
}

export interface ResumoDaPlanilha {
  situacoes: LinhaDoResumo[];
  formas: LinhaDoResumo[];
  profissionais: LinhaDoResumo[];
  total: { qtd: number; valor: number };
}

function agrupar(
  itens: readonly CobrancaDoMes[],
  chave: (c: CobrancaDoMes) => string,
  rotulo: (c: CobrancaDoMes) => string,
): LinhaDoResumo[] {
  const grupos = new Map<string, { rotulo: string; qtd: number; centavos: number }>();
  for (const c of itens) {
    const k = chave(c);
    const g = grupos.get(k) ?? { rotulo: rotulo(c), qtd: 0, centavos: 0 };
    g.qtd += 1;
    g.centavos += emCentavos(c.valor);
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .sort((a, b) => b.centavos - a.centavos || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
    .map((g) => ({ rotulo: g.rotulo, qtd: g.qtd, valor: g.centavos / 100 }));
}

export function resumoDaPlanilha(itens: readonly CobrancaDoMes[]): ResumoDaPlanilha {
  const situacoes = ORDEM_NO_RESUMO.map((situacaoId): LinhaDoResumo => {
    const doGrupo = itens.filter((c) => c.situacao === situacaoId);
    return {
      rotulo: ROTULO_NA_PLANILHA[situacaoId],
      situacaoId,
      qtd: doGrupo.length,
      valor: doGrupo.reduce((soma, c) => soma + emCentavos(c.valor), 0) / 100,
    };
  });
  return {
    situacoes,
    formas: agrupar(itens, (c) => rotuloDaForma(c.forma), (c) => rotuloDaForma(c.forma)),
    profissionais: agrupar(itens, (c) => c.profissional_id, (c) => c.profissional),
    total: { qtd: itens.length, valor: itens.reduce((soma, c) => soma + emCentavos(c.valor), 0) / 100 },
  };
}

export interface OpcoesDaPlanilha {
  incluirCpf: boolean;
  somenteFaltando: boolean;
  /** Nome do profissional escolhido no filtro, quando há um. */
  profissional?: string | null;
  /** Dia em que o arquivo foi gerado, 'AAAA-MM-DD'. */
  geradaEm: string;
}

export interface ModeloDaPlanilha {
  arquivo: string;
  titulo: string;
  subtitulo: string;
  tituloDoResumo: string;
  colunas: ColunaDaPlanilha[];
  linhas: LinhaDaPlanilha[];
  total: number;
  resumo: ResumoDaPlanilha;
}

export function montarPlanilha(dados: PlanilhaDoMes, opcoes: OpcoesDaPlanilha): ModeloDaPlanilha {
  const itens = ordenarCobrancas(dados.itens);
  const recorte = [
    'cobranças pagas',
    opcoes.somenteFaltando ? 'só as que faltam nota' : null,
    opcoes.profissional ? opcoes.profissional : null,
    `gerada em ${formatarData(opcoes.geradaEm)}`,
  ].filter((parte): parte is string => !!parte);
  return {
    arquivo: nomeDoArquivo(dados.mes),
    titulo: dados.nome.trim() ? `${dados.nome.trim()} · Controle de notas fiscais` : 'Controle de notas fiscais',
    subtitulo: [mesPorExtensoComMaiuscula(dados.mes), ...recorte].join(' · '),
    tituloDoResumo: `Resumo de ${mesPorExtenso(dados.mes)}`,
    colunas: colunasDaPlanilha(opcoes.incluirCpf),
    // Defesa em dobro: sem a opção ligada, o CPF não entra na planilha nem que o servidor o mande.
    linhas: itens.map((c) => linhaDaPlanilha(opcoes.incluirCpf ? c : { ...c, cpf: undefined })),
    total: itens.reduce((soma, c) => soma + emCentavos(c.valor), 0) / 100,
    resumo: resumoDaPlanilha(itens),
  };
}
