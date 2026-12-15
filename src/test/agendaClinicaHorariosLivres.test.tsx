import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  horariosPorSetor: {} as Record<string, unknown[]>,
  erroHorarios: null as string | null,
  erroAgendar: null as string | null,
  avisos: [] as Array<{ title?: string; description?: string }>,
  locais: [] as unknown[],
  vinculos: [] as unknown[],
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
        const doSetor = typeof args?.p_local === 'string' ? h.horariosPorSetor[args.p_local] : undefined;
        return Promise.resolve(h.erroHorarios ? { data: null, error: { message: h.erroHorarios } } : { data: doSetor ?? h.horarios, error: null });
      }
      if (nome === 'clinica_agendar_para') {
        return Promise.resolve(h.erroAgendar ? { data: null, error: { message: h.erroAgendar } } : { data: 'ag-server', error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    from: (tabela: string) => {
      const consulta: Record<string, unknown> = {};
      for (const m of ['select', 'not', 'gte', 'order', 'eq']) consulta[m] = () => consulta;
      const linhas = tabela === 'clinica_locais' ? h.locais : tabela === 'clinica_membro_locais' ? h.vinculos : [];
      consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok);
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

let clienteDeConsultas: QueryClient;

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clienteDeConsultas = qc;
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
  h.locais = [];
  h.vinculos = [];
  h.horariosPorSetor = {};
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

describe('clínica sem setores cadastrados e sem alerta falso', () => {
  it('remarcar não mexe no setor quando a clínica não tem setor ativo', async () => {
    h.agenda = [itemAgenda('a1', 'fisio', 'LX', 9)];
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(within(fisio).getByRole('button', { name: 'Remarcar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
    await waitFor(() => expect(h.atualizados).toHaveLength(1));
    expect(h.atualizados[0].valor).not.toHaveProperty('local_id');
  });

  it('a marcação manual não leva setor nem mostra escolha de setor', async () => {
    h.agenda = [itemAgenda('a1', 'fisio', 'L1', 9)];
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
    expect(screen.queryByRole('tablist', { name: 'Setor' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
    expect(screen.queryByRole('combobox', { name: /Setor/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome do cliente sem cadastro' }), { target: { value: 'Pedro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0]).not.toHaveProperty('local_id');
  });

  it('o horário livre não tem escolha de setor e a chamada ao servidor não leva setor', async () => {
    await abrirHorariosLivres();
    expect(screen.queryByRole('combobox', { name: /Setor/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
    expect(chamadas('clinica_horarios_livres')[0].args).not.toHaveProperty('p_local');
    fireEvent.click(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
    expect(screen.queryByRole('combobox', { name: /Setor/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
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


describe('clínica com setores (um endereço, várias divisões)', () => {
  const setor = (id: string, nome: string, ativo = true) => ({ id, clinica_id: 'c1', nome, endereco: null, ativo });
  // Ordem alfabética, como o banco devolve. Hidroterapia está desativado.
  const comSetores = () => {
    h.locais = [setor('S3', 'Hidroterapia', false), setor('S1', 'Musculação'), setor('S2', 'Pilates')];
    // Bruno (m1) atende em Musculação e Pilates; Ana (m2) só em Pilates.
    h.vinculos = [
      { membro_id: 'm1', local_id: 'S1' }, { membro_id: 'm1', local_id: 'S2' }, { membro_id: 'm2', local_id: 'S2' },
    ];
  };
  const escolherCliente = async () => {
    fireEvent.change(await screen.findByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
  };
  const botoesDoSetor = async () => within(await screen.findByRole('group', { name: 'Setor do atendimento' })).getAllByRole('button');
  const botaoDoSetor = async (nome: string) => (await botoesDoSetor()).find((b) => b.textContent?.startsWith(nome)) as HTMLElement;
  const fisioNoHorarioLivre = () => screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ });
  const horarioDoFisio = (locais?: string[]) => [livre('fisio', 'Bruno Fisio', as(9), as(9, 50), locais ? { locais } : {})];

  describe('aba Horários livres', () => {
    it('com mais de um setor ativo aparece o filtro de setor, sem o desativado, e a busca leva o setor escolhido', async () => {
      comSetores();
      await abrirHorariosLivres();
      expect(chamadas('clinica_horarios_livres')[0].args).not.toHaveProperty('p_local');
      fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Setor dos horários livres' }), { key: 'Enter' });
      expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Todos os setores', 'Musculação', 'Pilates']);
      fireEvent.click(screen.getByRole('option', { name: 'Pilates' }));
      await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toEqual({
        p_profissional: null, p_local: 'S2',
        p_de: format(hoje, 'yyyy-MM-dd'), p_ate: format(addDays(hoje, 6), 'yyyy-MM-dd'), p_limite: 200,
      }));
    });

    it('a lista muda com o setor e volta ao escolher "Todos os setores"', async () => {
      comSetores();
      h.horarios = [livre('fisio', 'Bruno Fisio', as(9), as(9, 50)), livre('nutri', 'Ana Nutri', as(14), as(14, 50))];
      h.horariosPorSetor = { S2: [livre('nutri', 'Ana Nutri', as(14), as(14, 50))] };
      await abrirHorariosLivres();
      expect(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ })).toBeInTheDocument();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Marcar Bruno Fisio/ })).toBeNull());
      expect(screen.getByRole('button', { name: /Marcar Ana Nutri dia \d\d\/\d\d às 14:00$/ })).toBeInTheDocument();
      await escolher('Setor dos horários livres', 'Todos os setores');
      expect(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ })).toBeInTheDocument();
    });

    it('o setor e o profissional filtram juntos', async () => {
      comSetores();
      await abrirHorariosLivres();
      await escolher('Profissional dos horários livres', 'Bruno Fisio');
      await escolher('Setor dos horários livres', 'Musculação');
      await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toMatchObject({ p_profissional: 'fisio', p_local: 'S1' }));
    });

    it('com um só setor ativo o filtro não aparece, mas o nome do setor continua ao lado do profissional', async () => {
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S2', 'Pilates')];
      h.horarios = horarioDoFisio(['S2']);
      await abrirHorariosLivres();
      expect(await screen.findByText('Bruno Fisio', { selector: 'p' })).toHaveTextContent('Bruno Fisio · Pilates');
      expect(screen.queryByRole('combobox', { name: 'Setor dos horários livres' })).toBeNull();
    });

    it('sem setores cadastrados não há filtro e o nome do profissional vem sozinho', async () => {
      await abrirHorariosLivres();
      const nomes = await screen.findAllByText('Bruno Fisio', { selector: 'p' });
      expect(nomes.map((n) => n.textContent)).toEqual(['Bruno Fisio', 'Bruno Fisio']);
      expect(screen.queryByRole('combobox', { name: 'Setor dos horários livres' })).toBeNull();
    });

    it('mostra ao lado de cada profissional os setores em que ele tem horário, em ordem, sem repetir e sem setor desconhecido', async () => {
      comSetores();
      h.horarios = [
        livre('fisio', 'Bruno Fisio', as(9), as(9, 50), { locais: ['S2'] }),
        livre('fisio', 'Bruno Fisio', as(10), as(10, 50), { locais: ['S2', 'S1'] }),
        livre('nutri', 'Ana Nutri', as(14), as(14, 50), { locais: ['S2', 'ZZZ', 'S3'] }),
      ];
      await abrirHorariosLivres();
      expect(await screen.findByText('Bruno Fisio', { selector: 'p' })).toHaveTextContent('Bruno Fisio · Musculação, Pilates');
      expect(screen.getByText('Ana Nutri', { selector: 'p' })).toHaveTextContent('Ana Nutri · Pilates');
    });

    it('se o servidor não listar o setor filtrado nesse horário, o formulário não o escolhe por conta própria', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S1', 'S2']);
      h.horariosPorSetor = { S2: horarioDoFisio(['S1']) };
      await abrirHorariosLivres();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toHaveProperty('p_local', 'S2'));
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação']);
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).toMatchObject({ p_local: 'S1' });
    });

    it('setor filtrado que a clínica desativa depois sai da busca e o filtro some se sobrar só um', async () => {
      comSetores();
      h.horarios = [livre('fisio', 'Bruno Fisio', as(9), as(9, 50)), livre('nutri', 'Ana Nutri', as(14), as(14, 50))];
      h.horariosPorSetor = { S2: [livre('nutri', 'Ana Nutri', as(14), as(14, 50))] };
      await abrirHorariosLivres();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Marcar Bruno Fisio/ })).toBeNull());
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S1', 'Musculação'), setor('S2', 'Pilates', false)];
      await act(async () => { await clienteDeConsultas.invalidateQueries({ queryKey: ['clinica-locais', 'c1'] }); });
      await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Setor dos horários livres' })).toBeNull());
      expect(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ })).toBeInTheDocument();
    });

    it('se a clínica desativa o outro setor e sobra só o filtrado, o filtro some e a lista volta a ser de todos', async () => {
      comSetores();
      h.horarios = [livre('fisio', 'Bruno Fisio', as(9), as(9, 50)), livre('nutri', 'Ana Nutri', as(14), as(14, 50))];
      h.horariosPorSetor = { S2: [livre('nutri', 'Ana Nutri', as(14), as(14, 50))] };
      await abrirHorariosLivres();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Marcar Bruno Fisio/ })).toBeNull());
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S1', 'Musculação', false), setor('S2', 'Pilates')];
      await act(async () => { await clienteDeConsultas.invalidateQueries({ queryKey: ['clinica-locais', 'c1'] }); });
      await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Setor dos horários livres' })).toBeNull());
      expect(await screen.findByRole('button', { name: /Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/ })).toBeInTheDocument();
    });

    it('o rótulo do botão do horário continua só com o nome, o dia e a hora', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S1', 'S2']);
      await abrirHorariosLivres();
      expect(await fisioNoHorarioLivre()).toHaveAccessibleName(/^Marcar Bruno Fisio dia \d\d\/\d\d às 09:00$/);
    });
  });

  describe('marcar por um horário livre', () => {
    it('profissional com dois setores: a marcação só vale depois de escolher o setor, e o servidor recebe o escolhido', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S1', 'S2']);
      await abrirHorariosLivres();
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação', 'Pilates']);
      expect(screen.getByText('Setor *')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled();
      expect(screen.getByText(/escolha o setor para marcar/)).toBeInTheDocument();
      fireEvent.click(await botaoDoSetor('Pilates'));
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeEnabled();
      expect(screen.queryByText(/escolha o setor para marcar/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).toEqual({
        p_profissional: 'fisio', p_cliente: 'pac-1', p_inicio: as(9), p_local: 'S2', p_tipo: 'retorno', p_observacoes: null,
      });
      expect(h.inseridos).toHaveLength(0);
    });

    it('profissional com um só setor: o setor já vem escolhido e vai para o servidor', async () => {
      comSetores();
      h.horarios = [livre('nutri', 'Ana Nutri', as(14), as(14, 50), { locais: ['S2'] })];
      await abrirHorariosLivres();
      fireEvent.click(await screen.findByRole('button', { name: /Marcar Ana Nutri dia \d\d\/\d\d às 14:00$/ }));
      await escolherCliente();
      const botoes = await botoesDoSetor();
      expect(botoes.map((b) => b.textContent)).toEqual(['Pilates']);
      expect(botoes[0]).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).toMatchObject({ p_profissional: 'nutri', p_local: 'S2' });
    });

    it('o setor filtrado antes de clicar no horário já vem escolhido no formulário', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S1', 'S2']);
      await abrirHorariosLivres();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toHaveProperty('p_local', 'S2'));
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      expect(await botaoDoSetor('Pilates')).toHaveAttribute('aria-pressed', 'true');
      expect(await botaoDoSetor('Musculação')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).toMatchObject({ p_local: 'S2' });
    });

    it('a pessoa pode trocar o setor que veio do filtro', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S1', 'S2']);
      await abrirHorariosLivres();
      await escolher('Setor dos horários livres', 'Pilates');
      await waitFor(() => expect(chamadas('clinica_horarios_livres').at(-1)?.args).toHaveProperty('p_local', 'S2'));
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      fireEvent.click(await botaoDoSetor('Musculação'));
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).toMatchObject({ p_local: 'S1' });
    });

    it('um horário que o servidor mandou sem lista de setores não pede setor nem manda setor', async () => {
      comSetores();
      h.horarios = horarioDoFisio();
      await abrirHorariosLivres();
      await screen.findByRole('combobox', { name: 'Setor dos horários livres' });
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      expect(screen.queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(chamadas('clinica_agendar_para')).toHaveLength(1));
      expect(chamadas('clinica_agendar_para')[0].args).not.toHaveProperty('p_local');
    });

    it('setor desativado na lista do servidor não é oferecido', async () => {
      comSetores();
      h.horarios = horarioDoFisio(['S3', 'S1']);
      await abrirHorariosLivres();
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação']);
    });

    it('se o servidor recusar o setor, a mensagem diz que o profissional não atende nele e o formulário continua aberto', async () => {
      comSetores();
      h.erroAgendar = 'profissional_fora_do_local';
      h.horarios = horarioDoFisio(['S1', 'S2']);
      await abrirHorariosLivres();
      fireEvent.click(await fisioNoHorarioLivre());
      await escolherCliente();
      fireEvent.click(await botaoDoSetor('Musculação'));
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(h.avisos).toHaveLength(1));
      expect(h.avisos[0].description).toBe('Esse profissional não atende nesse setor.');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('marcação manual', () => {
    const abrirParaFisio = async () => {
      renderizar();
      await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
      fireEvent.click(screen.getByRole('button', { name: 'Marcar para Bruno Fisio' }));
    };
    const preencherNomeAvulso = (nome = 'Pedro') =>
      fireEvent.change(screen.getByRole('textbox', { name: 'Nome do cliente sem cadastro' }), { target: { value: nome } });

    it('profissional com dois setores: oferece só os ativos dele e não marca sem escolher', async () => {
      comSetores();
      await abrirParaFisio();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação', 'Pilates']);
      preencherNomeAvulso();
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled();
      expect(screen.getByText(/escolha o setor para marcar/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      expect(h.inseridos).toHaveLength(0);
      fireEvent.click(await botaoDoSetor('Musculação'));
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(h.inseridos).toHaveLength(1));
      expect(h.inseridos[0]).toMatchObject({ terapeuta_id: 'fisio', local_id: 'S1', titulo: 'Pedro' });
    });

    it('profissional com um setor só: já vem escolhido e grava nele', async () => {
      comSetores();
      renderizar();
      await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
      fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
      const botoes = await botoesDoSetor();
      expect(botoes.map((b) => b.textContent)).toEqual(['Pilates']);
      expect(botoes[0]).toHaveAttribute('aria-pressed', 'true');
      preencherNomeAvulso();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(h.inseridos).toHaveLength(1));
      expect(h.inseridos[0]).toMatchObject({ terapeuta_id: 'nutri', local_id: 'S2' });
    });

    it('trocar o profissional descarta o setor escolhido para o anterior', async () => {
      comSetores();
      await abrirParaFisio();
      fireEvent.click(await botaoDoSetor('Musculação'));
      await escolher('Profissional', 'Ana Nutri');
      await waitFor(async () => expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Pilates']));
      preencherNomeAvulso();
      fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
      await waitFor(() => expect(h.inseridos).toHaveLength(1));
      expect(h.inseridos[0]).toMatchObject({ terapeuta_id: 'nutri', local_id: 'S2' });
    });

    it('trocar para um profissional com dois setores pede a escolha de novo', async () => {
      comSetores();
      renderizar();
      await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
      fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
      await botoesDoSetor();
      preencherNomeAvulso();
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeEnabled();
      await escolher('Profissional', 'Bruno Fisio');
      await waitFor(async () => expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação', 'Pilates']));
      expect((await botoesDoSetor()).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
      expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled();
    });

    it('profissional que ainda não foi ligado a nenhum setor pode marcar em qualquer setor ativo', async () => {
      comSetores();
      h.vinculos = [{ membro_id: 'm2', local_id: 'S2' }];
      await abrirParaFisio();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação', 'Pilates']);
    });

    it('um setor desativado nunca é oferecido na marcação manual', async () => {
      comSetores();
      h.vinculos = [{ membro_id: 'm1', local_id: 'S3' }, { membro_id: 'm1', local_id: 'S1' }];
      await abrirParaFisio();
      expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Musculação']);
    });
  });

  describe('remarcar', () => {
    const remarcarO = async (profissional: string) => {
      renderizar();
      const coluna = await screen.findByRole('region', { name: `Agenda de ${profissional}` });
      await screen.findByRole('tablist', { name: 'Setor' });
      fireEvent.click(await within(coluna).findByRole('button', { name: 'Remarcar' }));
    };

    it('mostra o setor da marcação e, se só mudou o horário, não mexe no setor', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9)];
      await remarcarO('Bruno Fisio');
      expect((await botaoDoSetor('Musculação')).getAttribute('aria-pressed')).toBe('true');
      fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '15:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).not.toHaveProperty('local_id');
    });

    it('trocar o setor na remarcação grava o novo setor', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9)];
      await remarcarO('Bruno Fisio');
      fireEvent.click(await botaoDoSetor('Pilates'));
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).toMatchObject({ local_id: 'S2' });
    });

    it('tirar o setor de quem atende em dois não deixa salvar sem escolher outro', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9)];
      await remarcarO('Bruno Fisio');
      fireEvent.click(await botaoDoSetor('Musculação'));
      expect(screen.getByRole('button', { name: 'Salvar remarcação' })).toBeDisabled();
    });

    it('marcação antiga sem setor, de profissional com dois setores, pede para escolher', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', null, 9)];
      await remarcarO('Bruno Fisio');
      await botoesDoSetor();
      expect(screen.getByRole('button', { name: 'Salvar remarcação' })).toBeDisabled();
      fireEvent.click(await botaoDoSetor('Pilates'));
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).toMatchObject({ local_id: 'S2' });
    });

    it('marcação antiga sem setor, de profissional com um setor só, passa a ficar nele', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'nutri', null, 9)];
      await remarcarO('Ana Nutri');
      expect((await botaoDoSetor('Pilates')).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).toMatchObject({ local_id: 'S2' });
    });

    it('marcação num setor que foi desativado continua aparecendo, pode ser remarcada e não troca de setor sozinha', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S3', 9)];
      await remarcarO('Bruno Fisio');
      const botoes = await botoesDoSetor();
      expect(botoes.map((b) => b.textContent)).toEqual(['Musculação', 'Pilates', 'Hidroterapia (desativado)']);
      expect(botoes[2]).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).not.toHaveProperty('local_id');
    });

    it('trocar o profissional na remarcação descarta o setor do anterior', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9)];
      await remarcarO('Bruno Fisio');
      await escolher('Profissional', 'Ana Nutri');
      await waitFor(async () => expect((await botoesDoSetor()).map((b) => b.textContent)).toEqual(['Pilates']));
      fireEvent.click(screen.getByRole('button', { name: 'Salvar remarcação' }));
      await waitFor(() => expect(h.atualizados).toHaveLength(1));
      expect(h.atualizados[0].valor).toMatchObject({ terapeuta_id: 'nutri', local_id: 'S2' });
    });
  });

  describe('agenda do dia', () => {
    const duas = () => {
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9), itemAgenda('a2', 'nutri', 'S2', 10), itemAgenda('a3', 'fisio', null, 11)];
    };

    it('cada marcação mostra o seu setor; a que não tem setor não mostra nada', async () => {
      comSetores();
      duas();
      renderizar();
      const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
      const nutri = screen.getByRole('region', { name: 'Agenda de Ana Nutri' });
      expect(await within(fisio).findByText('Setor Musculação')).toBeInTheDocument();
      expect(within(fisio).getAllByText(/^Setor /)).toHaveLength(1);
      expect(within(nutri).getByText('Setor Pilates')).toBeInTheDocument();
    });

    it('com mais de um setor ativo há abas de setor, sem o desativado', async () => {
      comSetores();
      duas();
      renderizar();
      const abas = await screen.findByRole('tablist', { name: 'Setor' });
      await waitFor(() => expect(within(abas).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Todos os setores', 'Musculação', 'Pilates']));
      expect(within(abas).getByRole('tab', { name: 'Todos os setores' })).toHaveAttribute('aria-selected', 'true');
    });

    it('escolher um setor mostra só as marcações dele, e "Todos os setores" traz tudo de volta', async () => {
      comSetores();
      duas();
      renderizar();
      const abas = await screen.findByRole('tablist', { name: 'Setor' });
      fireEvent.click(await within(abas).findByRole('tab', { name: 'Pilates' }));
      const fisio = screen.getByRole('region', { name: 'Agenda de Bruno Fisio' });
      const nutri = screen.getByRole('region', { name: 'Agenda de Ana Nutri' });
      expect(within(abas).getByRole('tab', { name: 'Pilates' })).toHaveAttribute('aria-selected', 'true');
      expect(within(nutri).getByText('Cliente a2')).toBeInTheDocument();
      expect(within(fisio).queryByText('Cliente a1')).toBeNull();
      expect(within(fisio).queryByText('Cliente a3')).toBeNull();
      expect(within(fisio).getByText('Nada marcado neste setor.')).toBeInTheDocument();
      expect(within(fisio).queryByText('Livre o dia todo.')).toBeNull();
      fireEvent.click(within(abas).getByRole('tab', { name: 'Todos os setores' }));
      expect(within(fisio).getByText('Cliente a1')).toBeInTheDocument();
      expect(within(fisio).getByText('Cliente a3')).toBeInTheDocument();
    });

    it('o filtro de setor e o de profissional andam juntos', async () => {
      comSetores();
      duas();
      renderizar();
      const abas = await screen.findByRole('tablist', { name: 'Setor' });
      fireEvent.click(await within(abas).findByRole('tab', { name: 'Musculação' }));
      fireEvent.click(within(screen.getByRole('tablist', { name: 'Profissional' })).getByRole('tab', { name: 'Bruno Fisio' }));
      expect(screen.queryByRole('region', { name: 'Agenda de Ana Nutri' })).toBeNull();
      const fisio = screen.getByRole('region', { name: 'Agenda de Bruno Fisio' });
      expect(within(fisio).getByText('Cliente a1')).toBeInTheDocument();
      expect(within(fisio).queryByText('Cliente a3')).toBeNull();
    });

    it('sem filtro de setor, um profissional sem marcações continua "Livre o dia todo"', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S1', 9)];
      renderizar();
      const nutri = await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
      expect(within(nutri).getByText('Livre o dia todo.')).toBeInTheDocument();
    });

    it('setor filtrado que a clínica desativa depois deixa de filtrar a agenda', async () => {
      comSetores();
      duas();
      renderizar();
      const abas = await screen.findByRole('tablist', { name: 'Setor' });
      fireEvent.click(await within(abas).findByRole('tab', { name: 'Pilates' }));
      const fisio = screen.getByRole('region', { name: 'Agenda de Bruno Fisio' });
      expect(within(fisio).queryByText('Cliente a1')).toBeNull();
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S1', 'Musculação'), setor('S2', 'Pilates', false)];
      await act(async () => { await clienteDeConsultas.invalidateQueries({ queryKey: ['clinica-locais', 'c1'] }); });
      await waitFor(() => expect(screen.queryByRole('tablist', { name: 'Setor' })).toBeNull());
      expect(within(fisio).getByText('Cliente a1')).toBeInTheDocument();
      expect(within(fisio).getByText('Cliente a3')).toBeInTheDocument();
    });

    it('se a clínica desativa o outro setor e sobra só o filtrado, as abas somem e a agenda mostra tudo', async () => {
      comSetores();
      duas();
      renderizar();
      const abas = await screen.findByRole('tablist', { name: 'Setor' });
      fireEvent.click(await within(abas).findByRole('tab', { name: 'Pilates' }));
      const fisio = screen.getByRole('region', { name: 'Agenda de Bruno Fisio' });
      expect(within(fisio).queryByText('Cliente a1')).toBeNull();
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S1', 'Musculação', false), setor('S2', 'Pilates')];
      await act(async () => { await clienteDeConsultas.invalidateQueries({ queryKey: ['clinica-locais', 'c1'] }); });
      await waitFor(() => expect(screen.queryByRole('tablist', { name: 'Setor' })).toBeNull());
      expect(within(fisio).getByText('Cliente a1')).toBeInTheDocument();
      expect(within(fisio).getByText('Cliente a3')).toBeInTheDocument();
    });

    it('com um só setor ativo não há abas de setor, mas a marcação mostra o setor', async () => {
      h.locais = [setor('S3', 'Hidroterapia', false), setor('S2', 'Pilates')];
      h.agenda = [itemAgenda('a2', 'nutri', 'S2', 10)];
      renderizar();
      const nutri = await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
      expect(await within(nutri).findByText('Setor Pilates')).toBeInTheDocument();
      expect(screen.queryByRole('tablist', { name: 'Setor' })).toBeNull();
    });

    it('marcação num setor desativado não mostra o nome do setor nem some da agenda', async () => {
      comSetores();
      h.agenda = [itemAgenda('a1', 'fisio', 'S3', 9)];
      renderizar();
      const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
      await screen.findByRole('tablist', { name: 'Setor' });
      expect(within(fisio).getByText('Cliente a1')).toBeInTheDocument();
      expect(within(fisio).getByText('Setor Hidroterapia')).toBeInTheDocument();
    });
  });
});
