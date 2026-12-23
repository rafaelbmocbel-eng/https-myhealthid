import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import MarcaProfissional, { CLASSE_PROFISSIONAL } from '@/components/MarcaProfissional';

const ler = (caminho: string) => readFileSync(resolve(process.cwd(), caminho), 'utf8');

afterEach(() => { cleanup(); document.body.className = ''; });

describe('MarcaProfissional', () => {
  it('põe a marca no body enquanto está na tela e tira ao sair', () => {
    const { unmount } = render(<MarcaProfissional />);
    expect(document.body.classList.contains(CLASSE_PROFISSIONAL)).toBe(true);
    unmount();
    expect(document.body.classList.contains(CLASSE_PROFISSIONAL)).toBe(false);
  });

  it('com duas telas montadas a marca só sai quando a última sai (troca de rota não pisca)', () => {
    const a = render(<MarcaProfissional />);
    const b = render(<MarcaProfissional />);
    a.unmount();
    expect(document.body.classList.contains(CLASSE_PROFISSIONAL)).toBe(true);
    b.unmount();
    expect(document.body.classList.contains(CLASSE_PROFISSIONAL)).toBe(false);
  });

  it('não mexe nas outras classes do body', () => {
    document.body.classList.add('outra');
    const { unmount } = render(<MarcaProfissional />);
    unmount();
    expect(document.body.classList.contains('outra')).toBe(true);
  });
});

describe('quem leva a marca', () => {
  it('a trava das rotas do profissional monta a marca (vale também para Admin, Controle CASSI e janelas fora da tela)', () => {
    const guarda = ler('src/components/PatientGuard.tsx');
    expect(guarda).toMatch(/import MarcaProfissional from '\.\/MarcaProfissional'/);
    expect(guarda).toMatch(/<MarcaProfissional \/>/);
  });

  it('o portal do cliente não usa a marca', () => {
    for (const arquivo of ['src/components/paciente/PacienteLayout.tsx', 'src/main-paciente.tsx']) {
      expect(ler(arquivo), arquivo).not.toMatch(/MarcaProfissional|app-profissional/);
    }
  });
});
