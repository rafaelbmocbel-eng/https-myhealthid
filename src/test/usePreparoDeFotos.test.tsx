import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { MENSAGEM_FOTO_INCOMPLETA, OPCOES_DO_AVISO, TempoEsgotadoAoAbrir, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';

const h = vi.hoisted(() => ({ preparar: vi.fn(), erro: vi.fn(), aviso: vi.fn(), avaliar: vi.fn() }));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a), avaliarFotoAberta: (...a: unknown[]) => h.avaliar(...a) }));
vi.mock('sonner', () => ({ toast: { error: h.erro, success: vi.fn(), warning: h.aviso, info: vi.fn() } }));

import { perguntarTrocaDaFoto, usePreparoDeFotos, type FotoEmPreparo } from '@/hooks/usePreparoDeFotos';

type Foto = { url: string; w: number; h: number; img: HTMLImageElement };
const foto = (url: string): Foto => ({ url, w: 1000, h: 1500, img: document.createElement('img') });
const arquivo = (nome = 'foto.jpg', tipo = 'image/jpeg') => new File(['x'], nome, { type: tipo });

/** Cada chamada do preparador fica pendente até o teste liberá-la. */
function preparoManual() {
  const pendentes: { ok: (f: Foto) => void; falha: (e: unknown) => void }[] = [];
  h.preparar.mockImplementation(() => new Promise((ok, falha) => { pendentes.push({ ok, falha }); }));
  return pendentes;
}

let revogadas: string[];
beforeEach(() => {
  h.preparar.mockReset();
  h.erro.mockReset();
  h.aviso.mockReset();
  h.avaliar.mockReset().mockReturnValue('normal');
  revogadas = [];
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: (u: string) => { revogadas.push(u); } });
});
afterEach(cleanup);

describe('usePreparoDeFotos', () => {
  it('foto que abre volta pronta e ainda válida; "preparando" liga durante o preparo e desliga no fim', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    expect(result.current.preparando('frente')).toBe(false);

    let resposta: Awaited<ReturnType<typeof result.current.preparar>> = null;
    const chamada = result.current.preparar('frente', arquivo()).then((r) => { resposta = r; });
    await waitFor(() => expect(result.current.preparando('frente')).toBe(true));
    expect(result.current.preparando('costas')).toBe(false);
    expect(h.preparar).toHaveBeenCalledTimes(1);

    await act(async () => { pendentes[0].ok(foto('blob:a')); await chamada; });
    expect(resposta).not.toBeNull();
    expect(resposta!.nova.url).toBe('blob:a');
    expect(resposta!.aindaVale()).toBe(true);
    expect(result.current.preparando('frente')).toBe(false);
    expect(revogadas).toEqual([]);
  });

  it('a leitura do arquivo conta como "preparando" no mesmo lugar, e só nele, até terminar; junta-se ao preparo sem piscar', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    act(() => { result.current.lendo('frente', true); });
    expect(result.current.preparando('frente')).toBe(true);
    expect(result.current.preparando('costas')).toBe(false);

    let chamada: Promise<unknown> = Promise.resolve();
    act(() => {
      result.current.lendo('frente', false);
      chamada = result.current.preparar('frente', arquivo());
    });
    expect(result.current.preparando('frente')).toBe(true);
    await act(async () => { pendentes[0].ok(foto('blob:a')); await chamada; });
    expect(result.current.preparando('frente')).toBe(false);
  });

  it('leitura que termina sem foto (arquivo recusado) desliga o "preparando"', () => {
    const { result } = renderHook(() => usePreparoDeFotos());
    act(() => { result.current.lendo('livre', true); });
    expect(result.current.preparando('livre')).toBe(true);
    act(() => { result.current.lendo('livre', false); });
    expect(result.current.preparando('livre')).toBe(false);
  });

  it('tela que já fechou quando o arquivo termina de ser lido: nem começa a preparar a foto', async () => {
    const { result, unmount } = renderHook(() => usePreparoDeFotos());
    unmount();
    let resposta: unknown = 'nao-chamou';
    await act(async () => { resposta = await result.current.preparar('frente', arquivo()); });
    expect(resposta).toBeNull();
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('passa o arquivo escolhido ao preparador', async () => {
    h.preparar.mockResolvedValue(foto('blob:a'));
    const { result } = renderHook(() => usePreparoDeFotos());
    const f = arquivo('minha.jpg');
    await act(async () => { await result.current.preparar('frente', f); });
    expect(h.preparar).toHaveBeenCalledWith(f);
  });

  it('duas escolhas na mesma posição: a mais NOVA vence, mesmo que a mais antiga termine por último', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    const respostas: (string | null)[] = [];
    let p1!: Promise<void>, p2!: Promise<void>;
    act(() => {
      p1 = result.current.preparar('frente', arquivo('grande.jpg')).then((r) => { respostas[0] = r ? r.nova.url : null; });
      p2 = result.current.preparar('frente', arquivo('pequena.jpg')).then((r) => { respostas[1] = r ? r.nova.url : null; });
    });
    await waitFor(() => expect(pendentes).toHaveLength(2));
    await act(async () => { pendentes[1].ok(foto('blob:pequena')); await p2; });
    await act(async () => { pendentes[0].ok(foto('blob:grande')); await p1; });
    expect(respostas).toEqual([null, 'blob:pequena']);
    expect(revogadas).toEqual(['blob:grande']);
    expect(result.current.preparando('frente')).toBe(false);
  });

  it('a mais antiga que falha depois de ficar para trás não avisa nada', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    let p1!: Promise<unknown>;
    act(() => {
      p1 = result.current.preparar('frente', arquivo('velha.jpg'));
      void result.current.preparar('frente', arquivo('nova.jpg'));
    });
    await waitFor(() => expect(pendentes).toHaveLength(2));
    await act(async () => { pendentes[0].falha(new Error('x')); await p1; });
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('posições diferentes não atrapalham umas às outras', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    const respostas: (string | null)[] = [];
    let pa!: Promise<void>, pb!: Promise<void>;
    act(() => {
      pa = result.current.preparar('frente', arquivo()).then((r) => { respostas[0] = r ? r.nova.url : null; });
      pb = result.current.preparar('costas', arquivo()).then((r) => { respostas[1] = r ? r.nova.url : null; });
    });
    await waitFor(() => expect(pendentes).toHaveLength(2));
    await act(async () => { pendentes[0].ok(foto('blob:frente')); pendentes[1].ok(foto('blob:costas')); await Promise.all([pa, pb]); });
    expect(respostas).toEqual(['blob:frente', 'blob:costas']);
    expect(revogadas).toEqual([]);
  });

  it('a sessão que recomeça durante o preparo derruba a foto e solta o endereço', async () => {
    const pendentes = preparoManual();
    let sessao = 's1';
    const { result } = renderHook(() => usePreparoDeFotos(() => sessao));
    let resposta: unknown = 'nada';
    let p!: Promise<void>;
    act(() => { p = result.current.preparar('frente', arquivo()).then((r) => { resposta = r; }); });
    await waitFor(() => expect(pendentes).toHaveLength(1));
    sessao = 's2';
    await act(async () => { pendentes[0].ok(foto('blob:velha')); await p; });
    expect(resposta).toBeNull();
    expect(revogadas).toEqual(['blob:velha']);
  });

  it('a tela que fecha durante o preparo derruba a foto e solta o endereço', async () => {
    const pendentes = preparoManual();
    const { result, unmount } = renderHook(() => usePreparoDeFotos());
    let resposta: unknown = 'nada';
    const p = result.current.preparar('frente', arquivo()).then((r) => { resposta = r; });
    await waitFor(() => expect(pendentes).toHaveLength(1));
    unmount();
    pendentes[0].ok(foto('blob:fechada'));
    await p;
    expect(resposta).toBeNull();
    expect(revogadas).toEqual(['blob:fechada']);
  });

  it('"aindaVale" vira falso quando uma escolha mais nova entra no mesmo lugar ou a sessão muda (a pergunta de trocar ficou aberta)', async () => {
    h.preparar.mockResolvedValue(foto('blob:a'));
    let sessao = 's1';
    const { result } = renderHook(() => usePreparoDeFotos(() => sessao));
    let primeira!: NonNullable<Awaited<ReturnType<typeof result.current.preparar>>>;
    await act(async () => { primeira = (await result.current.preparar('frente', arquivo()))!; });
    expect(primeira.aindaVale()).toBe(true);
    await act(async () => { await result.current.preparar('frente', arquivo()); });
    expect(primeira.aindaVale()).toBe(false);

    let segunda!: NonNullable<Awaited<ReturnType<typeof result.current.preparar>>>;
    await act(async () => { segunda = (await result.current.preparar('costas', arquivo()))!; });
    expect(segunda.aindaVale()).toBe(true);
    sessao = 's2';
    expect(segunda.aindaVale()).toBe(false);
  });

  it('"aindaVale" vira falso quando a tela fecha', async () => {
    h.preparar.mockResolvedValue(foto('blob:a'));
    const { result, unmount } = renderHook(() => usePreparoDeFotos());
    let pronta!: NonNullable<Awaited<ReturnType<typeof result.current.preparar>>>;
    await act(async () => { pronta = (await result.current.preparar('frente', arquivo()))!; });
    unmount();
    expect(pronta.aindaVale()).toBe(false);
  });

  it('foto que abre com faixa lisa embaixo (arquivo cortado) entra, com um aviso para conferir', async () => {
    const img = document.createElement('img');
    h.preparar.mockResolvedValue({ url: 'blob:cortada', w: 1000, h: 1500, img });
    h.avaliar.mockReturnValue('incompleta');
    const { result } = renderHook(() => usePreparoDeFotos());
    let resposta: Awaited<ReturnType<typeof result.current.preparar>> = null;
    await act(async () => { resposta = await result.current.preparar('frente', arquivo()); });
    expect(resposta).not.toBeNull();
    expect(resposta!.nova.url).toBe('blob:cortada');
    expect(h.avaliar).toHaveBeenCalledWith(img);
    expect(h.aviso).toHaveBeenCalledTimes(1);
    expect(h.aviso).toHaveBeenCalledWith(MENSAGEM_FOTO_INCOMPLETA, OPCOES_DO_AVISO);
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('foto normal não leva aviso nenhum', async () => {
    h.preparar.mockResolvedValue(foto('blob:boa'));
    const { result } = renderHook(() => usePreparoDeFotos());
    await act(async () => { await result.current.preparar('frente', arquivo()); });
    expect(h.avaliar).toHaveBeenCalledTimes(1);
    expect(h.aviso).not.toHaveBeenCalled();
  });

  it('foto quase toda lisa (JPEG danificado que abre cinza) é recusada como danificada: avisa, solta o endereço, devolve null e desliga o "preparando"', async () => {
    h.preparar.mockResolvedValue(foto('blob:cinza'));
    h.avaliar.mockReturnValue('danificada');
    const { result } = renderHook(() => usePreparoDeFotos());
    let resposta: unknown = 'nada';
    await act(async () => { resposta = await result.current.preparar('frente', arquivo()); });
    expect(resposta).toBeNull();
    expect(revogadas).toEqual(['blob:cinza']);
    expect(h.erro).toHaveBeenCalledTimes(1);
    expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('danificada'), OPCOES_DO_AVISO);
    expect(h.aviso).not.toHaveBeenCalled();
    expect(result.current.preparando('frente')).toBe(false);
  });

  it('a recusa por foto danificada sugere "Tirar a foto" só onde esse botão existe (comCamera)', async () => {
    h.preparar.mockResolvedValue(foto('blob:cinza'));
    h.avaliar.mockReturnValue('danificada');
    const { result } = renderHook(() => usePreparoDeFotos());
    await act(async () => { await result.current.preparar('frente', arquivo(), { comCamera: true }); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('danificada', { comCamera: true }), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).toContain('Tirar a foto');
    await act(async () => { await result.current.preparar('frente', arquivo()); });
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
  });

  it('foto danificada de uma escolha que já não vale (a sessão recomeçou) é solta sem aviso nenhum', async () => {
    h.preparar.mockResolvedValue(foto('blob:cinza'));
    h.avaliar.mockReturnValue('danificada');
    let sessao = 's1';
    const { result } = renderHook(() => usePreparoDeFotos(() => sessao));
    const pendente = result.current.preparar('frente', arquivo());
    sessao = 's2';
    await act(async () => { await pendente; });
    expect(revogadas).toEqual(['blob:cinza']);
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('foto descartada (a sessão recomeçou) não leva aviso de foto cortada', async () => {
    h.preparar.mockResolvedValue(foto('blob:velha'));
    h.avaliar.mockReturnValue('incompleta');
    let sessao = 's1';
    const { result } = renderHook(() => usePreparoDeFotos(() => sessao));
    const pendente = result.current.preparar('frente', arquivo());
    sessao = 's2';
    await act(async () => { await pendente; });
    expect(h.aviso).not.toHaveBeenCalled();
  });

  it('foto que não abre: avisa a causa (com duração longa), devolve null e desliga o "preparando"', async () => {
    h.preparar.mockRejectedValue(new Error('imagem ilegível'));
    const { result } = renderHook(() => usePreparoDeFotos());
    let resposta: unknown = 'nada';
    await act(async () => { resposta = await result.current.preparar('frente', arquivo()); });
    expect(resposta).toBeNull();
    expect(h.erro).toHaveBeenCalledTimes(1);
    expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO);
    expect(result.current.preparando('frente')).toBe(false);
  });

  it('a causa do aviso muda com o arquivo: HEIC, demora, arquivo sem cara de imagem', async () => {
    const { result } = renderHook(() => usePreparoDeFotos());

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo('IMG_1.heic', 'image/heic')); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('heic'), OPCOES_DO_AVISO);

    h.preparar.mockRejectedValueOnce(new TempoEsgotadoAoAbrir());
    await act(async () => { await result.current.preparar('frente', arquivo('grande.jpg')); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('demorou'), OPCOES_DO_AVISO);

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo('IMG_2', '')); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO);
  });

  it('a causa do aviso leva o contexto: com comCamera as frases de HEIC e de imagem que não abre sugerem "Tirar a foto"; sem ele, não', async () => {
    const { result } = renderHook(() => usePreparoDeFotos());

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo('IMG_1.heic', 'image/heic'), { comCamera: true }); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('heic', { comCamera: true }), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).toContain('Tirar a foto');

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo('IMG_1.heic', 'image/heic')); });
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo(), { comCamera: true }); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('ilegivel', { comCamera: true }), OPCOES_DO_AVISO);

    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await act(async () => { await result.current.preparar('frente', arquivo()); });
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO);
  });

  it('a foto da câmera (um Blob sem nome) que não abre também recebe aviso', async () => {
    h.preparar.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => usePreparoDeFotos());
    await act(async () => { await result.current.preparar('frente', new Blob(['x'], { type: 'image/jpeg' })); });
    expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO);
  });

  it('dois preparos ao mesmo tempo no mesmo lugar: o "preparando" só desliga quando os dois terminam', async () => {
    const pendentes = preparoManual();
    const { result } = renderHook(() => usePreparoDeFotos());
    let p1!: Promise<unknown>, p2!: Promise<unknown>;
    act(() => {
      p1 = result.current.preparar('frente', arquivo());
      p2 = result.current.preparar('frente', arquivo());
    });
    await waitFor(() => expect(pendentes).toHaveLength(2));
    await act(async () => { pendentes[1].ok(foto('blob:b')); await p2; });
    expect(result.current.preparando('frente')).toBe(true);
    await act(async () => { pendentes[0].ok(foto('blob:a')); await p1; });
    expect(result.current.preparando('frente')).toBe(false);
  });
});

describe('perguntarTrocaDaFoto', () => {
  const pergunta = { titulo: 'Trocar a foto desta posição?', texto: 'Os pontos serão apagados.' };
  const pronta = (aindaVale: boolean): FotoEmPreparo => ({ nova: foto('blob:nova'), aindaVale: () => aindaVale });

  it('monta o pedido com o título e o texto dados e o botão "Trocar a foto"', () => {
    const confirmar = vi.fn();
    perguntarTrocaDaFoto(confirmar, pronta(true), pergunta, vi.fn());
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(confirmar.mock.calls[0][0]).toMatchObject({ titulo: pergunta.titulo, texto: pergunta.texto, confirmar: 'Trocar a foto' });
  });

  it('ao confirmar com a escolha ainda valendo, coloca a foto e não solta o endereço', () => {
    const confirmar = vi.fn();
    const colocar = vi.fn();
    perguntarTrocaDaFoto(confirmar, pronta(true), pergunta, colocar);
    confirmar.mock.calls[0][0].aoConfirmar();
    expect(colocar).toHaveBeenCalledTimes(1);
    expect(revogadas).toEqual([]);
  });

  it('ao confirmar depois de uma escolha mais nova passar na frente, NÃO coloca a foto antiga e solta o endereço dela', () => {
    const confirmar = vi.fn();
    const colocar = vi.fn();
    perguntarTrocaDaFoto(confirmar, pronta(false), pergunta, colocar);
    confirmar.mock.calls[0][0].aoConfirmar();
    expect(colocar).not.toHaveBeenCalled();
    expect(revogadas).toEqual(['blob:nova']);
  });

  it('ao desistir, solta o endereço da foto nova e não coloca nada', () => {
    const confirmar = vi.fn();
    const colocar = vi.fn();
    perguntarTrocaDaFoto(confirmar, pronta(true), pergunta, colocar);
    confirmar.mock.calls[0][0].aoCancelar();
    expect(colocar).not.toHaveBeenCalled();
    expect(revogadas).toEqual(['blob:nova']);
  });
});
