// Escolha de foto na Análise angular: o que o app aceita, como decide e o que diz quando recusa.
// Uma regra só para as quatro posições, a troca de foto, a análise livre, o comparador e o avatar da arte.
// O `type` que o navegador entrega vem da extensão do arquivo e pode chegar vazio ou genérico, então ele sozinho não decide:
// vale o tipo de imagem, ou a extensão, ou (sem as duas coisas) o começo do próprio arquivo. Na dúvida o app tenta abrir.

/** Valor do `accept` dos campos de foto. Sem `capture`: a galeria precisa continuar aparecendo. Sem `.heic`: ele faz o Safari converter JPEG e PNG. */
export const ACEITAR_IMAGEM = 'image/*';

/** Maior arquivo de foto que o app copia para a memória antes de abrir. Escolha de projeto (não medida): uma foto de celular de 48 MP em JPEG fica bem abaixo disso. */
export const LIMITE_BYTES_DA_FOTO = 50 * 1024 * 1024;

/** Tempo máximo para abrir uma foto, o mesmo que o vídeo espera pelos metadados (rastrear.ts). */
export const TEMPO_MAX_ABRIR_FOTO_MS = 20_000;

/** As mensagens de foto são longas: ficam na tela mais que os 4 s padrão. */
export const OPCOES_DO_AVISO = { duration: 8000 } as const;

const MIME_POR_EXTENSAO: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif',
  gif: 'image/gif', bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif',
};

/** Tipos que o navegador dá quando não sabe o que o arquivo é. Com eles a extensão decide. */
const TIPOS_GENERICOS = new Set(['', 'application/octet-stream']);
const TIPOS_HEIC = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']);

const EXTENSOES_DE_VIDEO = ['mp4', 'm4v', 'mov', 'webm', '3gp'];

export type MotivoDaRecusa = 'vazio' | 'nao_e_imagem' | 'grande_demais' | 'nao_consegui_ler' | 'heic' | 'ilegivel' | 'demorou' | 'danificada';

/** `heic`: o Chrome não abre esse formato (o Safari, talvez); `incerto`: sem tipo nem extensão de imagem, só o conteúdo diz. */
export type Formato = 'imagem' | 'heic' | 'incerto';

export interface DadosDoArquivo { name: string; type: string; size: number }

export type Classificacao =
  | { ok: true; formato: Formato; mime: string }
  | { ok: false; motivo: 'nao_e_imagem' | 'grande_demais'; video: boolean };

const tipoLimpo = (tipo: string) => (tipo ?? '').split(';')[0].trim().toLowerCase();

/** Extensão do nome em minúsculas, sem o ponto ('IMG_1.HEIC' vira 'heic'); vazia se não houver. */
export function extensaoDoNome(nome: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(nome ?? '');
  return m ? m[1].toLowerCase() : '';
}

/**
 * Decide, só por tipo, extensão e tamanho máximo, se vale tentar abrir o arquivo como foto.
 * Tipo de imagem vale. Tipo vazio ou `application/octet-stream` vale pela extensão. Qualquer outro tipo (PDF, vídeo, texto) é recusado,
 * mesmo com nome de foto, e vídeo sem tipo é pego pela extensão. Sem tipo e sem extensão de imagem o formato fica `incerto`: o conteúdo decide depois.
 * O tamanho zero não é julgado aqui: só a leitura diz se o arquivo está vazio (um seletor pode informar `size` 0 para um arquivo legível).
 */
export function classificarArquivo(a: DadosDoArquivo): Classificacao {
  const tipo = tipoLimpo(a.type);
  if (pareceVideo(a)) return { ok: false, motivo: 'nao_e_imagem', video: true };
  const generico = TIPOS_GENERICOS.has(tipo);
  if (!generico && !tipo.startsWith('image/')) return { ok: false, motivo: 'nao_e_imagem', video: false };
  if (a.size > LIMITE_BYTES_DA_FOTO) return { ok: false, motivo: 'grande_demais', video: false };
  if (!generico) return { ok: true, formato: TIPOS_HEIC.has(tipo) ? 'heic' : 'imagem', mime: tipo };
  const ext = extensaoDoNome(a.name);
  const mime = MIME_POR_EXTENSAO[ext];
  if (!mime) return { ok: true, formato: 'incerto', mime: '' };
  return { ok: true, formato: ext === 'heic' || ext === 'heif' ? 'heic' : 'imagem', mime };
}

/** Vídeo pelo tipo ou, quando o tipo vem vazio ou genérico, pela extensão. Mesma regra da foto, para as telas de vídeo. */
export function pareceVideo(a: Pick<DadosDoArquivo, 'name' | 'type'>): boolean {
  const tipo = tipoLimpo(a.type);
  if (tipo.startsWith('video/')) return true;
  return TIPOS_GENERICOS.has(tipo) && EXTENSOES_DE_VIDEO.includes(extensaoDoNome(a.name));
}

export type FormatoPelaAssinatura = 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'avif' | 'heic';
const MIME_DA_ASSINATURA: Record<FormatoPelaAssinatura, string> = {
  jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic',
};
const MARCAS_AVIF = ['avif', 'avis'];
const MARCAS_HEIC = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];

const texto = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...Array.from(b.subarray(de, ate)));
const comecaCom = (b: Uint8Array, ...bytes: number[]) => bytes.every((v, i) => b[i] === v);

/** Formato pelos primeiros bytes do arquivo; null se não for um que o app reconheça (vídeo MP4 também tem `ftyp` e dá null). */
export function assinaturaDaImagem(b: Uint8Array): FormatoPelaAssinatura | null {
  if (comecaCom(b, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (comecaCom(b, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (texto(b, 0, 4) === 'GIF8') return 'gif';
  if (b.length >= 12 && texto(b, 0, 4) === 'RIFF' && texto(b, 8, 12) === 'WEBP') return 'webp';
  // No cabeçalho do BMP os dois campos reservados (bytes 6 a 9) valem zero: só "BM" pegaria texto qualquer.
  if (b.length >= 10 && comecaCom(b, 0x42, 0x4d) && [6, 7, 8, 9].every((i) => b[i] === 0)) return 'bmp';
  if (b.length >= 12 && texto(b, 4, 8) === 'ftyp') {
    const marca = texto(b, 8, 12);
    if (MARCAS_AVIF.includes(marca)) return 'avif';
    if (MARCAS_HEIC.includes(marca)) return 'heic';
  }
  return null;
}

export class TempoEsgotadoAoAbrir extends Error {
  constructor() {
    super('A foto demorou demais para abrir.');
    this.name = 'TempoEsgotadoAoAbrir';
  }
}

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / (1024 * 1024))).toLocaleString('pt-BR');

/** `comCamera`: a tela tem o botão "Tirar a foto" (as frases só o sugerem onde ele existe). */
export interface ContextoDaRecusa { tamanho?: number; video?: boolean; comCamera?: boolean }

export function mensagemDaRecusa(motivo: MotivoDaRecusa, ctx: ContextoDaRecusa = {}): string {
  const ouTirar = ctx.comCamera ? ' ou use “Tirar a foto”' : '';
  switch (motivo) {
    case 'vazio':
      return 'Esse arquivo está vazio. Escolha outra foto.';
    case 'nao_e_imagem':
      return ctx.video
        ? 'Esse arquivo é um vídeo, não uma foto. Para analisar vídeo, use a aba “Análise em vídeo”.'
        : 'Esse arquivo não é uma imagem. Escolha uma foto (JPEG, PNG ou outro formato de imagem).';
    case 'grande_demais':
      return `Essa imagem é grande demais para abrir${ctx.tamanho ? ` (${megabytes(ctx.tamanho)} MB)` : ''}. Escolha uma foto menor${ouTirar}.`;
    case 'nao_consegui_ler':
      return 'Não consegui ler o arquivo. Ele pode ter sido movido ou ainda estar baixando. Escolha a foto de novo.';
    case 'heic':
      return `Esse formato (HEIC) não abre neste aparelho. Escolha a foto em JPEG ou PNG${ctx.comCamera ? ', ou use “Tirar a foto”, que já salva em JPEG' : ''}.`;
    case 'demorou':
      return 'A foto demorou demais para abrir. Tente de novo ou escolha uma foto menor.';
    case 'ilegivel':
      return `Não consegui abrir essa imagem. Ela pode estar danificada ou ser grande demais para este aparelho. Escolha outra foto${ouTirar}.`;
    case 'danificada':
      return `Essa foto está quase toda lisa, de uma cor só: o arquivo pode estar danificado (ou a câmera estava tampada). Escolha outra foto${ouTirar}.`;
  }
}

/** Aviso (não recusa) de uma foto que abriu com uma faixa lisa embaixo. */
export const MENSAGEM_FOTO_INCOMPLETA = 'Essa foto tem uma faixa lisa, de uma cor só, ocupando grande parte dela. Pode estar cortada ou incompleta: confira antes de marcar os pontos.';

export const mensagemDeVariosArquivos = (total: number) => `Você escolheu ${total} fotos de uma vez. Usei só a primeira; escolha uma foto por vez.`;

/** Por que uma foto que passou na escolha não abriu: demora, HEIC (o aparelho não abre), arquivo sem cara de imagem ou imagem ilegível. */
export function motivoDaFalhaDeAbertura(erro: unknown, arquivo: Partial<DadosDoArquivo>): MotivoDaRecusa {
  if (erro instanceof TempoEsgotadoAoAbrir) return 'demorou';
  const c = classificarArquivo({ name: arquivo.name ?? '', type: arquivo.type ?? '', size: arquivo.size ?? 0 });
  if (c.ok === false) return c.motivo;
  if (c.formato === 'heic') return 'heic';
  if (c.formato === 'incerto') return 'nao_e_imagem';
  return 'ilegivel';
}

export function mensagemDaFalhaDeAbertura(erro: unknown, arquivo: Partial<DadosDoArquivo>, ctx: Pick<ContextoDaRecusa, 'comCamera'> = {}): string {
  const motivo = motivoDaFalhaDeAbertura(erro, arquivo);
  return mensagemDaRecusa(motivo, { tamanho: arquivo.size, comCamera: ctx.comCamera });
}

export type Escolha =
  | { tipo: 'nenhum' }
  | { tipo: 'ok'; arquivo: File; formato: Formato; ignorados: number }
  | { tipo: 'recusado'; motivo: MotivoDaRecusa; mensagem: string };

function lerBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result as ArrayBuffer);
    leitor.onerror = () => falha(leitor.error ?? new Error('leitura falhou'));
    leitor.readAsArrayBuffer(blob);
  });
}

/** Rejeita com `TempoEsgotadoAoAbrir` se `promessa` não terminar em `limiteMs`; a leitura original segue por conta própria. */
function comTempoLimite<T>(promessa: Promise<T>, limiteMs: number): Promise<T> {
  return new Promise<T>((ok, falha) => {
    const relogio = setTimeout(() => falha(new TempoEsgotadoAoAbrir()), limiteMs);
    promessa.then(
      (v) => { clearTimeout(relogio); ok(v); },
      (e: unknown) => { clearTimeout(relogio); falha(e); },
    );
  });
}

const recusa = (motivo: MotivoDaRecusa, ctx?: ContextoDaRecusa): Escolha => ({ tipo: 'recusado', motivo, mensagem: mensagemDaRecusa(motivo, ctx) });

/**
 * Lê a escolha de um campo de arquivo: usa só o primeiro arquivo (`ignorados` diz quantos sobraram), confere o tipo pelo critério
 * acima e COPIA os bytes para um arquivo novo, na memória. Só depois disso o campo pode ser zerado (para a mesma foto poder ser
 * escolhida de novo) sem o arquivo escolhido depender dele. A cópia sai com o tipo certo da imagem quando o conteúdo o revela.
 * Arquivo que não pôde ser lido, ou que não terminou de ser lido em `limiteMs` (foto que ainda baixa da nuvem), vira
 * `nao_consegui_ler`, cuja frase já diz que o arquivo pode estar baixando; nada falha em silêncio nem deixa os botões presos.
 */
export async function lerArquivoEscolhido(
  lista: ArrayLike<File> | null | undefined,
  ctx: Pick<ContextoDaRecusa, 'comCamera'> = {},
  limiteMs: number = TEMPO_MAX_ABRIR_FOTO_MS,
): Promise<Escolha> {
  const arquivos = lista ? Array.from(lista) : [];
  if (!arquivos.length) return { tipo: 'nenhum' };
  const primeiro = arquivos[0];
  const classe = classificarArquivo(primeiro);
  if (classe.ok === false) return recusa(classe.motivo, { tamanho: primeiro.size, video: classe.video, comCamera: ctx.comCamera });
  let bytes: ArrayBuffer;
  try {
    bytes = await comTempoLimite(lerBytes(primeiro), limiteMs);
  } catch {
    return recusa('nao_consegui_ler');
  }
  if (!bytes.byteLength) return recusa('vazio');
  const assinatura = assinaturaDaImagem(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16)));
  const mime = assinatura ? MIME_DA_ASSINATURA[assinatura] : classe.mime;
  let formato = classe.formato;
  if (assinatura) formato = assinatura === 'heic' ? 'heic' : 'imagem';
  const arquivo = new File([bytes], primeiro.name, { type: mime, lastModified: primeiro.lastModified });
  return { tipo: 'ok', arquivo, formato, ignorados: arquivos.length - 1 };
}
