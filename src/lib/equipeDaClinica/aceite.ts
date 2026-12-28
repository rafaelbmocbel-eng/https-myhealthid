// "Pedir o aceite do termo": filtros, quem já recebeu pedido, quem vem marcado e os textos da lista. Quem entra em cada lista
// é decidido no servidor (clinica_termo_resumo e clinica_clientes_termo); aqui só se apresenta e se escolhe a fila.
import { formatarDia } from '@/lib/notasFiscais/meses';
import { diaNoBrasil } from './apresentacao';
import type { ClienteDoAceite, ListaDoAceite, ResumoDoTermo } from './tipos';

export type AbaDoAceite = 'faltam' | 'aceitaram';
export type FiltroDoAceite = 'todos' | 'consulta_marcada' | 'atendidos_60_dias' | 'sem_telefone';

export const POR_PAGINA_DO_ACEITE = 30;
/** Quantos o botão "Marcar os primeiros" escolhe de uma vez. */
export const MARCAR_DE_UMA_VEZ = 20;
/** Quem recebeu pedido há menos tempo que isso vem desmarcado, para ninguém receber duas vezes seguidas. */
export const DIAS_SEM_PEDIR_DE_NOVO = 7;
const MS_DE_UM_DIA = 86_400_000;

export interface OpcaoDeFiltro {
  id: FiltroDoAceite;
  rotulo: string;
  /** Nulo quando o servidor não manda esse número para a aba. */
  contagem: number | null;
}

export function filtrosDaAba(aba: AbaDoAceite, resumo: ResumoDoTermo | null): OpcaoDeFiltro[] {
  if (aba === 'faltam') {
    return [
      { id: 'todos', rotulo: 'Todos os ativos', contagem: resumo ? resumo.faltam : null },
      { id: 'consulta_marcada', rotulo: 'Com consulta marcada', contagem: resumo ? resumo.faltam_com_consulta : null },
      { id: 'atendidos_60_dias', rotulo: 'Atendidos nos últimos 60 dias', contagem: resumo ? resumo.faltam_atendidos_60_dias : null },
      { id: 'sem_telefone', rotulo: 'Sem telefone', contagem: resumo ? resumo.faltam_sem_telefone : null },
    ];
  }
  return [
    { id: 'todos', rotulo: 'Todos', contagem: resumo ? resumo.aceitaram : null },
    { id: 'consulta_marcada', rotulo: 'Com consulta marcada', contagem: null },
    { id: 'atendidos_60_dias', rotulo: 'Atendidos nos últimos 60 dias', contagem: null },
  ];
}

/** Ao trocar de aba, o filtro "Sem telefone" não existe na dos que já aceitaram: volta para "Todos". */
export function filtroValidoNaAba(aba: AbaDoAceite, filtro: FiltroDoAceite): FiltroDoAceite {
  return filtrosDaAba(aba, null).some((f) => f.id === filtro) ? filtro : 'todos';
}

export function lerAbaDoAceite(texto: string | null): AbaDoAceite {
  return texto === 'aceitaram' ? 'aceitaram' : 'faltam';
}

export function lerFiltroDoAceite(texto: string | null): FiltroDoAceite {
  return texto === 'consulta_marcada' || texto === 'atendidos_60_dias' || texto === 'sem_telefone' ? texto : 'todos';
}

const ID_DE_PESSOA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Só aceita do endereço (?prof=…) um id de pessoa bem formado; qualquer outra coisa vira "todos os profissionais". */
export function lerProfissionalDoAceite(texto: string | null): string | null {
  return texto && ID_DE_PESSOA.test(texto) ? texto.toLowerCase() : null;
}

/** O que vai no endereço da tela: só o que foge do padrão, para o link ficar curto. */
export function paramsDoAceite(aba: AbaDoAceite, filtro: FiltroDoAceite, profissional: string | null): Record<string, string> {
  const params: Record<string, string> = {};
  if (aba !== 'faltam') params.aba = aba;
  const valido = filtroValidoNaAba(aba, filtro);
  if (valido !== 'todos') params.filtro = valido;
  if (profissional) params.prof = profissional;
  return params;
}

export interface OpcaoDeProfissional {
  id: string | null;
  rotulo: string;
}

/** "Todos os profissionais" e quem tem clientes (a pessoa escolhida fica na lista mesmo sem clientes, para o campo não mentir). */
export function opcoesDeProfissional(
  resumo: ResumoDoTermo | null, aba: AbaDoAceite, meuId: string | undefined, escolhido: string | null,
): OpcaoDeProfissional[] {
  const lista: OpcaoDeProfissional[] = [{ id: null, rotulo: 'Todos os profissionais' }];
  for (const p of resumo?.por_profissional ?? []) {
    if (p.total <= 0 && p.user_id !== escolhido) continue;
    const nome = `${p.nome?.trim() || 'Profissional sem nome'}${p.user_id === meuId ? ' (você)' : ''}`;
    const conta = aba === 'faltam' ? `faltam ${p.faltam}` : `${p.aceitaram} ${p.aceitaram === 1 ? 'aceitou' : 'aceitaram'}`;
    lista.push({ id: p.user_id, rotulo: `${nome} · ${conta}` });
  }
  return lista;
}

/** As páginas viram uma lista só; se alguém mudou de lugar entre uma página e outra, ninguém aparece duas vezes. */
export function juntarPaginas(paginas: readonly ListaDoAceite[]): ClienteDoAceite[] {
  const vistos = new Set<string>();
  const lista: ClienteDoAceite[] = [];
  for (const pagina of paginas) {
    for (const c of pagina.itens) {
      if (vistos.has(c.paciente_id)) continue;
      vistos.add(c.paciente_id);
      lista.push(c);
    }
  }
  return lista;
}

export interface AndamentoDoAceite {
  aceitaram: number;
  total: number;
  pct: number;
  texto: string;
}

export function andamentoDoAceite(r: Pick<ResumoDoTermo, 'aceitaram' | 'total'>): AndamentoDoAceite {
  return {
    aceitaram: r.aceitaram,
    total: r.total,
    pct: r.total > 0 ? Math.round((r.aceitaram / r.total) * 100) : 0,
    texto: `${r.aceitaram} de ${r.total}`,
  };
}

// ── Pedidos já feitos ──────────────────────────────────────────────────────────────────────────────────────────

/** Dias inteiros desde o último pedido; nulo quando nunca houve. */
export function diasDesdeOPedido(ultimoPedidoEm: string | null, agora: Date): number | null {
  if (!ultimoPedidoEm) return null;
  const quando = new Date(ultimoPedidoEm).getTime();
  if (!Number.isFinite(quando)) return null;
  return Math.max(0, Math.floor((agora.getTime() - quando) / MS_DE_UM_DIA));
}

export function pedidoRecente(c: Pick<ClienteDoAceite, 'ultimo_pedido_em'>, agora: Date): boolean {
  const dias = diasDesdeOPedido(c.ultimo_pedido_em, agora);
  return dias !== null && dias < DIAS_SEM_PEDIR_DE_NOVO;
}

export type TomDaSituacao = 'neutro' | 'aviso' | 'info';

export interface SituacaoDoCliente {
  id: 'sem_telefone' | 'sem_pedido' | 'pedido_recente' | 'pedido_antigo';
  texto: string;
  tom: TomDaSituacao;
}

export function textoDoPedido(dias: number): string {
  if (dias <= 0) return 'Pedido hoje';
  return dias === 1 ? 'Pedido ontem' : `Pedido há ${dias} dias`;
}

export function situacaoDoCliente(c: Pick<ClienteDoAceite, 'tem_telefone' | 'ultimo_pedido_em'>, agora: Date): SituacaoDoCliente {
  if (!c.tem_telefone) return { id: 'sem_telefone', texto: 'Sem telefone', tom: 'aviso' };
  const dias = diasDesdeOPedido(c.ultimo_pedido_em, agora);
  if (dias === null) return { id: 'sem_pedido', texto: 'Sem pedido', tom: 'neutro' };
  return dias < DIAS_SEM_PEDIR_DE_NOVO
    ? { id: 'pedido_recente', texto: textoDoPedido(dias), tom: 'info' }
    : { id: 'pedido_antigo', texto: textoDoPedido(dias), tom: 'neutro' };
}

// ── Quem pode ser marcado ──────────────────────────────────────────────────────────────────────────────────

/** Sem telefone não dá para abrir o WhatsApp; e o telefone só vem na aba de quem ainda falta aceitar. */
export function podeSelecionar(c: Pick<ClienteDoAceite, 'tem_telefone' | 'telefone'>): boolean {
  return c.tem_telefone && !!c.telefone;
}

/** Os primeiros que têm telefone e não receberam pedido há pouco; é o que "Marcar os primeiros" escolhe. */
export function selecaoInicial(itens: readonly ClienteDoAceite[], agora: Date, quantidade: number = MARCAR_DE_UMA_VEZ): string[] {
  const ids: string[] = [];
  for (const c of itens) {
    if (ids.length >= quantidade) break;
    if (podeSelecionar(c) && !pedidoRecente(c, agora)) ids.push(c.paciente_id);
  }
  return ids;
}

/** Mantém só o que continua na lista (depois de trocar de filtro ou de os dados mudarem) e ainda pode ser marcado. */
export function selecaoQueSobrou(marcados: ReadonlySet<string>, itens: readonly ClienteDoAceite[]): Set<string> {
  const validos = new Set(itens.filter(podeSelecionar).map((c) => c.paciente_id));
  return new Set([...marcados].filter((id) => validos.has(id)));
}

// ── Textos da lista ────────────────────────────────────────────────────────────────────────────────────────────

const PARTICULAS = new Set(['da', 'de', 'di', 'do', 'du', 'das', 'dos', 'e']);

/** Os nomes dos clientes ficam guardados em MAIÚSCULAS; na tela e na mensagem eles aparecem como se escreve um nome. */
export function nomeDeExibicao(texto: string | null | undefined): string {
  return (texto ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    .map((parte, i) => (i > 0 && PARTICULAS.has(parte) ? parte : parte.replace(/(^|[-'])(\p{L})/gu, (_t, a: string, b: string) => a + b.toUpperCase())))
    .join(' ');
}

export function nomeDoCliente(c: Pick<ClienteDoAceite, 'nome' | 'sobrenome'>): string {
  return nomeDeExibicao([c.nome, c.sobrenome].filter(Boolean).join(' '));
}

export function primeiroNomeDoCliente(c: Pick<ClienteDoAceite, 'nome'>): string {
  return nomeDeExibicao(c.nome).split(' ')[0] ?? '';
}

function dia(iso: string | null): string | null {
  return iso ? formatarDia(iso.slice(0, 10)) : null;
}

/** Na aba de quem já aceitou: "Aceitou em 02/12/2026". */
export function textoDoAceiteFeito(c: Pick<ClienteDoAceite, 'aceito_em'>): string {
  const dia = diaNoBrasil(c.aceito_em);
  if (!dia) return 'Aceitou o termo';
  const [ano, mes, d] = dia.split('-');
  return `Aceitou em ${d}/${mes}/${ano}`;
}

/** "Fulana · última sessão 12/11 · próxima 03/01" */
export function linhaDeApoio(c: Pick<ClienteDoAceite, 'profissional_nome' | 'ultima_sessao' | 'proxima_sessao'>): string {
  const partes: string[] = [];
  if (c.profissional_nome) partes.push(c.profissional_nome);
  const ultima = dia(c.ultima_sessao);
  const proxima = dia(c.proxima_sessao);
  partes.push(ultima ? `última sessão ${ultima}` : 'sem sessão registrada');
  if (proxima) partes.push(`próxima ${proxima}`);
  return partes.join(' · ');
}

/** Telefone para mostrar na fila: (91) 98888-7777. Se não tiver o tamanho esperado, devolve do jeito que está. */
export function telefoneParaMostrar(telefone: string | null): string {
  const d = (telefone ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return telefone ?? '';
}

export function textoDoBotaoDePedir(n: number): string {
  return n === 1 ? 'Pedir o aceite (1) pelo WhatsApp' : `Pedir o aceite (${n}) pelo WhatsApp`;
}

export function textoDeMostrando(mostrados: number, total: number): string {
  return `Mostrando ${mostrados} de ${total}`;
}

// ── A fila do WhatsApp ───────────────────────────────────────────────────────────────────────────────────────

export interface FilaDoWhatsApp {
  itens: ClienteDoAceite[];
  /** Posição de quem vem agora; igual ao tamanho quando acabou. */
  posicao: number;
}

/** A fila segue a ordem da lista na tela, só com quem foi marcado e pode receber. */
export function montarFila(itens: readonly ClienteDoAceite[], marcados: ReadonlySet<string>): FilaDoWhatsApp {
  return { itens: itens.filter((c) => marcados.has(c.paciente_id) && podeSelecionar(c)), posicao: 0 };
}

export function proximoDaFila(f: FilaDoWhatsApp): ClienteDoAceite | null {
  return f.posicao < f.itens.length ? f.itens[f.posicao] : null;
}

export function avancarFila(f: FilaDoWhatsApp): FilaDoWhatsApp {
  return { itens: f.itens, posicao: Math.min(f.itens.length, f.posicao + 1) };
}

export function filaAcabou(f: FilaDoWhatsApp): boolean {
  return f.posicao >= f.itens.length;
}

export function textoDoFimDaFila(abertos: number): string {
  if (abertos <= 0) return 'Nenhum WhatsApp foi aberto.';
  return abertos === 1 ? 'Você abriu o WhatsApp para 1 cliente.' : `Você abriu o WhatsApp para ${abertos} clientes.`;
}

export function textoDaFila(f: FilaDoWhatsApp): string {
  if (filaAcabou(f)) return 'Fila terminada';
  return `${f.posicao + 1} de ${f.itens.length}`;
}
