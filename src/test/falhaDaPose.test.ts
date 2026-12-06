import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MSG_POSE_DEMOROU, MSG_POSE_SEM_MODELO, TEMPO_MAX_POSE_MS, TempoEsgotadoDaPose, comLimiteDeTempo, mensagemDaFalhaDaPose,
} from '@/lib/angular/falhaDaPose';

afterEach(() => { vi.useRealTimers(); });

/** Acompanha uma promessa sem esperar por ela: o teste confere "já terminou?" sem travar se o limite de tempo não funcionar. */
function rastrear<T>(p: Promise<T>) {
  const e = { feito: false, valor: undefined as T | undefined, erro: undefined as unknown };
  p.then((v) => { e.feito = true; e.valor = v; }, (er: unknown) => { e.feito = true; e.erro = er; });
  return e;
}

describe('comLimiteDeTempo', () => {
  it('o limite padrão é de 20 s', () => {
    expect(TEMPO_MAX_POSE_MS).toBe(20000);
  });

  it('devolve o valor quando a promessa termina a tempo e não deixa relógio pendurado', async () => {
    vi.useFakeTimers();
    const r = await comLimiteDeTempo(Promise.resolve('pronto'), 1000);
    expect(r).toBe('pronto');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('repassa o erro da própria promessa, sem trocar por "demorou" e sem relógio pendurado', async () => {
    vi.useFakeTimers();
    const erro = new Error('rede caiu');
    await expect(comLimiteDeTempo(Promise.reject(erro), 1000)).rejects.toBe(erro);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('se o tempo acaba, rejeita com TempoEsgotadoDaPose exatamente no limite', async () => {
    vi.useFakeTimers();
    const r = rastrear(comLimiteDeTempo(new Promise<string>(() => {}), 1000));
    await vi.advanceTimersByTimeAsync(999);
    expect(r.feito).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.feito).toBe(true);
    expect(r.erro).toBeInstanceOf(TempoEsgotadoDaPose);
  });

  it('sem informar o limite, usa os 20 s', async () => {
    vi.useFakeTimers();
    const r = rastrear(comLimiteDeTempo(new Promise<string>(() => {})));
    await vi.advanceTimersByTimeAsync(TEMPO_MAX_POSE_MS - 1);
    expect(r.feito).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.feito).toBe(true);
    expect(r.erro).toBeInstanceOf(TempoEsgotadoDaPose);
  });

  it('a promessa original que termina depois do limite não muda a resposta já dada', async () => {
    vi.useFakeTimers();
    let concluir: (v: string) => void = () => {};
    const lenta = new Promise<string>((ok) => { concluir = ok; });
    const r = rastrear(comLimiteDeTempo(lenta, 500));
    await vi.advanceTimersByTimeAsync(500);
    expect(r.feito).toBe(true);
    expect(r.erro).toBeInstanceOf(TempoEsgotadoDaPose);
    concluir('tarde');
    await expect(lenta).resolves.toBe('tarde');
  });
});

describe('mensagens da falha da pose', () => {
  it('demora e falta de modelo têm frases diferentes, e as duas mandam marcar à mão e tentar de novo', () => {
    expect(mensagemDaFalhaDaPose(new TempoEsgotadoDaPose())).toBe(MSG_POSE_DEMOROU);
    expect(mensagemDaFalhaDaPose(new Error('offline'))).toBe(MSG_POSE_SEM_MODELO);
    expect(mensagemDaFalhaDaPose(undefined)).toBe(MSG_POSE_SEM_MODELO);
    expect(MSG_POSE_DEMOROU).not.toBe(MSG_POSE_SEM_MODELO);
    for (const m of [MSG_POSE_DEMOROU, MSG_POSE_SEM_MODELO]) {
      expect(m).toContain('Marque os pontos à mão');
      expect(m).toContain('toque no botão das estrelinhas (Automático) para tentar de novo');
    }
    expect(MSG_POSE_DEMOROU).toContain('demorou demais');
    expect(MSG_POSE_SEM_MODELO).toContain('talvez sem internet');
  });

  it('o erro de tempo tem nome próprio e é um Error', () => {
    const e = new TempoEsgotadoDaPose();
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('TempoEsgotadoDaPose');
    expect(e.message).toBe('A marcação automática demorou demais.');
  });
});
