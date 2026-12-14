import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ mutate: vi.fn(), nota: null as unknown }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({
  useLaudoDaSessao: () => ({ nota: h.nota, carregando: false, erroAoCarregar: false, salvar: { mutate: h.mutate, isPending: false } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import LaudoPorRegiao from '@/components/angular/LaudoPorRegiao';

const posicoes = [{ posicao: 'frente' as const, foto: 'data:image/png;base64,AAAA', medidas: [{ id: 'cabeca', graus: 3.4, texto: 'Cabeça a 3,4° da horizontal, lado direito mais baixo.' }] }];

afterEach(() => { cleanup(); h.mutate.mockReset(); h.nota = null; });

describe('Laudo por região (tela do profissional)', () => {
  it('mostra a foto, a classificação e as hipóteses; começa pendente e sem liberar', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByRole('img', { name: /frente com as marcações/i })).toBeInTheDocument();
    expect(screen.getByText('Cabeça')).toBeInTheDocument();
    expect(screen.getByText('Leve')).toBeInTheDocument();
    expect(screen.getByText(/Tudo aqui são possibilidades/)).toBeInTheDocument();
    expect(screen.getByText(/Confirmar no exame físico:/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Liberar laudo revisado/ })).toBeDisabled();
  });

  it('confirmar salva a revisão e libera o botão; liberar manda só o confirmado', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Confirmado$/ }));
    expect(h.mutate).toHaveBeenCalledTimes(1);
    expect(h.mutate.mock.calls[0][0].revisao['frente:cabeca']).toMatchObject({ estado: 'confirmado', mostrarCliente: true });
    const liberar = screen.getByRole('button', { name: /Liberar laudo revisado/ });
    expect(liberar).toBeEnabled();
    fireEvent.click(liberar);
    const enviado = h.mutate.mock.calls[1][0];
    expect(enviado.liberado.itens).toHaveLength(1);
    expect(enviado.liberado.itens[0]).toMatchObject({ regiao: 'Cabeça', nivel: 'leve' });
  });

  it('editar o texto troca o que o cliente vai ler', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    fireEvent.click(screen.getByRole('button', { name: /Editar texto/ }));
    fireEvent.change(screen.getByLabelText(/Achado \(o que o cliente lê\)/), { target: { value: 'Cabeça um pouco de lado.' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar texto/ }));
    expect(h.mutate.mock.calls[0][0].revisao['frente:cabeca'].achado).toBe('Cabeça um pouco de lado.');
    expect(screen.getByText('Cabeça um pouco de lado.')).toBeInTheDocument();
  });

  it('sem paciente não grava nada', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={null} pacienteId={null} sessaoId="s1" userId="u1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Confirmado$/ }));
    expect(h.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(/Escolha o paciente/)).toBeInTheDocument();
  });
});
