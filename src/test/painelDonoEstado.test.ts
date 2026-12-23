import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  listFactors: vi.fn(),
  challengeAndVerify: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { mfa: { listFactors: h.listFactors, challengeAndVerify: h.challengeAndVerify, enroll: h.enroll, unenroll: h.unenroll } } },
}));

import { decidirTela, lerEstadoDoPainel, textoDeTempoRestante } from '@/admin/painelEstado';
import {
  agruparChave, ativarCelular, confirmarCodigo, desenhoParaImagem, limparCodigo, listarCelulares, prepararCelular, removerCelular,
} from '@/admin/celulares';

const dono = (extra: Record<string, unknown> = {}) => lerEstadoDoPainel({ dono: true, codigo_valido: false, segundos_restantes: 0, ...extra });

describe('lerEstadoDoPainel', () => {
  it('entende a resposta do banco', () => {
    expect(lerEstadoDoPainel({ dono: true, codigo_valido: true, segundos_restantes: 1500 })).toEqual({ dono: true, codigoValido: true, segundosRestantes: 1500 });
    expect(lerEstadoDoPainel({ dono: false })).toEqual({ dono: false, codigoValido: false, segundosRestantes: 0 });
  });

  it('qualquer coisa fora do formato fecha o painel (null), nunca abre', () => {
    expect(lerEstadoDoPainel(null)).toBeNull();
    expect(lerEstadoDoPainel('texto')).toBeNull();
    expect(lerEstadoDoPainel({})).toBeNull();
    expect(lerEstadoDoPainel({ dono: 'sim', codigo_valido: true })).toBeNull();
  });

  it('código válido só conta para quem é o dono, e segundos estranhos viram zero', () => {
    expect(lerEstadoDoPainel({ dono: false, codigo_valido: true, segundos_restantes: 900 })?.codigoValido).toBe(false);
    expect(lerEstadoDoPainel({ dono: true, codigo_valido: true, segundos_restantes: -5 })?.segundosRestantes).toBe(0);
    expect(lerEstadoDoPainel({ dono: true, codigo_valido: true, segundos_restantes: 'x' })?.segundosRestantes).toBe(0);
  });
});

describe('decidirTela', () => {
  const base = { carregando: false, temSessao: true, estado: dono(), celulares: 1 };

  it('sem login: entrada; esperando resposta: carregando', () => {
    expect(decidirTela({ ...base, temSessao: false, estado: null })).toBe('entrada');
    expect(decidirTela({ ...base, carregando: true })).toBe('carregando');
  });

  it('conta que não é a do dono vê "sem acesso", mesmo com código', () => {
    expect(decidirTela({ ...base, estado: lerEstadoDoPainel({ dono: false }) })).toBe('sem-acesso');
  });

  it('dono sem celular cadastrado cadastra o primeiro; com celular, digita o código', () => {
    expect(decidirTela({ ...base, celulares: 0 })).toBe('primeira-vez');
    expect(decidirTela({ ...base, celulares: 2 })).toBe('codigo');
  });

  it('enquanto não se sabe quantos celulares há, espera (não mostra o cadastro por engano)', () => {
    expect(decidirTela({ ...base, celulares: null })).toBe('carregando');
  });

  it('só o código válido (confirmado pelo banco) abre o painel', () => {
    expect(decidirTela({ ...base, estado: dono({ codigo_valido: true, segundos_restantes: 600 }) })).toBe('painel');
    expect(decidirTela({ ...base, estado: dono({ codigo_valido: false }) })).toBe('codigo');
  });

  it('sem resposta do banco (estado null) com login: volta para a entrada, nunca para o painel', () => {
    expect(decidirTela({ ...base, estado: null })).toBe('entrada');
  });
});

describe('textoDeTempoRestante', () => {
  it('fala em minutos, arredondando para cima', () => {
    expect(textoDeTempoRestante(1500)).toBe('fecha em 25 min');
    expect(textoDeTempoRestante(1441)).toBe('fecha em 25 min');
    expect(textoDeTempoRestante(61)).toBe('fecha em 2 min');
    expect(textoDeTempoRestante(30)).toBe('fecha em menos de 1 min');
    expect(textoDeTempoRestante(0)).toBe('fechando');
  });
});

describe('código do celular', () => {
  beforeEach(() => {
    Object.values(h).forEach((f) => f.mockReset());
  });

  it('limparCodigo deixa só os 6 números; agruparChave separa de 4 em 4', () => {
    expect(limparCodigo(' 123 456 789')).toBe('123456');
    expect(limparCodigo('abc')).toBe('');
    expect(agruparChave('J5KQ7M2DXW4TB9RA')).toBe('J5KQ 7M2D XW4T B9RA');
  });

  it('desenhoParaImagem aceita o SVG solto ou já codificado e deixa outros formatos como estão', () => {
    const esperado = 'data:image/svg+xml;charset=utf-8,%3Csvg%20a%3D%221%22%2F%3E';
    expect(desenhoParaImagem('data:image/svg+xml;utf-8,<svg a="1"/>')).toBe(esperado);
    expect(desenhoParaImagem('data:image/svg+xml;utf-8,%3Csvg%20a%3D%221%22%2F%3E')).toBe(esperado);
    expect(desenhoParaImagem('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(desenhoParaImagem('data:image/svg+xml;base64,AAAA')).toBe('data:image/svg+xml;base64,AAAA');
  });

  it('listarCelulares devolve só os celulares já confirmados (totp)', async () => {
    h.listFactors.mockResolvedValue({ data: { all: [], totp: [{ id: 'f1', friendly_name: 'Principal', created_at: '2026-12-01T10:00:00Z' }] }, error: null });
    expect(await listarCelulares()).toEqual([{ id: 'f1', nome: 'Principal', criadoEm: '2026-12-01T10:00:00Z' }]);
  });

  it('com dois celulares, o código vale se bater com qualquer um (tenta um por vez)', async () => {
    h.challengeAndVerify.mockResolvedValueOnce({ data: null, error: { message: 'Invalid TOTP code entered', status: 422 } }).mockResolvedValueOnce({ data: {}, error: null });
    const celulares = [{ id: 'a', nome: 'A', criadoEm: '' }, { id: 'b', nome: 'B', criadoEm: '' }];
    expect(await confirmarCodigo('123 456', celulares)).toEqual({ ok: true, mensagem: '' });
    expect(h.challengeAndVerify).toHaveBeenNthCalledWith(1, { factorId: 'a', code: '123456' });
    expect(h.challengeAndVerify).toHaveBeenNthCalledWith(2, { factorId: 'b', code: '123456' });
  });

  it('código errado: mensagem em português, sem detalhes do servidor', async () => {
    h.challengeAndVerify.mockResolvedValue({ data: null, error: { message: 'Invalid TOTP code entered', status: 422 } });
    const resultado = await confirmarCodigo('000000', [{ id: 'a', nome: 'A', criadoEm: '' }]);
    expect(resultado.ok).toBe(false);
    expect(resultado.mensagem).toMatch(/Código incorreto ou vencido/);
    expect(resultado.mensagem).not.toMatch(/TOTP/);
  });

  it('código incompleto nem chega ao servidor', async () => {
    const resultado = await confirmarCodigo('123', [{ id: 'a', nome: 'A', criadoEm: '' }]);
    expect(resultado).toEqual({ ok: false, mensagem: 'Digite os 6 números do código.' });
    expect(h.challengeAndVerify).not.toHaveBeenCalled();
  });

  it('limite de tentativas: para de insistir e avisa para esperar', async () => {
    h.challengeAndVerify.mockResolvedValue({ data: null, error: { message: 'rate', status: 429 } });
    const celulares = [{ id: 'a', nome: 'A', criadoEm: '' }, { id: 'b', nome: 'B', criadoEm: '' }];
    const resultado = await confirmarCodigo('123456', celulares);
    expect(resultado.mensagem).toMatch(/Espere um minuto/);
    expect(h.challengeAndVerify).toHaveBeenCalledTimes(1);
  });

  it('prepararCelular apaga cadastros que ninguém terminou e devolve o desenho e a chave', async () => {
    h.listFactors.mockResolvedValue({ data: { all: [{ id: 'velho', status: 'unverified' }, { id: 'ok', status: 'verified' }], totp: [] }, error: null });
    h.unenroll.mockResolvedValue({ data: {}, error: null });
    h.enroll.mockResolvedValue({ data: { id: 'novo', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCD' } }, error: null });
    expect(await prepararCelular()).toEqual({ fatorId: 'novo', desenho: 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E', chave: 'ABCD' });
    expect(h.unenroll).toHaveBeenCalledTimes(1);
    expect(h.unenroll).toHaveBeenCalledWith({ factorId: 'velho' });
    expect(h.enroll).toHaveBeenCalledWith(expect.objectContaining({ factorType: 'totp' }));
  });

  it('ativarCelular confirma com o código; removerCelular falha com mensagem clara', async () => {
    h.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    expect((await ativarCelular('novo', '654 321')).ok).toBe(true);
    expect(h.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'novo', code: '654321' });
    h.unenroll.mockResolvedValue({ data: null, error: { message: 'x' } });
    await expect(removerCelular('a')).rejects.toThrow('Não consegui remover este celular');
  });
});
