// "Clientes que sumiram": a lista, os motivos e a mensagem de retorno. Quem decide quem entra na lista e quem pode
// receber a mensagem é o servidor (funções clientes_sumidos e chamar_clientes_de_volta); aqui só se apresenta.

export interface ClienteSumido {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  tem_telefone: boolean;
  ultima_sessao: string;
  dias: number;
  pacote_restante: number | null;
  sequencia_perdida: number | null;
  ultimo_contato_em: string | null;
  pode_chamar: boolean;
}

export interface ListaDeSumidos {
  em_dia: number;
  sumidos: ClienteSumido[];
}

export type FiltroDosSumidos = 'todos' | 'ate90' | 'mais90' | 'perderam';
export type TomDaSituacao = 'alerta' | 'pacote' | 'sequencia' | 'neutro';

export const TEXTO_PADRAO_DE_RETORNO =
  'Oi, {nome}! Faz um tempo que não nos vemos. Como você está? Se quiser, reservo um horário para esta semana.';
export const LIMITE_DO_TEXTO = 1000;
export const POR_PAGINA = 20;
export const DIAS_PARA_PODER_SER_ALTA = 90;

export function nomeCompleto(c: Pick<ClienteSumido, 'nome' | 'sobrenome'>): string {
  return [c.nome, c.sobrenome].filter(Boolean).join(' ').trim();
}

export function primeiroNome(c: Pick<ClienteSumido, 'nome'>): string {
  return (c.nome || '').trim().split(/\s+/)[0] || '';
}

export function iniciais(c: Pick<ClienteSumido, 'nome' | 'sobrenome'>): string {
  const partes = nomeCompleto(c).split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

/** "2026-11-09" vira "09/11/2026", sem passar por fuso horário. */
export function dataComAno(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export function dataSemAno(iso: string): string {
  const [, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}`;
}

export function textoDosDiasSemSessao(dias: number): string {
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function contarPorFaixa(lista: ClienteSumido[]): { todos: number; ate90: number; mais90: number; perderam: number } {
  let ate90 = 0;
  let mais90 = 0;
  let perderam = 0;
  for (const c of lista) {
    if (c.dias > DIAS_PARA_PODER_SER_ALTA) mais90 += 1;
    else ate90 += 1;
    if (c.sequencia_perdida) perderam += 1;
  }
  return { todos: lista.length, ate90, mais90, perderam };
}

export function filtrarSumidos(lista: ClienteSumido[], filtro: FiltroDosSumidos, busca: string): ClienteSumido[] {
  const termo = semAcento(busca.trim());
  return lista.filter(c => {
    if (filtro === 'ate90' && c.dias > DIAS_PARA_PODER_SER_ALTA) return false;
    if (filtro === 'mais90' && c.dias <= DIAS_PARA_PODER_SER_ALTA) return false;
    if (filtro === 'perderam' && !c.sequencia_perdida) return false;
    return termo === '' || semAcento(nomeCompleto(c)).includes(termo);
  });
}

/** O motivo principal de chamar este cliente de volta, na ordem: pacote a usar, sequência perdida, "pode ser alta", sem retorno. */
export function situacaoDoCliente(c: ClienteSumido): { texto: string; tom: TomDaSituacao } {
  if (c.pacote_restante && c.pacote_restante > 0) {
    return {
      texto: `${c.pacote_restante} ${c.pacote_restante === 1 ? 'sessão do pacote a usar' : 'sessões do pacote a usar'}`,
      tom: 'pacote',
    };
  }
  if (c.sequencia_perdida) {
    return { texto: `Sequência de ${c.sequencia_perdida} ${c.sequencia_perdida === 1 ? 'mês perdida' : 'meses perdida'}`, tom: 'sequencia' };
  }
  if (c.dias > DIAS_PARA_PODER_SER_ALTA) return { texto: 'Pode ser alta', tom: 'neutro' };
  return { texto: 'Sem retorno marcado', tom: 'alerta' };
}

/** Por que este cliente não pode receber a mensagem agora (ou null se pode). */
export function motivoDeNaoChamar(c: ClienteSumido): string | null {
  if (c.pode_chamar) return null;
  if (!c.tem_telefone) return 'Sem telefone cadastrado';
  return c.ultimo_contato_em
    ? `Já chamado em ${dataSemAno(c.ultimo_contato_em)}. Só uma mensagem a cada 30 dias`
    : 'Já há uma mensagem de retorno a caminho';
}

/** Mesma regra do servidor: de 1 a 1000 caracteres e só a variável {nome}. Devolve o problema ou null. */
export function problemaNoTexto(texto: string): string | null {
  const limpo = texto.trim();
  if (limpo === '') return 'Escreva a mensagem.';
  if (limpo.length > LIMITE_DO_TEXTO) return `A mensagem passa de ${LIMITE_DO_TEXTO} caracteres.`;
  if (/[{}]/.test(limpo.replace(/\{\s*nome\s*\}/gi, ''))) return 'Só a variável {nome} vale. Tire as outras chaves.';
  return null;
}

export interface PedacoDaPrevia {
  texto: string;
  destaque: boolean;
}

/** A mensagem como o cliente vai ler: o {nome} vira o primeiro nome, marcado como destaque. */
export function previaDaMensagem(texto: string, nome: string): PedacoDaPrevia[] {
  const partes = texto.split(/(\{\s*nome\s*\})/gi);
  return partes
    .filter(p => p !== '')
    .map(p => (/^\{\s*nome\s*\}$/i.test(p) ? { texto: nome, destaque: true } : { texto: p, destaque: false }));
}

export function textoDoRodape(mostrando: number, total: number): string {
  return `Mostrando ${mostrando} de ${total} ${total === 1 ? 'cliente' : 'clientes'}, dos mais recentes para os mais antigos`;
}

export function textoDoBotaoDeChamar(qtd: number): string {
  if (qtd <= 0) return 'Escolha quem chamar';
  return qtd === 1 ? 'Chamar de volta 1 cliente' : `Chamar de volta ${qtd} clientes`;
}
