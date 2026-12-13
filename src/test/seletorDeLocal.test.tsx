import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SeletorDeLocal } from '@/components/agenda/SeletorDeLocal';
import type { LocalClinica } from '@/lib/clinica/locais';

const L = (id: string, nome: string, ativo = true): LocalClinica => ({ id, clinica_id: 'c1', nome, endereco: null, ativo });
const CENTRO = L('l1', 'Centro');
const SUL = L('l2', 'Zona Sul');
const ANTIGO = L('l9', 'Filial antiga', false);

afterEach(cleanup);

describe('Agenda: escolha do local do atendimento', () => {
  it('quem atende sozinho (sem locais) não vê o campo', () => {
    const { container } = render(<SeletorDeLocal disponiveis={[]} todos={[]} valor="" aoMudar={() => undefined} exigido />);
    expect(container).toBeEmptyDOMElement();
  });

  it('mostra um botão por local, marca o escolhido e devolve o id ao tocar', () => {
    const aoMudar = vi.fn();
    render(<SeletorDeLocal disponiveis={[CENTRO, SUL]} todos={[CENTRO, SUL]} valor="l1" aoMudar={aoMudar} exigido />);
    expect(screen.getByRole('button', { name: 'Centro' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Zona Sul' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Zona Sul' }));
    expect(aoMudar).toHaveBeenCalledWith('l2');
  });

  it('tocar no local já escolhido limpa a escolha', () => {
    const aoMudar = vi.fn();
    render(<SeletorDeLocal disponiveis={[CENTRO, SUL]} todos={[CENTRO, SUL]} valor="l1" aoMudar={aoMudar} exigido />);
    fireEvent.click(screen.getByRole('button', { name: 'Centro' }));
    expect(aoMudar).toHaveBeenCalledWith('');
  });

  it('com vários locais o rótulo leva o asterisco; com um só, ou em bloqueio de agenda, não', () => {
    const { rerender } = render(<SeletorDeLocal disponiveis={[CENTRO, SUL]} todos={[CENTRO, SUL]} valor="" aoMudar={() => undefined} exigido />);
    expect(screen.getByText('Local *')).toBeInTheDocument();
    rerender(<SeletorDeLocal disponiveis={[CENTRO]} todos={[CENTRO]} valor="" aoMudar={() => undefined} exigido />);
    expect(screen.getByText('Local')).toBeInTheDocument();
    rerender(<SeletorDeLocal disponiveis={[CENTRO, SUL]} todos={[CENTRO, SUL]} valor="" aoMudar={() => undefined} exigido={false} />);
    expect(screen.getByText('Local')).toBeInTheDocument();
  });

  it('agendamento antigo num local que já não está entre as opções continua mostrando o local dele', () => {
    render(<SeletorDeLocal disponiveis={[CENTRO]} todos={[CENTRO, ANTIGO]} valor="l9" aoMudar={() => undefined} exigido />);
    expect(screen.getByRole('button', { name: 'Filial antiga (desativado)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Centro' })).toHaveAttribute('aria-pressed', 'false');
  });
});
