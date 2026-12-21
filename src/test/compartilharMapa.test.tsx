import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  temMapa: true,
  respondidos: [] as Registro[],
  pedidos: [] as Registro[],
  inseridos: [] as Registro[],
  atualizados: [] as { dados: Registro; filtros: [string, unknown][] }[],
  toast: vi.fn(),
}));

const SCORES = { D: 7, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };
const PROFISSIONAL = {
  terapeuta_id: 'prof-1', nome_exibicao: 'Profissional exemplo', bio: null, especialidades: ['Fisioterapia'],
  convenios: null, cidade: 'Cidade exemplo', uf: 'SP', valor_sessao: null, foto_url: null, modalidade: 'ambos',
};

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabela: string) => {
      const filtros: [string, unknown][] = [];
      let atualizando: Registro | null = null;
      const b: Record<string, unknown> = {};
      const resolver = () => {
        if (atualizando) {
          h.atualizados.push({ dados: atualizando, filtros });
          return { data: null, error: null };
        }
        if (tabela === 'pacientes') return { data: { id: 'pac-1', terapeuta_id: null }, error: null };
        if (tabela === 'vitrine_terapeutas') return { data: [PROFISSIONAL], error: null };
        if (tabela === 'solicitacoes_conexao') return { data: h.pedidos, error: null };
        if (tabela === 'myid_avaliacoes') {
          return { data: h.temMapa ? { resultado_processado: { scores: SCORES } } : null, error: null };
        }
        if (tabela === 'questionarios_clinicos') return { data: h.respondidos, error: null };
        return { data: null, error: null };
      };
      for (const m of ['select', 'order', 'limit', 'range']) b[m] = () => b;
      b.eq = (c: string, v: unknown) => { filtros.push([c, v]); return b; };
      b.update = (dados: Registro) => { atualizando = dados; return b; };
      b.insert = (dados: Registro) => { h.inseridos.push(dados); return Promise.resolve({ error: null }); };
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      return b;
    },
  },
}));

import PacienteProfissionais from '@/pages/paciente/PacienteProfissionais';

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter><PacienteProfissionais /></MemoryRouter>
    </QueryClientProvider>,
  );
}

async function abrirPedido() {
  fireEvent.click(await screen.findByRole('button', { name: /Solicitar/ }));
  return screen.findByRole('dialog');
}

beforeEach(() => {
  h.temMapa = true;
  h.respondidos = [
    { instrumento: 'phq4', escore: 2, classificacao: 'normal', respostas: {}, created_at: '2026-12-01' },
    { instrumento: 'psfs', escore: 5, classificacao: 'funcao_moderada', respostas: { atividades: [{ nome: 'subir escada', nota: 4 }] }, created_at: '2026-12-01' },
  ];
  h.pedidos = [];
  h.inseridos = [];
  h.atualizados = [];
  h.toast.mockReset();
});
afterEach(cleanup);

describe('pedido de contato com o mapa', () => {
  it('nada vem marcado: o pedido sem compartilhar não leva resumo nem versão de consentimento', async () => {
    montar();
    const dialogo = await abrirPedido();
    await within(dialogo).findByText(/Compartilhar o seu mapa com este profissional/);
    for (const caixa of within(dialogo).getAllByRole('checkbox')) {
      expect(caixa.getAttribute('aria-checked')).toBe('false');
    }
    expect(within(dialogo).queryByRole('note')).toBeNull();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitação' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0]).toMatchObject({
      paciente_user_id: 'user-1',
      terapeuta_id: 'prof-1',
      mapa_compartilhado: null,
      mapa_consentimento_versao: null,
    });
  });

  it('marcar uma parte mostra o aceite e envia só essa parte com a versão do consentimento', async () => {
    montar();
    const dialogo = await abrirPedido();
    fireEvent.click(await within(dialogo).findByRole('checkbox', { name: 'Minhas metas' }));

    expect(within(dialogo).getByRole('note').textContent).toContain('Posso retirar esta autorização quando quiser');
    expect(within(dialogo).getByText(/O profissional verá: metas\. O seu histórico clínico não será compartilhado\./)).toBeTruthy();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitação' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const enviado = h.inseridos[0];
    expect(enviado.mapa_consentimento_versao).toBe('1.0');
    const resumo = enviado.mapa_compartilhado as Registro;
    expect(Object.keys(resumo).sort()).toEqual(['gerado_em', 'metas']);
    expect(resumo.metas).toEqual([{ nome: 'subir escada', nota: 4 }]);
  });

  it('com as três partes marcadas, vai o mapa, os resultados e as metas', async () => {
    montar();
    const dialogo = await abrirPedido();
    for (const nome of ['Meu mapa (corpo, mente e vida)', 'Resultados dos questionários', 'Minhas metas']) {
      fireEvent.click(await within(dialogo).findByRole('checkbox', { name: nome }));
    }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitação' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const resumo = h.inseridos[0].mapa_compartilhado as Registro;
    expect(Object.keys(resumo).sort()).toEqual(['eixos', 'gerado_em', 'metas', 'resultados']);
    expect((resumo.eixos as Registro[]).map((e) => e.id)).toEqual(['corpo', 'mente', 'vida']);
  });

  it('sem questionário respondido, só o mapa pode ser compartilhado', async () => {
    h.respondidos = [];
    montar();
    const dialogo = await abrirPedido();
    expect((await within(dialogo).findByRole('checkbox', { name: 'Meu mapa (corpo, mente e vida)' })).hasAttribute('disabled')).toBe(false);
    expect(within(dialogo).getByRole('checkbox', { name: 'Resultados dos questionários' }).hasAttribute('disabled')).toBe(true);
    expect(within(dialogo).getByRole('checkbox', { name: 'Minhas metas' }).hasAttribute('disabled')).toBe(true);
  });

  it('sem MyID, avisa que dá para compartilhar depois e o pedido segue só com a mensagem', async () => {
    h.temMapa = false;
    montar();
    const dialogo = await abrirPedido();
    expect(await within(dialogo).findByText(/Quando você responder o MyID, poderá compartilhar o seu mapa por aqui/)).toBeTruthy();
    expect(within(dialogo).queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitação' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0].mapa_compartilhado).toBeNull();
  });

  it('cancelar e abrir de novo não deixa marcação de antes', async () => {
    montar();
    let dialogo = await abrirPedido();
    fireEvent.click(await within(dialogo).findByRole('checkbox', { name: 'Minhas metas' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    dialogo = await abrirPedido();
    expect((await within(dialogo).findByRole('checkbox', { name: 'Minhas metas' })).getAttribute('aria-checked')).toBe('false');
  });

  it('o cliente vê quando está compartilhando e pode parar', async () => {
    h.pedidos = [
      { id: 'ped-1', terapeuta_id: 'prof-1', status: 'pendente', mensagem: null, created_at: '2026-12-21', mapa_compartilhado: { metas: [] } },
    ];
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Parar de compartilhar o mapa' }));
    await waitFor(() => expect(h.atualizados).toHaveLength(1));
    expect(h.atualizados[0].dados).toEqual({ mapa_compartilhado: null });
    expect(h.atualizados[0].filtros).toEqual(expect.arrayContaining([['id', 'ped-1'], ['paciente_user_id', 'user-1']]));
  });

  it('pedido que não compartilha nada não mostra o botão de parar', async () => {
    h.pedidos = [
      { id: 'ped-2', terapeuta_id: 'prof-1', status: 'pendente', mensagem: null, created_at: '2026-12-21', mapa_compartilhado: null },
    ];
    montar();
    await screen.findByText('Aguardando resposta');
    expect(screen.queryByRole('button', { name: 'Parar de compartilhar o mapa' })).toBeNull();
  });
});
