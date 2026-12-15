import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { addDays, format } from 'date-fns';

const h = vi.hoisted(() => ({
  rpcs: [] as Array<{ nome: string; args?: Record<string, unknown> }>,
  inseridos: [] as Array<Record<string, unknown>>,
  vendas: [] as Array<Record<string, unknown>>,
  atualizados: [] as Array<{ valor: Record<string, unknown>; id: unknown }>,
  agenda: [] as unknown[],
  horarios: [] as unknown[],
  erroHorarios: null as string | null,
  erroAgendar: null as string | null,
  avisos: [] as Array<{ title?: string; description?: string }>,
}));

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: (aviso: { title?: string; description?: string }) => { h.avisos.push(aviso); } }) }));

vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: 'recepcao', loading: false }) }));
vi.mock('@/hooks/useMinhaClinica', () => ({
  useMinhaClinica: () => ({
    isLoading: false,
    data: {
      clinica: { id: 'c1', nome: 'Clínica', ativa: true, sou_dono: false, limite: 5, dono_atende: false },
      convites: [],
      membros: [
        { id: 'm0', user_id: 'dono', papel: 'dono', status: 'ativo', perfil: null, nome: 'Rafael', email: null },
        { id: 'm1', user_id: 'fisio', papel: 'profissional', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Bruno Fisio', email: null },
        { id: 'm2', user_id: 'nutri', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Ana Nutri', email: null },
        { id: 'm3', user_id: 'recep', papel: 'recepcao', status: 'ativo', perfil: null, nome: 'Carla Recepção', email: null },
      ],
    },
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.rpcs.push({ nome, args });
      if (nome === 'clinica_agenda') return Promise.resolve({ data: h.agenda, error: null });
      if (nome === 'clinica_clientes') return Promise.resolve({ data: [{ id: 'pac-1', nome: 'Maria', sobrenome: 'Silva', telefone: '61999990000' }], error: null });
      if (nome === 'clinica_horarios_livres') {
        return Promise.resolve(h.erroHorarios ? { data: null, error: { message: h.erroHorarios } } : { data: h.horarios, error: null });
      }
      if (nome === 'clinica_agendar_para') {
        return Promise.resolve(h.erroAgendar ? { data: null, error: { message: h.erroAgendar } } : { data: 'ag-server', error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    from: (tabela: string) => {
      const consulta: Record<string, unknown> = {};
      for (const m of ['select', 'not', 'gte', 'order', 'eq']) consulta[m] = () => consulta;
      consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return {
        ...consulta,
        insert: (row: Record<string, unknown>) => {
          if (tabela === 'vendas') { h.vendas.push(row); return Promise.resolve({ error: null }); }
          h.inseridos.push(row);
          const r = Promise.resolve({ error: null });
          return Object.assign(r, { select: () => ({ single: () => Promise.resolve({ data: { id: 'novo-ag' }, error: null }) }) });
        },
        update: (valor: Record<string, unknown>) => ({
          eq: (_c: string, id: unknown) => { h.atualizados.push({ valor, id }); return Promise.resolve({ error: null }); },
        }),
      };
    },
  },
}));

import AgendaClinica from '@/pages/AgendaClinica';
import type { HorarioLivre } from '@/lib/clinica/horariosLivres';

const hoje = new Date();
const as = (hora: number, m = 0, dias = 0) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias, hora, m).toISOString();
const livre = (prof: string, nome: string, ini: string, fim: string, extra: Partial<HorarioLivre> = {}): HorarioLivre => ({
  profissional_id: prof, profissional_nome: nome, inicio: ini, fim, vagas_restantes: 1, ...extra,
});
const itemAgenda = (id: string, terapeuta: string, localId: string | null, hora: number) => ({
  id, terapeuta_id: terapeuta, profissional_nome: null, paciente_id: null, cliente_nome: null, cliente_telefone: null,
  titulo: `Cliente ${id}`, data_inicio: as(hora), data_fim: as(hora + 1), status: 'confirmado', tipo_atendimento: 'retorno',
  observacoes: null, local_id: localId,
});

const chamadas = (nome: string) => h.rpcs.filter((r) => r.nome === nome);

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><AgendaClinica /></MemoryRouter></QueryClientProvider>);
}

async function abrirHorariosLivres() {
  renderizar();
  fireEvent.click(await screen.findByRole('tab', { name: 'Horários livres' }));
  await waitFor(() => expect(chamadas('clinica_horarios_livres').length).toBeGreaterThan(0));
}

async function escolher(rotulo: string, opcao: string) {
  fireEvent.keyDown(await screen.findByRole('combobox', { name: rotulo }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: opcao }));
}

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  h.rpcs = [];
  h.inseridos = [];
  h.vendas = [];
  h.atualizados = [];
  h.agenda = [];
  h.erroHorarios = null;
  h.erroAgendar = null;
  h.avisos = [];
  h.horarios = [
    livre('fisio', 'Bruno Fisio', as(9), as(9, 50)),
    livre('fisio', 'Bruno Fisio', as(10), as(10, 50), { vagas_restantes: 2 }),
    livre('nutri', 'Ana Nutri', as(14), as(14, 50)),
    livre('fisio', 'Bruno Fisio', as(8, 0, 1), as(8, 50, 1)),
  ];
});
afterEach(cleanup);

describe('aba Horários livres', () => {
  it('busca hoje e os 6 dias seguintes e mostra os horários por dia e profissional', async () => {
    await abrirHorariosLivres();
    expect(chamadas('clinica_horarios_livres')[0].args).toEqual({
      p_profissional: null,
      p_de: format(hoje, 'yyyy-MM-dd'), p_ate: format(addDays(hoje, 6), 'yyyy-MM-dd'), p_limite: 200,
    });
    const regiao = await screen.findByRole('region', { name: 'Horários livres' });
    expect(await within(regiao).findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ })).toBeInTheDocument();
    expect(within(regiao).getByRole('button', { name: /Marcar Ana Nutri dia \d\d\/\d\d às 14:00$/ })).toBeInTheDocument();
    expect(within(regiao).getByRole('button', { name: /às 08:00$/ })).toBeInTheDocument();
    expect(within(regiao).getAllByRole('heading', { level: 3 })).toHaveLength(2);
  });

  it('avisa quando o horário tem mais de uma vaga', async () => {
    await abrirHorariosLivres();
    expect(await screen.findByRole('button', { name: /às 10:00, 2 vagas$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /às 09:00$/ })).toBeInTheDocument();
  });

  it('o filtro de profissional refaz a busca só para ele', async () => {
    await abrirHorariosLivres();
    await escolher('Profissional dos horários livres', 'Ana Nutri');
    await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toMatchObject({ p_profissional: 'nutri' }));
  });

  it('período inválido mostra o aviso e não consulta o servidor', async () => {
    await abrirHorariosLivres();
    const antes = chamadas('clinica_horarios_livres').length;
    fireEvent.change(screen.getByLabelText('Último dia'), { target: { value: '2020-01-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('O dia final precisa ser igual ou depois do inicial.');
    expect(screen.queryByRole('button', { name: /Marcar Bruno Fisio/ })).toBeNull();
    expect(chamadas('clinica_horarios_livres')).toHaveLength(antes);
  });

  it('sem horários, explica o que conferir', async () => {
    h.horarios = [];
    await abrirHorariosLivres();
    expect(await screen.findByText(/Nenhum horário livre nesse período/)).toBeInTheDocument();
  });

  it('com 200 horários avisa que pode haver mais', async () => {
    h.horarios = Array.from({ length: 200 }, (_, i) => livre('fisio', 'Bruno Fisio', as(6, i, 0), as(6, i + 1, 0)));
    await abrirHorariosLivres();
    expect(await screen.findByText(/Mostrando os primeiros 200 horários/)).toBeInTheDocument();
  });

  it('199 horários não mostram o aviso', async () => {
    h.horarios = Array.from({ length: 199 }, (_, i) => livre('fisio', 'Bruno Fisio', as(6, i, 0), as(6, i + 1, 0)));
    await abrirHorariosLivres();
    await screen.findAllByRole('button', { name: /Marcar Bruno Fisio/ });
    expect(screen.queryByText(/Mostrando os primeiros/)).toBeNull();
  });

  it('erro do servidor aparece em português', async () => {
    h.erroHorarios = 'so_administrador_ou_recepcao';
    await abrirHorariosLivres();
    expect(await screen.findByRole('alert')).toHaveTextContent('Só o administrador e a recepção usam a agenda da clínica.');
  });
});

describe('marcar por um horário livre', () => {
  const escolherHorarioE_Cliente = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
  };

  it('o servidor marca: chama a função com o horário exato e não grava direto na tabela', async () => {
    await abrirHorariosLivres();
    await escolherHorarioE_Cliente();
    const horarioEscolhido = screen.getByLabelText('Horário escolhido');
    expect(horarioEscolhido).toHaveTextContent('09:00–09:50');
    expect(horarioEscolhido).toHaveTextContent('Bruno Fisio');
    expect(screen.queryByLabelText('Hora')).toBeNull();
    expect(screen.queryByLabelText('Duração')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Profissional' })).toBeDisabled();
    const antes = chamadas('clinica_horarios_livres').length;
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
    expect(chamadas('clinica_agendar_para')[0].args).toEqual({
      p_profissional: 'fisio', p_cliente: 'pac-1', p_inicio: as(9), p_tipo: 'retorno', p_observacoes: null,
    });
    expect(h.inseridos).toHaveLength(0);
    await waitFor(() => expect(h.avisos).toEqual([expect.objectContaining({ title: 'Marcado ✅', description: expect.stringContaining('Maria Silva') })]));
    await waitFor(() => expect(chamadas('clinica_horarios_livres').length).toBeGreaterThan(antes));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('manda ao servidor o tipo de consulta e a observação que a recepção preencheu', async () => {
    await abrirHorariosLivres();
    await escolherHorarioE_Cliente();
    await escolher('Tipo', 'Reavaliação');
    fireEvent.change(screen.getByPlaceholderText(/convênio/), { target: { value: ' trazer exames ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
    expect(chamadas('clinica_agendar_para')[0].args).toMatchObject({ p_tipo: 'reavaliacao', p_observacoes: 'trazer exames', p_cliente: 'pac-1' });
  });

  it('só marca cliente cadastrado na clínica: não há campo de nome avulso', async () => {
    await abrirHorariosLivres();
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    expect(screen.queryByRole('textbox', { name: 'Nome do cliente sem cadastro' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled();
    expect(screen.getByText(/precisa estar cadastrado na clínica/)).toBeInTheDocument();
  });

  it('se outra pessoa ocupou o horário, avisa, fecha o formulário e atualiza a lista', async () => {
    h.erroAgendar = 'horario_indisponivel';
    await abrirHorariosLivres();
    await escolherHorarioE_Cliente();
    const antes = chamadas('clinica_horarios_livres').length;
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chamadas('clinica_agendar_para')).toHaveLength(1);
    expect(h.avisos).toEqual([expect.objectContaining({ title: 'Não foi possível salvar', description: 'Esse horário não está mais livre. Escolha outro.' })]);
    await waitFor(() => expect(chamadas('clinica_horarios_livres').length).toBeGreaterThan(antes));
  });

  it('outro erro do servidor mantém o formulário aberto para corrigir', async () => {
    h.erroAgendar = 'cliente_ocupado';
    await abrirHorariosLivres();
    await escolherHorarioE_Cliente();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
    await waitFor(() => expect(h.avisos).toEqual([expect.objectContaining({ description: 'Esse cliente já tem outra consulta nesse horário.' })]));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('a cobrança na chegada usa o número da marcação que o servidor devolveu', async () => {
    await abrirHorariosLivres();
    await escolherHorarioE_Cliente();
    fireEvent.click(screen.getByRole('radio', { name: 'Na chegada' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor da cobrança' }), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.vendas).toHaveLength(1));
    expect(h.vendas[0]).toMatchObject({ terapeuta_id: 'fisio', paciente_id: 'pac-1', agendamento_id: 'ag-server', valor_total: 150, status: 'pendente' });
  });
});

describe('um endereço só por clínica e sem alerta falso', () => {
  it('remarcar não mexe no local quando a clínica não tem local ativo', async () => {
    h.agenda = [itemAgenda('a1', 'fisio', 'LX', 9)];
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(within(fisio).getByRole('button', { name: 'Remarcar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
    await waitFor(() => expect(h.atualizados).toHaveLength(1));
    expect(h.atualizados[0].valor).not.toHaveProperty('local_id');
  });

  it('a marcação manual não leva local nem mostra escolha de local', async () => {
    h.agenda = [itemAgenda('a1', 'fisio', 'L1', 9)];
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
    expect(screen.queryByRole('tablist', { name: 'Local' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
    expect(screen.queryByRole('combobox', { name: /Local/ })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome do cliente sem cadastro' }), { target: { value: 'Pedro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0]).not.toHaveProperty('local_id');
  });

  it('o horário livre não tem escolha de local e a chamada ao servidor não leva local', async () => {
    await abrirHorariosLivres();
    expect(screen.queryByRole('combobox', { name: /Local/ })).toBeNull();
    expect(chamadas('clinica_horarios_livres')[0].args).not.toHaveProperty('p_local');
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
    expect(screen.queryByRole('combobox', { name: /Local/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
    expect(chamadas('clinica_agendar_para')[0].args).not.toHaveProperty('p_local');
  });

  it('se o servidor pedir o setor, a mensagem explica que o profissional atende em mais de um', async () => {
    h.erroAgendar = 'local_obrigatorio';
    await abrirHorariosLivres();
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.avisos).toHaveLength(1));
    expect(h.avisos[0].description).toBe('Esse profissional atende em mais de um setor: escolha o setor do atendimento.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('o horário livre que o servidor confirmou não mostra alerta de choque da agenda já carregada', async () => {
    h.agenda = [itemAgenda('a1', 'fisio', null, 9)];
    await abrirHorariosLivres();
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
    expect(screen.queryByText(/Esse horário já tem/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Marcar' })).toBeEnabled();
  });
});

