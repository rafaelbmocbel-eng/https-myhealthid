// "Seus primeiros passos" mais curto (opção A, aprovada pelo Rafael): 4 passos principais com contagem "X de 4", texto de apoio só
// no passo da vez e uma linha "Mais para fazer" que agrupa questionários, exames e check-in. É só aparência: cada passo abre a
// mesma tela de antes e a ordem MyID → histórico clínico → contar o caso não muda.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import PrimeirosPassosCard, { type PassoDoInicio } from '@/components/paciente/PrimeirosPassosCard';

afterEach(cleanup);

const nucleo = (feitos: number): PassoDoInicio[] => [
  { done: feitos > 0, label: 'Cadastro completo', sub: 'Seus dados básicos', path: '/paciente/perfil' },
  { done: feitos > 1, label: 'Avaliação MyID', sub: 'Descubra seu perfil de saúde', path: '/paciente/questionarios' },
  { done: feitos > 2, label: 'Histórico clínico', sub: 'Doenças, cirurgias e traumas — monta seu avatar', path: '/paciente/questionarios?foco=historico' },
  { done: feitos > 3, label: 'Histórico de saúde', sub: 'Conte sua dor atual, por voz ou texto', path: '/paciente/historia' },
];

const extras = (feitos: boolean[] = [false, false, false]): PassoDoInicio[] => [
  { done: feitos[0], label: 'Questionários', curto: 'questionários', sub: 'PAR-Q+, nutricional e físico', path: '/paciente/questionarios?foco=plano' },
  { done: feitos[1], label: 'Exames presenciais', curto: 'exames', sub: 'Bioimpedância, pisada, dinamometria — com seu profissional', path: '/paciente/exames' },
  { done: feitos[2], label: 'Check-in da semana', curto: 'check-in', sub: '30 segundos: acompanhe sua evolução', path: '/paciente/checkin' },
];

const linha = (nome: string) => screen.getByText(nome).closest('button') as HTMLButtonElement;

describe('Primeiros passos: lista curta', () => {
  it('mostra "1 de 4" e só os 4 passos principais; os extras ficam fechados', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={vi.fn()} />);
    expect(screen.getByText('Seus primeiros passos')).toBeInTheDocument();
    expect(screen.getByLabelText('1 de 4 passos concluídos')).toHaveTextContent('1 de 4');
    for (const nome of ['Cadastro completo', 'Avaliação MyID', 'Histórico clínico', 'Histórico de saúde']) {
      expect(screen.getByText(nome)).toBeInTheDocument();
    }
    expect(screen.queryByText('Questionários')).toBeNull();
    expect(screen.queryByText('Exames presenciais')).toBeNull();
    expect(screen.queryByText('Check-in da semana')).toBeNull();
  });

  it('o texto de apoio aparece só no passo da vez, e a contagem acompanha o avanço', () => {
    const { rerender } = render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={vi.fn()} />);
    expect(screen.getByText('Descubra seu perfil de saúde')).toBeInTheDocument();
    expect(screen.queryByText('Doenças, cirurgias e traumas — monta seu avatar')).toBeNull();
    expect(screen.queryByText('Conte sua dor atual, por voz ou texto')).toBeNull();
    rerender(<PrimeirosPassosCard nucleo={nucleo(3)} extras={extras()} onAbrir={vi.fn()} />);
    expect(screen.getByLabelText('3 de 4 passos concluídos')).toBeInTheDocument();
    expect(screen.getByText('Conte sua dor atual, por voz ou texto')).toBeInTheDocument();
    expect(screen.queryByText('Descubra seu perfil de saúde')).toBeNull();
  });

  it('passo feito fica desabilitado e cinza, sem risco no texto; o resto abre a mesma tela de antes', () => {
    const onAbrir = vi.fn();
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={onAbrir} />);
    const feito = screen.getByText('Cadastro completo');
    expect(feito.closest('button')).toBeDisabled();
    expect(feito.className).not.toContain('line-through');
    expect(feito.className).toContain('text-muted-foreground');
    fireEvent.click(feito.closest('button') as HTMLButtonElement);
    expect(onAbrir).not.toHaveBeenCalled();

    fireEvent.click(linha('Avaliação MyID'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/questionarios');
    fireEvent.click(linha('Histórico clínico'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/questionarios?foco=historico');
    fireEvent.click(linha('Histórico de saúde'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/historia');
  });

  it('as linhas têm pelo menos 44 px de altura para o dedo acertar', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={vi.fn()} />);
    for (const nome of ['Cadastro completo', 'Avaliação MyID', 'Histórico clínico', 'Histórico de saúde']) {
      expect(linha(nome).className).toContain('min-h-[44px]');
    }
    expect(screen.getByRole('button', { name: /Mais para fazer/ }).className).toContain('min-h-[44px]');
  });
});

describe('Primeiros passos: "Mais para fazer"', () => {
  it('resume os pendentes em uma frase e conta quantos faltam', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={vi.fn()} />);
    const botao = screen.getByRole('button', { name: /Mais para fazer/ });
    expect(botao).toHaveTextContent('Questionários, exames e check-in');
    expect(within(botao).getByText('3')).toBeInTheDocument();
    expect(botao).toHaveAttribute('aria-expanded', 'false');
  });

  it('só lista os que ainda faltam no resumo e na contagem', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras([true, false, false])} onAbrir={vi.fn()} />);
    const botao = screen.getByRole('button', { name: /Mais para fazer/ });
    expect(botao).toHaveTextContent('Exames e check-in');
    expect(within(botao).getByText('2')).toBeInTheDocument();
  });

  it('com um só extra pendente, o resumo não ganha "e" nem vírgula', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras([true, true, false])} onAbrir={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Mais para fazer/ })).toHaveTextContent('Check-in');
  });

  it('sem o check-in na lista (cartão avulso na tela), o resumo cita só os dois que restam', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras().slice(0, 2)} onAbrir={vi.fn()} />);
    const botao = screen.getByRole('button', { name: /Mais para fazer/ });
    expect(botao).toHaveTextContent('Questionários e exames');
    expect(botao).not.toHaveTextContent(/check-in/i);
    expect(within(botao).getByText('2')).toBeInTheDocument();
  });

  it('com tudo feito, mostra "Tudo feito por aqui" e some a contagem', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras([true, true, true])} onAbrir={vi.fn()} />);
    const botao = screen.getByRole('button', { name: /Mais para fazer/ });
    expect(botao).toHaveTextContent('Tudo feito por aqui');
    expect(botao.querySelector('span')).toBeNull();
  });

  it('abre e fecha ao tocar, mostrando os três itens com o texto de apoio de sempre', () => {
    const onAbrir = vi.fn();
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras()} onAbrir={onAbrir} />);
    const botao = screen.getByRole('button', { name: /Mais para fazer/ });
    fireEvent.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(botao.getAttribute('aria-controls') as string)).not.toBeNull();
    expect(screen.getByText('PAR-Q+, nutricional e físico')).toBeInTheDocument();
    expect(screen.getByText('Bioimpedância, pisada, dinamometria — com seu profissional')).toBeInTheDocument();
    expect(screen.getByText('30 segundos: acompanhe sua evolução')).toBeInTheDocument();

    fireEvent.click(linha('Questionários'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/questionarios?foco=plano');
    fireEvent.click(linha('Exames presenciais'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/exames');
    fireEvent.click(linha('Check-in da semana'));
    expect(onAbrir).toHaveBeenLastCalledWith('/paciente/checkin');

    fireEvent.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Questionários')).toBeNull();
  });

  it('extra já feito aparece cinza e desabilitado quando a linha está aberta', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={extras([false, false, true])} onAbrir={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Mais para fazer/ }));
    const feito = screen.getByText('Check-in da semana');
    expect(feito.className).not.toContain('line-through');
    expect(feito.closest('button')).toBeDisabled();
  });

  it('sem nenhum extra, a linha "Mais para fazer" nem aparece', () => {
    render(<PrimeirosPassosCard nucleo={nucleo(1)} extras={[]} onAbrir={vi.fn()} />);
    expect(screen.queryByText('Mais para fazer')).toBeNull();
  });
});
