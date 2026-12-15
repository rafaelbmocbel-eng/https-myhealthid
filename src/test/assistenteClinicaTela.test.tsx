import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  papel: 'recepcao' as string,
  carregando: false,
  convites: [] as Array<{ mensagem: string; historico: Array<{ role: string; content: string }> }>,
  funcoes: [] as string[],
  rpcs: [] as Array<{ nome: string; args?: Record<string, unknown> }>,
  respostaDoAssistente: null as null | ((n: number) => { data: unknown; error: unknown }),
  respostaDoBanco: {} as Record<string, () => Promise<{ data: unknown; error: unknown }>>,
  segurar: null as null | Promise<void>,
}));

vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel, loading: h.carregando }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.rpcs.push({ nome, args });
      const resposta = h.respostaDoBanco[nome];
      return resposta ? resposta() : Promise.resolve({ data: null, error: null });
    },
    functions: {
      invoke: async (nome: string, opcoes: { body: { mensagem: string; historico: Array<{ role: string; content: string }> } }) => {
        h.funcoes.push(nome);
        h.convites.push(opcoes.body);
        if (h.segurar) await h.segurar;
        return h.respostaDoAssistente ? h.respostaDoAssistente(h.convites.length) : { data: { resposta: 'ok', acoes: [] }, error: null };
      },
    },
  },
}));

import AssistenteClinica from '@/pages/AssistenteClinica';
import {
  acaoDaProposta, avisoDaSerie, AVISO_DA_SERIE, erroDeConfirmacaoConhecido, escopoDoAssistente, historicoParaEnviar, linhasDaProposta, mensagemDaConfirmacao,
  textosDaPagina, textosDaProposta, tipoLegivel, validadeDaProposta,
  type MensagemDoChat, type PropostaDoAssistente,
} from '@/lib/clinica/assistente';
import { confirmarProposta, descartarProposta, perguntarAoAssistente } from '@/lib/clinica/assistenteApi';
import CartaoDaProposta from '@/components/clinica/CartaoDaProposta';

const iso = (dia: number, hora: number, min = 0) => new Date(2026, 11, dia, hora, min).toISOString();
const agoraMais = (minutos: number) => new Date(Date.now() + minutos * 60_000).toISOString();

const proposta = (id = 'acao-1', extra: Partial<PropostaDoAssistente> = {}): PropostaDoAssistente => ({
  id,
  expira_em: agoraMais(15),
  resumo: { cliente_nome: 'MARIA SILVA', profissional_nome: 'Beatriz Lima', local_nome: 'Centro', inicio: iso(16, 9), fim: iso(16, 10), tipo: 'retorno' },
  ...extra,
});

const propostaDeRemarcacao = (id = 'rem-1', extra: Partial<PropostaDoAssistente> = {}): PropostaDoAssistente => ({
  id,
  expira_em: agoraMais(15),
  resumo: {
    acao: 'remarcar', cliente_nome: 'MARIA SILVA', profissional_nome: 'Beatriz Lima', local_nome: 'Centro',
    inicio_anterior: iso(16, 9), fim_anterior: iso(16, 10), inicio: iso(17, 14), fim: iso(17, 15), tipo: 'retorno',
  },
  ...extra,
});

const propostaDeCancelamento = (id = 'can-1', extra: Partial<PropostaDoAssistente> = {}): PropostaDoAssistente => ({
  id,
  expira_em: agoraMais(15),
  resumo: { acao: 'cancelar', cliente_nome: 'MARIA SILVA', profissional_nome: 'Beatriz Lima', local_nome: 'Centro', inicio: iso(16, 9), fim: iso(16, 10), tipo: 'retorno' },
  ...extra,
});

beforeEach(() => {
  h.papel = 'recepcao';
  h.carregando = false;
  h.convites = [];
  h.funcoes = [];
  h.rpcs = [];
  h.respostaDoAssistente = null;
  h.respostaDoBanco = {};
  h.segurar = null;
});
afterEach(cleanup);

describe('textos do assistente na tela', () => {
  it('traduz o tipo de consulta e cai em retorno quando não conhece', () => {
    expect(tipoLegivel('primeira_consulta')).toBe('Primeira consulta');
    expect(tipoLegivel('retorno')).toBe('Retorno');
    expect(tipoLegivel('reavaliacao')).toBe('Reavaliação');
    expect(tipoLegivel('outro')).toBe('Outro');
    expect(tipoLegivel('cirurgia')).toBe('Retorno');
    expect(tipoLegivel(null)).toBe('Retorno');
  });

  it('o cartão mostra cliente, profissional, quando, setor e tipo, nessa ordem', () => {
    expect(linhasDaProposta(proposta().resumo)).toEqual([
      { rotulo: 'Cliente', valor: 'MARIA SILVA' },
      { rotulo: 'Profissional', valor: 'Beatriz Lima' },
      { rotulo: 'Quando', valor: 'Quarta-feira, 16/12 às 09:00 até 10:00' },
      { rotulo: 'Setor', valor: 'Centro' },
      { rotulo: 'Tipo', valor: 'Retorno' },
    ]);
  });

  it('sem setor a linha do setor some, e dados faltando viram textos neutros', () => {
    const sem = linhasDaProposta({ cliente_nome: null, profissional_nome: '', local_nome: null, inicio: null, tipo: 'reavaliacao' });
    expect(sem.map((l) => l.rotulo)).toEqual(['Cliente', 'Profissional', 'Quando', 'Tipo']);
    expect(sem.map((l) => l.valor)).toEqual(['Cliente', 'Profissional', 'Horário não informado', 'Reavaliação']);
    expect(linhasDaProposta({ inicio: iso(16, 9) }).find((l) => l.rotulo === 'Quando')!.valor).toBe('Quarta-feira, 16/12 às 09:00');
  });

  it('sem o campo acao (propostas antigas) a proposta é de marcação', () => {
    expect(acaoDaProposta({})).toBe('marcar');
    expect(acaoDaProposta({ acao: null })).toBe('marcar');
    expect(acaoDaProposta({ acao: 'marcar' })).toBe('marcar');
    expect(acaoDaProposta({ acao: 'qualquer coisa' })).toBe('marcar');
    expect(acaoDaProposta({ acao: 'remarcar' })).toBe('remarcar');
    expect(acaoDaProposta({ acao: 'cancelar' })).toBe('cancelar');
  });

  it('cada tipo de proposta tem os seus textos', () => {
    expect(textosDaProposta('marcar')).toEqual({
      regiao: 'Marcação preparada pelo assistente', pendente: 'Marcação preparada, falta você confirmar',
      feita: 'Marcado', botao: 'Confirmar marcação', sucesso: 'A consulta já está na agenda.',
    });
    expect(textosDaProposta('remarcar')).toEqual({
      regiao: 'Remarcação preparada pelo assistente', pendente: 'Remarcação preparada, falta você confirmar',
      feita: 'Remarcado', botao: 'Confirmar remarcação', sucesso: 'A consulta foi remarcada na agenda.',
    });
    expect(textosDaProposta('cancelar')).toEqual({
      regiao: 'Cancelamento preparado pelo assistente', pendente: 'Cancelamento preparado, falta você confirmar',
      feita: 'Cancelado', botao: 'Confirmar cancelamento', sucesso: 'A consulta foi cancelada na agenda.',
    });
  });

  it('a remarcação mostra de quando para quando, sem a linha de tipo', () => {
    expect(linhasDaProposta(propostaDeRemarcacao().resumo)).toEqual([
      { rotulo: 'Cliente', valor: 'MARIA SILVA' },
      { rotulo: 'Profissional', valor: 'Beatriz Lima' },
      { rotulo: 'De', valor: 'Quarta-feira, 16/12 às 09:00 até 10:00' },
      { rotulo: 'Para', valor: 'Quinta-feira, 17/12 às 14:00 até 15:00' },
      { rotulo: 'Setor', valor: 'Centro' },
    ]);
  });

  it('remarcar para outro profissional mostra de quem para quem', () => {
    const r = linhasDaProposta({ ...propostaDeRemarcacao().resumo, profissional_anterior_nome: 'Carlos Dias', local_nome: null });
    expect(r.find((l) => l.rotulo === 'Profissional')!.valor).toBe('Carlos Dias → Beatriz Lima');
    expect(r.map((l) => l.rotulo)).toEqual(['Cliente', 'Profissional', 'De', 'Para']);
  });

  it('remarcação com dados faltando vira textos neutros', () => {
    const r = linhasDaProposta({ acao: 'remarcar' });
    expect(r.map((l) => l.valor)).toEqual(['Cliente', 'Profissional', 'Horário não informado', 'Horário não informado']);
  });

  it('o cancelamento mostra quem, com quem e quando, sem tipo', () => {
    expect(linhasDaProposta(propostaDeCancelamento().resumo)).toEqual([
      { rotulo: 'Cliente', valor: 'MARIA SILVA' },
      { rotulo: 'Profissional', valor: 'Beatriz Lima' },
      { rotulo: 'Quando', valor: 'Quarta-feira, 16/12 às 09:00 até 10:00' },
      { rotulo: 'Setor', valor: 'Centro' },
    ]);
    expect(linhasDaProposta({ acao: 'cancelar', inicio: iso(16, 9) }).map((l) => l.rotulo)).toEqual(['Cliente', 'Profissional', 'Quando']);
  });

  it('a validade avisa até que horas vale, e quando já venceu', () => {
    const agora = new Date(2026, 11, 15, 14, 30);
    expect(validadeDaProposta(new Date(2026, 11, 15, 14, 45).toISOString(), agora)).toEqual({ vencida: false, texto: 'Vale até 14:45' });
    expect(validadeDaProposta(new Date(2026, 11, 15, 14, 30).toISOString(), agora)).toEqual({ vencida: true, texto: 'Venceu. Peça de novo ao assistente.' });
    expect(validadeDaProposta(new Date(2026, 11, 15, 14, 0).toISOString(), agora).vencida).toBe(true);
    expect(validadeDaProposta(null, agora)).toEqual({ vencida: false, texto: '' });
    expect(validadeDaProposta('amanhã', agora)).toEqual({ vencida: false, texto: '' });
  });

  it('data ou hora que não dá para ler não derruba o cartão', () => {
    expect(linhasDaProposta({ inicio: iso(16, 9), fim: 'lixo' }).find((l) => l.rotulo === 'Quando')!.valor).toBe('Quarta-feira, 16/12 às 09:00');
    expect(linhasDaProposta({ inicio: 'lixo', fim: iso(16, 10) }).find((l) => l.rotulo === 'Quando')!.valor).toBe('Horário não informado');
  });

  it('meio minuto antes do prazo ainda vale', () => {
    const agora = new Date(2026, 11, 15, 14, 30, 0);
    expect(validadeDaProposta(new Date(2026, 11, 15, 14, 30, 30).toISOString(), agora).vencida).toBe(false);
    expect(validadeDaProposta(new Date(2026, 11, 15, 14, 29, 59).toISOString(), agora).vencida).toBe(true);
  });

  it.each([
    ['acao_ja_decidida', /já foi decidida/],
    ['proposta_expirada', /venceu/],
    ['horario_indisponivel', /não está mais livre/],
    ['cliente_ocupado', /outra consulta nesse horário/],
    ['local_obrigatorio', /setor da proposta/],
    ['local_invalido', /setor da proposta/],
    ['profissional_fora_do_local', /setor da proposta/],
    ['cliente_invalido', /aceitou o termo/],
    ['profissional_invalido', /não atende mais/],
    ['so_administrador_ou_recepcao', /Só o administrador e a recepção/],
    ['consulta_mudou', /mudou depois que a proposta/],
    ['consulta_invalida', /não existe mais na agenda/],
    ['consulta_nao_alteravel', /já foi cancelada ou concluída/],
    ['consulta_sem_cliente', /não tem cliente/],
    ['consulta_ja_passou', /já passou/],
    ['sem_mudanca', /já está nesse horário/],
    ['acao_invalida', /não existe mais/],
    ['nao_autenticado', /Entre de novo/],
  ])('o código %s vira um texto claro', (codigo, texto) => {
    expect(mensagemDaConfirmacao(codigo)).toMatch(texto);
    expect(mensagemDaConfirmacao(new Error(`algo: ${codigo}`))).toMatch(texto);
    expect(mensagemDaConfirmacao({ message: codigo })).toMatch(texto);
    expect(erroDeConfirmacaoConhecido(codigo)).toBe(true);
    expect(erroDeConfirmacaoConhecido(new Error(codigo))).toBe(true);
  });

  it('erro que não conhecemos é falha genérica, que pode ser repetida', () => {
    expect(mensagemDaConfirmacao(new Error('Failed to fetch'))).toBe('Não consegui concluir agora. Tente de novo.');
    expect(mensagemDaConfirmacao(undefined)).toBe('Não consegui concluir agora. Tente de novo.');
    expect(mensagemDaConfirmacao(null)).toBe('Não consegui concluir agora. Tente de novo.');
    expect(erroDeConfirmacaoConhecido(new Error('Failed to fetch'))).toBe(false);
    expect(erroDeConfirmacaoConhecido(null)).toBe(false);
  });

  it('o histórico enviado tem só as falas de verdade, aparadas e as últimas 10', () => {
    const msg = (id: number, role: 'user' | 'assistant', texto: string, erro?: boolean): MensagemDoChat => ({ id, role, texto, erro });
    const lista = [
      msg(1, 'user', 'oi'), msg(2, 'assistant', 'Falha de rede', true), msg(3, 'user', '   '), msg(4, 'assistant', '  Olá!  '),
      ...Array.from({ length: 12 }, (_, i) => msg(10 + i, i % 2 ? 'assistant' : 'user', `fala ${i}`)),
    ];
    const h10 = historicoParaEnviar(lista);
    expect(h10).toHaveLength(10);
    expect(h10[0]).toEqual({ role: 'user', content: 'fala 2' });
    expect(h10.at(-1)).toEqual({ role: 'assistant', content: 'fala 11' });
    expect(historicoParaEnviar(lista.slice(0, 4))).toEqual([{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'Olá!' }]);
    expect(historicoParaEnviar([msg(1, 'user', 'x'.repeat(3000))])[0].content).toHaveLength(1000);
  });
});

describe('conversa com o servidor e decisão no banco', () => {
  it('pergunta com o pedido e o histórico, e entende a resposta', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Achei 2.', acoes: [proposta()], falhou: false }, error: null });
    const r = await perguntarAoAssistente('quem está marcado?', [{ role: 'user', content: 'oi' }]);
    expect(h.convites).toEqual([{ mensagem: 'quem está marcado?', historico: [{ role: 'user', content: 'oi' }] }]);
    expect(h.funcoes).toEqual(['assistente-clinica']);
    expect(r.resposta).toBe('Achei 2.');
    expect(r.acoes).toHaveLength(1);
    expect(r.falhou).toBe(false);
  });

  it('descarta propostas malformadas e respostas sem texto', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 12, acoes: [null, {}, { id: 3 }, { id: 3, resumo: {} }, { resumo: { cliente_nome: 'x' } }, { id: 'a', resumo: null }, proposta('ok-1')], falhou: 'sim' }, error: null });
    const r = await perguntarAoAssistente('x', []);
    expect(r.acoes.map((a) => a.id)).toEqual(['ok-1']);
    expect(r.resposta).toBe('');
    expect(r.falhou).toBe(false);
    h.respostaDoAssistente = () => ({ data: null, error: null });
    expect(await perguntarAoAssistente('x', [])).toEqual({ resposta: '', acoes: [], falhou: false });
  });

  it('o aviso do servidor (limite, papel) chega inteiro para a tela', async () => {
    h.respostaDoAssistente = () => ({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { status: 429, json: async () => ({ error: 'A clínica chegou ao limite de pedidos ao assistente por hoje.', codigo: 'limite_diario_do_assistente' }) } },
    });
    await expect(perguntarAoAssistente('x', [])).rejects.toMatchObject({ message: 'A clínica chegou ao limite de pedidos ao assistente por hoje.', codigo: 'limite_diario_do_assistente', status: 429 });
  });

  it('confirmar: o banco criou a consulta', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true, status: 'executada', agendamento_id: 'ag-1' }, error: null });
    expect(await confirmarProposta('acao-9')).toEqual({ resultado: 'ok', aviso: '' });
    expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'acao-9' } }]);
  });

  it('confirmar duas vezes (já executada) também conta como marcada', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: false, erro: 'acao_ja_decidida', status: 'executada' }, error: null });
    expect((await confirmarProposta('a')).resultado).toBe('ok');
  });

  it('confirmar: já descartada, vencida e horário ocupado são recusas com texto', async () => {
    const casos: [Record<string, unknown>, RegExp][] = [
      [{ ok: false, erro: 'acao_ja_decidida', status: 'cancelada' }, /já foi decidida/],
      [{ ok: false, erro: 'proposta_expirada', status: 'expirada' }, /venceu/],
      [{ ok: false, erro: 'horario_indisponivel', status: 'falhou' }, /não está mais livre/],
    ];
    for (const [data, texto] of casos) {
      h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data, error: null });
      const r = await confirmarProposta('a');
      expect(r.resultado).toBe('recusada');
      expect(r.aviso).toMatch(texto);
    }
  });

  it('confirmar: erro do banco conhecido é recusa; falha de rede deixa tentar de novo', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: null, error: new Error('acao_invalida') });
    expect(await confirmarProposta('a')).toMatchObject({ resultado: 'recusada', aviso: expect.stringMatching(/não existe mais/) });
    h.respostaDoBanco.assistente_confirmar_acao = async () => { throw new Error('Failed to fetch'); };
    expect(await confirmarProposta('a')).toMatchObject({ resultado: 'erro', aviso: expect.stringMatching(/Tente de novo/) });
  });

  it('ações que não vêm como lista são ignoradas', async () => {
    for (const acoes of ['abc', { id: 'x' }, 7]) {
      h.respostaDoAssistente = () => ({ data: { resposta: 'ok', acoes }, error: null });
      expect((await perguntarAoAssistente('x', [])).acoes).toEqual([]);
    }
  });

  it('o banco sem resposta não vale como marcação feita nem como descarte feito', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: null, error: null });
    expect(await confirmarProposta('a')).toEqual({ resultado: 'recusada', aviso: 'Não consegui concluir agora. Tente de novo.' });
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: null, error: null });
    expect((await descartarProposta('a')).resultado).toBe('recusada');
  });

  it('descartar: erro do banco conhecido é recusa e desconhecido deixa tentar de novo', async () => {
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: null, error: new Error('Failed to fetch') });
    expect((await descartarProposta('a')).resultado).toBe('erro');
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: null, error: new Error('acao_invalida') });
    expect(await descartarProposta('a')).toMatchObject({ resultado: 'recusada', aviso: expect.stringMatching(/não existe mais/) });
    h.respostaDoBanco.assistente_cancelar_acao = async () => { throw new Error('acao_invalida'); };
    expect((await descartarProposta('a')).resultado).toBe('recusada');
  });

  it('descartar: ok, já decidida e falha de rede', async () => {
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: true, status: 'cancelada' }, error: null });
    expect(await descartarProposta('acao-3')).toEqual({ resultado: 'ok', aviso: '' });
    expect(h.rpcs[0]).toEqual({ nome: 'assistente_cancelar_acao', args: { p_acao: 'acao-3' } });
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: false, erro: 'acao_ja_decidida', status: 'executada' }, error: null });
    expect(await descartarProposta('a')).toMatchObject({ resultado: 'recusada', aviso: expect.stringMatching(/já foi decidida/) });
    h.respostaDoBanco.assistente_cancelar_acao = async () => { throw new Error('Failed to fetch'); };
    expect((await descartarProposta('a')).resultado).toBe('erro');
  });
});

let consultas: QueryClient;
function abrir() {
  consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={consultas}><MemoryRouter><AssistenteClinica /></MemoryRouter></QueryClientProvider>);
}
const caixa = () => screen.getByRole('textbox', { name: 'O que você precisa?' }) as HTMLTextAreaElement;
const enviarBotao = () => screen.getByRole('button', { name: 'Enviar pedido' }) as HTMLButtonElement;
async function perguntar(texto: string) {
  fireEvent.change(caixa(), { target: { value: texto } });
  fireEvent.click(enviarBotao());
}

describe('tela do assistente', () => {
  it('todos usam: administrador e recepção falam com a agenda da clínica, profissional e quem atende sozinho com a própria', () => {
    for (const papel of ['dono', 'recepcao']) {
      h.papel = papel;
      const { unmount } = abrir();
      expect(caixa()).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Assistente da clínica' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Voltar para a agenda da clínica' })).toHaveAttribute('href', '/agenda-clinica');
      unmount();
    }
    for (const papel of ['profissional', null]) {
      h.papel = papel as string;
      const { unmount } = abrir();
      expect(caixa()).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Assistente da agenda' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Voltar para a agenda' })).toHaveAttribute('href', '/agenda');
      expect(screen.queryByText(/administrador e da recepção/)).toBeNull();
      unmount();
    }
  });

  it('o profissional vê textos e exemplos dele, e a mesma regra de só mudar quando confirmar', () => {
    h.papel = 'profissional';
    abrir();
    expect(screen.getByText(/Eu acho os seus clientes, vejo a sua agenda/)).toBeInTheDocument();
    expect(screen.getByText(/nada muda na agenda até você confirmar/)).toBeInTheDocument();
    expect(caixa()).toHaveAttribute('placeholder', 'Ex.: marcar a Maria Silva na quarta de manhã');
    expect(screen.getByText(/só vê a sua agenda e os seus clientes/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quem está marcado amanhã?' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quem eu atendo amanhã?' }));
    expect(caixa().value).toBe('Quem eu atendo amanhã?');
    expect(h.convites).toHaveLength(0);
  });

  it('o profissional fala com a mesma função do servidor, e o servidor decide o escopo pelo login', async () => {
    h.papel = 'profissional';
    abrir();
    await perguntar('Quem eu atendo amanhã?');
    await waitFor(() => expect(h.convites).toHaveLength(1));
    expect(h.funcoes).toEqual(['assistente-clinica']);
    expect(h.convites[0]).toEqual({ mensagem: 'Quem eu atendo amanhã?', historico: [] });
  });

  it('enquanto carrega o papel não mostra a conversa', () => {
    h.carregando = true;
    h.papel = 'profissional';
    abrir();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('começa com exemplos que preenchem a caixa sem enviar', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Quem está marcado amanhã?' }));
    expect(caixa().value).toBe('Quem está marcado amanhã?');
    expect(h.convites).toHaveLength(0);
    expect(screen.getByText(/nada muda na agenda até você confirmar/)).toBeInTheDocument();
  });

  it('o botão Enviar só vale com texto, e a caixa tem o limite de 2000 letras', () => {
    abrir();
    expect(enviarBotao()).toBeDisabled();
    fireEvent.change(caixa(), { target: { value: '   ' } });
    expect(enviarBotao()).toBeDisabled();
    fireEvent.change(caixa(), { target: { value: 'oi' } });
    expect(enviarBotao()).toBeEnabled();
    expect(caixa()).toHaveAttribute('maxLength', '2000');
    fireEvent.change(caixa(), { target: { value: 'x'.repeat(2500) } });
    expect(caixa().value).toHaveLength(2000);
  });

  it('envia o pedido, mostra a fala e a resposta, e limpa a caixa', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Hoje há 3 consultas.', acoes: [] }, error: null });
    abrir();
    await perguntar('  Quem está marcado hoje?  ');
    expect(await screen.findByText('Hoje há 3 consultas.')).toBeInTheDocument();
    expect(screen.getByText('Quem está marcado hoje?')).toBeInTheDocument();
    expect(h.convites).toEqual([{ mensagem: 'Quem está marcado hoje?', historico: [] }]);
    expect(caixa().value).toBe('');
    expect(screen.queryByText(/Peça em uma frase|nada muda na agenda/)).toBeNull();
  });

  it('Enter envia e Shift+Enter não', async () => {
    abrir();
    fireEvent.change(caixa(), { target: { value: 'primeiro' } });
    fireEvent.keyDown(caixa(), { key: 'Enter', shiftKey: true });
    expect(h.convites).toHaveLength(0);
    fireEvent.keyDown(caixa(), { key: 'Enter' });
    await waitFor(() => expect(h.convites).toHaveLength(1));
  });

  it('a segunda pergunta leva a conversa até ali (sem os avisos de erro)', async () => {
    h.respostaDoAssistente = (n) => (n === 1 ? { data: { resposta: 'Resposta 1', acoes: [] }, error: null } : n === 2
      ? { data: null, error: { message: 'x', context: { status: 500, json: async () => ({ error: 'A IA caiu.' }) } } }
      : { data: { resposta: 'Resposta 3', acoes: [] }, error: null });
    abrir();
    await perguntar('pergunta 1');
    await screen.findByText('Resposta 1');
    await perguntar('pergunta 2');
    await screen.findByText('A IA caiu.');
    await perguntar('pergunta 3');
    await screen.findByText('Resposta 3');
    expect(h.convites[1].historico).toEqual([{ role: 'user', content: 'pergunta 1' }, { role: 'assistant', content: 'Resposta 1' }]);
    expect(h.convites[2].historico).toEqual([
      { role: 'user', content: 'pergunta 1' }, { role: 'assistant', content: 'Resposta 1' }, { role: 'user', content: 'pergunta 2' },
    ]);
  });

  it('o aviso de limite do servidor aparece como aviso, no lugar da resposta', async () => {
    h.respostaDoAssistente = () => ({
      data: null,
      error: { message: 'non-2xx', context: { status: 429, json: async () => ({ error: 'A clínica chegou ao limite de pedidos ao assistente por hoje.', codigo: 'limite_diario_do_assistente' }) } },
    });
    abrir();
    await perguntar('oi');
    const aviso = await screen.findByText('A clínica chegou ao limite de pedidos ao assistente por hoje.');
    expect(aviso.className).toMatch(/destructive/);
    expect(caixa()).toBeEnabled();
  });

  it('falha da IA avisada pelo servidor também aparece como aviso', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'O assistente não conseguiu responder agora.', acoes: [], falhou: true }, error: null });
    abrir();
    await perguntar('oi');
    expect((await screen.findByText('O assistente não conseguiu responder agora.')).className).toMatch(/destructive/);
  });

  it('resposta sem texto vira aviso em vez de balão vazio', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: '', acoes: [] }, error: null });
    abrir();
    await perguntar('oi');
    expect(await screen.findByText('O assistente não respondeu. Tente de novo.')).toBeInTheDocument();
  });

  it('sem rede mostra a mensagem do erro e deixa tentar de novo', async () => {
    h.respostaDoAssistente = () => { throw new Error('Failed to fetch'); };
    abrir();
    await perguntar('oi');
    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument();
    expect(enviarBotao()).toBeDisabled();
    fireEvent.change(caixa(), { target: { value: 'de novo' } });
    expect(enviarBotao()).toBeEnabled();
  });

  it('enquanto espera, mostra "pensando", trava a caixa e não deixa enviar de novo', async () => {
    let soltar!: () => void;
    h.segurar = new Promise<void>((resolve) => { soltar = resolve; });
    abrir();
    await perguntar('primeiro');
    expect(await screen.findByText(/pensando/)).toBeInTheDocument();
    expect(caixa()).toBeDisabled();
    fireEvent.click(enviarBotao());
    fireEvent.keyDown(caixa(), { key: 'Enter' });
    soltar();
    await waitFor(() => expect(screen.queryByText(/pensando/)).toBeNull());
    expect(h.convites).toHaveLength(1);
    expect(caixa()).toBeEnabled();
  });

  it('mostra quem fala em cada balão, o aviso de privacidade e o caminho de volta', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Pronto.', acoes: [] }, error: null });
    abrir();
    expect(screen.getByText(/nunca prontuário nem valores/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para a agenda da clínica' })).toHaveAttribute('href', '/agenda-clinica');
    await perguntar('oi');
    await screen.findByText('Pronto.');
    expect(screen.getByText(/^Você:/)).toBeInTheDocument();
    expect(screen.getByText(/^Assistente:/)).toBeInTheDocument();
  });

  it('texto só com espaços não é enviado nem por Enter', () => {
    abrir();
    fireEvent.change(caixa(), { target: { value: '    ' } });
    fireEvent.keyDown(caixa(), { key: 'Enter' });
    expect(h.convites).toHaveLength(0);
  });

  it('Enter segura a quebra de linha, e Shift+Enter deixa passar', () => {
    abrir();
    fireEvent.change(caixa(), { target: { value: 'algo' } });
    expect(fireEvent.keyDown(caixa(), { key: 'Enter', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(caixa(), { key: 'Enter' })).toBe(false);
  });

  it('com a resposta ainda vindo, texto novo não envia nem pelo botão nem pelo Enter', async () => {
    let soltar!: () => void;
    h.segurar = new Promise<void>((resolve) => { soltar = resolve; });
    abrir();
    await perguntar('primeiro');
    await screen.findByText(/pensando/);
    fireEvent.change(caixa(), { target: { value: 'segundo' } });
    expect(enviarBotao()).toBeDisabled();
    fireEvent.keyDown(caixa(), { key: 'Enter' });
    expect(h.convites).toHaveLength(1);
    soltar();
    await waitFor(() => expect(screen.queryByText(/pensando/)).toBeNull());
    expect(h.convites).toHaveLength(1);
  });

  it('a conversa nunca decide sozinha: sem clique, o banco não é chamado', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Preparei a marcação.', acoes: [proposta()] }, error: null });
    abrir();
    await perguntar('marca a Maria');
    await screen.findByText('Preparei a marcação.');
    expect(h.rpcs).toEqual([]);
  });

  describe('cartão da marcação preparada', () => {
    async function comProposta(p: PropostaDoAssistente = proposta()) {
      h.respostaDoAssistente = () => ({ data: { resposta: 'Preparei a marcação.', acoes: [p] }, error: null });
      abrir();
      await perguntar('marca a Maria');
      return within(await screen.findByRole('region', { name: 'Marcação preparada pelo assistente' }));
    }

    it('mostra os dados que o banco guardou e o prazo, com os dois botões', async () => {
      const cartao = await comProposta(proposta('acao-1', { expira_em: new Date(2099, 0, 1, 14, 45).toISOString() }));
      expect(cartao.getByText('MARIA SILVA')).toBeInTheDocument();
      expect(cartao.getByText('Beatriz Lima')).toBeInTheDocument();
      expect(cartao.getByText('Quarta-feira, 16/12 às 09:00 até 10:00')).toBeInTheDocument();
      expect(cartao.getByText('Centro')).toBeInTheDocument();
      expect(cartao.getByText('Retorno')).toBeInTheDocument();
      expect(cartao.getByText('Vale até 14:45')).toBeInTheDocument();
      expect(cartao.getByText(/falta você confirmar/)).toBeInTheDocument();
      expect(cartao.getByRole('button', { name: 'Confirmar marcação' })).toBeEnabled();
      expect(cartao.getByRole('button', { name: 'Descartar' })).toBeEnabled();
    });

    it('confirmar chama o banco com o número da proposta, marca e atualiza agenda e horários livres', async () => {
      h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true, status: 'executada', agendamento_id: 'ag-1' }, error: null });
      const cartao = await comProposta();
      const invalidar = vi.spyOn(consultas, 'invalidateQueries');
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      expect(await cartao.findByText('A consulta já está na agenda.')).toBeInTheDocument();
      expect(cartao.getByText('Marcado')).toBeInTheDocument();
      expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'acao-1' } }]);
      expect(invalidar).toHaveBeenCalledWith({ queryKey: ['clinica-agenda'] });
      expect(invalidar).toHaveBeenCalledWith({ queryKey: ['clinica-horarios-livres'] });
      expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
      expect(cartao.queryByRole('button', { name: 'Descartar' })).toBeNull();
    });

    it('enquanto confirma, os botões ficam travados', async () => {
      let soltar!: () => void;
      h.respostaDoBanco.assistente_confirmar_acao = () => new Promise((resolve) => { soltar = () => resolve({ data: { ok: true }, error: null }); });
      const cartao = await comProposta();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      await waitFor(() => expect(cartao.getByRole('button', { name: 'Confirmar marcação' })).toBeDisabled());
      expect(cartao.getByRole('button', { name: 'Descartar' })).toBeDisabled();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      soltar();
      await cartao.findByText('Marcado');
      expect(h.rpcs).toHaveLength(1);
    });

    it('horário que foi ocupado: avisa, não marca e tira os botões', async () => {
      h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: false, erro: 'horario_indisponivel', status: 'falhou' }, error: null });
      const cartao = await comProposta();
      const invalidar = vi.spyOn(consultas, 'invalidateQueries');
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      expect((await cartao.findByRole('alert')).textContent).toMatch(/não está mais livre/);
      expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
      expect(cartao.queryByText('Marcado')).toBeNull();
      expect(invalidar).not.toHaveBeenCalled();
    });

    it('falha de rede: avisa e deixa tentar de novo', async () => {
      let tentativa = 0;
      h.respostaDoBanco.assistente_confirmar_acao = async () => {
        tentativa += 1;
        if (tentativa === 1) throw new Error('Failed to fetch');
        return { data: { ok: true }, error: null };
      };
      const cartao = await comProposta();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      expect((await cartao.findByRole('alert')).textContent).toMatch(/Tente de novo/);
      expect(cartao.getByRole('button', { name: 'Confirmar marcação' })).toBeEnabled();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      await cartao.findByText('Marcado');
      expect(cartao.queryByRole('alert')).toBeNull();
    });

    it('descartar chama o banco e o cartão fica descartado, sem marcar nada', async () => {
      h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: true, status: 'cancelada' }, error: null });
      const cartao = await comProposta();
      const invalidar = vi.spyOn(consultas, 'invalidateQueries');
      fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
      expect(await cartao.findByText('Descartado')).toBeInTheDocument();
      expect(h.rpcs).toEqual([{ nome: 'assistente_cancelar_acao', args: { p_acao: 'acao-1' } }]);
      expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
      expect(invalidar).not.toHaveBeenCalled();
    });

    it('descartar com falha de rede mantém os botões', async () => {
      h.respostaDoBanco.assistente_cancelar_acao = async () => { throw new Error('Failed to fetch'); };
      const cartao = await comProposta();
      fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
      expect((await cartao.findByRole('alert')).textContent).toMatch(/Tente de novo/);
      expect(cartao.getByRole('button', { name: 'Descartar' })).toBeEnabled();
    });

    it('proposta vencida avisa e não deixa confirmar', async () => {
      const cartao = await comProposta(proposta('acao-1', { expira_em: agoraMais(-1) }));
      expect(cartao.getByText('Venceu. Peça de novo ao assistente.')).toBeInTheDocument();
      expect(cartao.getByRole('button', { name: 'Confirmar marcação' })).toBeDisabled();
      expect(cartao.getByRole('button', { name: 'Descartar' })).toBeEnabled();
    });

    it('o prazo vencido aparece em vermelho e o que ainda vale, em cinza', async () => {
      const valido = await comProposta();
      expect(valido.getByText(/^Vale até/).className).toMatch(/muted/);
      cleanup();
      const vencido = await comProposta(proposta('acao-1', { expira_em: agoraMais(-1) }));
      expect(vencido.getByText(/^Venceu/).className).toMatch(/destructive/);
    });

    it('mostra o indicador de espera no botão que foi clicado', async () => {
      let soltar!: () => void;
      h.respostaDoBanco.assistente_confirmar_acao = () => new Promise((resolve) => { soltar = () => resolve({ data: { ok: true }, error: null }); });
      h.respostaDoBanco.assistente_cancelar_acao = () => new Promise(() => undefined);
      const cartao = await comProposta();
      const girando = (nome: string) => cartao.getByRole('button', { name: nome }).querySelector('.animate-spin');
      expect(girando('Confirmar marcação')).toBeNull();
      expect(girando('Descartar')).toBeNull();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      await waitFor(() => expect(girando('Confirmar marcação')).not.toBeNull());
      expect(girando('Descartar')).toBeNull();
      soltar();
      await cartao.findByText('Marcado');
      cleanup();
      const outro = await comProposta();
      fireEvent.click(outro.getByRole('button', { name: 'Descartar' }));
      await waitFor(() => expect(outro.getByRole('button', { name: 'Descartar' }).querySelector('.animate-spin')).not.toBeNull());
      expect(outro.getByRole('button', { name: 'Confirmar marcação' }).querySelector('.animate-spin')).toBeNull();
    });

    it('descartar recusado pelo banco explica e encerra o cartão', async () => {
      h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: false, erro: 'acao_ja_decidida', status: 'executada' }, error: null });
      const cartao = await comProposta();
      fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
      expect((await cartao.findByRole('alert')).textContent).toMatch(/já foi decidida/);
      expect(cartao.queryByRole('button', { name: 'Descartar' })).toBeNull();
      expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
      expect(cartao.queryByText('Descartado')).toBeNull();
    });

    it('o aviso de uma tentativa que falhou some quando a pessoa descarta', async () => {
      h.respostaDoBanco.assistente_confirmar_acao = async () => { throw new Error('Failed to fetch'); };
      h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: true }, error: null });
      const cartao = await comProposta();
      fireEvent.click(cartao.getByRole('button', { name: 'Confirmar marcação' }));
      await cartao.findByRole('alert');
      fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
      await cartao.findByText('Descartado');
      expect(cartao.queryByRole('alert')).toBeNull();
    });

    it('várias propostas viram vários cartões, cada um com a sua decisão', async () => {
      h.respostaDoAssistente = () => ({ data: { resposta: 'Preparei duas.', acoes: [proposta('a1'), proposta('a2')] }, error: null });
      h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true }, error: null });
      abrir();
      await perguntar('marca duas');
      const cartoes = await screen.findAllByRole('region', { name: 'Marcação preparada pelo assistente' });
      expect(cartoes).toHaveLength(2);
      fireEvent.click(within(cartoes[1]).getByRole('button', { name: 'Confirmar marcação' }));
      await within(cartoes[1]).findByText('Marcado');
      expect(within(cartoes[0]).getByRole('button', { name: 'Confirmar marcação' })).toBeEnabled();
      expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'a2' } }]);
    });
  });
});


describe('cartão de remarcação e de cancelamento', () => {
  async function comPropostaDe(p: PropostaDoAssistente, nome: string) {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Preparei.', acoes: [p] }, error: null });
    abrir();
    await perguntar('mexe na consulta da Maria');
    return within(await screen.findByRole('region', { name: nome }));
  }

  it('remarcação: mostra de/para, o botão certo e não oferece "Confirmar marcação"', async () => {
    const cartao = await comPropostaDe(propostaDeRemarcacao('rem-1', { expira_em: new Date(2099, 0, 1, 14, 45).toISOString() }), 'Remarcação preparada pelo assistente');
    expect(cartao.getByText('Remarcação preparada, falta você confirmar')).toBeInTheDocument();
    expect(cartao.getByText('Quarta-feira, 16/12 às 09:00 até 10:00')).toBeInTheDocument();
    expect(cartao.getByText('Quinta-feira, 17/12 às 14:00 até 15:00')).toBeInTheDocument();
    expect(cartao.getByText('Vale até 14:45')).toBeInTheDocument();
    expect(cartao.getByRole('button', { name: 'Confirmar remarcação' })).toBeEnabled();
    expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
    expect(cartao.getByRole('button', { name: 'Descartar' })).toBeEnabled();
  });

  it('remarcação confirmada: chama o banco com o número da proposta e atualiza agenda e horários livres', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true, status: 'executada', agendamento_id: 'ag-1' }, error: null });
    const cartao = await comPropostaDe(propostaDeRemarcacao(), 'Remarcação preparada pelo assistente');
    const invalidar = vi.spyOn(consultas, 'invalidateQueries');
    fireEvent.click(cartao.getByRole('button', { name: 'Confirmar remarcação' }));
    expect(await cartao.findByText('A consulta foi remarcada na agenda.')).toBeInTheDocument();
    expect(cartao.getByText('Remarcado')).toBeInTheDocument();
    expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'rem-1' } }]);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['clinica-agenda'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['clinica-horarios-livres'] });
    expect(cartao.queryByRole('button', { name: 'Confirmar remarcação' })).toBeNull();
  });

  it('cancelamento: o botão de confirmar é o de perigo e diz que é cancelamento', async () => {
    const cartao = await comPropostaDe(propostaDeCancelamento(), 'Cancelamento preparado pelo assistente');
    expect(cartao.getByText('Cancelamento preparado, falta você confirmar')).toBeInTheDocument();
    expect(cartao.getByText('Quarta-feira, 16/12 às 09:00 até 10:00')).toBeInTheDocument();
    const botao = cartao.getByRole('button', { name: 'Confirmar cancelamento' });
    expect(botao.className).toMatch(/destructive/);
    expect(cartao.getByRole('button', { name: 'Descartar' }).className).not.toMatch(/bg-destructive/);
    expect(cartao.queryByRole('button', { name: 'Confirmar marcação' })).toBeNull();
  });

  it('cancelamento confirmado: avisa que a consulta foi cancelada e atualiza a agenda', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true, status: 'executada', agendamento_id: 'ag-1' }, error: null });
    const cartao = await comPropostaDe(propostaDeCancelamento(), 'Cancelamento preparado pelo assistente');
    const invalidar = vi.spyOn(consultas, 'invalidateQueries');
    fireEvent.click(cartao.getByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await cartao.findByText('A consulta foi cancelada na agenda.')).toBeInTheDocument();
    expect(cartao.getByText('Cancelado')).toBeInTheDocument();
    expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'can-1' } }]);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['clinica-agenda'] });
  });

  it('sem clique, nada é remarcado nem cancelado', async () => {
    await comPropostaDe(propostaDeCancelamento(), 'Cancelamento preparado pelo assistente');
    expect(h.rpcs).toEqual([]);
  });

  it('consulta que mudou depois da proposta: explica, não altera e tira os botões', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: false, erro: 'consulta_mudou', status: 'falhou' }, error: null });
    const cartao = await comPropostaDe(propostaDeRemarcacao(), 'Remarcação preparada pelo assistente');
    const invalidar = vi.spyOn(consultas, 'invalidateQueries');
    fireEvent.click(cartao.getByRole('button', { name: 'Confirmar remarcação' }));
    expect((await cartao.findByRole('alert')).textContent).toMatch(/mudou depois que a proposta/);
    expect(cartao.queryByRole('button', { name: 'Confirmar remarcação' })).toBeNull();
    expect(cartao.queryByText('Remarcado')).toBeNull();
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('cancelar uma consulta que já passou é recusado com texto claro', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: false, erro: 'consulta_ja_passou', status: 'falhou' }, error: null });
    const cartao = await comPropostaDe(propostaDeCancelamento(), 'Cancelamento preparado pelo assistente');
    fireEvent.click(cartao.getByRole('button', { name: 'Confirmar cancelamento' }));
    expect((await cartao.findByRole('alert')).textContent).toMatch(/já passou/);
    expect(cartao.queryByText('Cancelado')).toBeNull();
  });

  it('proposta de cancelamento vencida não deixa confirmar, mas deixa descartar', async () => {
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: true, status: 'cancelada' }, error: null });
    const cartao = await comPropostaDe(propostaDeCancelamento('can-1', { expira_em: agoraMais(-1) }), 'Cancelamento preparado pelo assistente');
    expect(cartao.getByText('Venceu. Peça de novo ao assistente.')).toBeInTheDocument();
    expect(cartao.getByRole('button', { name: 'Confirmar cancelamento' })).toBeDisabled();
    fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
    expect(await cartao.findByText('Descartado')).toBeInTheDocument();
    expect(h.rpcs).toEqual([{ nome: 'assistente_cancelar_acao', args: { p_acao: 'can-1' } }]);
  });

  it('descartar uma remarcação não mexe na agenda', async () => {
    h.respostaDoBanco.assistente_cancelar_acao = async () => ({ data: { ok: true, status: 'cancelada' }, error: null });
    const cartao = await comPropostaDe(propostaDeRemarcacao(), 'Remarcação preparada pelo assistente');
    const invalidar = vi.spyOn(consultas, 'invalidateQueries');
    fireEvent.click(cartao.getByRole('button', { name: 'Descartar' }));
    expect(await cartao.findByText('Descartado')).toBeInTheDocument();
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('marcação, remarcação e cancelamento juntos viram três cartões diferentes', async () => {
    h.respostaDoAssistente = () => ({ data: { resposta: 'Preparei três.', acoes: [proposta('m1'), propostaDeRemarcacao('r1'), propostaDeCancelamento('c1')] }, error: null });
    abrir();
    await perguntar('faz tudo');
    expect(await screen.findByRole('region', { name: 'Marcação preparada pelo assistente' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Remarcação preparada pelo assistente' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Cancelamento preparado pelo assistente' })).toBeInTheDocument();
  });
});

describe('relógio da validade do cartão', () => {
  afterEach(() => { vi.useRealTimers(); });

  const vistoAgora = (ate: Date) => proposta('acao-t', { expira_em: ate.toISOString() });
  const deixarPassar = async () => {
    await act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
  };

  it('a cada 30 segundos confere de novo, e ao vencer desliga o botão de confirmar', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 0, 0));
    render(<CartaoDaProposta proposta={vistoAgora(new Date(2026, 11, 15, 14, 1, 0))} onExecutada={() => undefined} />);
    expect(screen.getByText('Vale até 14:01')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar marcação' })).toBeEnabled();
    act(() => { vi.advanceTimersByTime(29_000); });
    expect(screen.getByRole('button', { name: 'Confirmar marcação' })).toBeEnabled();
    act(() => { vi.advanceTimersByTime(31_000); });
    expect(screen.getByText('Venceu. Peça de novo ao assistente.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar marcação' })).toBeDisabled();
  });

  it('o relógio para quando o cartão sai da tela e quando a decisão já foi tomada', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 0, 0));
    h.respostaDoBanco.assistente_confirmar_acao = async () => ({ data: { ok: true }, error: null });
    const { unmount } = render(<CartaoDaProposta proposta={vistoAgora(new Date(2026, 11, 15, 14, 10, 0))} onExecutada={() => undefined} />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);

    render(<CartaoDaProposta proposta={vistoAgora(new Date(2026, 11, 15, 14, 10, 0))} onExecutada={() => undefined} />);
    expect(vi.getTimerCount()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar marcação' }));
    await deixarPassar();
    expect(screen.getByText('Marcado')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('assistente do profissional: escopo, série e mensagens', () => {
  it('administrador e recepção são da clínica; todo o resto é a própria agenda', () => {
    expect(escopoDoAssistente('dono')).toBe('clinica');
    expect(escopoDoAssistente('recepcao')).toBe('clinica');
    expect(escopoDoAssistente('profissional')).toBe('proprio');
    expect(escopoDoAssistente(null)).toBe('proprio');
    expect(escopoDoAssistente(undefined)).toBe('proprio');
  });

  it('os textos da página não dizem "clínica" para o profissional e nem "agenda da clínica" no voltar', () => {
    const t = textosDaPagina('proprio');
    expect(t.titulo).toBe('Assistente da agenda');
    expect(t.voltarPara).toBe('/agenda');
    expect(JSON.stringify(t)).not.toMatch(/clínica/i);
    expect(textosDaPagina('clinica').titulo).toBe('Assistente da clínica');
  });

  it('o aviso da série só aparece em remarcar e cancelar de consulta de série', () => {
    const base = { cliente_nome: 'SARA', inicio: iso(16, 9), fim: iso(16, 10) };
    expect(avisoDaSerie({ ...base, acao: 'remarcar', em_serie: true })).toBe(AVISO_DA_SERIE);
    expect(avisoDaSerie({ ...base, acao: 'cancelar', em_serie: true })).toBe(AVISO_DA_SERIE);
    expect(avisoDaSerie({ ...base, acao: 'marcar', em_serie: true })).toBeNull();
    expect(avisoDaSerie({ ...base, acao: 'cancelar', em_serie: false })).toBeNull();
    expect(avisoDaSerie({ ...base, acao: 'cancelar' })).toBeNull();
    expect(AVISO_DA_SERIE).toMatch(/só esta sessão/);
  });

  it('o cartão de uma consulta de série avisa que muda só aquela sessão', () => {
    const emSerie = propostaDeCancelamento('can-s', { resumo: { ...propostaDeCancelamento().resumo, em_serie: true } });
    render(<CartaoDaProposta proposta={emSerie} onExecutada={() => {}} />);
    expect(screen.getByText(AVISO_DA_SERIE)).toBeInTheDocument();
  });

  it('o cartão de consulta avulsa não tem o aviso', () => {
    render(<CartaoDaProposta proposta={propostaDeCancelamento()} onExecutada={() => {}} />);
    expect(screen.queryByText(AVISO_DA_SERIE)).toBeNull();
  });

  it('o profissional confirma pelo mesmo caminho do banco, e a recusa nova vira texto em português', async () => {
    h.respostaDoBanco.assistente_confirmar_acao = () => Promise.resolve({ data: { ok: false, erro: 'so_profissional' }, error: null });
    const r = await confirmarProposta('acao-9');
    expect(r.resultado).toBe('recusada');
    expect(r.aviso).toMatch(/profissional dono da agenda/);
    expect(h.rpcs).toEqual([{ nome: 'assistente_confirmar_acao', args: { p_acao: 'acao-9' } }]);
    expect(mensagemDaConfirmacao('consulta_ja_passou')).toMatch(/direto na Agenda\./);
    expect(mensagemDaConfirmacao('consulta_sem_cliente')).not.toMatch(/clínica/i);
  });
});
