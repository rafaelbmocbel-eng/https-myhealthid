import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  equipe: null as unknown,
  userId: 'u-admin',
  toast: vi.fn(),
  chamadas: [] as Array<{ nome: string; args: Record<string, unknown> | undefined }>,
  erros: {} as Record<string, string>,
  segurar: null as Promise<void> | null,
  depoisDoRpc: null as (() => void) | null,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.chamadas.push({ nome, args });
      if (nome === 'minha_clinica_equipe') return Promise.resolve({ data: h.equipe, error: null });
      const responder = () => {
        if (h.erros[nome]) return { data: null, error: new Error(h.erros[nome]) };
        h.depoisDoRpc?.();
        return { data: null, error: null };
      };
      if (h.segurar && nome === 'definir_administrador_atende') return h.segurar.then(responder);
      return Promise.resolve(responder());
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';

const membros = [
  { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Rafael Admin', email: 'admin@teste.invalid' },
  { id: 'm-b', user_id: 'u-b', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Beatriz', email: 'b@teste.invalid' },
];
const equipe = (clinica: Record<string, unknown>) => ({
  clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: true, vagas_em_uso: 2, vagas_reservadas: 0, plano_ativo: true, dono_atende: true, ...clinica },
  membros,
  convites: [],
});
const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const chamada = (nome: string) => h.chamadas.find((c) => c.nome === nome);
const textoAtende = 'Você também atende como profissional: ocupa uma vaga e vê o histórico clínico dos clientes da clínica.';
const textoAdministrativo = 'Conta administrativa: você cuida do financeiro, da agenda e da equipe, mas não vê o histórico clínico dos clientes e não ocupa vaga.';

beforeEach(() => {
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {}, scrollIntoView: () => {} });
  h.toast.mockReset();
  h.userId = 'u-admin';
  h.chamadas = [];
  h.erros = {};
  h.segurar = null;
  h.depoisDoRpc = null;
  h.equipe = equipe({});
  h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
  h.banco.falharEscritaQuando(() => false);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Minha Clínica: o administrador também atende?', () => {
  describe('ao criar a clínica', () => {
    beforeEach(() => { h.equipe = null; });

    it('começa marcado como "também atendo" e diz o que isso significa', async () => {
      abrir();
      const caixa = await screen.findByTestId('escolha-atende');
      expect(within(caixa).getByRole('switch')).toBeChecked();
      expect(caixa).toHaveTextContent(textoAtende);
    });

    it('criar sem mexer manda p_atende verdadeiro', async () => {
      abrir();
      fireEvent.change(await screen.findByPlaceholderText('Nome da clínica'), { target: { value: 'Minha Clínica' } });
      fireEvent.click(screen.getByRole('button', { name: 'Criar clínica' }));
      await waitFor(() => expect(chamada('criar_minha_clinica')?.args).toEqual({ p_nome: 'Minha Clínica', p_atende: true }));
    });

    it('desmarcar vira conta administrativa, explica e manda p_atende falso', async () => {
      abrir();
      const caixa = await screen.findByTestId('escolha-atende');
      fireEvent.click(within(caixa).getByRole('switch'));
      expect(within(caixa).getByRole('switch')).not.toBeChecked();
      expect(caixa).toHaveTextContent(textoAdministrativo);
      expect(caixa).not.toHaveTextContent('ocupa uma vaga e vê o histórico');
      fireEvent.change(screen.getByPlaceholderText('Nome da clínica'), { target: { value: 'Clínica Administrada' } });
      fireEvent.click(screen.getByRole('button', { name: 'Criar clínica' }));
      await waitFor(() => expect(chamada('criar_minha_clinica')?.args).toEqual({ p_nome: 'Clínica Administrada', p_atende: false }));
    });
  });

  describe('administrador que atende', () => {
    it('mostra o interruptor ligado e o texto do que isso significa', async () => {
      abrir();
      const cartao = await screen.findByTestId('atendimento-do-administrador');
      expect(within(cartao).getByRole('switch')).toBeChecked();
      expect(within(cartao).getByTestId('texto-atendimento-administrador')).toHaveTextContent(textoAtende);
      expect(screen.queryByText('Só administração')).toBeNull();
    });

    it('desligar chama a função com p_atende falso e avisa que virou conta administrativa', async () => {
      abrir();
      const cartao = await screen.findByTestId('atendimento-do-administrador');
      fireEvent.click(within(cartao).getByRole('switch'));
      await waitFor(() => expect(chamada('definir_administrador_atende')?.args).toEqual({ p_atende: false }));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Conta administrativa ativada', description: textoAdministrativo }));
    });

    it('enquanto salva, o interruptor fica travado e um segundo clique não chama de novo', async () => {
      let liberar!: () => void;
      h.segurar = new Promise<void>((resolve) => { liberar = resolve; });
      abrir();
      const chave = () => within(screen.getByTestId('atendimento-do-administrador')).getByRole('switch');
      await screen.findByTestId('atendimento-do-administrador');
      fireEvent.click(chave());
      await waitFor(() => expect(chave()).toBeDisabled());
      fireEvent.click(chave());
      expect(h.chamadas.filter((c) => c.nome === 'definir_administrador_atende')).toHaveLength(1);
      liberar();
      await waitFor(() => expect(chave()).not.toBeDisabled());
    });

    it('depois de salvar, recarrega a equipe e o cartão mostra o novo estado', async () => {
      abrir();
      const cartao = await screen.findByTestId('atendimento-do-administrador');
      const cargas = () => h.chamadas.filter((c) => c.nome === 'minha_clinica_equipe').length;
      const antes = cargas();
      h.depoisDoRpc = () => { h.equipe = equipe({ dono_atende: false, vagas_em_uso: 1 }); };
      fireEvent.click(within(cartao).getByRole('switch'));
      await waitFor(() => expect(screen.getByText('Só administração')).toBeInTheDocument());
      expect(cargas()).toBeGreaterThan(antes);
      expect(within(screen.getByTestId('atendimento-do-administrador')).getByRole('switch')).not.toBeChecked();
      expect(screen.getByText(/1 de 20 vagas de profissional em uso/)).toBeInTheDocument();
    });

    it('com clientes sob a responsabilidade dele, mostra o motivo em português', async () => {
      h.erros.definir_administrador_atende = 'administrador_tem_clientes';
      abrir();
      fireEvent.click(within(await screen.findByTestId('atendimento-do-administrador')).getByRole('switch'));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
        title: 'Não foi possível mudar',
        description: 'Você ainda é responsável por clientes. Passe os clientes a outro profissional (em "Passar clientes", nesta tela) antes de deixar de atender.',
        variant: 'destructive',
      }));
    });

    it('com consultas futuras, mostra o motivo em português', async () => {
      h.erros.definir_administrador_atende = 'administrador_tem_agenda';
      abrir();
      fireEvent.click(within(await screen.findByTestId('atendimento-do-administrador')).getByRole('switch'));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({
        description: 'Você tem consultas futuras com clientes. Passe os clientes a outro profissional (as consultas vão junto) ou cancele as consultas antes de deixar de atender.',
      })));
    });
  });

  describe('administrador só administrativo', () => {
    beforeEach(() => { h.equipe = equipe({ dono_atende: false, vagas_em_uso: 1 }); });

    it('mostra o interruptor desligado, o texto da conta administrativa e a marca na equipe', async () => {
      abrir();
      const cartao = await screen.findByTestId('atendimento-do-administrador');
      expect(within(cartao).getByRole('switch')).not.toBeChecked();
      expect(within(cartao).getByTestId('texto-atendimento-administrador')).toHaveTextContent(textoAdministrativo);
      expect(screen.getByText('Só administração')).toBeInTheDocument();
      expect(screen.queryByText('Fisioterapeuta')).toBeNull();
    });

    it('ligar chama a função com p_atende verdadeiro e avisa que agora atende', async () => {
      abrir();
      fireEvent.click(within(await screen.findByTestId('atendimento-do-administrador')).getByRole('switch'));
      await waitFor(() => expect(chamada('definir_administrador_atende')?.args).toEqual({ p_atende: true }));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Agora você também atende', description: textoAtende }));
    });

    it('sem vaga livre, explica que precisa liberar uma vaga', async () => {
      h.erros.definir_administrador_atende = 'limite_atingido';
      abrir();
      fireEvent.click(within(await screen.findByTestId('atendimento-do-administrador')).getByRole('switch'));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({
        description: 'Todas as vagas de profissional estão em uso. Libere uma vaga ou contrate vagas adicionais para voltar a atender.',
      })));
    });

    it('a vaga do administrador não entra na contagem exibida', async () => {
      abrir();
      expect(await screen.findByText(/1 de 20 vagas de profissional em uso/)).toBeInTheDocument();
    });
  });

  it('servidor antigo, sem o marcador, vale como atende', async () => {
    const e = equipe({});
    delete (e.clinica as Record<string, unknown>).dono_atende;
    h.equipe = e;
    abrir();
    expect(within(await screen.findByTestId('atendimento-do-administrador')).getByRole('switch')).toBeChecked();
  });

  it('o membro (não administrador) não vê o interruptor', async () => {
    h.userId = 'u-b';
    h.equipe = equipe({ sou_dono: false, dono_atende: false, plano_ativo: null });
    abrir();
    await screen.findByText(/Você é membro/);
    expect(screen.queryByTestId('atendimento-do-administrador')).toBeNull();
  });

  it('o texto do convite diz que o administrador só ocupa vaga quando atende', async () => {
    abrir();
    expect(await screen.findByText(/Cada profissional ocupa uma vaga \(você também, quando atende\); a recepção não ocupa vaga\./)).toBeInTheDocument();
  });
});
