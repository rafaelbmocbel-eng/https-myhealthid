import { describe, expect, it } from 'vitest';
import { SEM_SUPORTE_DE_CAMERA, mensagemDaCamera } from '@/lib/angular/erroDaCamera';

const erro = (name: string) => Object.assign(new Error('x'), { name });

describe('mensagemDaCamera', () => {
  it('permissão negada ou bloqueio: diz que a câmera está bloqueada e como liberar', () => {
    for (const nome of ['NotAllowedError', 'SecurityError']) {
      expect(mensagemDaCamera(erro(nome))).toBe('A câmera está bloqueada. Libere o acesso à câmera nas configurações do navegador ou do app, ou escolha a foto da galeria.');
    }
  });

  it('sem câmera no aparelho', () => {
    expect(mensagemDaCamera(erro('NotFoundError'))).toBe('Não achei uma câmera neste aparelho. Escolha a foto da galeria.');
  });

  it('câmera em uso por outro app', () => {
    expect(mensagemDaCamera(erro('NotReadableError'))).toBe('A câmera está em uso por outro app. Feche o outro app ou escolha a foto da galeria.');
  });

  it('navegador sem getUserMedia', () => {
    expect(mensagemDaCamera(erro(SEM_SUPORTE_DE_CAMERA))).toBe('Este navegador não abre a câmera pelo app. Escolha a foto da galeria.');
    expect(SEM_SUPORTE_DE_CAMERA).toBe('SemSuporteDeCamera');
  });

  it('qualquer outra falha tem frase própria; todas apontam a galeria', () => {
    const generica = 'Não consegui abrir a câmera. Tente de novo ou escolha a foto da galeria.';
    expect(mensagemDaCamera(erro('AbortError'))).toBe(generica);
    expect(mensagemDaCamera(erro('OverconstrainedError'))).toBe(generica);
    expect(mensagemDaCamera(new Error('sem nome especial'))).toBe(generica);
    expect(mensagemDaCamera(undefined)).toBe(generica);
    expect(mensagemDaCamera(null)).toBe(generica);
    expect(mensagemDaCamera('texto solto')).toBe(generica);
    expect(mensagemDaCamera({ semNome: true })).toBe(generica);
    for (const nome of ['NotAllowedError', 'NotFoundError', 'NotReadableError', SEM_SUPORTE_DE_CAMERA, 'Outro']) {
      expect(mensagemDaCamera(erro(nome))).toContain('galeria');
    }
  });

  it('as quatro causas dão quatro frases diferentes', () => {
    const frases = ['NotAllowedError', 'NotFoundError', 'NotReadableError', SEM_SUPORTE_DE_CAMERA, 'Outro'].map((n) => mensagemDaCamera(erro(n)));
    expect(new Set(frases).size).toBe(5);
  });
});
