export interface AutorDoRegistro {
  nome?: string;
  profissao?: string;
  registro?: string;
}

type Registro = Record<string, unknown> & { data?: string; autor?: AutorDoRegistro };

export interface MeuHistorico {
  gerado_em: string;
  cliente: Record<string, unknown>;
  notas: Registro[];
  diagnosticos: Registro[];
  atestados: Registro[];
  prescricoes: Registro[];
  documentos: Registro[];
  historia_de_vida: Registro[];
  testes_funcionais: Registro[];
  sinais_vitais: Registro[];
  antropometria: Registro[];
  exames: Registro[];
  evolucao_myid: Registro[];
  termos_aceitos: Registro[];
}

export interface LinhaDoHistorico { rotulo: string; valor: string }
export interface ItemDoHistorico { data: string; titulo: string; linhas: LinhaDoHistorico[]; autor: string }
export interface SecaoDoHistorico { chave: string; titulo: string; itens: ItemDoHistorico[] }

const PROFISSOES: Record<string, string> = {
  fisioterapeuta: 'Fisioterapeuta',
  medico: 'Médico(a)',
  psicologo: 'Psicólogo(a)',
  nutricionista: 'Nutricionista',
  educador_fisico: 'Educador(a) físico(a)',
  terapeuta_ocupacional: 'Terapeuta ocupacional',
};

export function rotuloDaProfissao(valor?: string): string {
  if (!valor) return '';
  return PROFISSOES[valor] ?? humanizar(valor);
}

export function humanizar(chave: string): string {
  const texto = chave.replace(/_/g, ' ').trim();
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : '';
}

export function formatarData(valor: unknown): string {
  if (typeof valor !== 'string' || !valor) return '';
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (soData) return `${soData[3]}/${soData[2]}/${soData[1]}`;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return valor;
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function formatarValor(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (typeof valor === 'number') return valor.toLocaleString('pt-BR');
  if (typeof valor === 'string') return valor.trim();
  if (Array.isArray(valor)) return valor.map(formatarValor).filter(Boolean).join('; ');
  if (typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => {
        const texto = formatarValor(v);
        return texto ? `${humanizar(k)}: ${texto}` : '';
      })
      .filter(Boolean)
      .join('; ');
  }
  return String(valor);
}

export function textoDoAutor(autor?: AutorDoRegistro): string {
  if (!autor || (!autor.nome && !autor.profissao)) return '';
  const partes = [autor.nome, rotuloDaProfissao(autor.profissao)].filter(Boolean).join(', ');
  return autor.registro ? `${partes} (registro ${autor.registro})` : partes;
}

type Campos = ReadonlyArray<readonly [string, string]>;

interface DefinicaoDaSecao {
  chave: keyof MeuHistorico;
  titulo: string;
  tituloDoItem: (r: Registro) => string;
  campos: Campos;
  preparar?: (r: Registro) => Registro;
}

const texto = (v: unknown) => formatarValor(v);

const DEFINICOES: DefinicaoDaSecao[] = [
  { chave: 'notas', titulo: 'Notas do prontuário', tituloDoItem: (r) => texto(r.titulo) || 'Nota', campos: [['texto', 'Registro'], ['tipo', 'Tipo']] },
  {
    chave: 'diagnosticos', titulo: 'Diagnósticos',
    tituloDoItem: (r) => [texto(r.cid_codigo), texto(r.cid_descricao)].filter(Boolean).join(' — ') || 'Diagnóstico',
    campos: [['tipo', 'Tipo'], ['ativo', 'Em vigor'], ['observacao', 'Observação']],
  },
  {
    chave: 'atestados', titulo: 'Atestados',
    tituloDoItem: (r) => (texto(r.tipo) ? `Atestado — ${humanizar(texto(r.tipo))}` : 'Atestado'),
    campos: [['dias_afastamento', 'Dias de afastamento'], ['cid_codigo', 'CID'], ['cid_descricao', 'Descrição do CID'], ['motivo', 'Motivo']],
  },
  {
    chave: 'prescricoes', titulo: 'Prescrições',
    tituloDoItem: (r) => (texto(r.tipo) ? `Prescrição — ${humanizar(texto(r.tipo))}` : 'Prescrição'),
    campos: [['itens', 'Itens'], ['orientacoes', 'Orientações']],
  },
  { chave: 'documentos', titulo: 'Documentos emitidos', tituloDoItem: (r) => texto(r.titulo) || humanizar(texto(r.tipo)) || 'Documento', campos: [['texto', 'Conteúdo']] },
  {
    chave: 'historia_de_vida', titulo: 'História de vida e eventos de saúde', tituloDoItem: (r) => texto(r.titulo) || 'Evento',
    campos: [['texto', 'Descrição'], ['tipo', 'Tipo'], ['sistema_corporal', 'Sistema do corpo'], ['severidade', 'Gravidade'], ['resolvido', 'Resolvido']],
  },
  {
    chave: 'testes_funcionais', titulo: 'Testes funcionais', tituloDoItem: (r) => texto(r.teste) || 'Teste',
    campos: [['resultado_com_unidade', 'Resultado'], ['classificacao', 'Classificação'], ['observacao', 'Observação']],
    preparar: (r) => ({ ...r, resultado_com_unidade: [texto(r.resultado), texto(r.unidade)].filter(Boolean).join(' ') }),
  },
  {
    chave: 'sinais_vitais', titulo: 'Sinais vitais', tituloDoItem: () => 'Medição',
    campos: [['peso_kg', 'Peso (kg)'], ['altura_cm', 'Altura (cm)'], ['pressao', 'Pressão arterial (mmHg)'], ['fc', 'Frequência cardíaca (bpm)'],
      ['spo2', 'Saturação (%)'], ['temperatura', 'Temperatura (°C)'], ['glicemia', 'Glicemia'], ['observacoes', 'Observações']],
    preparar: (r) => ({
      ...r,
      pressao: r.pa_sistolica != null && r.pa_diastolica != null ? `${r.pa_sistolica}/${r.pa_diastolica}` : undefined,
    }),
  },
  {
    chave: 'antropometria', titulo: 'Medidas do corpo', tituloDoItem: () => 'Medição',
    campos: [['peso_kg', 'Peso (kg)'], ['altura_cm', 'Altura (cm)'], ['imc', 'IMC'], ['gordura_pct', 'Gordura (%)'], ['massa_magra_kg', 'Massa magra (kg)'],
      ['cintura_cm', 'Cintura (cm)'], ['quadril_cm', 'Quadril (cm)'], ['observacao', 'Observação']],
  },
  { chave: 'exames', titulo: 'Exames', tituloDoItem: (r) => humanizar(texto(r.tipo)) || 'Exame', campos: [['dados', 'Resultados']] },
  {
    chave: 'evolucao_myid', titulo: 'Evolução do MyID',
    tituloDoItem: (r) => (r.numero != null ? `Avaliação MyID nº ${texto(r.numero)}` : 'Avaliação MyID'),
    campos: [['pontuacao', 'Pontuação'], ['classificacao', 'Classificação'], ['observacoes', 'Observações']],
  },
  {
    chave: 'termos_aceitos', titulo: 'Termos aceitos',
    tituloDoItem: (r) => [humanizar(texto(r.tipo)), r.versao ? `versão ${texto(r.versao)}` : ''].filter(Boolean).join(' — ') || 'Termo',
    campos: [['aceito', 'Aceito']],
  },
];

const CAMPOS_DO_CLIENTE: Campos = [
  ['nome', 'Nome'], ['sobrenome', 'Sobrenome'], ['cpf', 'CPF'], ['data_nascimento', 'Nascimento'], ['sexo', 'Sexo'], ['genero', 'Gênero'],
  ['email', 'E-mail'], ['telefone', 'Telefone'], ['endereco', 'Endereço'], ['endereco_numero', 'Número'], ['endereco_complemento', 'Complemento'],
  ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF'], ['cep', 'CEP'],
  ['contato_emergencia_nome', 'Contato de emergência'], ['contato_emergencia_parentesco', 'Parentesco'], ['contato_emergencia_telefone', 'Telefone de emergência'],
  ['plano_saude', 'Plano de saúde'], ['queixa_principal', 'Queixa principal'], ['alergias', 'Alergias'], ['medicamentos_uso', 'Medicamentos em uso'],
  ['condicoes_preexistentes', 'Condições preexistentes'], ['historico_clinico', 'Histórico clínico informado'],
];

const CAMPOS_COM_CODIGO = new Set(['tipo', 'severidade', 'sistema_corporal']);

function valorDoCampo(chave: string, valor: unknown): string {
  if (chave === 'data_nascimento') return formatarData(valor);
  const texto = formatarValor(valor);
  return CAMPOS_COM_CODIGO.has(chave) && /^[a-z0-9_]+$/.test(texto) ? humanizar(texto) : texto;
}

export function linhasDoCliente(cliente: Record<string, unknown>): LinhaDoHistorico[] {
  const linhas: LinhaDoHistorico[] = [];
  for (const [chave, rotulo] of CAMPOS_DO_CLIENTE) {
    const valor = valorDoCampo(chave, cliente?.[chave]);
    if (valor) linhas.push({ rotulo, valor });
  }
  return linhas;
}

export function montarSecoes(h: MeuHistorico): SecaoDoHistorico[] {
  const secoes: SecaoDoHistorico[] = [];
  for (const def of DEFINICOES) {
    const registros = (h[def.chave] as Registro[] | undefined) ?? [];
    const itens: ItemDoHistorico[] = registros.map((original) => {
      const r = def.preparar ? def.preparar(original) : original;
      const linhas: LinhaDoHistorico[] = [];
      for (const [chave, rotulo] of def.campos) {
        const valor = valorDoCampo(chave, r[chave]);
        if (valor) linhas.push({ rotulo, valor });
      }
      return { data: formatarData(r.data), titulo: def.tituloDoItem(r), linhas, autor: textoDoAutor(r.autor) };
    });
    if (itens.length > 0) secoes.push({ chave: def.chave, titulo: def.titulo, itens });
  }
  return secoes;
}

export function titulosDasSecoesVazias(h: MeuHistorico): string[] {
  return DEFINICOES.filter((def) => ((h[def.chave] as Registro[] | undefined) ?? []).length === 0).map((def) => def.titulo);
}

export function nomeDoArquivoDoHistorico(h: MeuHistorico, extensao: 'pdf' | 'json'): string {
  const dia = new Date(h.gerado_em);
  const carimbo = Number.isNaN(dia.getTime()) ? new Date().toISOString().slice(0, 10) : dia.toISOString().slice(0, 10);
  return `meu-historico-clinico-${carimbo}.${extensao}`;
}

export async function buscarMeuHistorico(): Promise<MeuHistorico> {
  const { supabase } = await import('@/integrations/supabase/client');
  // A função meu_historico_clinico ainda não está nos tipos gerados do Supabase.
  const { data, error } = await (supabase as unknown as { rpc: (nome: string) => Promise<{ data: unknown; error: { message: string } | null }> })
    .rpc('meu_historico_clinico');
  if (error) throw new Error(error.message);
  return data as MeuHistorico;
}
