// Regras da "Visão integrada" da aba Diretrizes: junta o que cada área da saúde registrou para o mesmo cliente e separa
// o que costuma pesar na conduta de cada profissão. Tudo aqui é puro (sem banco, sem tela): a leitura fica em
// useEquipeIntegrada e o desenho em VisaoIntegrada.
import type { PerfilProfissional } from '@/hooks/useLenteAtiva';
import { objeto, textoLimpo } from '@/lib/resumoClinico/leitura';

export const AREAS_PROFISSIONAIS = ['fisioterapia', 'nutricao', 'medicina', 'odontologia', 'psicologia', 'educacao_fisica'] as const;
export type AreaProfissional = (typeof AREAS_PROFISSIONAIS)[number];
export type AreaEquipe = AreaProfissional | 'cliente';

export const ROTULO_DA_AREA: Record<AreaEquipe, string> = {
  fisioterapia: 'Fisio',
  nutricao: 'Nutri',
  medicina: 'Médico',
  odontologia: 'Dentista',
  psicologia: 'Psico',
  educacao_fisica: 'Personal',
  cliente: 'Cliente',
};

export const NOME_DA_AREA: Record<AreaEquipe, string> = {
  fisioterapia: 'Fisioterapia',
  nutricao: 'Nutrição',
  medicina: 'Medicina',
  odontologia: 'Odontologia',
  psicologia: 'Psicologia',
  educacao_fisica: 'Educação física',
  cliente: 'O próprio cliente',
};

export const ASSUNTOS = ['dor_funcao', 'corpo', 'alimentacao', 'mente', 'saude_geral'] as const;
export type Assunto = (typeof ASSUNTOS)[number];

export const NOME_DO_ASSUNTO: Record<Assunto, string> = {
  dor_funcao: 'Dor e função',
  corpo: 'Corpo e composição',
  alimentacao: 'Alimentação, sono e energia',
  mente: 'Mente e emoção',
  saude_geral: 'Saúde geral e exames',
};

export type TipoDeItem =
  | 'avaliacao' | 'protocolo' | 'diretriz' | 'plano_alimentar' | 'plano_treino' | 'anamnese' | 'composicao' | 'sinais'
  | 'diagnostico' | 'prescricao' | 'exame' | 'escala' | 'questionario' | 'teste' | 'myid';

export const FONTES_DA_EQUIPE = [
  'avaliacoesVoz', 'notas', 'examesPresenciais', 'protocolos', 'diretrizes', 'planosAlimentares', 'planosTreino',
  'anamneseNutricional', 'composicao', 'antropometria', 'sinaisVitais', 'diagnosticos', 'prescricoes', 'examesImportados',
  'escalas', 'questionarios', 'testes', 'myid',
] as const;
export type FonteDaEquipe = (typeof FONTES_DA_EQUIPE)[number];

// Como a falha aparece no aviso ("Não consegui ler: as escalas de psicologia").
export const ROTULO_DA_FONTE: Record<FonteDaEquipe, string> = {
  avaliacoesVoz: 'as avaliações',
  notas: 'as notas de avaliação',
  examesPresenciais: 'os exames presenciais',
  protocolos: 'os protocolos',
  diretrizes: 'as diretrizes',
  planosAlimentares: 'os planos alimentares',
  planosTreino: 'os planos de treino',
  anamneseNutricional: 'a anamnese nutricional',
  composicao: 'a bioimpedância',
  antropometria: 'a antropometria',
  sinaisVitais: 'os sinais vitais',
  diagnosticos: 'os diagnósticos',
  prescricoes: 'as prescrições',
  examesImportados: 'os exames importados',
  escalas: 'as escalas de psicologia',
  questionarios: 'os questionários',
  testes: 'os testes funcionais',
  myid: 'o MyID',
};

export type LinhaDaEquipe = Record<string, unknown>;
export type FontesDaEquipe = Partial<Record<FonteDaEquipe, LinhaDaEquipe[]>>;

export interface ItemDaEquipe {
  id: string;
  fonte: FonteDaEquipe;
  tipo: TipoDeItem;
  area: AreaEquipe;
  assunto: Assunto;
  titulo: string;
  texto: string;
  // Data do registro: 'AAAA-MM-DD' (coluna date) ou instante ISO (timestamp).
  data: string | null;
  autorId: string | null;
  // Rascunho (false) só aparece para quem o escreveu. O que não tem rascunho no app entra sempre como liberado.
  liberado: boolean;
}

export interface ContextoDaEquipe {
  visualizadorId: string;
  // user_id → profissão, vindo de minha_clinica_equipe (e da lente de quem está olhando). Ausente = não sei.
  perfilDosAutores: Readonly<Record<string, PerfilProfissional | null | undefined>>;
}

// Terapia ocupacional entra na reabilitação: o app não tem diretriz própria dela.
const AREA_DO_PERFIL: Record<PerfilProfissional, AreaProfissional> = {
  fisioterapeuta: 'fisioterapia',
  terapeuta_ocupacional: 'fisioterapia',
  nutricionista: 'nutricao',
  medico: 'medicina',
  dentista: 'odontologia',
  psicologo: 'psicologia',
  educador_fisico: 'educacao_fisica',
};

export function areaDoPerfil(perfil: unknown): AreaProfissional | null {
  return typeof perfil === 'string' && Object.prototype.hasOwnProperty.call(AREA_DO_PERFIL, perfil)
    ? AREA_DO_PERFIL[perfil as PerfilProfissional]
    : null;
}

function areaEscrita(valor: unknown): AreaProfissional | null {
  const v = textoLimpo(valor);
  return (AREAS_PROFISSIONAIS as readonly string[]).includes(v) ? (v as AreaProfissional) : null;
}

function assuntoDaArea(area: AreaEquipe): Assunto {
  if (area === 'nutricao') return 'alimentacao';
  if (area === 'psicologia') return 'mente';
  if (area === 'fisioterapia' || area === 'educacao_fisica') return 'dor_funcao';
  return 'saude_geral';
}

const INSTRUMENTOS_DE_SAUDE_MENTAL = /^(phq|gad|dass|bdi|bai|pss|k10|k6|whoqol)/i;
const INSTRUMENTOS_DE_SONO = /^(isi|psqi|epworth|ess)/i;
const INSTRUMENTOS_DE_PRONTIDAO = /^(parq|par-q)/i;

function assuntoDoQuestionario(instrumento: string): Assunto {
  if (INSTRUMENTOS_DE_SAUDE_MENTAL.test(instrumento)) return 'mente';
  if (INSTRUMENTOS_DE_SONO.test(instrumento)) return 'alimentacao';
  if (INSTRUMENTOS_DE_PRONTIDAO.test(instrumento)) return 'saude_geral';
  return 'dor_funcao';
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

// Texto de tela: sem marcação, sem quebras, cortado numa palavra inteira.
export function resumir(valor: unknown, max = 220): string {
  const limpo = textoLimpo(valor).replace(/[*#`>]+/g, '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= max) return limpo;
  const corte = limpo.slice(0, max);
  const ultimoEspaco = corte.lastIndexOf(' ');
  return `${(ultimoEspaco > max * 0.6 ? corte.slice(0, ultimoEspaco) : corte).replace(/[\s,;:.-]+$/, '')}…`;
}

const maiuscula = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function juntar(partes: Array<string | null | false>, separador = ' · '): string {
  return partes.filter((p): p is string => typeof p === 'string' && p !== '').join(separador);
}

function autor(l: LinhaDaEquipe): string | null {
  return textoLimpo(l.terapeuta_id) || null;
}

// Área de quem escreveu; a lista de padrões decide quando não sei quem é (colega fora da clínica, conta antiga).
function areaDoAutor(l: LinhaDaEquipe, ctx: ContextoDaEquipe, padrao: AreaEquipe): AreaEquipe {
  const id = autor(l);
  return (id ? areaDoPerfil(ctx.perfilDosAutores[id]) : null) ?? padrao;
}

type Construtor = (l: LinhaDaEquipe, ctx: ContextoDaEquipe) => ItemDaEquipe[];

function item(fonte: FonteDaEquipe, l: LinhaDaEquipe, resto: Omit<ItemDaEquipe, 'id' | 'fonte' | 'autorId' | 'liberado'> & { liberado?: boolean }): ItemDaEquipe[] {
  const id = textoLimpo(l.id);
  if (!id) return [];
  return [{ ...resto, liberado: resto.liberado ?? true, id: `${fonte}:${id}`, fonte, autorId: autor(l) }];
}

// Cada linha vira um item. Os diagnósticos ficam de fora: viram um item só (diagnosticosEmUmItem).
const CONSTRUTORES: Record<Exclude<FonteDaEquipe, 'diagnosticos'>, Construtor> = {
  // Avaliação da fisioterapia/voz. O relato que o próprio cliente fez no portal já fica de fora na leitura.
  avaliacoesVoz: (l, ctx) => {
    const area = areaDoPerfil(l.perfil_profissional) ?? areaDoAutor(l, ctx, 'fisioterapia');
    const queixa = resumir(l.queixa_principal);
    const gravidade = resumir(l.classificacao_severidade, 40);
    return item('avaliacoesVoz', l, {
      tipo: 'avaliacao', area, assunto: assuntoDaArea(area), titulo: 'Avaliação',
      texto: juntar([queixa, gravidade && `Severidade: ${gravidade}`]) || 'Avaliação registrada',
      data: textoLimpo(l.created_at) || null,
    });
  },

  // Só as notas que são avaliação. A "avaliação presencial" repete a avaliação por voz (em texto longo), por isso não entra.
  notas: (l, ctx) => {
    const tipo = textoLimpo(l.tipo);
    if (tipo !== 'avaliacao_profissional' && tipo !== 'analise_angular') return [];
    const area = areaDoAutor(l, ctx, 'fisioterapia');
    const titulo = tipo === 'analise_angular' ? 'Análise angular (biofotogrametria)' : textoLimpo(l.titulo).split(' — ')[0] || 'Avaliação';
    return item('notas', l, {
      tipo: 'avaliacao', area, assunto: assuntoDaArea(area), titulo,
      texto: resumir(l.descricao, 240) || titulo, data: textoLimpo(l.created_at) || null,
    });
  },

  examesPresenciais: (l, ctx) => {
    const area = areaDoAutor(l, ctx, 'fisioterapia');
    const titulo = maiuscula(resumir(l.tipo, 60).replace(/_/g, ' ')) || 'Exame';
    return item('examesPresenciais', l, {
      tipo: 'exame', area, assunto: assuntoDaArea(area), titulo,
      texto: resumir(l.resumo, 240) || 'Exame registrado', data: textoLimpo(l.data_exame) || textoLimpo(l.created_at) || null,
    });
  },

  protocolos: (l) => {
    const status = textoLimpo(l.status);
    if (status !== 'ativo' && status !== 'rascunho') return [];
    const titulo = resumir(l.titulo, 120) || 'Protocolo de reabilitação';
    return item('protocolos', l, {
      tipo: 'protocolo', area: 'fisioterapia', assunto: 'dor_funcao', titulo,
      texto: resumir(l.objetivo_geral || l.descricao, 240) || titulo,
      data: textoLimpo(l.created_at) || null, liberado: status === 'ativo',
    });
  },

  diretrizes: (l, ctx) => {
    const area = areaEscrita(l.area) ?? areaDoAutor(l, ctx, 'fisioterapia');
    const titulo = resumir(l.titulo, 120) || 'Diretriz de tratamento';
    return item('diretrizes', l, {
      tipo: 'diretriz', area, assunto: assuntoDaArea(area), titulo,
      texto: resumir(l.objetivo, 240) || titulo, data: textoLimpo(l.updated_at) || textoLimpo(l.created_at) || null,
      liberado: l.enviada_portal === true,
    });
  },

  planosAlimentares: (l) => {
    const kcal = num(l.calorias_alvo);
    const titulo = resumir(l.titulo, 120) || 'Plano alimentar';
    return item('planosAlimentares', l, {
      tipo: 'plano_alimentar', area: 'nutricao', assunto: 'alimentacao', titulo,
      texto: juntar([resumir(l.objetivo, 160), kcal !== null && `${Math.round(kcal)} kcal por dia`]) || titulo,
      data: textoLimpo(l.created_at) || null, liberado: l.aprovado === true,
    });
  },

  planosTreino: (l) => {
    const freq = num(l.frequencia_semanal);
    const titulo = resumir(l.titulo, 120) || 'Plano de treino';
    return item('planosTreino', l, {
      tipo: 'plano_treino', area: 'educacao_fisica', assunto: 'dor_funcao', titulo,
      texto: juntar([
        resumir(l.objetivo, 120),
        textoLimpo(l.nivel) && `Nível ${textoLimpo(l.nivel)}`,
        freq !== null && `${Math.round(freq)}x por semana`,
        resumir(l.restricoes, 120) && `Cuidados: ${resumir(l.restricoes, 120)}`,
      ]) || titulo,
      data: textoLimpo(l.created_at) || null, liberado: l.aprovado === true,
    });
  },

  anamneseNutricional: (l) => {
    const respostas = objeto(l.respostas);
    if (!respostas || Object.keys(respostas).length === 0) return [];
    return item('anamneseNutricional', l, {
      tipo: 'anamnese', area: 'nutricao', assunto: 'alimentacao', titulo: 'Anamnese nutricional',
      texto: 'Anamnese nutricional preenchida', data: textoLimpo(l.updated_at) || null,
    });
  },

  composicao: (l, ctx) => {
    const area = areaDoAutor(l, ctx, 'nutricao');
    const peso = num(l.weight_kg);
    const gordura = num(l.body_fat_pct);
    const muscular = num(l.muscle_mass_kg);
    const visceral = num(l.visceral_fat);
    const imc = num(l.bmi);
    const texto = juntar([
      peso !== null && `Peso ${fmt(peso)} kg`,
      gordura !== null && `Gordura ${fmt(gordura)}%`,
      muscular !== null && `Massa muscular ${fmt(muscular)} kg`,
      visceral !== null && `Gordura visceral ${fmt(visceral)}`,
      imc !== null && `IMC ${fmt(imc)}`,
    ]);
    if (!texto) return [];
    return item('composicao', l, {
      tipo: 'composicao', area, assunto: 'corpo', titulo: /bio/i.test(textoLimpo(l.source)) ? 'Bioimpedância' : 'Composição corporal',
      texto, data: textoLimpo(l.date) || textoLimpo(l.created_at) || null,
    });
  },

  antropometria: (l, ctx) => {
    const area = areaDoAutor(l, ctx, 'nutricao');
    const peso = num(l.peso_kg);
    const imc = num(l.imc);
    const gordura = num(l.gordura_pct);
    const cintura = num(l.cintura_cm);
    const magra = num(l.massa_magra_kg);
    const texto = juntar([
      peso !== null && `Peso ${fmt(peso)} kg`,
      imc !== null && `IMC ${fmt(imc)}`,
      gordura !== null && `Gordura ${fmt(gordura)}%`,
      magra !== null && `Massa magra ${fmt(magra)} kg`,
      cintura !== null && `Cintura ${fmt(cintura)} cm`,
    ]);
    if (!texto) return [];
    return item('antropometria', l, {
      tipo: 'composicao', area, assunto: 'corpo', titulo: 'Antropometria',
      texto, data: textoLimpo(l.data_medicao) || textoLimpo(l.created_at) || null,
    });
  },

  sinaisVitais: (l, ctx) => {
    const sistolica = num(l.pa_sistolica);
    const diastolica = num(l.pa_diastolica);
    const fc = num(l.fc);
    const spo2 = num(l.spo2);
    const glicemia = num(l.glicemia);
    const temperatura = num(l.temperatura);
    const texto = juntar([
      sistolica !== null && diastolica !== null && `PA ${Math.round(sistolica)}/${Math.round(diastolica)}`,
      fc !== null && `FC ${Math.round(fc)} bpm`,
      spo2 !== null && `SpO2 ${Math.round(spo2)}%`,
      glicemia !== null && `Glicemia ${Math.round(glicemia)} mg/dL`,
      temperatura !== null && `Temperatura ${fmt(temperatura)} °C`,
    ]);
    if (!texto) return [];
    const area = areaDoAutor(l, ctx, 'medicina');
    return item('sinaisVitais', l, {
      tipo: 'sinais', area, assunto: 'saude_geral', titulo: 'Sinais vitais', texto,
      data: textoLimpo(l.medido_em) || textoLimpo(l.created_at) || null,
    });
  },

  prescricoes: (l, ctx) => {
    const itens = Array.isArray(l.itens) ? l.itens : [];
    const nomes = itens.map((i) => textoLimpo(objeto(i)?.nome)).filter(Boolean);
    const area = areaDoAutor(l, ctx, 'medicina');
    return item('prescricoes', l, {
      tipo: 'prescricao', area, assunto: 'saude_geral', titulo: 'Prescrição',
      texto: nomes.length > 0 ? `Medicamentos: ${nomes.slice(0, 6).join(', ')}${nomes.length > 6 ? ` e mais ${nomes.length - 6}` : ''}` : 'Prescrição emitida',
      data: textoLimpo(l.data_emissao) || textoLimpo(l.created_at) || null,
    });
  },

  examesImportados: (l, ctx) => {
    if (textoLimpo(l.status) !== 'processado') return [];
    const area = areaDoAutor(l, ctx, 'medicina');
    const tipo = maiuscula(resumir(l.tipo, 60).replace(/_/g, ' '));
    return item('examesImportados', l, {
      tipo: 'exame', area, assunto: 'saude_geral', titulo: 'Exame importado',
      texto: tipo || 'Exame importado', data: textoLimpo(l.data_exame) || textoLimpo(l.created_at) || null,
    });
  },

  escalas: (l, ctx) => {
    const area = areaDoAutor(l, ctx, 'psicologia');
    const pontos = num(l.pontuacao_total);
    const escala = resumir(l.tipo_escala, 60).toUpperCase() || 'Escala';
    return item('escalas', l, {
      tipo: 'escala', area, assunto: 'mente', titulo: escala,
      texto: juntar([
        pontos !== null && `${fmt(pontos)} pontos`,
        resumir(l.classificacao, 80),
        !textoLimpo(l.classificacao) && resumir(l.severidade, 80),
      ]) || 'Escala aplicada',
      data: textoLimpo(l.data_aplicacao) || textoLimpo(l.created_at) || null,
    });
  },

  questionarios: (l, ctx) => {
    const instrumento = textoLimpo(l.instrumento);
    if (!instrumento) return [];
    const escore = num(l.escore);
    const area = areaDoAutor(l, ctx, 'fisioterapia');
    return item('questionarios', l, {
      tipo: 'questionario', area, assunto: assuntoDoQuestionario(instrumento), titulo: instrumento.toUpperCase(),
      texto: juntar([escore !== null && `Escore ${fmt(escore)}`, resumir(l.classificacao, 80)]) || 'Questionário respondido',
      data: textoLimpo(l.created_at) || null,
    });
  },

  testes: (l, ctx) => {
    const area = areaDoAutor(l, ctx, 'fisioterapia');
    const resultado = textoLimpo(l.resultado);
    const titulo = maiuscula(resumir(l.tipo_teste, 80).replace(/_/g, ' ')) || 'Teste funcional';
    return item('testes', l, {
      tipo: 'teste', area, assunto: 'dor_funcao', titulo,
      texto: juntar([resultado && `${resultado}${textoLimpo(l.unidade) ? ` ${textoLimpo(l.unidade)}` : ''}`, resumir(l.classificacao, 80)]) || titulo,
      data: textoLimpo(l.data_teste) || textoLimpo(l.created_at) || null,
    });
  },

  myid: (l) => {
    if (textoLimpo(l.status) !== 'concluido') return [];
    return item('myid', l, {
      tipo: 'myid', area: 'cliente', assunto: 'saude_geral', titulo: 'MyID',
      texto: 'O cliente concluiu o MyID', data: textoLimpo(l.updated_at) || textoLimpo(l.created_at) || null,
    });
  },
};

export function itensDaEquipe(fontes: FontesDaEquipe, ctx: ContextoDaEquipe): ItemDaEquipe[] {
  const itens: ItemDaEquipe[] = [];
  for (const fonte of FONTES_DA_EQUIPE) {
    if (fonte === 'diagnosticos') {
      itens.push(...diagnosticosEmUmItem(fontes.diagnosticos ?? [], ctx));
      continue;
    }
    const construir = CONSTRUTORES[fonte];
    for (const linha of fontes[fonte] ?? []) {
      if (linha && typeof linha === 'object') itens.push(...construir(linha, ctx));
    }
  }
  return ordenar(itens);
}

function diagnosticosEmUmItem(linhas: LinhaDaEquipe[], ctx: ContextoDaEquipe): ItemDaEquipe[] {
  const ativos = linhas.filter((l) => l && typeof l === 'object' && l.ativo !== false && textoLimpo(l.id));
  const descritos = ativos
    .map((l) => ({ l, texto: juntar([textoLimpo(l.cid_codigo), resumir(l.cid_descricao, 90)], ' — ') }))
    .filter((d) => d.texto !== '');
  if (descritos.length === 0) return [];
  const maisRecente = [...descritos].sort((a, b) => dataEmMs(dataDoDiagnostico(b.l)) - dataEmMs(dataDoDiagnostico(a.l)))[0].l;
  const texto = descritos.slice(0, 5).map((d) => d.texto).join('; ') + (descritos.length > 5 ? ` e mais ${descritos.length - 5}` : '');
  const area = areaDoAutor(maisRecente, ctx, 'medicina');
  return [{
    id: 'diagnosticos:ativos', fonte: 'diagnosticos', tipo: 'diagnostico', area, assunto: 'saude_geral',
    titulo: descritos.length === 1 ? 'Diagnóstico' : 'Diagnósticos', texto,
    data: dataDoDiagnostico(maisRecente), autorId: autor(maisRecente), liberado: true,
  }];
}

const dataDoDiagnostico = (l: LinhaDaEquipe) => textoLimpo(l.data_diagnostico) || textoLimpo(l.created_at) || null;

export function dataEmMs(data: string | null): number {
  if (!data) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(data);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

// Mais recente primeiro; sem data por último; o id desempata para a ordem não mudar entre leituras.
export function ordenar(itens: readonly ItemDaEquipe[]): ItemDaEquipe[] {
  return [...itens].sort((a, b) => {
    const da = dataEmMs(a.data);
    const db = dataEmMs(b.data);
    if (da !== db) return db > da ? 1 : -1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// Rascunho é de quem escreveu. Isto é filtro da tela: o banco ainda deixa os colegas lerem rascunhos pela API.
export function visiveisPara(itens: readonly ItemDaEquipe[], visualizadorId: string): ItemDaEquipe[] {
  return itens.filter((i) => i.liberado || (i.autorId !== null && i.autorId === visualizadorId));
}

export interface CoberturaDaArea {
  area: AreaProfissional;
  quantos: number;
  ultimaData: string | null;
}

export function cobertura(itens: readonly ItemDaEquipe[]): { areas: CoberturaDaArea[]; comRegistro: number } {
  const areas = AREAS_PROFISSIONAIS.map((area) => {
    const daArea = ordenar(itens.filter((i) => i.area === area));
    return { area, quantos: daArea.length, ultimaData: daArea[0]?.data ?? null };
  });
  return { areas, comRegistro: areas.filter((a) => a.quantos > 0).length };
}

// O que cada profissão costuma querer saber do que as OUTRAS áreas registraram. É uma regra fixa e simples; o que o
// autor marca como "importante para outras áreas" (destaques) passa na frente dela.
const INTERESSE_POR_PERFIL: Record<PerfilProfissional, readonly TipoDeItem[]> = {
  fisioterapeuta: ['diagnostico', 'prescricao', 'exame', 'sinais', 'composicao', 'plano_treino', 'teste', 'escala', 'diretriz', 'questionario'],
  terapeuta_ocupacional: ['diagnostico', 'prescricao', 'exame', 'sinais', 'composicao', 'plano_treino', 'teste', 'escala', 'diretriz', 'questionario'],
  nutricionista: ['composicao', 'sinais', 'diagnostico', 'prescricao', 'exame', 'plano_treino', 'avaliacao', 'teste', 'escala', 'questionario'],
  educador_fisico: ['avaliacao', 'protocolo', 'diagnostico', 'prescricao', 'sinais', 'composicao', 'exame', 'teste', 'diretriz'],
  medico: ['avaliacao', 'protocolo', 'composicao', 'plano_alimentar', 'plano_treino', 'escala', 'teste', 'diretriz', 'questionario'],
  psicologo: ['diagnostico', 'prescricao', 'avaliacao', 'composicao', 'plano_alimentar', 'plano_treino', 'questionario'],
  dentista: ['diagnostico', 'prescricao', 'sinais', 'exame', 'avaliacao', 'escala', 'diretriz'],
};

export const LIMITE_PARA_VOCE = 6;

// Marcação "importante para outras áreas", feita por quem escreveu o registro (tabela destaques_equipe).
export interface Destaque {
  chave: string; // = ItemDaEquipe.id
  areas: AreaProfissional[];
  marcadoPor: string;
}

// O MyID é do próprio cliente: não se destaca.
export function podeDestacar(item: ItemDaEquipe, visualizadorId: string): boolean {
  return item.autorId !== null && item.autorId === visualizadorId && item.liberado && item.fonte !== 'myid' && item.area !== 'cliente';
}

// Mesma chave que o banco guarda: fonte + id do registro (os diagnósticos ativos são um item só, 'ativos').
export function registroDoItem(item: ItemDaEquipe): { fonte: FonteDaEquipe; registroId: string } {
  const corte = item.id.indexOf(':');
  return { fonte: item.fonte, registroId: item.id.slice(corte + 1) };
}

// Sugestão (regra fixa, não IA): as áreas cuja profissão costuma querer esse tipo de registro, fora a de quem escreveu.
// Quem escreveu decide: a sugestão só vem marcada.
export function areasSugeridas(item: ItemDaEquipe): AreaProfissional[] {
  const querem = new Set<AreaProfissional>();
  for (const perfil of Object.keys(INTERESSE_POR_PERFIL) as PerfilProfissional[]) {
    if (INTERESSE_POR_PERFIL[perfil].includes(item.tipo)) querem.add(AREA_DO_PERFIL[perfil]);
  }
  return AREAS_PROFISSIONAIS.filter((a) => a !== item.area && querem.has(a));
}

// Linhas cruas de destaques_equipe -> mapa por item. Linha de área desconhecida perde só essa área; sem área válida, some.
export function destaquesDeLinhas(linhas: readonly LinhaDaEquipe[]): Map<string, Destaque> {
  const mapa = new Map<string, Destaque>();
  for (const l of linhas) {
    if (!l || typeof l !== 'object') continue;
    const fonte = textoLimpo(l.fonte);
    const registro = textoLimpo(l.registro_id);
    const marcadoPor = textoLimpo(l.marcado_por);
    if (!fonte || !registro) continue;
    const areas = Array.isArray(l.areas) ? AREAS_PROFISSIONAIS.filter((a) => (l.areas as unknown[]).includes(a)) : [];
    if (areas.length === 0) continue;
    const chave = `${fonte}:${registro}`;
    mapa.set(chave, { chave, areas, marcadoPor });
  }
  return mapa;
}

/**
 * O que as outras áreas registraram e pesa na conduta de quem está olhando. Primeiro o que o autor destacou para a minha
 * área; depois, pela regra fixa da profissão, um item por fonte e área (o mais recente). Sem profissão conhecida, vale
 * tudo que não foi escrito por quem olha (e não há destaque por área).
 */
export function paraVoce(
  visiveis: readonly ItemDaEquipe[],
  perfil: PerfilProfissional | null | undefined,
  visualizadorId: string,
  destaques: ReadonlyMap<string, Destaque> = new Map(),
): ItemDaEquipe[] {
  const minhaArea = areaDoPerfil(perfil);
  const interesse = perfil ? INTERESSE_POR_PERFIL[perfil] : null;
  const dosOutros = (i: ItemDaEquipe) => i.area !== 'cliente' && (minhaArea ? i.area !== minhaArea : i.autorId !== visualizadorId);
  const ordenados = ordenar(visiveis);

  const escolhidos = minhaArea ? ordenados.filter((i) => dosOutros(i) && destaques.get(i.id)?.areas.includes(minhaArea)) : [];
  const jaEscolhidos = new Set(escolhidos.map((i) => i.id));
  const jaVistos = new Set<string>();
  for (const i of ordenados) {
    if (escolhidos.length >= LIMITE_PARA_VOCE) break;
    if (!dosOutros(i) || jaEscolhidos.has(i.id)) continue;
    if (interesse && !interesse.includes(i.tipo)) continue;
    const chave = `${i.fonte}:${i.area}`;
    if (jaVistos.has(chave)) continue;
    jaVistos.add(chave);
    escolhidos.push(i);
  }
  return escolhidos.slice(0, LIMITE_PARA_VOCE);
}

// Como a tela "por profissional" agrupa os registros de uma área.
export const GRUPOS_DE_REGISTRO = ['avaliacoes', 'planos', 'exames', 'saude'] as const;
export type GrupoDeRegistro = (typeof GRUPOS_DE_REGISTRO)[number];

export const NOME_DO_GRUPO: Record<GrupoDeRegistro, string> = {
  avaliacoes: 'Avaliações',
  planos: 'Planos e diretrizes',
  exames: 'Exames, testes e escalas',
  saude: 'Medidas e saúde geral',
};

const GRUPO_DO_TIPO: Record<TipoDeItem, GrupoDeRegistro> = {
  avaliacao: 'avaliacoes', anamnese: 'avaliacoes', myid: 'avaliacoes',
  protocolo: 'planos', diretriz: 'planos', plano_alimentar: 'planos', plano_treino: 'planos',
  exame: 'exames', teste: 'exames', escala: 'exames', questionario: 'exames',
  composicao: 'saude', sinais: 'saude', diagnostico: 'saude', prescricao: 'saude',
};

export interface RegistrosDaArea {
  area: AreaProfissional;
  total: number;
  ultimaData: string | null;
  // Só os grupos que têm registro, na ordem fixa da tela; dentro de cada um, o mais recente primeiro.
  grupos: Array<{ grupo: GrupoDeRegistro; itens: ItemDaEquipe[] }>;
}

export function registrosDaArea(visiveis: readonly ItemDaEquipe[], area: AreaProfissional): RegistrosDaArea {
  const daArea = ordenar(visiveis.filter((i) => i.area === area));
  return {
    area,
    total: daArea.length,
    ultimaData: daArea[0]?.data ?? null,
    grupos: GRUPOS_DE_REGISTRO
      .map((grupo) => ({ grupo, itens: daArea.filter((i) => GRUPO_DO_TIPO[i.tipo] === grupo) }))
      .filter((g) => g.itens.length > 0),
  };
}

// A área que abre primeiro: a de quem olha; se ela não tem registro, a primeira que tem; senão, a de quem olha mesmo assim.
export function areaInicial(perfil: PerfilProfissional | null | undefined, cobertura: readonly CoberturaDaArea[]): AreaProfissional {
  const minha = areaDoPerfil(perfil);
  if (minha && (cobertura.find((c) => c.area === minha)?.quantos ?? 0) > 0) return minha;
  return cobertura.find((c) => c.quantos > 0)?.area ?? minha ?? AREAS_PROFISSIONAIS[0];
}

export function porAssunto(visiveis: readonly ItemDaEquipe[]): Array<{ assunto: Assunto; itens: ItemDaEquipe[] }> {
  const ordenados = ordenar(visiveis);
  return ASSUNTOS.map((assunto) => ({ assunto, itens: ordenados.filter((i) => i.assunto === assunto) }));
}

// 'AAAA-MM-DD' é só dia (não muda com o fuso); timestamp mostra o dia na hora local de quem olha.
export function dataCurta(data: string | null): string {
  if (!data) return '';
  const soDia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (soDia) return `${soDia[3]}/${soDia[2]}/${soDia[1]}`;
  const d = new Date(data);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}
