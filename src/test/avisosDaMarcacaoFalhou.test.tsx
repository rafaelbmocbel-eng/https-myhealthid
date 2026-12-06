import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AvisosDaMarcacao } from '@/components/angular/SessaoVistas';
import type { SugestaoGuardada } from '@/hooks/useSessaoPostural';

afterEach(cleanup);

const mostrar = (s: SugestaoGuardada | null) => render(<AvisosDaMarcacao sugestao={s} inverterDE={false} temPontosDoModelo={false} aoInverter={vi.fn()} ocupado={false} />);
const base: SugestaoGuardada = { avisos: [], descartados: [], origens: {}, marcadas: 0 };

describe('AvisosDaMarcacao quando o modelo nem rodou', () => {
  it('não diz que o modelo "não marcou nenhuma medida": mostra só o aviso da causa', () => {
    mostrar({ ...base, falhou: true, avisos: ['A marcação automática demorou demais (a internet pode estar lenta). Marque os pontos à mão ou toque no botão das estrelinhas (Automático) para tentar de novo.'] });
    const painel = screen.getByTestId('avisos-marcacao');
    expect(painel).not.toHaveTextContent('O modelo não marcou nenhuma medida');
    expect(painel).toHaveTextContent('A marcação automática demorou demais');
  });

  it('quando o modelo rodou e não achou nada, a frase continua', () => {
    mostrar({ ...base, avisos: ['Não achei o corpo na foto. Marque os pontos à mão.'] });
    const painel = screen.getByTestId('avisos-marcacao');
    expect(painel).toHaveTextContent('O modelo não marcou nenhuma medida nesta foto.');
    expect(painel).toHaveTextContent('Não achei o corpo na foto.');
  });

  it('quando o modelo marcou, mostra quantas', () => {
    mostrar({ ...base, marcadas: 3 });
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('Marquei 3 medida(s) com o modelo de pose.');
  });

  it('sem sugestão nenhuma não mostra nada', () => {
    mostrar(null);
    expect(screen.queryByTestId('avisos-marcacao')).toBeNull();
  });
});
