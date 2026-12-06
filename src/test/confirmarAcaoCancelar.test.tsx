import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useConfirmacao } from '@/components/angular/ConfirmarAcao';

function Tela({ aoConfirmar, aoCancelar }: { aoConfirmar: () => void; aoCancelar?: () => void }) {
  const { pedir, dialogo } = useConfirmacao();
  return (
    <>
      <button type="button" onClick={() => pedir({ titulo: 'Trocar?', texto: 'Apaga os pontos.', confirmar: 'Trocar', aoConfirmar, aoCancelar })}>perguntar</button>
      {dialogo}
    </>
  );
}

afterEach(cleanup);

async function perguntar() {
  fireEvent.click(screen.getByRole('button', { name: 'perguntar' }));
  return screen.findByRole('alertdialog');
}

describe('useConfirmacao: aoCancelar', () => {
  it('Cancelar chama aoCancelar uma vez e não confirma', async () => {
    const aoConfirmar = vi.fn(), aoCancelar = vi.fn();
    render(<Tela aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    fireEvent.click(within(await perguntar()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).not.toHaveBeenCalled();
  });

  it('Esc também conta como desistir', async () => {
    const aoConfirmar = vi.fn(), aoCancelar = vi.fn();
    render(<Tela aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    const caixa = await perguntar();
    fireEvent.keyDown(caixa, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).not.toHaveBeenCalled();
  });

  it('confirmar chama aoConfirmar e NÃO chama aoCancelar', async () => {
    const aoConfirmar = vi.fn(), aoCancelar = vi.fn();
    render(<Tela aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    fireEvent.click(within(await perguntar()).getByRole('button', { name: 'Trocar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
    expect(aoCancelar).not.toHaveBeenCalled();
  });

  it('depois de confirmar uma vez, desistir na vez seguinte volta a chamar aoCancelar', async () => {
    const aoConfirmar = vi.fn(), aoCancelar = vi.fn();
    render(<Tela aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    fireEvent.click(within(await perguntar()).getByRole('button', { name: 'Trocar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoCancelar).not.toHaveBeenCalled();
    fireEvent.click(within(await perguntar()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
  });

  it('sem aoCancelar, desistir continua funcionando como antes', async () => {
    const aoConfirmar = vi.fn();
    render(<Tela aoConfirmar={aoConfirmar} />);
    fireEvent.click(within(await perguntar()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aoConfirmar).not.toHaveBeenCalled();
  });
});
