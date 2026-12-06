import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACEITAR_IMAGEM, LIMITE_BYTES_DA_FOTO, OPCOES_DO_AVISO, TEMPO_MAX_ABRIR_FOTO_MS, TempoEsgotadoAoAbrir,
  assinaturaDaImagem, classificarArquivo, extensaoDoNome, lerArquivoEscolhido, mensagemDaFalhaDeAbertura, mensagemDaRecusa, mensagemDeVariosArquivos,
  motivoDaFalhaDeAbertura, pareceVideo, type MotivoDaRecusa,
} from '@/lib/angular/arquivoDeImagem';

const bytes = (...v: number[]) => new Uint8Array(v);
const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));

// Cabeçalhos mínimos, escritos à mão a partir do formato de cada arquivo.
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii('JFIF'), 0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const GIF89 = ascii('GIF89a......');
const WEBP = [...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP'), ...ascii('VP8 ')];
const BMP = [0x42, 0x4d, 0x36, 0, 0x58, 0, 0, 0, 0, 0, 0x36, 0, 0, 0];
const ftyp = (marca: string) => [0, 0, 0, 24, ...ascii('ftyp'), ...ascii(marca), 0, 0, 0, 0];

function arquivo(conteudo: number[] | string, nome: string, tipo: string): File {
  const partes = typeof conteudo === 'string' ? [conteudo] : [new Uint8Array(conteudo)];
  return new File(partes, nome, { type: tipo });
}

/** O jsdom não tem `arrayBuffer` no arquivo (os navegadores têm): aqui ele é posto à mão para testar o caminho moderno. */
function comArrayBuffer(f: File, impl: () => Promise<ArrayBuffer>) {
  const espiao = vi.fn(impl);
  Object.defineProperty(f, 'arrayBuffer', { value: espiao, configurable: true });
  return espiao;
}

/** Arquivo que diz ter `tamanho` bytes sem ocupar a memória. */
function arquivoDeTamanho(nome: string, tipo: string, tamanho: number): File {
  const f = new File(['x'], nome, { type: tipo });
  Object.defineProperty(f, 'size', { value: tamanho });
  return f;
}

describe('constantes', () => {
  it('o campo aceita imagem em geral, sem listar HEIC', () => {
    expect(ACEITAR_IMAGEM).toBe('image/*');
    expect(ACEITAR_IMAGEM).not.toMatch(/heic|heif/i);
  });

  it('limites e duração do aviso', () => {
    expect(LIMITE_BYTES_DA_FOTO).toBe(50 * 1024 * 1024);
    expect(TEMPO_MAX_ABRIR_FOTO_MS).toBe(20000);
    expect(OPCOES_DO_AVISO.duration).toBe(8000);
  });
});

describe('extensaoDoNome', () => {
  it.each([
    ['foto.jpg', 'jpg'], ['IMG_0004.HEIC', 'heic'], ['a.b.c.PNG', 'png'], ['sem_extensao', ''], ['', ''], ['termina.', ''], ['.jpeg', 'jpeg'], ['Foto 1.JpEg', 'jpeg'],
  ])('%s -> "%s"', (nome, esperado) => {
    expect(extensaoDoNome(nome)).toBe(esperado);
  });

  it('tolera nome ausente', () => {
    expect(extensaoDoNome(undefined as unknown as string)).toBe('');
  });
});

describe('classificarArquivo: tipo de imagem', () => {
  it('imagem comum vale pelo tipo e devolve o próprio tipo', () => {
    expect(classificarArquivo({ name: 'a.jpg', type: 'image/jpeg', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
    expect(classificarArquivo({ name: 'a.png', type: 'image/png', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/png' });
    expect(classificarArquivo({ name: 'a.svg', type: 'image/svg+xml', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/svg+xml' });
  });

  it('o tipo vale mesmo com letras maiúsculas, espaços ou parâmetros', () => {
    expect(classificarArquivo({ name: 'a', type: 'IMAGE/JPEG', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
    expect(classificarArquivo({ name: 'a', type: ' image/png ; foo=bar', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/png' });
  });

  it('o tipo de imagem vale mesmo que o nome tenha outra extensão', () => {
    expect(classificarArquivo({ name: 'foto.txt', type: 'image/jpeg', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
  });

  it.each(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence', 'IMAGE/HEIC'])('%s é HEIC', (tipo) => {
    const c = classificarArquivo({ name: 'a.heic', type: tipo, size: 10 });
    expect(c).toMatchObject({ ok: true, formato: 'heic' });
  });
});

describe('classificarArquivo: tipo vazio ou genérico decide pela extensão', () => {
  const extensoes: [string, string][] = [
    ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['jfif', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp'],
    ['avif', 'image/avif'], ['gif', 'image/gif'], ['bmp', 'image/bmp'],
  ];

  it.each(extensoes)('tipo vazio e .%s vale como %s', (ext, mime) => {
    expect(classificarArquivo({ name: `foto.${ext}`, type: '', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime });
  });

  it.each(extensoes)('application/octet-stream e .%s vale como %s', (ext, mime) => {
    expect(classificarArquivo({ name: `foto.${ext}`, type: 'application/octet-stream', size: 10 })).toEqual({ ok: true, formato: 'imagem', mime });
  });

  it.each([['heic', 'image/heic'], ['heif', 'image/heif']])('tipo vazio e .%s é HEIC (%s)', (ext, mime) => {
    expect(classificarArquivo({ name: `foto.${ext}`, type: '', size: 10 })).toEqual({ ok: true, formato: 'heic', mime });
  });

  it('extensão em maiúsculas vale (IMG.HEIC chega com tipo vazio no Chrome)', () => {
    expect(classificarArquivo({ name: 'IMG_0004.HEIC', type: '', size: 10 })).toMatchObject({ ok: true, formato: 'heic' });
    expect(classificarArquivo({ name: 'IMG_0004.JPG', type: '', size: 10 })).toMatchObject({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
  });

  it('sem extensão de imagem o formato fica incerto: o conteúdo decide depois, não se recusa', () => {
    expect(classificarArquivo({ name: 'IMG_0001', type: '', size: 10 })).toEqual({ ok: true, formato: 'incerto', mime: '' });
    expect(classificarArquivo({ name: 'foto.xyz', type: 'application/octet-stream', size: 10 })).toEqual({ ok: true, formato: 'incerto', mime: '' });
    expect(classificarArquivo({ name: 'documento.pdf', type: '', size: 10 })).toEqual({ ok: true, formato: 'incerto', mime: '' });
  });
});

describe('classificarArquivo: recusas', () => {
  it('PDF, texto e áudio não são imagem, mesmo com nome de foto', () => {
    expect(classificarArquivo({ name: 'a.pdf', type: 'application/pdf', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: false });
    expect(classificarArquivo({ name: 'foto.jpg', type: 'text/plain', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: false });
    expect(classificarArquivo({ name: 'a.mp3', type: 'audio/mpeg', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: false });
  });

  it('vídeo é recusado dizendo que é vídeo', () => {
    expect(classificarArquivo({ name: 'a.mp4', type: 'video/mp4', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: true });
    expect(classificarArquivo({ name: 'a.mov', type: 'VIDEO/QUICKTIME', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: true });
  });

  it('o tamanho zero não é julgado aqui: só a leitura diz se o arquivo está vazio', () => {
    expect(classificarArquivo({ name: 'a.jpg', type: 'image/jpeg', size: 0 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
    expect(classificarArquivo({ name: 'a.jpg', type: '', size: 0 })).toEqual({ ok: true, formato: 'imagem', mime: 'image/jpeg' });
    expect(classificarArquivo({ name: 'a.pdf', type: 'application/pdf', size: 0 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: false });
    expect(classificarArquivo({ name: 'a.jpg', type: 'image/jpeg', size: Number.NaN }).ok).toBe(true);
  });

  it('vídeo sem tipo (extensão de vídeo com tipo vazio ou genérico) também é recusado dizendo que é vídeo', () => {
    expect(classificarArquivo({ name: 'IMG_0100.MOV', type: '', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: true });
    expect(classificarArquivo({ name: 'clipe.mp4', type: 'application/octet-stream', size: 10 })).toEqual({ ok: false, motivo: 'nao_e_imagem', video: true });
    expect(classificarArquivo({ name: 'clipe.mp4', type: 'image/jpeg', size: 10 })).toMatchObject({ ok: true });
  });

  it('o limite de tamanho vale para imagem e para tipo genérico, e o limite exato passa', () => {
    expect(classificarArquivo({ name: 'a.jpg', type: 'image/jpeg', size: LIMITE_BYTES_DA_FOTO }).ok).toBe(true);
    expect(classificarArquivo({ name: 'a.jpg', type: 'image/jpeg', size: LIMITE_BYTES_DA_FOTO + 1 })).toEqual({ ok: false, motivo: 'grande_demais', video: false });
    expect(classificarArquivo({ name: 'a.jpg', type: '', size: LIMITE_BYTES_DA_FOTO + 1 })).toMatchObject({ ok: false, motivo: 'grande_demais' });
    expect(classificarArquivo({ name: 'a.jpg', type: 'application/octet-stream', size: LIMITE_BYTES_DA_FOTO + 1 })).toMatchObject({ ok: false, motivo: 'grande_demais' });
  });

  it('vídeo ou PDF enorme continua sendo "não é imagem", não "grande demais"', () => {
    expect(classificarArquivo({ name: 'a.mp4', type: 'video/mp4', size: LIMITE_BYTES_DA_FOTO * 3 })).toMatchObject({ ok: false, motivo: 'nao_e_imagem', video: true });
    expect(classificarArquivo({ name: 'a.pdf', type: 'application/pdf', size: LIMITE_BYTES_DA_FOTO * 3 })).toMatchObject({ ok: false, motivo: 'nao_e_imagem' });
  });
});

describe('pareceVideo', () => {
  it('vale pelo tipo de vídeo, em qualquer caixa', () => {
    expect(pareceVideo({ name: 'a', type: 'video/mp4' })).toBe(true);
    expect(pareceVideo({ name: 'a', type: 'VIDEO/QUICKTIME' })).toBe(true);
    expect(pareceVideo({ name: 'a.jpg', type: 'video/webm' })).toBe(true);
  });

  it.each(['mp4', 'm4v', 'mov', 'webm', '3gp', 'MOV'])('tipo vazio ou genérico e .%s é vídeo', (ext) => {
    expect(pareceVideo({ name: `clipe.${ext}`, type: '' })).toBe(true);
    expect(pareceVideo({ name: `clipe.${ext}`, type: 'application/octet-stream' })).toBe(true);
  });

  it('não é vídeo: imagem, PDF, tipo claro de outra coisa ou nome sem extensão de vídeo', () => {
    expect(pareceVideo({ name: 'a.jpg', type: '' })).toBe(false);
    expect(pareceVideo({ name: 'a', type: '' })).toBe(false);
    expect(pareceVideo({ name: 'a.mp4', type: 'image/jpeg' })).toBe(false);
    expect(pareceVideo({ name: 'a.mp4', type: 'application/pdf' })).toBe(false);
  });
});

describe('assinaturaDaImagem', () => {
  it('reconhece cada formato pelos primeiros bytes', () => {
    expect(assinaturaDaImagem(bytes(...JPEG))).toBe('jpeg');
    expect(assinaturaDaImagem(bytes(...PNG))).toBe('png');
    expect(assinaturaDaImagem(bytes(...GIF89))).toBe('gif');
    expect(assinaturaDaImagem(bytes(...ascii('GIF87a......')))).toBe('gif');
    expect(assinaturaDaImagem(bytes(...WEBP))).toBe('webp');
    expect(assinaturaDaImagem(bytes(...BMP))).toBe('bmp');
    expect(assinaturaDaImagem(bytes(...ftyp('avif')))).toBe('avif');
    expect(assinaturaDaImagem(bytes(...ftyp('avis')))).toBe('avif');
  });

  it.each(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])('marca ftyp %s é HEIC', (marca) => {
    expect(assinaturaDaImagem(bytes(...ftyp(marca)))).toBe('heic');
  });

  it('vídeo MP4 (ftyp isom) e texto não são imagem', () => {
    expect(assinaturaDaImagem(bytes(...ftyp('isom')))).toBeNull();
    expect(assinaturaDaImagem(bytes(...ftyp('mp42')))).toBeNull();
    expect(assinaturaDaImagem(bytes(...ascii('Isto é só um texto qualquer.')))).toBeNull();
    expect(assinaturaDaImagem(bytes())).toBeNull();
  });

  it('cabeçalhos incompletos ou parecidos não enganam', () => {
    expect(assinaturaDaImagem(bytes(0xff, 0xd8))).toBeNull();
    expect(assinaturaDaImagem(bytes(0xff, 0xd8, 0x00))).toBeNull();
    expect(assinaturaDaImagem(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a))).toBeNull();
    expect(assinaturaDaImagem(bytes(...ascii('GIF')))).toBeNull();
    expect(assinaturaDaImagem(bytes(...ascii('RIFF....WAVEfmt ')))).toBeNull();
    expect(assinaturaDaImagem(bytes(...ascii('RIFF....WEB')))).toBeNull();
  });

  it('"BM" de texto não é BMP: os campos reservados precisam valer zero', () => {
    expect(assinaturaDaImagem(bytes(...ascii('BMW 330i, o carro azul')))).toBeNull();
    expect(assinaturaDaImagem(bytes(0x42, 0x4d, 0x36, 0, 0x58, 0, 1, 0, 0, 0, 0x36, 0))).toBeNull();
    expect(assinaturaDaImagem(bytes(0x42, 0x4d, 0x36, 0, 0x58, 0, 0, 0, 0, 1, 0x36, 0))).toBeNull();
    expect(assinaturaDaImagem(bytes(0x42, 0x4d, 0, 0, 0, 0, 0, 0, 0))).toBeNull();
  });

  it('o ftyp precisa estar no byte 4 e a marca completa precisa existir', () => {
    expect(assinaturaDaImagem(bytes(...ascii('ftyp'), ...ascii('heic'), 0, 0, 0, 0))).toBeNull();
    expect(assinaturaDaImagem(bytes(0, 0, 0, 24, ...ascii('ftyp'), ...ascii('hei')))).toBeNull();
  });
});

describe('mensagens', () => {
  it('o tamanho de um arquivo acima de 1000 MB usa o separador de milhar do pt-BR', () => {
    expect(mensagemDaRecusa('grande_demais', { tamanho: 1536 * 1024 * 1024 })).toContain('(1.536 MB)');
  });

  const todos: MotivoDaRecusa[] = ['vazio', 'nao_e_imagem', 'grande_demais', 'nao_consegui_ler', 'heic', 'ilegivel', 'demorou', 'danificada'];

  it('cada causa tem a sua frase, todas diferentes', () => {
    const frases = todos.map((m) => mensagemDaRecusa(m));
    expect(new Set(frases).size).toBe(todos.length);
    frases.forEach((f) => expect(f.length).toBeGreaterThan(20));
  });

  it('textos exatos das causas', () => {
    expect(mensagemDaRecusa('vazio')).toBe('Esse arquivo está vazio. Escolha outra foto.');
    expect(mensagemDaRecusa('nao_e_imagem')).toBe('Esse arquivo não é uma imagem. Escolha uma foto (JPEG, PNG ou outro formato de imagem).');
    expect(mensagemDaRecusa('nao_e_imagem', { video: true })).toBe('Esse arquivo é um vídeo, não uma foto. Para analisar vídeo, use a aba “Análise em vídeo”.');
    expect(mensagemDaRecusa('nao_consegui_ler')).toBe('Não consegui ler o arquivo. Ele pode ter sido movido ou ainda estar baixando. Escolha a foto de novo.');
    expect(mensagemDaRecusa('heic')).toBe('Esse formato (HEIC) não abre neste aparelho. Escolha a foto em JPEG ou PNG.');
    expect(mensagemDaRecusa('demorou')).toBe('A foto demorou demais para abrir. Tente de novo ou escolha uma foto menor.');
    expect(mensagemDaRecusa('ilegivel')).toBe('Não consegui abrir essa imagem. Ela pode estar danificada ou ser grande demais para este aparelho. Escolha outra foto.');
    expect(mensagemDaRecusa('danificada')).toBe('Essa foto está quase toda lisa, de uma cor só: o arquivo pode estar danificado (ou a câmera estava tampada). Escolha outra foto.');
  });

  it('onde existe o botão "Tirar a foto" (comCamera), as frases de HEIC, de imagem que não abre, de foto danificada e de grande demais o sugerem', () => {
    expect(mensagemDaRecusa('heic', { comCamera: true })).toBe('Esse formato (HEIC) não abre neste aparelho. Escolha a foto em JPEG ou PNG, ou use “Tirar a foto”, que já salva em JPEG.');
    expect(mensagemDaRecusa('ilegivel', { comCamera: true })).toBe('Não consegui abrir essa imagem. Ela pode estar danificada ou ser grande demais para este aparelho. Escolha outra foto ou use “Tirar a foto”.');
    expect(mensagemDaRecusa('danificada', { comCamera: true })).toBe('Essa foto está quase toda lisa, de uma cor só: o arquivo pode estar danificado (ou a câmera estava tampada). Escolha outra foto ou use “Tirar a foto”.');
    expect(mensagemDaRecusa('grande_demais', { tamanho: 62 * 1024 * 1024, comCamera: true })).toBe('Essa imagem é grande demais para abrir (62 MB). Escolha uma foto menor ou use “Tirar a foto”.');
  });

  it('sem o botão (avatar da arte, diálogo da câmera, comparador em modo comparar), nenhuma frase manda usar "Tirar a foto"', () => {
    todos.forEach((m) => {
      expect(mensagemDaRecusa(m)).not.toContain('Tirar a foto');
      expect(mensagemDaRecusa(m, { tamanho: 62 * 1024 * 1024, video: true, comCamera: false })).not.toContain('Tirar a foto');
    });
  });

  it('as causas sem sugestão de câmera não mudam com comCamera', () => {
    (['vazio', 'nao_e_imagem', 'nao_consegui_ler', 'demorou'] as MotivoDaRecusa[]).forEach((m) => {
      expect(mensagemDaRecusa(m, { comCamera: true })).toBe(mensagemDaRecusa(m));
    });
  });

  it('"grande demais" diz o tamanho em MB, arredondado, e funciona sem tamanho', () => {
    expect(mensagemDaRecusa('grande_demais', { tamanho: 62 * 1024 * 1024 })).toBe('Essa imagem é grande demais para abrir (62 MB). Escolha uma foto menor.');
    expect(mensagemDaRecusa('grande_demais', { tamanho: Math.round(50.6 * 1024 * 1024) })).toContain('(51 MB)');
    expect(mensagemDaRecusa('grande_demais', { tamanho: 1 })).toContain('(1 MB)');
    expect(mensagemDaRecusa('grande_demais')).toBe('Essa imagem é grande demais para abrir. Escolha uma foto menor.');
  });

  it('várias fotos de uma vez: diz quantas e que só a primeira foi usada', () => {
    expect(mensagemDeVariosArquivos(3)).toBe('Você escolheu 3 fotos de uma vez. Usei só a primeira; escolha uma foto por vez.');
  });

  it('nenhuma frase promete algo que o app não faz nem cita um passo de configuração sem fonte', () => {
    todos.forEach((m) => {
      const f = mensagemDaRecusa(m);
      expect(f).not.toMatch(/Ajustes|Configurações|Formatos|converter/i);
    });
  });
});

describe('motivoDaFalhaDeAbertura', () => {
  const erro = new Error('imagem ilegível');

  it('tempo esgotado é demora, qualquer que seja o arquivo', () => {
    expect(motivoDaFalhaDeAbertura(new TempoEsgotadoAoAbrir(), { name: 'a.heic', type: 'image/heic', size: 5 })).toBe('demorou');
    expect(new TempoEsgotadoAoAbrir().name).toBe('TempoEsgotadoAoAbrir');
    expect(new TempoEsgotadoAoAbrir()).toBeInstanceOf(Error);
  });

  it('HEIC que não abriu é HEIC, pelo tipo ou pela extensão', () => {
    expect(motivoDaFalhaDeAbertura(erro, { name: 'a.heic', type: 'image/heic', size: 5 })).toBe('heic');
    expect(motivoDaFalhaDeAbertura(erro, { name: 'IMG.HEIC', type: '', size: 5 })).toBe('heic');
    expect(mensagemDaFalhaDeAbertura(erro, { name: 'IMG.HEIF', type: 'application/octet-stream', size: 5 })).toBe(mensagemDaRecusa('heic'));
    expect(mensagemDaFalhaDeAbertura(erro, { name: 'IMG.HEIF', type: 'application/octet-stream', size: 5 }, { comCamera: true })).toBe(mensagemDaRecusa('heic', { comCamera: true }));
  });

  it('sem tipo nem extensão de imagem, o que falhou foi "não é imagem"', () => {
    expect(motivoDaFalhaDeAbertura(erro, { name: 'IMG_0001', type: '', size: 5 })).toBe('nao_e_imagem');
  });

  it('imagem comum que não abriu é ilegível; a câmera (sem nome) também', () => {
    expect(motivoDaFalhaDeAbertura(erro, { name: 'a.jpg', type: 'image/jpeg', size: 5 })).toBe('ilegivel');
    expect(motivoDaFalhaDeAbertura(erro, { type: 'image/jpeg', size: 5 })).toBe('ilegivel');
    expect(mensagemDaFalhaDeAbertura(erro, { name: 'a.jpg', type: 'image/jpeg', size: 5 })).toBe(mensagemDaRecusa('ilegivel'));
    expect(mensagemDaFalhaDeAbertura(erro, { name: 'a.jpg', type: 'image/jpeg', size: 5 }, { comCamera: true })).toBe(mensagemDaRecusa('ilegivel', { comCamera: true }));
  });

  it('sem dados nenhum não quebra: sem tipo nem extensão de imagem, cai em "não é imagem"', () => {
    expect(motivoDaFalhaDeAbertura(erro, {})).toBe('nao_e_imagem');
  });

  it('a mensagem leva o tamanho quando é "grande demais"', () => {
    const grande = LIMITE_BYTES_DA_FOTO + 5 * 1024 * 1024;
    expect(mensagemDaFalhaDeAbertura(erro, { name: 'a.jpg', type: 'image/jpeg', size: grande })).toContain('(55 MB)');
  });
});

describe('lerArquivoEscolhido', () => {
  function conteudoDe(f: Blob): Promise<number[]> {
    return new Promise((ok, falha) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(Array.from(new Uint8Array(leitor.result as ArrayBuffer)));
      leitor.onerror = () => falha(leitor.error);
      leitor.readAsArrayBuffer(f);
    });
  }

  it('nenhum arquivo (cancelou o seletor) não é erro', async () => {
    expect(await lerArquivoEscolhido(null)).toEqual({ tipo: 'nenhum' });
    expect(await lerArquivoEscolhido(undefined)).toEqual({ tipo: 'nenhum' });
    expect(await lerArquivoEscolhido([])).toEqual({ tipo: 'nenhum' });
  });

  it('foto comum entra e vira uma cópia na memória, com o mesmo nome e conteúdo', async () => {
    const original = arquivo(JPEG, 'foto.jpg', 'image/jpeg');
    const r = await lerArquivoEscolhido([original]);
    expect(r.tipo).toBe('ok');
    if (r.tipo !== 'ok') return;
    expect(r.arquivo).not.toBe(original);
    expect(r.arquivo.name).toBe('foto.jpg');
    expect(r.arquivo.type).toBe('image/jpeg');
    expect(r.arquivo.size).toBe(JPEG.length);
    expect(r.formato).toBe('imagem');
    expect(r.ignorados).toBe(0);
    expect(await conteudoDe(r.arquivo)).toEqual(JPEG);
  });

  it('a cópia guarda a data do arquivo', async () => {
    const original = new File([new Uint8Array(JPEG)], 'a.jpg', { type: 'image/jpeg', lastModified: 1_700_000_000_000 });
    const r = await lerArquivoEscolhido([original]);
    expect(r.tipo === 'ok' && r.arquivo.lastModified).toBe(1_700_000_000_000);
  });

  it('JPEG com tipo vazio e nome sem extensão entra (o conteúdo diz que é JPEG) e a cópia sai com o tipo certo', async () => {
    const r = await lerArquivoEscolhido([arquivo(JPEG, 'IMG_0001', '')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/jpeg');
  });

  it('PNG com application/octet-stream entra com o tipo PNG', async () => {
    const r = await lerArquivoEscolhido([arquivo(PNG, 'foto', 'application/octet-stream')]);
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/png');
  });

  it('tipo vazio com extensão de imagem entra com o tipo da extensão quando o conteúdo não é reconhecido', async () => {
    const r = await lerArquivoEscolhido([arquivo('xxxxxxxxxxxxxxxx', 'foto.webp', '')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/webp');
  });

  it('o conteúdo manda: um HEIC declarado como JPEG é tratado como HEIC', async () => {
    const r = await lerArquivoEscolhido([arquivo(ftyp('heic'), 'foto.jpg', 'image/jpeg')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'heic' });
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/heic');
  });

  it('o conteúdo manda: um JPEG declarado como PNG sai com tipo JPEG', async () => {
    const r = await lerArquivoEscolhido([arquivo(JPEG, 'foto.png', 'image/png')]);
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/jpeg');
  });

  it('HEIC sem extensão e sem tipo é reconhecido pelo conteúdo', async () => {
    const r = await lerArquivoEscolhido([arquivo(ftyp('heic'), 'IMG_0007', '')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'heic' });
  });

  it('AVIF reconhecido pelo conteúdo não é tratado como HEIC', async () => {
    const r = await lerArquivoEscolhido([arquivo(ftyp('avif'), 'IMG_0008', '')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/avif');
  });

  it('SVG fica como veio (não tem assinatura)', async () => {
    const r = await lerArquivoEscolhido([arquivo('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'a.svg', 'image/svg+xml')]);
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('image/svg+xml');
  });

  it('sem tipo, sem extensão e sem assinatura conhecida: entra como incerto, para o app tentar abrir', async () => {
    const r = await lerArquivoEscolhido([arquivo('conteudo desconhecido', 'IMG_0009', '')]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'incerto' });
    expect(r.tipo === 'ok' && r.arquivo.type).toBe('');
  });

  it('PDF é recusado como "não é imagem" sem ler o arquivo', async () => {
    const pdf = arquivo('%PDF-1.4 ...', 'laudo.pdf', 'application/pdf');
    const ler = comArrayBuffer(pdf, async () => new ArrayBuffer(4));
    const r = await lerArquivoEscolhido([pdf]);
    expect(r).toEqual({ tipo: 'recusado', motivo: 'nao_e_imagem', mensagem: mensagemDaRecusa('nao_e_imagem', { video: false }) });
    expect(ler).not.toHaveBeenCalled();
  });

  it('vídeo é recusado dizendo que é vídeo', async () => {
    const r = await lerArquivoEscolhido([arquivo('xxxx', 'v.mp4', 'video/mp4')]);
    expect(r).toMatchObject({ tipo: 'recusado', motivo: 'nao_e_imagem', mensagem: mensagemDaRecusa('nao_e_imagem', { video: true }) });
  });

  it('vídeo sem tipo (.MOV com tipo vazio) é recusado dizendo que é vídeo, sem ler o arquivo', async () => {
    const f = arquivo('xxxx', 'IMG_0100.MOV', '');
    const ler = comArrayBuffer(f, async () => new ArrayBuffer(4));
    const r = await lerArquivoEscolhido([f]);
    expect(r).toEqual({ tipo: 'recusado', motivo: 'nao_e_imagem', mensagem: mensagemDaRecusa('nao_e_imagem', { video: true }) });
    expect(r.tipo === 'recusado' && r.mensagem).toContain('é um vídeo');
    expect(ler).not.toHaveBeenCalled();
  });

  it('a recusa por tipo ou tamanho leva o contexto da tela: com o botão da câmera sugere "Tirar a foto", sem ele não', async () => {
    const grande = () => arquivoDeTamanho('grande.jpg', 'image/jpeg', 60 * 1024 * 1024);
    const com = await lerArquivoEscolhido([grande()], { comCamera: true });
    const sem = await lerArquivoEscolhido([grande()]);
    expect(com.tipo === 'recusado' && com.mensagem).toContain('Tirar a foto');
    expect(sem.tipo === 'recusado' && sem.mensagem).not.toContain('Tirar a foto');
  });

  it('arquivo que o seletor informa com tamanho 0 mas que a leitura entrega inteiro entra (só a leitura julga se está vazio)', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    Object.defineProperty(f, 'size', { value: 0 });
    const r = await lerArquivoEscolhido([f]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && (await conteudoDe(r.arquivo))).toEqual(JPEG);
  });

  it('arquivo vazio é recusado', async () => {
    const r = await lerArquivoEscolhido([new File([], 'a.jpg', { type: 'image/jpeg' })]);
    expect(r).toEqual({ tipo: 'recusado', motivo: 'vazio', mensagem: mensagemDaRecusa('vazio') });
  });

  it('arquivo que diz ter tamanho mas não entrega nada também é vazio', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    comArrayBuffer(f, async () => new ArrayBuffer(0));
    const r = await lerArquivoEscolhido([f]);
    expect(r).toMatchObject({ tipo: 'recusado', motivo: 'vazio' });
  });

  it('arquivo grande demais é recusado com o tamanho na frase, sem ler', async () => {
    const f = arquivoDeTamanho('grande.jpg', 'image/jpeg', 60 * 1024 * 1024);
    const ler = comArrayBuffer(f, async () => new ArrayBuffer(4));
    const r = await lerArquivoEscolhido([f]);
    expect(r).toEqual({ tipo: 'recusado', motivo: 'grande_demais', mensagem: mensagemDaRecusa('grande_demais', { tamanho: 60 * 1024 * 1024 }) });
    expect(r.tipo === 'recusado' && r.mensagem).toContain('60 MB');
    expect(ler).not.toHaveBeenCalled();
  });

  it('arquivo que não pôde ser lido vira "não consegui ler" (nada falha em silêncio)', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    comArrayBuffer(f, () => Promise.reject(new DOMException('moved', 'NotFoundError')));
    const r = await lerArquivoEscolhido([f]);
    expect(r).toEqual({ tipo: 'recusado', motivo: 'nao_consegui_ler', mensagem: mensagemDaRecusa('nao_consegui_ler') });
  });

  describe('leitura que não termina', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('passado o limite (20 s por padrão) vira "não consegui ler" em vez de deixar quem chamou esperando para sempre', async () => {
      vi.useFakeTimers();
      const f = arquivo(JPEG, 'nuvem.jpg', 'image/jpeg');
      comArrayBuffer(f, () => new Promise<ArrayBuffer>(() => {}));
      const resultado = vi.fn();
      void lerArquivoEscolhido([f]).then(resultado);
      await vi.advanceTimersByTimeAsync(TEMPO_MAX_ABRIR_FOTO_MS - 1);
      expect(resultado).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(resultado).toHaveBeenCalledTimes(1);
      expect(resultado).toHaveBeenCalledWith({ tipo: 'recusado', motivo: 'nao_consegui_ler', mensagem: mensagemDaRecusa('nao_consegui_ler') });
    });

    it('o limite pode ser dado por quem chama', async () => {
      vi.useFakeTimers();
      const f = arquivo(JPEG, 'nuvem.jpg', 'image/jpeg');
      comArrayBuffer(f, () => new Promise<ArrayBuffer>(() => {}));
      const resultado = vi.fn();
      void lerArquivoEscolhido([f], {}, 500).then(resultado);
      await vi.advanceTimersByTimeAsync(499);
      expect(resultado).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(resultado).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'recusado', motivo: 'nao_consegui_ler' }));
    });

    it('leitura lenta que termina antes do limite entra normalmente e não deixa relógio pendurado', async () => {
      vi.useFakeTimers();
      const f = arquivo(JPEG, 'lenta.jpg', 'image/jpeg');
      comArrayBuffer(f, () => new Promise<ArrayBuffer>((ok) => { setTimeout(() => ok(new Uint8Array(JPEG).buffer), 15_000); }));
      const resultado = vi.fn();
      void lerArquivoEscolhido([f]).then(resultado);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(resultado).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'ok', formato: 'imagem' }));
      expect(vi.getTimerCount()).toBe(0);
    });

    it('leitura que falha antes do limite também não deixa relógio pendurado', async () => {
      vi.useFakeTimers();
      const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
      comArrayBuffer(f, () => Promise.reject(new DOMException('moved', 'NotFoundError')));
      const r = await lerArquivoEscolhido([f]);
      expect(r).toMatchObject({ tipo: 'recusado', motivo: 'nao_consegui_ler' });
      expect(vi.getTimerCount()).toBe(0);
    });

    it('uma leitura que acaba depois do limite não muda o resultado já entregue', async () => {
      vi.useFakeTimers();
      const f = arquivo(JPEG, 'tarde.jpg', 'image/jpeg');
      let terminar: (b: ArrayBuffer) => void = () => {};
      comArrayBuffer(f, () => new Promise<ArrayBuffer>((ok) => { terminar = ok; }));
      const resultado = vi.fn();
      void lerArquivoEscolhido([f]).then(resultado);
      await vi.advanceTimersByTimeAsync(TEMPO_MAX_ABRIR_FOTO_MS);
      terminar(new Uint8Array(JPEG).buffer);
      await vi.advanceTimersByTimeAsync(10);
      expect(resultado).toHaveBeenCalledTimes(1);
      expect(resultado).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'recusado', motivo: 'nao_consegui_ler' }));
    });
  });

  it('com arrayBuffer no navegador, lê por ele e copia os mesmos bytes', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    const ler = comArrayBuffer(f, async () => new Uint8Array(JPEG).buffer);
    const r = await lerArquivoEscolhido([f]);
    expect(ler).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && (await conteudoDe(r.arquivo))).toEqual(JPEG);
  });

  it('sem arrayBuffer no navegador, lê pelo FileReader', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    Object.defineProperty(f, 'arrayBuffer', { value: undefined });
    const r = await lerArquivoEscolhido([f]);
    expect(r).toMatchObject({ tipo: 'ok', formato: 'imagem' });
    expect(r.tipo === 'ok' && (await conteudoDe(r.arquivo))).toEqual(JPEG);
  });

  it('sem arrayBuffer e com o FileReader falhando, também vira "não consegui ler"', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    Object.defineProperty(f, 'arrayBuffer', { value: undefined });
    const original = globalThis.FileReader;
    class LeitorQueFalha {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      error: DOMException | null = new DOMException('x', 'NotReadableError');
      result: ArrayBuffer | null = null;
      readAsArrayBuffer() { queueMicrotask(() => this.onerror?.()); }
    }
    vi.stubGlobal('FileReader', LeitorQueFalha);
    try {
      const r = await lerArquivoEscolhido([f]);
      expect(r).toMatchObject({ tipo: 'recusado', motivo: 'nao_consegui_ler' });
    } finally {
      vi.stubGlobal('FileReader', original);
    }
  });

  it('várias fotos de uma vez: usa só a primeira e diz quantas sobraram', async () => {
    const a = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    const r = await lerArquivoEscolhido([a, arquivo(PNG, 'b.png', 'image/png'), arquivo(PNG, 'c.png', 'image/png')]);
    expect(r).toMatchObject({ tipo: 'ok', ignorados: 2 });
    expect(r.tipo === 'ok' && r.arquivo.name).toBe('a.jpg');
  });

  it('se a primeira é recusada, a recusa vale (as outras não são usadas)', async () => {
    const r = await lerArquivoEscolhido([arquivo('x', 'a.pdf', 'application/pdf'), arquivo(JPEG, 'b.jpg', 'image/jpeg')]);
    expect(r).toMatchObject({ tipo: 'recusado', motivo: 'nao_e_imagem' });
  });

  it('aceita uma lista no formato de FileList (objeto com length e índices)', async () => {
    const f = arquivo(JPEG, 'a.jpg', 'image/jpeg');
    const lista = { 0: f, length: 1 } as unknown as ArrayLike<File>;
    expect(await lerArquivoEscolhido(lista)).toMatchObject({ tipo: 'ok', ignorados: 0 });
  });
});
