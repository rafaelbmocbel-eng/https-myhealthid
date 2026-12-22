// Rascunho de questionário: o que a pessoa já respondeu fica neste aparelho (localStorage), ligado à conta dela,
// para ela fechar no meio e continuar depois. Nada vai para o banco de dados e o profissional não vê rascunho.
import {
  INSTRUMENTOS, perguntasVisiveis, valoresDasRespostas, type Instrumento, type InstrumentoId,
} from '@/lib/instrumentosClinicos';

/** As perguntas falam das últimas 2 semanas ou do último mês: respostas mais velhas que isto já não mostram o momento da pessoa. */
export const DIAS_DE_VALIDADE_DO_RASCUNHO = 3;
const DIA_MS = 24 * 60 * 60 * 1000;
const VERSAO = 1;
const PREFIXO = 'myid:rascunho-questionario:';

export interface AtividadeDoRascunho { nome: string; nota: number }

export interface ConteudoDoRascunho {
  /** Índice da opção escolhida em cada pergunta. */
  respostas: Record<string, number>;
  /** Só o PSFS: as atividades que a pessoa escreveu. */
  atividades: AtividadeDoRascunho[] | null;
}

export interface Rascunho extends ConteudoDoRascunho { salvoEm: string }

const chave = (pacienteId: string, instrumento: InstrumentoId) => `${PREFIXO}${pacienteId}:${instrumento}`;

export function atividadesVazias(): AtividadeDoRascunho[] {
  return [{ nome: '', nota: 5 }, { nome: '', nota: 5 }, { nome: '', nota: 5 }];
}

export function temConteudo(inst: Instrumento, c: ConteudoDoRascunho): boolean {
  if (inst.atividadesLivres) return !!c.atividades?.some((a) => a.nome.trim().length > 0);
  return Object.keys(c.respostas).length > 0;
}

/** Devolve false quando o aparelho não deixa guardar (janela privada, dados bloqueados): aí vale o aviso "vão se perder". */
export function guardarRascunho(pacienteId: string, instrumento: InstrumentoId, conteudo: ConteudoDoRascunho, agora: Date): boolean {
  if (!temConteudo(INSTRUMENTOS[instrumento], conteudo)) {
    apagarRascunho(pacienteId, instrumento);
    return isArmazenamentoDisponivel();
  }
  try {
    const registro = { v: VERSAO, respostas: conteudo.respostas, atividades: conteudo.atividades, salvoEm: agora.toISOString() };
    window.localStorage.setItem(chave(pacienteId, instrumento), JSON.stringify(registro));
    return true;
  } catch {
    // Sem armazenamento: o chamador mantém o aviso de que sair perde as respostas.
    return false;
  }
}

function isArmazenamentoDisponivel(): boolean {
  try {
    const teste = `${PREFIXO}teste`;
    window.localStorage.setItem(teste, '1');
    window.localStorage.removeItem(teste);
    return true;
  } catch {
    // Sem armazenamento: não há como guardar rascunho neste aparelho.
    return false;
  }
}

export function apagarRascunho(pacienteId: string, instrumento: InstrumentoId): void {
  try {
    window.localStorage.removeItem(chave(pacienteId, instrumento));
  } catch {
    // Sem armazenamento: não há rascunho para apagar.
  }
}

/** Ao sair da conta: nenhum rascunho fica no aparelho. */
export function apagarTodosOsRascunhos(): void {
  try {
    const nomes: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const nome = window.localStorage.key(i);
      if (nome && nome.startsWith(PREFIXO)) nomes.push(nome);
    }
    nomes.forEach((nome) => window.localStorage.removeItem(nome));
  } catch {
    // Sem armazenamento: não há rascunho para apagar.
  }
}

/** Lê o rascunho; vencido ou ilegível some e vira "sem rascunho". Só devolve o que ainda cabe no questionário de hoje. */
export function lerRascunho(pacienteId: string, instrumento: InstrumentoId, agora: Date): Rascunho | null {
  let bruto: string | null = null;
  try {
    bruto = window.localStorage.getItem(chave(pacienteId, instrumento));
  } catch {
    // Sem armazenamento: não há rascunho.
    return null;
  }
  if (!bruto) return null;
  const descartar = (): null => { apagarRascunho(pacienteId, instrumento); return null; };
  let lido: Record<string, unknown>;
  try {
    lido = JSON.parse(bruto) as Record<string, unknown>;
  } catch {
    // Valor ilegível: o rascunho não serve.
    return descartar();
  }
  if (!lido || lido.v !== VERSAO || typeof lido.salvoEm !== 'string') return descartar();
  const salvo = Date.parse(lido.salvoEm);
  if (!Number.isFinite(salvo) || salvo + DIAS_DE_VALIDADE_DO_RASCUNHO * DIA_MS <= agora.getTime()) return descartar();

  const inst = INSTRUMENTOS[instrumento];
  const conteudo = limparConteudo(inst, lido);
  if (!temConteudo(inst, conteudo)) return descartar();
  return { ...conteudo, salvoEm: lido.salvoEm };
}

/** Fica só o que ainda existe no questionário: pergunta conhecida e opção dentro da lista. */
function limparConteudo(inst: Instrumento, lido: Record<string, unknown>): ConteudoDoRascunho {
  const respostas: Record<string, number> = {};
  const brutas = lido.respostas;
  if (brutas && typeof brutas === 'object') {
    for (const p of inst.perguntas) {
      const v = (brutas as Record<string, unknown>)[p.id];
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < p.opcoes.length) respostas[p.id] = v;
    }
  }
  let atividades: AtividadeDoRascunho[] | null = null;
  if (inst.atividadesLivres && Array.isArray(lido.atividades)) {
    const base = atividadesVazias();
    atividades = base.map((vazia, i) => {
      const a = (lido.atividades as unknown[])[i] as Record<string, unknown> | undefined;
      const nome = typeof a?.nome === 'string' ? a.nome.slice(0, 200) : vazia.nome;
      const nota = typeof a?.nota === 'number' && Number.isFinite(a.nota) ? Math.min(10, Math.max(0, Math.round(a.nota))) : vazia.nota;
      return { nome, nota };
    });
  }
  return { respostas, atividades };
}

export interface PosicaoNoQuestionario { passo: number; conferindo: boolean }

/** Onde reabrir: na primeira pergunta visível sem resposta; se todas têm resposta, na conferência final. */
export function posicaoDasRespostas(inst: Instrumento, respostas: Record<string, number>): PosicaoNoQuestionario {
  const visiveis = perguntasVisiveis(inst, valoresDasRespostas(inst, respostas));
  const primeira = visiveis.findIndex((p) => respostas[p.id] === undefined);
  if (primeira === -1) return { passo: Math.max(0, visiveis.length - 1), conferindo: visiveis.length > 0 };
  return { passo: primeira, conferindo: false };
}

/** "você parou na pergunta 4 de 7" e afins, para os cartões do Início e do mapa. */
export function fraseDoRascunho(instrumento: InstrumentoId, rascunho: Rascunho): string {
  const inst = INSTRUMENTOS[instrumento];
  if (inst.atividadesLivres) return 'suas atividades estão guardadas';
  const visiveis = perguntasVisiveis(inst, valoresDasRespostas(inst, rascunho.respostas));
  const base = inst.perguntas.filter((p) => !p.condicao).length;
  const primeira = visiveis.findIndex((p) => rascunho.respostas[p.id] === undefined);
  if (primeira === -1) return 'falta só enviar';
  if (visiveis[primeira].condicao) return 'falta uma pergunta';
  return `você parou na pergunta ${Math.min(primeira + 1, base)} de ${base}`;
}

export type FrasesDosRascunhos = Partial<Record<InstrumentoId, string>>;

/** Um rascunho por questionário, já em frase ("você parou na pergunta 4 de 7"), para os cartões. */
export function frasesDosRascunhos(pacienteId: string, agora: Date): FrasesDosRascunhos {
  const frases: FrasesDosRascunhos = {};
  (Object.keys(INSTRUMENTOS) as InstrumentoId[]).forEach((id) => {
    const r = lerRascunho(pacienteId, id, agora);
    if (r) frases[id] = fraseDoRascunho(id, r);
  });
  return frases;
}

export function capitalizar(frase: string): string {
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}
