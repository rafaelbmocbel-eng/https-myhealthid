import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

interface Cliente { id: string; nome: string; sobrenome: string; telefone: string | null; ativo: boolean; consultas_futuras: number }

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  equipe: null as unknown,
  carga: [] as Array<{ user_id: string; clientes: number; consultas_futuras: number }>,
  clientes: {} as Record<string, Cliente[]>,
  resultado: { clientes: 0, consultas: 0 } as { clientes: number; consultas: number },
  userId: 'u-admin',
  toast: vi.fn(),
  chamadas: [] as Array<{ nome: string; args: Record<string, unknown> | undefined }>,
  erros: {} as Record<string, string>,
  segurar: null as Promise<void> | null,
  segurarCarga: null as Promise<void> | null,
  segurarPagina: null as Promise<void> | null,
  depoisDoRpc: null as (() => void) | null,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.chamadas.push({ nome, args });
      if (nome === 'minha_clinica_equipe') return Promise.resolve({ data: h.equipe, error: null });
      if (nome === 'clinica_carga_da_equipe') {
        const resposta = h.erros[nome] ? { data: null, error: new Error(h.erros[nome]) } : { data: h.carga, error: null };
        return h.segurarCarga ? h.segurarCarga.then(() => resposta) : Promise.resolve(resposta);
      }
      if (nome === 'clinica_clientes_do_profissional') {
        if (h.erros[nome]) return Promise.resolve({ data: null, error: new Error(h.erros[nome]) });
        const busca = String(args?.p_busca ?? '').toUpperCase();
        const todos = (h.clientes[String(args?.p_de)] ?? []).filter((c) => !busca || `${c.nome} ${c.sobrenome}`.includes(busca));
        const inicio = Number(args?.p_deslocamento ?? 0);
        const resposta = { data: todos.slice(inicio, inicio + Number(args?.p_limite ?? 50)), error: null };
        return h.segurarPagina && inicio > 0 ? h.segurarPagina.then(() => resposta) : Promise.resolve(resposta);
      }
      const responder = () => {
        if (h.erros[nome]) return { data: null, error: new Error(h.erros[nome]) };
        h.depoisDoRpc?.();
        return { data: nome === 'clinica_passar_clientes' ? h.resultado : null, error: null };
      };
      if (h.segurar && nome === 'clinica_passar_clientes') return h.segurar.then(responder);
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
  { id: 'm-c', user_id: 'u-c', papel: 'profissional', status: 'ativo', perfil: 'psicologo', nome: 'Carlos', email: 'c@teste.invalid' },
  { id: 'm-r', user_id: 'u-r', papel: 'recepcao', status: 'ativo', perfil: null, nome: 'Rita Recepção', email: 'r@teste.invalid' },
  { id: 'm-h', user_id: 'u-h', papel: 'profissional', status: 'convidado', perfil: null, nome: 'Helena Convidada', email: 'h@teste.invalid' },
  { id: 'm-z', user_id: 'u-z', papel: 'profissional', status: 'removido', perfil: null, nome: 'Zeca Removido', email: 'z@teste.invalid' },
];
const equipe = (clinica: Record<string, unknown> = {}, lista = membros) => ({
  clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: true, vagas_em_uso: 3, vagas_reservadas: 0, plano_ativo: true, dono_atende: true, ...clinica },
  membros: lista,
  convites: [],
});
let qcAtual: QueryClient;
const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qcAtual = qc;
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const cliente = (id: string, nome: string, sobrenome: string, consultas = 0, telefone: string | null = null, ativo = true): Cliente =>
  ({ id, nome, sobrenome, telefone, ativo, consultas_futuras: consultas });
const chamadas = (nome: string) => h.chamadas.filter((c) => c.nome === nome);
const cartao = async () => screen.findByTestId('passar-clientes');
const escolher = async (rotulo: string, opcao: string | RegExp) => {
  fireEvent.keyDown(await screen.findByRole('combobox', { name: rotulo }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: opcao }));
};
const resumo = () => screen.getByTestId('resumo-da-passagem');
const botaoPassar = () => within(screen.getByTestId('passar-clientes')).getByRole('button', { name: 'Passar clientes' });

beforeEach(() => {
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {}, scrollIntoView: () => {} });
  h.toast.mockReset();
  h.userId = 'u-admin';
  h.chamadas = [];
  h.erros = {};
  h.segurar = null;
  h.segurarCarga = null;
  h.segurarPagina = null;
  h.depoisDoRpc = null;
  h.equipe = equipe();
  h.carga = [
    { user_id: 'u-admin', clientes: 1, consultas_futuras: 0 },
    { user_id: 'u-b', clientes: 3, consultas_futuras: 2 },
    { user_id: 'u-c', clientes: 0, consultas_futuras: 0 },
  ];
  h.clientes = {
    'u-b': [cliente('p1', 'ANA', 'LIMA', 1, '(11) 98888-7777'), cliente('p2', 'BRUNO', 'SOUZA', 1), cliente('p3', 'CARLA', 'DIAS', 0, null, false)],
  };
  h.resultado = { clientes: 3, consultas: 2 };
  h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
  h.banco.falharEscritaQuando(() => false);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Minha Clínica: passar clientes', () => {
  describe('quem vê', () => {
    it('o administrador vê o cartão e, havendo clientes para passar, não diz que ninguém tem', async () => {
      abrir();
      expect(await cartao()).toBeInTheDocument();
      expect(await screen.findByRole('combobox', { name: 'Passar de' })).toBeInTheDocument();
      expect(screen.queryByTestId('sem-clientes-para-passar')).toBeNull();
      expect(screen.queryByTestId('carregando-carga')).toBeNull();
    });

    it('o membro não vê o cartão nem a carga da equipe, e o servidor nem é consultado', async () => {
      h.userId = 'u-b';
      h.equipe = equipe({ sou_dono: false, plano_ativo: null });
      abrir();
      await screen.findByText(/Você é membro/);
      expect(screen.queryByTestId('passar-clientes')).toBeNull();
      expect(screen.queryByTestId('carga-u-b')).toBeNull();
      expect(chamadas('clinica_carga_da_equipe')).toHaveLength(0);
    });

    it('a equipe mostra quantos clientes e consultas futuras cada profissional tem, e a recepção não', async () => {
      abrir();
      expect(await screen.findByTestId('carga-u-b')).toHaveTextContent('3 clientes · 2 consultas futuras');
      expect(screen.getByTestId('carga-u-admin')).toHaveTextContent('1 cliente');
      expect(screen.getByTestId('carga-u-admin')).not.toHaveTextContent('consulta');
      expect(screen.getByTestId('carga-u-c')).toHaveTextContent('Sem clientes');
      expect(screen.queryByTestId('carga-u-r')).toBeNull();
    });

    it('enquanto a carga não chega, mostra que está carregando e não diz que ninguém tem clientes', async () => {
      let liberar!: () => void;
      h.segurarCarga = new Promise<void>((resolve) => { liberar = resolve; });
      abrir();
      await cartao();
      expect(screen.getByTestId('carregando-carga')).toBeInTheDocument();
      expect(screen.queryByTestId('sem-clientes-para-passar')).toBeNull();
      expect(screen.queryByRole('combobox', { name: 'Passar de' })).toBeNull();
      liberar();
      expect(await screen.findByRole('combobox', { name: 'Passar de' })).toBeInTheDocument();
      expect(screen.queryByTestId('carregando-carga')).toBeNull();
    });

    it('se a carga falhar, avisa e não diz que ninguém tem clientes', async () => {
      h.erros.clinica_carga_da_equipe = 'falha de rede';
      abrir();
      await cartao();
      expect(await screen.findByText('Não foi possível carregar os clientes de cada profissional. Recarregue a página.')).toBeInTheDocument();
      expect(screen.queryByTestId('sem-clientes-para-passar')).toBeNull();
    });

    it('quem não aparece na carga é mostrado sem clientes', async () => {
      h.carga = [{ user_id: 'u-b', clientes: 3, consultas_futuras: 2 }];
      abrir();
      expect(await screen.findByTestId('carga-u-c')).toHaveTextContent('Sem clientes');
      expect(screen.getByTestId('carga-u-admin')).toHaveTextContent('Sem clientes');
    });

    it('ninguém com clientes: diz que não há o que passar e não mostra os seletores', async () => {
      h.carga = [{ user_id: 'u-b', clientes: 0, consultas_futuras: 0 }];
      abrir();
      expect(await screen.findByTestId('sem-clientes-para-passar')).toHaveTextContent('Ninguém tem clientes para passar agora.');
      expect(screen.queryByRole('combobox', { name: 'Passar de' })).toBeNull();
    });
  });

  describe('quem passa e quem recebe', () => {
    it('"Passar de" lista só quem tem clientes, com a carga de cada um', async () => {
      abrir();
      await cartao();
      fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Passar de' }), { key: 'ArrowDown' });
      expect(await screen.findByRole('option', { name: 'Beatriz — 3 clientes · 2 consultas futuras' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Rafael Admin (você) — 1 cliente' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /Carlos/ })).toBeNull();
    });

    it('quem saiu da clínica mas ainda tem cliente aparece como ex-profissional', async () => {
      h.carga = [...h.carga, { user_id: 'u-x', clientes: 2, consultas_futuras: 1 }];
      abrir();
      await cartao();
      fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Passar de' }), { key: 'ArrowDown' });
      expect(await screen.findByRole('option', { name: 'Ex-profissional da clínica — 2 clientes · 1 consulta futura' })).toBeInTheDocument();
    });

    it('"Para" fica travado até escolher quem passa; depois lista só profissionais ativos, sem quem passa', async () => {
      abrir();
      await cartao();
      expect(await screen.findByRole('combobox', { name: 'Para' })).toBeDisabled();
      await escolher('Passar de', /^Beatriz/);
      expect(screen.getByRole('combobox', { name: 'Para' })).not.toBeDisabled();
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Para' }), { key: 'ArrowDown' });
      expect(await screen.findByRole('option', { name: 'Carlos' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Rafael Admin (você)' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'Beatriz' })).toBeNull();
      expect(screen.queryByRole('option', { name: /Rita/ })).toBeNull();
      expect(screen.queryByRole('option', { name: /Helena/ })).toBeNull();
      expect(screen.queryByRole('option', { name: /Zeca/ })).toBeNull();
    });

    it('o administrador que só administra não recebe clientes', async () => {
      h.equipe = equipe({ dono_atende: false });
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Para' }), { key: 'ArrowDown' });
      expect(await screen.findByRole('option', { name: 'Carlos' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /Rafael/ })).toBeNull();
    });

    it('sem outro profissional ativo, avisa para convidar um antes', async () => {
      h.equipe = equipe({ dono_atende: false }, membros.filter((m) => m.user_id !== 'u-c'));
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      expect(await screen.findByTestId('sem-destino')).toHaveTextContent('Não há outro profissional ativo na clínica para receber. Convide um profissional primeiro.');
    });

    it('antes de escolher quem passa, os botões de escolha não aparecem', async () => {
      abrir();
      await cartao();
      await screen.findByRole('combobox', { name: 'Passar de' });
      expect(screen.queryByRole('button', { name: 'Todos os clientes' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Passar clientes' })).toBeNull();
    });
  });

  describe('passar todos', () => {
    it('mostra o resumo e só libera o botão depois de escolher quem recebe', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para quem receber, com 2 consultas futuras.');
      expect(botaoPassar()).toBeDisabled();
      expect(screen.queryByTestId('sem-destino')).toBeNull();
      await escolher('Para', 'Carlos');
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras.');
      expect(botaoPassar()).toBeEnabled();
    });

    it('"Todos os clientes" já vem marcado', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      expect(screen.getByRole('button', { name: 'Todos os clientes' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Escolher clientes' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('confirma, manda p_clientes nulo (todos) e avisa o resultado', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      fireEvent.click(botaoPassar());
      expect(window.confirm).toHaveBeenCalledWith('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras. Confirmar?');
      await waitFor(() => expect(chamadas('clinica_passar_clientes')).toHaveLength(1));
      expect(chamadas('clinica_passar_clientes')[0].args).toEqual({ p_de: 'u-b', p_para: 'u-c', p_clientes: null });
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Clientes passados', description: '3 clientes passaram para Carlos, com 2 consultas futuras.' }));
    });

    it('se o administrador não confirmar, nada é passado', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      fireEvent.click(botaoPassar());
      expect(window.confirm).toHaveBeenCalledTimes(1);
      expect(chamadas('clinica_passar_clientes')).toHaveLength(0);
      expect(h.toast).not.toHaveBeenCalled();
    });

    it('um cliente só: o resumo e o aviso ficam no singular', async () => {
      h.resultado = { clientes: 1, consultas: 0 };
      abrir();
      await cartao();
      await escolher('Passar de', /^Rafael Admin/);
      await escolher('Para', 'Beatriz');
      expect(resumo()).toHaveTextContent(/^Vão passar 1 cliente de Rafael Admin \(você\) para Beatriz\.$/);
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Clientes passados', description: '1 cliente passou para Beatriz.' }));
    });

    it('depois de passar, recarrega a carga: quem ficou sem clientes sai da lista e quem recebeu entra', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      const antes = chamadas('clinica_carga_da_equipe').length;
      h.depoisDoRpc = () => { h.carga = [{ user_id: 'u-c', clientes: 3, consultas_futuras: 2 }]; };
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(chamadas('clinica_carga_da_equipe').length).toBeGreaterThan(antes));
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Passar de' })).toHaveTextContent('Escolha quem passa'));
      expect(screen.queryByRole('button', { name: 'Passar clientes' })).toBeNull();
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Passar de' }), { key: 'ArrowDown' });
      expect(await screen.findByRole('option', { name: 'Carlos — 3 clientes · 2 consultas futuras' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /Beatriz/ })).toBeNull();
    });

    it('depois de passar, as listas de clientes e de agenda já carregadas em outras telas são marcadas para recarregar', async () => {
      abrir();
      await cartao();
      qcAtual.setQueryData(['pacientes-com-servicos', 'u-admin'], []);
      qcAtual.setQueryData(['agendamentos-chat', 'u-admin', 'hoje'], []);
      qcAtual.setQueryData(['relatorio-financeiro', 'u-admin'], []);
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalled());
      expect(qcAtual.getQueryState(['pacientes-com-servicos', 'u-admin'])?.isInvalidated).toBe(true);
      expect(qcAtual.getQueryState(['agendamentos-chat', 'u-admin', 'hoje'])?.isInvalidated).toBe(true);
      expect(qcAtual.getQueryState(['relatorio-financeiro', 'u-admin'])?.isInvalidated).toBe(false);
    });

    it('quando ninguém mais tem clientes, o cartão avisa e esconde os seletores', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      h.depoisDoRpc = () => { h.carga = h.carga.map((c) => ({ ...c, clientes: 0, consultas_futuras: 0 })); };
      fireEvent.click(botaoPassar());
      expect(await screen.findByTestId('sem-clientes-para-passar')).toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: 'Passar de' })).toBeNull();
    });

    it('enquanto passa, o botão fica travado e um segundo clique não passa de novo', async () => {
      let liberar!: () => void;
      h.segurar = new Promise<void>((resolve) => { liberar = resolve; });
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(botaoPassar()).toBeDisabled());
      fireEvent.click(botaoPassar());
      expect(chamadas('clinica_passar_clientes')).toHaveLength(1);
      expect(window.confirm).toHaveBeenCalledTimes(1);
      liberar();
      await waitFor(() => expect(h.toast).toHaveBeenCalled());
    });

    it('erro do servidor aparece em português e a carga é recarregada', async () => {
      h.erros.clinica_passar_clientes = 'destino_invalido';
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      const antes = chamadas('clinica_carga_da_equipe').length;
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
        title: 'Não foi possível passar os clientes',
        description: 'Quem recebe precisa ser um profissional ativo da clínica (ou você, se também atende).',
        variant: 'destructive',
      }));
      await waitFor(() => expect(chamadas('clinica_carga_da_equipe').length).toBeGreaterThan(antes));
    });

    it('trocar quem passa mantém quem recebe, quando ele continua valendo', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      expect(botaoPassar()).toBeEnabled();
      await escolher('Passar de', /^Rafael Admin/);
      expect(screen.getByRole('combobox', { name: 'Para' })).toHaveTextContent('Carlos');
      expect(botaoPassar()).toBeEnabled();
      await escolher('Para', 'Beatriz');
      expect(resumo()).toHaveTextContent('Vão passar 1 cliente de Rafael Admin (você) para Beatriz.');
    });

    it('se quem recebe passa a ser quem passa, a escolha é desfeita e o botão trava', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Rafael Admin/);
      await escolher('Para', 'Beatriz');
      expect(botaoPassar()).toBeEnabled();
      await escolher('Passar de', /^Beatriz/);
      expect(screen.getByRole('combobox', { name: 'Para' })).toHaveTextContent('Escolha quem recebe');
      expect(botaoPassar()).toBeDisabled();
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para quem receber');
    });
  });

  describe('escolher clientes', () => {
    const abrirEscolha = async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      fireEvent.click(screen.getByRole('button', { name: 'Escolher clientes' }));
    };

    it('lista os clientes do profissional, com telefone e consultas futuras, sem chamar nada antes', async () => {
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      expect(chamadas('clinica_clientes_do_profissional')).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Escolher clientes' }));
      const area = await screen.findByTestId('escolher-clientes');
      expect(screen.queryByTestId('nenhum-cliente')).toBeNull();
      expect(await within(area).findByRole('checkbox', { name: 'ANA LIMA' })).toBeInTheDocument();
      expect(within(area).getByText('(11) 98888-7777 · 1 consulta futura')).toBeInTheDocument();
      expect(within(area).getByRole('checkbox', { name: 'CARLA DIAS' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Escolher clientes' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Todos os clientes' })).toHaveAttribute('aria-pressed', 'false');
      expect(within(area).queryByText(/\b0 consultas? futuras?/)).toBeNull();
      expect(screen.queryByTestId('carregando-lista')).toBeNull();
      expect(chamadas('clinica_clientes_do_profissional')[0].args).toEqual({ p_de: 'u-b', p_busca: null, p_limite: 50, p_deslocamento: 0 });
    });

    it('cliente com mais de uma consulta futura mostra no plural', async () => {
      h.clientes['u-b'] = [cliente('p1', 'ANA', 'LIMA', 2, '(11) 98888-7777'), cliente('p2', 'BRUNO', 'SOUZA', 0)];
      await abrirEscolha();
      expect(await screen.findByText('(11) 98888-7777 · 2 consultas futuras')).toBeInTheDocument();
    });

    it('escolher soma clientes e consultas futuras no resumo e manda só os escolhidos', async () => {
      await abrirEscolha();
      expect(resumo()).toHaveTextContent('Escolha ao menos um cliente.');
      expect(botaoPassar()).toBeDisabled();
      expect(await screen.findByRole('checkbox', { name: 'ANA LIMA' })).not.toBeChecked();
      fireEvent.click(screen.getByRole('checkbox', { name: 'ANA LIMA' }));
      expect(screen.getByRole('checkbox', { name: 'ANA LIMA' })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'BRUNO SOUZA' })).not.toBeChecked();
      expect(resumo()).toHaveTextContent('Vão passar 1 cliente de Beatriz para Carlos, com 1 consulta futura.');
      fireEvent.click(screen.getByRole('checkbox', { name: 'BRUNO SOUZA' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'CARLA DIAS' }));
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras.');
      fireEvent.click(screen.getByRole('checkbox', { name: 'BRUNO SOUZA' }));
      expect(screen.getByRole('checkbox', { name: 'BRUNO SOUZA' })).not.toBeChecked();
      expect(resumo()).toHaveTextContent('Vão passar 2 clientes de Beatriz para Carlos, com 1 consulta futura.');
      h.resultado = { clientes: 2, consultas: 1 };
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(chamadas('clinica_passar_clientes')).toHaveLength(1));
      expect(chamadas('clinica_passar_clientes')[0].args).toEqual({ p_de: 'u-b', p_para: 'u-c', p_clientes: ['p1', 'p3'] });
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Clientes passados', description: '2 clientes passaram para Carlos, com 1 consulta futura.' }));
    });

    it('depois de passar, a escolha e a busca são limpas', async () => {
      await abrirEscolha();
      fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'ana' } });
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalled());
      await waitFor(() => expect(resumo()).toHaveTextContent('Escolha ao menos um cliente.'));
      expect(screen.getByLabelText('Buscar cliente')).toHaveValue('');
    });

    it('a busca vai ao servidor depois de uma pausa e a lista mostra só o que voltou', async () => {
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'ANA LIMA' });
      fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: '  bruno ' } });
      await waitFor(() => expect(chamadas('clinica_clientes_do_profissional').some((c) => c.args?.p_busca === 'bruno')).toBe(true));
      await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'ANA LIMA' })).toBeNull());
      expect(screen.getByRole('checkbox', { name: 'BRUNO SOUZA' })).toBeInTheDocument();
    });

    it('busca sem resultado diz que não achou', async () => {
      await abrirEscolha();
      fireEvent.change(await screen.findByLabelText('Buscar cliente'), { target: { value: 'zzz' } });
      expect(await screen.findByTestId('nenhum-cliente')).toHaveTextContent('Nenhum cliente encontrado.');
      expect(screen.getByRole('button', { name: 'Marcar os da lista' })).toBeDisabled();
    });

    it('o que foi marcado continua marcado depois de uma busca', async () => {
      await abrirEscolha();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'bruno' } });
      await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'ANA LIMA' })).toBeNull());
      fireEvent.click(await screen.findByRole('checkbox', { name: 'BRUNO SOUZA' }));
      expect(resumo()).toHaveTextContent('Vão passar 2 clientes de Beatriz para Carlos, com 2 consultas futuras.');
    });

    it('"Marcar os da lista" marca todos os carregados e "Limpar escolha" desmarca', async () => {
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'ANA LIMA' });
      expect(screen.getByRole('button', { name: 'Limpar escolha' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar os da lista' }));
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras.');
      fireEvent.click(screen.getByRole('button', { name: 'Limpar escolha' }));
      expect(resumo()).toHaveTextContent('Escolha ao menos um cliente.');
    });

    it('trocar quem passa limpa a escolha', async () => {
      await abrirEscolha();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      expect(resumo()).toHaveTextContent('Vão passar 1 cliente');
      await escolher('Passar de', /^Rafael Admin/);
      expect(resumo()).toHaveTextContent('Escolha ao menos um cliente.');
    });

    it('trocar quem passa limpa também a busca', async () => {
      await abrirEscolha();
      fireEvent.change(await screen.findByLabelText('Buscar cliente'), { target: { value: 'ana' } });
      await escolher('Passar de', /^Rafael Admin/);
      expect(screen.getByLabelText('Buscar cliente')).toHaveValue('');
    });

    it('depois de passar, a lista de clientes é recarregada do servidor', async () => {
      await abrirEscolha();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      const antes = chamadas('clinica_clientes_do_profissional').length;
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalled());
      await waitFor(() => expect(chamadas('clinica_clientes_do_profissional').length).toBeGreaterThan(antes));
    });

    it('depois de um erro, a lista de clientes também é recarregada', async () => {
      h.erros.clinica_passar_clientes = 'clientes_invalidos';
      await abrirEscolha();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      const antes = chamadas('clinica_clientes_do_profissional').length;
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
      await waitFor(() => expect(chamadas('clinica_clientes_do_profissional').length).toBeGreaterThan(antes));
    });

    it('se quem passava ficou sem clientes, a lista não é pedida para ninguém', async () => {
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'ANA LIMA' });
      fireEvent.click(screen.getByRole('button', { name: 'Marcar os da lista' }));
      h.depoisDoRpc = () => { h.carga = [{ user_id: 'u-c', clientes: 3, consultas_futuras: 2 }]; };
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(h.toast).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Passar de' })).toHaveTextContent('Escolha quem passa'));
      expect(chamadas('clinica_clientes_do_profissional').some((c) => !c.args?.p_de)).toBe(false);
    });

    it('enquanto a página seguinte carrega, "Mostrar mais" fica travado e não pede de novo', async () => {
      let liberar!: () => void;
      h.segurarPagina = new Promise<void>((resolve) => { liberar = resolve; });
      h.clientes['u-b'] = Array.from({ length: 60 }, (_, i) => cliente(`p${i}`, 'CLIENTE', String(i).padStart(2, '0')));
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'CLIENTE 00' });
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Mostrar mais' })).toBeDisabled());
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }));
      expect(chamadas('clinica_clientes_do_profissional')).toHaveLength(2);
      liberar();
      expect(await screen.findByRole('checkbox', { name: 'CLIENTE 55' })).toBeInTheDocument();
    });

    it('com mais de uma página, "Mostrar mais" busca a seguinte e a lista cresce', async () => {
      h.clientes['u-b'] = Array.from({ length: 60 }, (_, i) => cliente(`p${i}`, 'CLIENTE', String(i).padStart(2, '0')));
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'CLIENTE 00' });
      expect(screen.queryByRole('checkbox', { name: 'CLIENTE 55' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }));
      expect(await screen.findByRole('checkbox', { name: 'CLIENTE 55' })).toBeInTheDocument();
      expect(chamadas('clinica_clientes_do_profissional').map((c) => c.args?.p_deslocamento)).toEqual([0, 50]);
      expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull();
    });

    it('se a lista de clientes falhar, avisa e não diz que não achou ninguém', async () => {
      h.erros.clinica_clientes_do_profissional = 'falha de rede';
      await abrirEscolha();
      expect(await screen.findByText('Não foi possível carregar os clientes. Tente de novo.')).toBeInTheDocument();
      expect(screen.queryByTestId('nenhum-cliente')).toBeNull();
    });

    it('com uma página só, não oferece "Mostrar mais"', async () => {
      await abrirEscolha();
      await screen.findByRole('checkbox', { name: 'ANA LIMA' });
      expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull();
    });

    it('"Todos os clientes" ignora o limite de 1000 da escolha à mão', async () => {
      h.carga = [{ user_id: 'u-b', clientes: 2500, consultas_futuras: 40 }];
      abrir();
      await cartao();
      await escolher('Passar de', /^Beatriz/);
      await escolher('Para', 'Carlos');
      expect(resumo()).toHaveTextContent('Vão passar 2500 clientes de Beatriz para Carlos, com 40 consultas futuras.');
      expect(botaoPassar()).toBeEnabled();
    });

    it('voltar para "Todos os clientes" usa a carga inteira, não só o que estava marcado', async () => {
      await abrirEscolha();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'ANA LIMA' }));
      fireEvent.click(screen.getByRole('button', { name: 'Todos os clientes' }));
      expect(resumo()).toHaveTextContent('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras.');
      fireEvent.click(botaoPassar());
      await waitFor(() => expect(chamadas('clinica_passar_clientes')).toHaveLength(1));
      expect(chamadas('clinica_passar_clientes')[0].args).toEqual({ p_de: 'u-b', p_para: 'u-c', p_clientes: null });
    });
  });

  describe('sair ou remover da clínica', () => {
    it('o administrador que remove alguém com clientes recebe o caminho: passar os clientes antes', async () => {
      h.erros.remover_membro_clinica = 'profissional_tem_clientes';
      abrir();
      await cartao();
      fireEvent.click(within((await screen.findByText('Beatriz')).closest('div.flex.items-center') as HTMLElement).getAllByRole('button')[0]);
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
        title: 'Não foi possível remover',
        description: 'Essa pessoa ainda é responsável por clientes da clínica. Passe os clientes dela a outro profissional (em "Passar clientes", nesta tela) antes de remover.',
        variant: 'destructive',
      }));
    });

    it('depois de remover, a equipe e a carga são recarregadas', async () => {
      abrir();
      await cartao();
      const equipeAntes = chamadas('minha_clinica_equipe').length;
      const cargaAntes = chamadas('clinica_carga_da_equipe').length;
      fireEvent.click(within((await screen.findByText('Carlos')).closest('div.flex.items-center') as HTMLElement).getAllByRole('button')[0]);
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Membro removido' }));
      await waitFor(() => expect(chamadas('minha_clinica_equipe').length).toBeGreaterThan(equipeAntes));
      expect(chamadas('clinica_carga_da_equipe').length).toBeGreaterThan(cargaAntes);
    });

    it('o profissional que tenta sair com clientes é mandado falar com o administrador', async () => {
      h.userId = 'u-b';
      h.equipe = equipe({ sou_dono: false, plano_ativo: null });
      h.erros.remover_membro_clinica = 'profissional_tem_clientes';
      abrir();
      fireEvent.click(await screen.findByRole('button', { name: /Sair da clínica/ }));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
        title: 'Não foi possível sair da clínica',
        description: 'Você ainda é responsável por clientes da clínica. Peça ao administrador para passar seus clientes a outro profissional antes de sair.',
        variant: 'destructive',
      }));
    });

    it('o profissional que sai conta isso, sem dizer que removeu alguém', async () => {
      h.userId = 'u-b';
      h.equipe = equipe({ sou_dono: false, plano_ativo: null });
      abrir();
      fireEvent.click(await screen.findByRole('button', { name: /Sair da clínica/ }));
      await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Você saiu da clínica' }));
    });
  });
});
