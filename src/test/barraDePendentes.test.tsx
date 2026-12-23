import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BarraDePendentes, type PendenteDaBarra } from '@/components/agenda/BarraDePendentes';

const helena: PendenteDaBarra = { id: 'a1', nome: 'Helena Prado', hora: '13:00', quando: 'terça-feira, 22 de dez às 13:00' };
const bruno: PendenteDaBarra = { id: 'a2', nome: 'Bruno Camargo', hora: '15:00', quando: 'terça-feira, 22 de dez às 15:00' };

function montar(pendentes: PendenteDaBarra[], ocupadoId: string | null = null) {
  const acoes = { onConfirmar: vi.fn(), onConfirmarWhatsApp: vi.fn(), onRecusar: vi.fn() };
  render(<BarraDePendentes pendentes={pendentes} ocupadoId={ocupadoId} {...acoes} />);
  return acoes;
}

afterEach(cleanup);

describe('BarraDePendentes', () => {
  it('não mostra nada quando não há pendentes', () => {
    montar([]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('com um pendente resume "nome · hora"', () => {
    montar([helena]);
    const barra = screen.getByRole('button', { name: /1 pendente/ });
    expect(barra).toHaveTextContent('Helena Prado · 13:00');
  });

  it('com vários resume o primeiro e conta os outros', () => {
    montar([helena, bruno]);
    const barra = screen.getByRole('button', { name: /2 pendentes/ });
    expect(barra).toHaveTextContent('Helena Prado e mais 1');
  });

  it('a folha lista cada pessoa e cada botão chama a ação do pedido certo', async () => {
    const acoes = montar([helena, bruno]);
    fireEvent.click(screen.getByRole('button', { name: /2 pendentes/ }));
    const folha = await screen.findByRole('dialog');
    const itens = within(folha).getAllByRole('listitem');
    expect(itens).toHaveLength(2);

    fireEvent.click(within(itens[1]).getByRole('button', { name: /Confirmar \+ WhatsApp/ }));
    expect(acoes.onConfirmarWhatsApp).toHaveBeenCalledWith('a2');
    fireEvent.click(within(itens[0]).getByRole('button', { name: /^Confirmar$/ }));
    expect(acoes.onConfirmar).toHaveBeenCalledWith('a1');
    fireEvent.click(within(itens[0]).getByRole('button', { name: /Recusar/ }));
    expect(acoes.onRecusar).toHaveBeenCalledWith('a1');
  });

  it('enquanto um pedido está sendo processado os botões dele ficam desligados', async () => {
    montar([helena, bruno], 'a1');
    fireEvent.click(screen.getByRole('button', { name: /2 pendentes/ }));
    const itens = within(await screen.findByRole('dialog')).getAllByRole('listitem');
    within(itens[0]).getAllByRole('button').forEach(b => expect(b).toBeDisabled());
    within(itens[1]).getAllByRole('button').forEach(b => expect(b).toBeEnabled());
  });

  it('a barra só existe no celular estreito (some a partir de 640px)', () => {
    montar([helena]);
    expect(screen.getByRole('button', { name: /1 pendente/ }).parentElement!.className).toMatch(/sm:hidden/);
  });
});
