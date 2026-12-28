// Combinado de pagamento de cada profissional: porcentagem, aluguel ou troca por indicações. É só o controle do administrador:
// o My Health ID não cobra nem paga ninguém. O servidor (clinica_definir_combinado) confere de novo tudo o que é digitado aqui.
import { reais } from '@/lib/clinica/agendaClinica';
import type { Combinado, ModeloDoCombinado } from './tipos';

export type EscolhaDoCombinado = ModeloDoCombinado | 'nenhum';

export const LIMITE_DA_OBSERVACAO = 300;
export const ALUGUEL_MAXIMO = 1_000_000;
export const META_MAXIMA = 1000;

export const OPCOES_DO_COMBINADO: ReadonlyArray<{ modelo: EscolhaDoCombinado; rotulo: string; ajuda: string }> = [
  { modelo: 'porcentagem', rotulo: 'Porcentagem', ajuda: 'O que a pessoa recebe é dividido: uma parte fica com ela e o resto com a clínica.' },
  { modelo: 'aluguel', rotulo: 'Aluguel', ajuda: 'A pessoa paga um valor fixo por mês pelo uso do espaço e fica com o que recebe.' },
  { modelo: 'troca', rotulo: 'Troca por indicações', ajuda: 'Sem porcentagem nem aluguel: em troca, a pessoa traz clientes novos para a clínica.' },
  { modelo: 'nenhum', rotulo: 'Sem combinado', ajuda: 'Nada definido ainda. Os números continuam aparecendo normalmente.' },
];

export const AVISO_DO_COMBINADO = 'O My Health ID não cobra nem paga ninguém: é só o seu controle.';

/** O que está nos campos da tela, como texto, antes de ir para o servidor. */
export interface RascunhoDoCombinado {
  modelo: EscolhaDoCombinado;
  percentual: string;
  aluguel: string;
  meta: string;
  observacao: string;
}

export function rascunhoDoCombinado(c: Combinado | null): RascunhoDoCombinado {
  if (!c) return { modelo: 'nenhum', percentual: '', aluguel: '', meta: '', observacao: '' };
  return {
    modelo: c.modelo,
    percentual: c.percentual_profissional === null ? '' : numeroParaCampo(c.percentual_profissional),
    aluguel: c.aluguel_mensal === null ? '' : numeroParaCampo(c.aluguel_mensal, 2),
    meta: c.meta_indicacoes === null ? '' : String(c.meta_indicacoes),
    observacao: c.observacao ?? '',
  };
}

function numeroParaCampo(n: number, casas?: number): string {
  const texto = casas === undefined ? String(n) : n.toFixed(casas);
  return texto.replace('.', ',');
}

/**
 * Lê um número digitado no jeito brasileiro: "1.500,50", "1500,5", "60", "60%", "R$ 800".
 * Nulo quando está vazio ou não é número. "1.500" é mil e quinhentos; "1.5" é um e meio.
 */
export function lerNumeroDigitado(texto: string): number | null {
  const limpo = texto.replace(/R\$|%|\s/g, '');
  if (limpo === '' || !/^[\d.,]+$/.test(limpo)) return null;
  let normal: string;
  if (limpo.includes(',')) {
    const partes = limpo.split(',');
    if (partes.length !== 2) return null;
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(partes[0]) || !/^\d*$/.test(partes[1])) return null;
    normal = `${partes[0].replace(/\./g, '')}.${partes[1] || '0'}`;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    normal = limpo.replace(/\./g, '');
  } else if (/^\d+(\.\d+)?$/.test(limpo)) {
    normal = limpo;
  } else {
    return null;
  }
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

export type CampoDoCombinado = 'percentual' | 'aluguel' | 'meta' | 'observacao';

export interface ArgumentosDoCombinado {
  p_user: string;
  p_modelo: EscolhaDoCombinado;
  p_percentual: number | null;
  p_aluguel: number | null;
  p_meta: number | null;
  p_observacao: string | null;
}

export type ResultadoDaValidacao =
  | { ok: true; argumentos: ArgumentosDoCombinado }
  | { ok: false; erros: Partial<Record<CampoDoCombinado, string>> };

export const ERRO_DO_PERCENTUAL = 'Digite um número de 0 a 100.';
export const ERRO_DO_ALUGUEL = 'Digite um valor maior que zero, por exemplo 800 ou 1.500,00.';
export const ERRO_DA_META = 'Digite um número inteiro de 1 a 1.000, ou deixe em branco.';
export const ERRO_DA_OBSERVACAO = `A observação pode ter até ${LIMITE_DA_OBSERVACAO} letras.`;

/** Confere o que foi digitado e monta os argumentos do servidor. Campos que não são do modelo escolhido vão vazios. */
export function validarCombinado(userId: string, r: RascunhoDoCombinado): ResultadoDaValidacao {
  const observacao = r.observacao.trim();
  const erros: Partial<Record<CampoDoCombinado, string>> = {};
  if (r.modelo !== 'nenhum' && observacao.length > LIMITE_DA_OBSERVACAO) erros.observacao = ERRO_DA_OBSERVACAO;

  let percentual: number | null = null;
  let aluguel: number | null = null;
  let meta: number | null = null;

  if (r.modelo === 'porcentagem') {
    percentual = lerNumeroDigitado(r.percentual);
    if (percentual === null || percentual < 0 || percentual > 100) erros.percentual = ERRO_DO_PERCENTUAL;
    else percentual = Math.round(percentual * 100) / 100;
  }
  if (r.modelo === 'aluguel') {
    aluguel = lerNumeroDigitado(r.aluguel);
    if (aluguel === null || aluguel <= 0 || aluguel > ALUGUEL_MAXIMO) erros.aluguel = ERRO_DO_ALUGUEL;
    else aluguel = Math.round(aluguel * 100) / 100;
  }
  if (r.modelo === 'troca' && r.meta.trim() !== '') {
    meta = lerNumeroDigitado(r.meta);
    if (meta === null || !Number.isInteger(meta) || meta < 1 || meta > META_MAXIMA) erros.meta = ERRO_DA_META;
  }

  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return {
    ok: true,
    argumentos: {
      p_user: userId,
      p_modelo: r.modelo,
      p_percentual: percentual,
      p_aluguel: aluguel,
      p_meta: meta,
      p_observacao: r.modelo === 'nenhum' || observacao === '' ? null : observacao,
    },
  };
}

/** O rascunho é diferente do que está salvo? Serve para ligar o botão Salvar só quando há mudança. */
export function rascunhoMudou(salvo: Combinado | null, r: RascunhoDoCombinado): boolean {
  const base = rascunhoDoCombinado(salvo);
  return base.modelo !== r.modelo
    || (r.modelo === 'porcentagem' && lerNumeroDigitado(base.percentual) !== lerNumeroDigitado(r.percentual))
    || (r.modelo === 'aluguel' && lerNumeroDigitado(base.aluguel) !== lerNumeroDigitado(r.aluguel))
    || (r.modelo === 'troca' && lerNumeroDigitado(base.meta) !== lerNumeroDigitado(r.meta))
    || (r.modelo !== 'nenhum' && base.observacao.trim() !== r.observacao.trim());
}

// ── O que mostrar ────────────────────────────────────────────────────────────────────────────────────────────

export function textoDoPercentual(n: number): string {
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

export interface ResumoDoCombinado {
  etiqueta: string;
  frase: string;
}

export function resumoDoCombinado(c: Combinado | null): ResumoDoCombinado {
  if (!c) {
    return { etiqueta: 'Sem combinado de pagamento', frase: 'Ainda não há combinado de pagamento com essa pessoa.' };
  }
  if (c.modelo === 'porcentagem' && c.percentual_profissional !== null) {
    const pro = c.percentual_profissional;
    const clinica = Math.round((100 - pro) * 100) / 100;
    return {
      etiqueta: `Porcentagem: ${textoDoPercentual(pro)} fica com o profissional`,
      frase: `Porcentagem: ${textoDoPercentual(pro)} fica com o profissional e ${textoDoPercentual(clinica)} com a clínica.`,
    };
  }
  if (c.modelo === 'aluguel' && c.aluguel_mensal !== null) {
    return {
      etiqueta: `Aluguel: ${reais(c.aluguel_mensal)} por mês`,
      frase: `Aluguel: a pessoa paga ${reais(c.aluguel_mensal)} por mês pelo uso do espaço.`,
    };
  }
  if (c.modelo === 'troca') {
    return {
      etiqueta: c.meta_indicacoes ? `Troca por indicações: meta de ${c.meta_indicacoes} por mês` : 'Troca por indicações',
      frase: c.meta_indicacoes
        ? `Troca: sem porcentagem nem aluguel. Em troca, a pessoa traz clientes novos para a clínica (meta de ${c.meta_indicacoes} por mês).`
        : 'Troca: sem porcentagem nem aluguel. Em troca, a pessoa traz clientes novos para a clínica.',
    };
  }
  return { etiqueta: 'Sem combinado de pagamento', frase: 'Ainda não há combinado de pagamento com essa pessoa.' };
}

/** Divide o recebido em duas partes, em centavos, para as duas somarem exatamente o total. */
export function repartoDaPorcentagem(recebido: number, percentualDoProfissional: number): { profissional: number; clinica: number } {
  const total = Math.round(recebido * 100);
  const profissional = Math.round((total * percentualDoProfissional) / 100);
  return { profissional: profissional / 100, clinica: (total - profissional) / 100 };
}

export interface AndamentoDaTroca {
  texto: string;
  /** 0 a 100; nulo quando não há meta ou o período não é um mês inteiro. */
  pct: number | null;
  atingiu: boolean;
}

/** Quantos clientes novos a pessoa trouxe. A meta é por mês: só se compara quando o período é um mês. */
export function andamentoDaTroca(clientesNovos: number, meta: number | null, periodoEhMes: boolean): AndamentoDaTroca {
  const quantos = clientesNovos === 1 ? '1 cliente novo' : `${clientesNovos} clientes novos`;
  if (!meta || !periodoEhMes) return { texto: quantos, pct: null, atingiu: false };
  return {
    texto: `${clientesNovos} de ${meta} ${meta === 1 ? 'cliente novo' : 'clientes novos'}`,
    pct: Math.min(100, Math.round((clientesNovos / meta) * 100)),
    atingiu: clientesNovos >= meta,
  };
}
