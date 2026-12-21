import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RetornoQuestionario, { type RetornoDoQuestionario } from '@/components/paciente/RetornoQuestionario';

const h = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
}));

function montar(retorno: RetornoDoQuestionario, extras: { proximo?: RetornoDoQuestionario['instrumento'] | null } = {}) {
  const onFechar = vi.fn();
  const onProximo = vi.fn();
  const r = render(
    <MemoryRouter>
      <RetornoQuestionario retorno={retorno} proximo={extras.proximo ?? null} onProximo={onProximo} onFechar={onFechar} />
    </MemoryRouter>,
  );
  return { ...r, onFechar, onProximo };
}

beforeEach(() => h.navigate.mockReset());
afterEach(cleanup);

describe('retorno dos outros questionários', () => {
  it('dor com melhora mais lenta (SBST médio): texto cita fisioterapeuta ou médico e o botão leva à Fisioterapia', () => {
    const { onFechar } = montar({ instrumento: 'sbst', escore: 5, classificacao: 'medio_risco' });
    expect(screen.getByText('Melhora pode demorar mais')).toBeTruthy();
    expect(screen.getByText(/Um fisioterapeuta ou médico pode avaliar com você/)).toBeTruthy();
    expect(screen.queryByText(/risco/i)).toBeNull();
    expect(screen.queryByText(/CVV/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Encontrar um profissional de Fisioterapia/ }));
    expect(onFechar).toHaveBeenCalled();
    expect(h.navigate).toHaveBeenCalledWith('/paciente/profissionais?categoria=Fisioterapia&origem=mapa');
  });

  it('SBST de chance baixa leva ao mapa, sem botão de profissional', () => {
    montar({ instrumento: 'sbst', escore: 2, classificacao: 'baixo_risco' });
    expect(screen.getByText('Boa chance de melhora')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Encontrar um profissional/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver meu mapa' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/mapa');
  });

  it('PHQ-4 na faixa mais alta: nome suave, aviso com 188 e 192 e botão de Psicologia', () => {
    montar({ instrumento: 'phq4', escore: 10, classificacao: 'grave' });
    expect(screen.getByText('Sintomas acentuados')).toBeTruthy();
    expect(screen.queryByText(/graves/)).toBeNull();
    expect(screen.getByText(/ligue para o CVV no/)).toBeTruthy();
    expect(screen.getByText('188')).toBeTruthy();
    expect(screen.getByText('192')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Encontrar um profissional de Psicologia/ })).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('de 12')).toBeTruthy();
  });

  it('PHQ-4 moderado não mostra o aviso', () => {
    montar({ instrumento: 'phq4', escore: 7, classificacao: 'moderado' });
    expect(screen.queryByText(/ligue para o CVV/)).toBeNull();
  });

  it('PSFS: nota com vírgula, sem barra de faixas, e "Na última vez" também com vírgula', () => {
    const { container } = montar({
      instrumento: 'psfs', escore: 5.7, classificacao: 'funcao_moderada', anterior: { escore: 4.5, data: '01/12' },
    });
    expect(screen.getByText('5,7')).toBeTruthy();
    expect(screen.getByText('de 10')).toBeTruthy();
    expect(screen.getByText('Algumas dificuldades')).toBeTruthy();
    expect(screen.getByText(/Na última vez, em 01\/12, você tinha 4,5 pontos\./)).toBeTruthy();
    expect(container.querySelectorAll('i')).toHaveLength(0);
  });

  it('IPAQ: sem número, nome suave e botão de Educação Física', () => {
    montar({ instrumento: 'ipaq', escore: 3, classificacao: 'sedentario' });
    expect(screen.getByText('Muito pouco ativo')).toBeTruthy();
    expect(screen.queryByText(/^de /)).toBeNull();
    expect(screen.getByRole('button', { name: /Encontrar um profissional de Educação Física/ })).toBeTruthy();
  });

  it('ISI com muita dificuldade: nome suave, texto sem palavra que assusta, barra de faixas marcada', () => {
    const { container } = montar({ instrumento: 'isi', escore: 24, classificacao: 'insonia_grave' });
    expect(screen.getByText('Sono bastante prejudicado')).toBeTruthy();
    expect(screen.getByText(/Você marcou bastante dificuldade com o sono/)).toBeTruthy();
    expect(screen.queryByText(/grave|crític/i)).toBeNull();
    expect(container.querySelectorAll('i')).toHaveLength(4);
  });

  it('PAR-Q+ liberado: sem número, texto sem "alerta" e próximo questionário quando há fila', () => {
    const { onProximo } = montar({ instrumento: 'parq', escore: 0, classificacao: 'liberado' }, { proximo: 'psfs' });
    expect(screen.getByText('Liberado para exercício')).toBeTruthy();
    expect(screen.queryByText(/alerta/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Próximo: Escala Funcional/ }));
    expect(onProximo).toHaveBeenCalledWith('psfs');
  });

  it('todos os retornos trazem a frase de triagem', () => {
    montar({ instrumento: 'whoqol', escore: 62, classificacao: 'qv_moderada' });
    expect(screen.getByText('Isto é uma triagem para orientar o cuidado. Não é um diagnóstico.')).toBeTruthy();
  });
});
