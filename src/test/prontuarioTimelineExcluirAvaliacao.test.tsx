import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  objetos: new Set<string>(),
  erroAoRemover: false,
  toast: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ter-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    from: (t: string) => h.banco.from(t),
    storage: {
      from: () => ({
        remove: async (caminhos: string[]) => {
          if (h.erroAoRemover) return { data: null, error: { message: 'recusou' } };
          const removidos = caminhos.filter((c) => h.objetos.has(c));
          removidos.forEach((c) => h.objetos.delete(c));
          return { data: removidos.map((name) => ({ name })), error: null };
        },
        list: async (pasta: string) => ({ data: [...h.objetos].filter((c) => c.startsWith(`${pasta}/`)).map((name) => ({ name: name.slice(pasta.length + 1) })), error: null }),
      }),
    },
  },
}));

import ProntuarioTimeline from '@/components/paciente/ProntuarioTimeline';
import type { NotaProntuario } from '@/hooks/useNotasProntuario';

const EU = 'ter-1';
const OUTRO = 'ter-2';
const FOTO = 'pac-1/postural/s1/frente.jpg';
const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];

const base = (id: string, tipo: string, titulo: string, created_at: string, extra: Partial<NotaProntuario> = {}): NotaProntuario => ({
  id, paciente_id: 'pac-1', terapeuta_id: EU, tipo, titulo, descricao: `descrição de ${titulo}`, dados_extras: null, referencia_id: null, created_at, ...extra,
});
const posicaoPorFoto = (id: string, sessao: string, quando: string, titulo: string, extra: Partial<NotaProntuario> = {}) => base(id, 'analise_angular', titulo, quando, {
  referencia_id: sessao,
  dados_extras: {
    vista: 'frente', esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3, foto: `pac-1/postural/${sessao}/frente.jpg`,
    medidas: [{ id: 'ombros', graus: 3, texto: 'Linha dos ombros: 3,0°.' }], sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
  },
  ...extra,
});

const NOTAS: NotaProntuario[] = [
  posicaoPorFoto('pos1', 's1', '2026-12-21T12:00:00.000Z', 'Análise angular — vista frente'),
  base('laudo1', 'laudo_postural', 'Laudo postural (em revisão)', '2026-12-21T13:00:00.000Z', {
    referencia_id: 's1', dados_extras: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null, fotos: { frente: FOTO } },
  }),
  base('livre1', 'analise_angular', 'Análise angular — análise livre: cobb', '2026-12-20T12:00:00.000Z', {
    dados_extras: { vista: 'livre', esquema: 2, medidas: [{ id: 'cobb', graus: 40 }] },
  }),
  base('soap1', 'soap_note', 'Nota SOAP do dia', '2026-12-19T12:00:00.000Z'),
  posicaoPorFoto('pos2', 's2', '2026-12-18T12:00:00.000Z', 'Análise angular — vista frente (outro)', { terapeuta_id: OUTRO }),
];

const linhaDoBanco = (n: NotaProntuario): Linha => ({ ...n });

function montar() {
  h.banco = criarBancoFalso({ notas_prontuario: NOTAS.map(linhaDoBanco) });
  h.objetos = new Set([FOTO, 'pac-1/postural/s2/frente.jpg']);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ProntuarioTimeline notas={NOTAS} pacienteNome="Mateus" /></QueryClientProvider>);
}
const cartaoDe = (titulo: string) => screen.getByText(titulo).closest('div.relative') as HTMLElement;
const lixinhoDe = (titulo: string) => within(cartaoDe(titulo)).getByTitle('Excluir registro');
const idsNoBanco = () => (h.banco.tabelas.notas_prontuario ?? []).map((n) => n.id).sort();

beforeEach(() => { h.toast.mockClear(); h.erroAoRemover = false; });
afterEach(cleanup);

describe('Registro clínico: o lixinho de uma avaliação postural por foto', () => {
  it('em uma posição, pergunta pela avaliação inteira e diz o que vai sumir', () => {
    montar();
    fireEvent.click(lixinhoDe('Análise angular — vista frente'));
    const dialogo = screen.getByRole('alertdialog');
    expect(within(dialogo).getByText('Excluir a avaliação de 21/12/2026 (1 posição)?')).toBeInTheDocument();
    expect(dialogo).toHaveTextContent('Este registro faz parte de uma avaliação postural por foto: ela é excluída por inteira.');
    expect(dialogo).toHaveTextContent('Vai apagar as medidas da posição, a foto com as marcações e o laudo (ainda em revisão). Não dá para desfazer.');
    expect(screen.queryByText('Confirmar exclusão')).toBeNull();
  });

  it('confirmar apaga a nota da posição, o laudo e a foto, e deixa os outros registros', async () => {
    montar();
    fireEvent.click(lixinhoDe('Análise angular — vista frente'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Avaliação excluída ✅' }));
    expect(idsNoBanco()).toEqual(['livre1', 'pos2', 'soap1']);
    expect(h.objetos.has(FOTO)).toBe(false);
    expect(h.objetos.has('pac-1/postural/s2/frente.jpg')).toBe(true);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('no registro do laudo, é a mesma avaliação inteira', async () => {
    montar();
    fireEvent.click(lixinhoDe('Laudo postural (em revisão)'));
    expect(within(screen.getByRole('alertdialog')).getByText('Excluir a avaliação de 21/12/2026 (1 posição)?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Avaliação excluída ✅' }));
    expect(idsNoBanco()).toEqual(['livre1', 'pos2', 'soap1']);
  });

  it('cancelar não apaga nada', () => {
    montar();
    fireEvent.click(lixinhoDe('Análise angular — vista frente'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
    expect(h.banco.escritas()).toHaveLength(0);
    expect(h.objetos.size).toBe(2);
    expect(idsNoBanco()).toHaveLength(NOTAS.length);
  });

  it('se as fotos não saírem, nada é apagado e o aviso diz por quê', async () => {
    h.erroAoRemover = true;
    montar();
    fireEvent.click(lixinhoDe('Análise angular — vista frente'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não consegui excluir',
      description: 'Não consegui apagar as fotos desta avaliação, então nada foi excluído. Tente de novo.',
      variant: 'destructive',
    }));
    expect(idsNoBanco()).toHaveLength(NOTAS.length);
  });

  it('avaliação de outro profissional: explica que só quem fez pode excluir e não apaga nada', () => {
    montar();
    fireEvent.click(lixinhoDe('Análise angular — vista frente (outro)'));
    const dialogo = screen.getByRole('alertdialog');
    expect(within(dialogo).getByText('Não dá para excluir esta avaliação')).toBeInTheDocument();
    expect(dialogo).toHaveTextContent('Só quem fez a avaliação pode excluir. Esta foi feita por outro profissional da equipe.');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Entendi' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(h.banco.escritas()).toHaveLength(0);
    expect(h.objetos.size).toBe(2);
  });
});

describe('Registro clínico: os outros registros continuam sendo apagados um a um', () => {
  it('uma nota comum usa a confirmação de sempre e apaga só ela', async () => {
    montar();
    fireEvent.click(lixinhoDe('Nota SOAP do dia'));
    const dialogo = screen.getByRole('alertdialog');
    expect(within(dialogo).getByText('Confirmar exclusão')).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(idsNoBanco()).not.toContain('soap1'));
    expect(idsNoBanco()).toHaveLength(NOTAS.length - 1);
    expect(h.objetos.size).toBe(2);
  });

  it('a análise livre (sem posição da postura) também é apagada sozinha, sem mexer nas fotos', async () => {
    montar();
    fireEvent.click(lixinhoDe('Análise angular — análise livre: cobb'));
    expect(within(screen.getByRole('alertdialog')).getByText('Confirmar exclusão')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(idsNoBanco()).not.toContain('livre1'));
    expect(idsNoBanco()).toHaveLength(NOTAS.length - 1);
    expect(h.objetos.size).toBe(2);
  });
});

describe('Registro clínico: o selo "Avaliação arquivada"', () => {
  const MARCA = { em: '2026-12-23T10:00:00.000Z', por: EU };
  const comMarca = (n: NotaProntuario): NotaProntuario => ({ ...n, dados_extras: { ...(n.dados_extras as Record<string, unknown>), arquivada: MARCA } });
  const montarNotas = (notas: NotaProntuario[]) => {
    h.banco = criarBancoFalso({ notas_prontuario: notas.map(linhaDoBanco) });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><ProntuarioTimeline notas={notas} pacienteNome="Mateus" /></QueryClientProvider>);
  };
  const seloNo = (titulo: string) => within(cartaoDe(titulo)).queryByTestId('selo-avaliacao-arquivada');

  it('a posição e o laudo de uma avaliação arquivada ganham o selo; o resto do registro não', () => {
    montarNotas(NOTAS.map((n) => (n.id === 'pos1' || n.id === 'laudo1' ? comMarca(n) : n)));
    expect(seloNo('Análise angular — vista frente')).toHaveTextContent('Avaliação arquivada');
    expect(seloNo('Laudo postural (em revisão)')).toHaveTextContent('Avaliação arquivada');
    expect(seloNo('Análise angular — vista frente (outro)')).toBeNull();
    expect(seloNo('Análise angular — análise livre: cobb')).toBeNull();
    expect(seloNo('Nota SOAP do dia')).toBeNull();
    expect(screen.getAllByTestId('selo-avaliacao-arquivada')).toHaveLength(2);
  });

  it('só uma nota marcada já mostra o selo naquela nota, sem inventar nas outras da avaliação', () => {
    montarNotas(NOTAS.map((n) => (n.id === 'laudo1' ? comMarca(n) : n)));
    expect(seloNo('Laudo postural (em revisão)')).not.toBeNull();
    expect(seloNo('Análise angular — vista frente')).toBeNull();
  });

  it('sem nenhuma marca, ninguém ganha o selo', () => {
    montarNotas(NOTAS);
    expect(screen.queryByTestId('selo-avaliacao-arquivada')).toBeNull();
  });

  it('a análise livre e as notas comuns nunca ganham o selo, mesmo com um campo de mesmo nome', () => {
    montarNotas(NOTAS.map((n) => (n.id === 'livre1' || n.id === 'soap1' ? comMarca(n) : n)));
    expect(screen.queryByTestId('selo-avaliacao-arquivada')).toBeNull();
  });

  it('o lixinho de uma avaliação arquivada continua perguntando pela avaliação inteira', () => {
    montarNotas(NOTAS.map((n) => (n.id === 'pos1' || n.id === 'laudo1' ? comMarca(n) : n)));
    fireEvent.click(lixinhoDe('Análise angular — vista frente'));
    expect(within(screen.getByRole('alertdialog')).getByText('Excluir a avaliação de 21/12/2026 (1 posição)?')).toBeInTheDocument();
  });
});
