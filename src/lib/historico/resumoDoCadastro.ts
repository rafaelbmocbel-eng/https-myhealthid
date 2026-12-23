import { lerHistoricoClinico } from '@/lib/resumoClinico/leitura';

// O formulário "Histórico Clínico Estratégico" do cliente guarda tudo em pacientes.historico_clinico e também escreve um
// resumo em texto em três colunas do cadastro (condicoes_preexistentes, medicamentos_uso, alergias). Essas colunas são
// compartilhadas: a equipe também digita nelas e o cadastro do próprio cliente as preenche. Este módulo decide quando o
// formulário pode trocar o resumo e como o aviso "Checar antes de iniciar" mostra a origem de cada linha.

export interface ResumoDoCadastro {
  condicoes: string;
  medicamentos: string;
  alergias: string;
}

export type ColunaDoCadastro = 'condicoes_preexistentes' | 'medicamentos_uso' | 'alergias';

export type ColunasDoCadastro = Record<ColunaDoCadastro, string | null | undefined>;

// historico_clinico ainda não está nos tipos gerados do Supabase: quem lê o cadastro por aqui usa este contrato.
export interface CadastroLido extends ColunasDoCadastro {
  historico_clinico: unknown;
}

export interface LeitorDoCadastro {
  from(tabela: 'pacientes'): {
    select(colunas: string): {
      eq(coluna: 'id', valor: string): {
        maybeSingle(): PromiseLike<{ data: CadastroLido | null; error: { message: string } | null }>;
      };
    };
  };
}

export const COLUNAS_DO_CADASTRO = 'historico_clinico, condicoes_preexistentes, medicamentos_uso, alergias';

const COLUNA_DE: Record<keyof ResumoDoCadastro, ColunaDoCadastro> = {
  condicoes: 'condicoes_preexistentes',
  medicamentos: 'medicamentos_uso',
  alergias: 'alergias',
};

// Compara textos ignorando espaços a mais e quebras de linha, que não mudam o sentido.
const normalizar = (texto: string | null | undefined): string => (texto ?? '').replace(/\s+/g, ' ').trim();

export function resumoDoHistoricoParaCadastro(historicoBruto: unknown): ResumoDoCadastro {
  const h = lerHistoricoClinico(historicoBruto);
  return {
    condicoes: [...h.doencas.condicoes, ...h.saudeMental.condicoes].join(', '),
    medicamentos: h.medicamentos
      .map((m) => `${m.nome}${m.dose ? ` ${m.dose}` : ''}${m.frequencia ? `, ${m.frequencia}` : ''}`)
      .join('; '),
    alergias: [h.alergias.medicamentos, h.alergias.alimentos, h.alergias.outros].filter(Boolean).join('; '),
  };
}

export type DecisaoDoResumo = { escrever: false } | { escrever: true; valor: string | null };

// O formulário só mexe no cadastro quando ele está vazio ou ainda guarda o resumo que o próprio formulário escreveu antes.
// Qualquer outro texto é da equipe (ou do cadastro do cliente) e fica como está. Se o cliente esvazia o bloco, o resumo
// antigo dele sai (valor null).
export function decidirResumoNoCadastro(entrada: {
  noCadastro: string | null | undefined;
  resumoAnterior: string;
  resumoNovo: string;
}): DecisaoDoResumo {
  const cadastro = normalizar(entrada.noCadastro);
  const anterior = normalizar(entrada.resumoAnterior);
  const novo = normalizar(entrada.resumoNovo);

  if (cadastro === novo) return { escrever: false };
  if (cadastro === '') return { escrever: true, valor: entrada.resumoNovo.trim() };
  if (anterior !== '' && cadastro === anterior) {
    return { escrever: true, valor: novo === '' ? null : entrada.resumoNovo.trim() };
  }
  return { escrever: false };
}

export function colunasDoCadastroParaAtualizar(entrada: {
  cadastro: ColunasDoCadastro;
  anterior: ResumoDoCadastro;
  novo: ResumoDoCadastro;
}): Partial<Record<ColunaDoCadastro, string | null>> {
  const colunas: Partial<Record<ColunaDoCadastro, string | null>> = {};
  for (const campo of Object.keys(COLUNA_DE) as (keyof ResumoDoCadastro)[]) {
    const coluna = COLUNA_DE[campo];
    const decisao = decidirResumoNoCadastro({
      noCadastro: entrada.cadastro[coluna],
      resumoAnterior: entrada.anterior[campo],
      resumoNovo: entrada.novo[campo],
    });
    if (decisao.escrever) colunas[coluna] = decisao.valor;
  }
  return colunas;
}

export type OrigemDaLinha = 'cadastro' | 'cliente';

export interface LinhaDoAviso {
  texto: string;
  origem: OrigemDaLinha;
}

export interface LinhasDoAviso {
  alergias: LinhaDoAviso[];
  condicoes: LinhaDoAviso[];
  medicamentos: LinhaDoAviso[];
}

function linhasDoCampo(noCadastro: string | null | undefined, doCliente: string): LinhaDoAviso[] {
  const cadastro = (noCadastro ?? '').trim();
  const cliente = doCliente.trim();
  if (cadastro && cliente && normalizar(cadastro) === normalizar(cliente)) return [{ texto: cadastro, origem: 'cliente' }];
  const linhas: LinhaDoAviso[] = [];
  if (cadastro) linhas.push({ texto: cadastro, origem: 'cadastro' });
  if (cliente) linhas.push({ texto: cliente, origem: 'cliente' });
  return linhas;
}

// O aviso lê o que o cliente tem hoje no formulário (não o resumo gravado, que pode ter ficado para trás) e o põe ao lado
// do que está no cadastro. Se os dois dizem a mesma coisa, sai uma linha só, marcada como do cliente.
export function linhasDoAvisoDeSeguranca(cadastro: ColunasDoCadastro, historicoBruto: unknown): LinhasDoAviso {
  const doCliente = resumoDoHistoricoParaCadastro(historicoBruto);
  return {
    alergias: linhasDoCampo(cadastro.alergias, doCliente.alergias),
    condicoes: linhasDoCampo(cadastro.condicoes_preexistentes, doCliente.condicoes),
    medicamentos: linhasDoCampo(cadastro.medicamentos_uso, doCliente.medicamentos),
  };
}

export function temLinhaDoCliente(linhas: LinhasDoAviso): boolean {
  return [...linhas.alergias, ...linhas.condicoes, ...linhas.medicamentos].some((l) => l.origem === 'cliente');
}
