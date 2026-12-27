import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ mutate: vi.fn(), nota: null as unknown, levar: vi.fn(), fotosGuardadas: undefined as Record<string, string> | undefined }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({
  useLaudoDaSessao: () => ({ nota: h.nota, carregando: false, erroAoCarregar: false, salvar: { mutate: h.mutate, isPending: false } }),
  useFotosDoLaudo: () => ({ data: h.fotosGuardadas }),
  levarParaAvaliacao: h.levar,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import LaudoPorRegiao, { type PosicaoDoLaudo } from '@/components/angular/LaudoPorRegiao';

const posicoes = [{ posicao: 'frente' as const, foto: 'data:image/png;base64,AAAA', medidas: [{ id: 'cabeca', graus: 3.4, texto: 'Cabeça a 3,4° da horizontal, lado direito mais baixo.' }] }];

afterEach(() => { cleanup(); h.mutate.mockReset(); h.levar.mockReset(); h.nota = null; h.fotosGuardadas = undefined; });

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

  it('leva o achado confirmado para a avaliação presencial e marca para não repetir', async () => {
    h.levar.mockResolvedValue({ avaliacaoId: 'av1' });
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.queryByRole('button', { name: /Levar para a avaliação/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Confirmado$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Levar para a avaliação/ }));
    await waitFor(() => expect(screen.getByText(/Na avaliação presencial/)).toBeInTheDocument());
    expect(h.levar).toHaveBeenCalledWith('p1', 'u1', expect.stringContaining('Cabeça 3,4° (leve), confirmado no exame físico'));
    expect(h.mutate.mock.calls.at(-1)?.[0].revisao['frente:cabeca'].naAvaliacao).toMatchObject({ avaliacaoId: 'av1' });
  });

  it('sem avaliação presencial avisa e não marca', async () => {
    const { toast } = await import('sonner');
    h.levar.mockResolvedValue({ erro: 'sem_avaliacao' });
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Confirmado$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Levar para a avaliação/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/ainda não tem avaliação presencial/)));
    expect(screen.queryByText(/Na avaliação presencial/)).toBeNull();
  });
});

describe('Laudo por região: grupos musculares, incômodos e o aviso do fisioterapeuta', () => {
  const comMedidas = (medidas: { id: string; graus: number; sentido?: string; texto?: string; unidade?: 'cm' }[], posicao: 'frente' | 'perfil_d' = 'frente') => [{ posicao, foto: null, medidas }];

  it('o aviso de que a avaliação do fisioterapeuta é necessária fica no alto, com o texto completo', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByTestId('aviso-avaliacao')).toHaveTextContent('A avaliação do fisioterapeuta é necessária');
    expect(screen.getByText(/Só o exame físico presencial/)).toBeInTheDocument();
    expect(screen.getByText(/os grupos musculares e os incômodos vêm só da foto/)).toBeInTheDocument();
  });

  it('região acima do erro mostra os grupos, os incômodos, o que fazer se confirmar, a força da pesquisa e as fontes com link', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    const bloco = screen.getByTestId('musculos-frente:cabeca');
    expect(bloco).toHaveTextContent('Grupos musculares e incômodos (hipóteses)');
    expect(bloco).toHaveTextContent('Podem estar tensos ou encurtados: Trapézio superior');
    expect(bloco).toHaveTextContent('Possíveis incômodos: Tensão no pescoço e no ombro');
    expect(bloco).toHaveTextContent('Se o exame confirmar: Alongar: Trapézio superior e ECM');
    expect(bloco).toHaveTextContent('Músculos: hipótese clínica, sem estudo conferido');
    expect(bloco).toHaveTextContent('Incômodos: hipótese clínica, sem estudo conferido');
    const link = screen.getByRole('link', { name: 'Ferreira 2011' });
    expect(link).toHaveAttribute('href', 'https://doi.org/10.1016/j.jmpt.2011.05.018');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(bloco).not.toHaveTextContent('Podem estar fracos');
  });

  it('dentro do erro do método não mostra bloco de músculos', () => {
    render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'cabeca', graus: 2.5 }])} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.queryByTestId('musculos-frente:cabeca')).toBeNull();
  });

  it('valgo mostra pesquisa conflitante; varo diz que não há hipótese com apoio em estudo', () => {
    render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'joelho-d', graus: 168, sentido: 'valgo' }, { id: 'joelho-e', graus: 191, sentido: 'varo' }])} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByTestId('musculos-frente:joelho-d')).toHaveTextContent('Músculos: pesquisa conflitante');
    expect(screen.getByTestId('musculos-frente:joelho-d')).toHaveTextContent('Incômodos: pesquisa conflitante');
    expect(screen.getByTestId('musculos-frente:joelho-e')).toHaveTextContent('sem hipótese com apoio em estudo (joelho em varo)');
    expect(screen.getByTestId('musculos-frente:joelho-e')).not.toHaveTextContent('Podem estar tensos');
  });

  it('medida que a foto não classifica avisa que os grupos só valem se o exame confirmar', () => {
    render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'pelve-perfil', graus: 14, sentido: 'anterior' }], 'perfil_d')} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByTestId('musculos-perfil_d:pelve-perfil')).toHaveTextContent('A foto não separa normal de alterado nesta medida');
    expect(screen.getByTestId('musculos-perfil_d:pelve-perfil')).toHaveTextContent('só entram em questão se o exame físico confirmar a alteração');
  });

  it('menor de idade ganha a nota de menores na cabeça para a frente; adulto não', () => {
    const { unmount } = render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'cva', graus: 40 }], 'perfil_d')} idadeAnos={9} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByTestId('musculos-perfil_d:cva')).toHaveTextContent('Abaixo de 18 anos não há corte validado');
    unmount();
    render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'cva', graus: 40 }], 'perfil_d')} idadeAnos={34} pacienteId="p1" sessaoId="s1" userId="u1" />);
    expect(screen.getByTestId('musculos-perfil_d:cva')).not.toHaveTextContent('Abaixo de 18 anos');
  });

  it('região só com incômodo (linha dos joelhos) não mostra a força da pesquisa sobre músculos', () => {
    render(<LaudoPorRegiao posicoes={comMedidas([{ id: 'linha-joelhos', graus: 5 }])} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    const bloco = screen.getByTestId('musculos-frente:linha-joelhos');
    expect(bloco).toHaveTextContent('Possíveis incômodos');
    expect(bloco).toHaveTextContent('Incômodos: hipótese clínica, sem estudo conferido');
    expect(bloco).not.toHaveTextContent('Músculos:');
  });

  it('confirmar o achado não leva os músculos para o que vai ao cliente', () => {
    render(<LaudoPorRegiao posicoes={posicoes} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Confirmado$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Liberar laudo revisado/ }));
    const enviado = h.mutate.mock.calls[1][0];
    expect(JSON.stringify(enviado.liberado)).not.toMatch(/trapézio|incômodo|hipótese|Músculos/i);
  });
});

describe('Laudo por região: achados da cabeça aos pés, fotos uma vez só', () => {
  const foto = (nome: string) => `data:image/png;base64,${nome}`;
  const medida = (id: string, graus: number, extra: Record<string, unknown> = {}) => ({ id, graus, texto: `Medida ${id}: ${graus}°.`, ...extra });
  // Entra posição por posição (a ordem em que as notas são guardadas); a tela e o laudo do cliente reordenam da cabeça aos pés.
  const sessao = (fotoPerfil: string | null = foto('PERFIL')) => [
    { posicao: 'frente' as const, foto: foto('FRENTE'), medidas: [medida('pelve', 6.5), medida('ombros', 5), medida('cabeca', 4)] },
    { posicao: 'perfil_d' as const, foto: fotoPerfil, medidas: [medida('cva', 40), medida('pelve-perfil', 14, { sentido: 'anterior' })] },
  ];
  const montar = (posicoesDaSessao: PosicaoDoLaudo[] = sessao()) => render(<LaudoPorRegiao posicoes={posicoesDaSessao} idadeAnos={30} pacienteId="p1" sessaoId="s1" userId="u1" />);
  const cartoes = () => screen.getAllByTestId(/^laudo-(frente|perfil_d|perfil_e|costas):/).map((c) => c.getAttribute('data-testid'));

  it('as regiões vêm da cabeça aos pés, cada uma com seus achados, e as de mesmo nome das duas fotos ficam juntas', () => {
    montar();
    expect(screen.getAllByRole('heading', { level: 3 }).map((t) => t.textContent)).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Pelve e quadril']);
    expect(cartoes()).toEqual(['laudo-frente:cabeca', 'laudo-perfil_d:cva', 'laudo-frente:ombros', 'laudo-frente:pelve', 'laudo-perfil_d:pelve-perfil']);
    const cabeca = screen.getByRole('region', { name: 'Cabeça e pescoço' });
    expect(within(cabeca).getAllByRole('article')).toHaveLength(2);
  });

  it('cada região mostra quantos achados já foram revisados, e a conta acompanha a revisão', () => {
    montar();
    const cabeca = () => screen.getByRole('region', { name: 'Cabeça e pescoço' });
    expect(cabeca()).toHaveTextContent('0 de 2 revisados');
    expect(screen.getByRole('region', { name: 'Ombros e braços' })).toHaveTextContent('0 de 1 revisados');
    fireEvent.click(within(screen.getByTestId('laudo-frente:cabeca')).getByRole('button', { name: /^Confirmado$/ }));
    expect(cabeca()).toHaveTextContent('1 de 2 revisados');
    fireEvent.click(within(screen.getByTestId('laudo-perfil_d:cva')).getByRole('button', { name: /^Não confirmado$/ }));
    expect(cabeca()).toHaveTextContent('2 de 2 revisados');
    expect(screen.getByRole('region', { name: 'Pelve e quadril' })).toHaveTextContent('0 de 2 revisados');
    expect(screen.getByText('2 de 5 achados')).toBeInTheDocument();
  });

  it('as fotos aparecem uma vez só, juntas no alto, e não se repetem dentro das regiões', () => {
    montar();
    const fotos = screen.getByTestId('fotos-do-laudo');
    expect(within(fotos).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['Foto frente com as marcações', 'Foto perfil direito com as marcações']);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    for (const regiao of screen.getAllByRole('region')) expect(within(regiao).queryByRole('img')).toBeNull();
  });

  it('cada achado diz de qual foto veio e o botão abre aquela foto ampliada', () => {
    montar();
    const doPerfil = within(screen.getByTestId('laudo-perfil_d:cva')).getByRole('button', { name: 'Perfil direito: ver foto' });
    expect(doPerfil).toHaveTextContent('Perfil direito · ver foto');
    expect(within(screen.getByTestId('laudo-frente:cabeca')).getByRole('button', { name: 'Frente: ver foto' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(doPerfil);
    const janela = screen.getByRole('dialog');
    expect(within(janela).getByText('Perfil direito')).toBeInTheDocument();
    expect(within(janela).getByRole('img', { name: 'Foto perfil direito ampliada, com as marcações' })).toHaveAttribute('src', foto('PERFIL'));
  });

  it('tocar numa foto do alto também a amplia, e a janela fecha', () => {
    montar();
    fireEvent.click(within(screen.getByTestId('fotos-do-laudo')).getByRole('button', { name: 'Ampliar a foto frente' }));
    const janela = screen.getByRole('dialog');
    expect(within(janela).getByRole('img', { name: 'Foto frente ampliada, com as marcações' })).toHaveAttribute('src', foto('FRENTE'));
    fireEvent.click(within(janela).getByRole('button', { name: /fechar|close/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a foto que já não está na memória do aparelho não abre, o achado só diz a posição e a tela avisa', () => {
    montar(sessao(null));
    const alto = screen.getByTestId('fotos-do-laudo');
    expect(within(alto).getByRole('button', { name: 'Foto perfil direito fora da memória do aparelho' })).toBeDisabled();
    expect(alto).toHaveTextContent('Foto fora da memória do aparelho');
    expect(alto).toHaveTextContent('A foto que não está mais na memória do aparelho não abre; os valores continuam aqui.');
    const cartao = screen.getByTestId('laudo-perfil_d:cva');
    expect(within(cartao).queryByRole('button', { name: /ver foto/ })).toBeNull();
    expect(cartao).toHaveTextContent('Perfil direito');
    expect(within(screen.getByTestId('laudo-frente:cabeca')).getByRole('button', { name: 'Frente: ver foto' })).toBeInTheDocument();
  });

  it('com a foto guardada no prontuário (sem a da memória), usa a guardada nas miniaturas e na janela', () => {
    h.fotosGuardadas = { perfil_d: 'https://assinada.exemplo/perfil_d.jpg' };
    montar(sessao(null));
    expect(within(screen.getByTestId('fotos-do-laudo')).getByRole('img', { name: 'Foto perfil direito com as marcações' })).toHaveAttribute('src', 'https://assinada.exemplo/perfil_d.jpg');
    fireEvent.click(within(screen.getByTestId('laudo-perfil_d:cva')).getByRole('button', { name: 'Perfil direito: ver foto' }));
    expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', 'https://assinada.exemplo/perfil_d.jpg');
    expect(screen.getByTestId('fotos-do-laudo')).not.toHaveTextContent('não está mais na memória');
  });

  it('posição sem nenhum achado com texto de laudo não ganha foto no alto', () => {
    montar([...sessao(), { posicao: 'costas' as const, foto: foto('COSTAS'), medidas: [medida('regua', 10, { unidade: 'cm' })] }]);
    expect(within(screen.getByTestId('fotos-do-laudo')).getAllByRole('img')).toHaveLength(2);
    expect(screen.queryByRole('img', { name: /costas/i })).toBeNull();
  });

  it('a revisão continua guardada por posição e medida, e o cliente recebe os achados da cabeça aos pés, como na tela', () => {
    const confirmado = { estado: 'confirmado' as const, mostrarCliente: true };
    h.nota = { id: 'l1', dados: { esquema: 1, sessao_id: 's1', liberado: null, revisao: Object.fromEntries(['frente:pelve', 'frente:ombros', 'frente:cabeca', 'perfil_d:cva', 'perfil_d:pelve-perfil'].map((k) => [k, confirmado])) }, criadaEm: '2026-12-21T12:00:00.000Z' };
    montar();
    fireEvent.click(screen.getByRole('button', { name: /Liberar laudo revisado/ }));
    const enviado = h.mutate.mock.calls[0][0];
    expect(Object.keys(enviado.revisao).sort()).toEqual(['frente:cabeca', 'frente:ombros', 'frente:pelve', 'perfil_d:cva', 'perfil_d:pelve-perfil']);
    expect(enviado.liberado.itens.map((i: { posicao: string }) => i.posicao)).toEqual(['frente', 'perfil_d', 'frente', 'frente', 'perfil_d']);
    expect(enviado.liberado.itens.map((i: { regiao: string }) => i.regiao)).toEqual(['Cabeça', 'Cabeça para a frente', 'Ombros', 'Pelve', 'Inclinação da pelve']);
    const daTela = screen.getAllByTestId(/^laudo-(frente|perfil_d|perfil_e|costas):/).map((c) => c.getAttribute('data-testid'));
    expect(daTela).toEqual(['laudo-frente:cabeca', 'laudo-perfil_d:cva', 'laudo-frente:ombros', 'laudo-frente:pelve', 'laudo-perfil_d:pelve-perfil']);
  });

  it('confirmar um achado do perfil grava na chave "posição:medida" de sempre', () => {
    montar();
    fireEvent.click(within(screen.getByTestId('laudo-perfil_d:pelve-perfil')).getByRole('button', { name: /^Confirmado$/ }));
    expect(h.mutate.mock.calls[0][0].revisao['perfil_d:pelve-perfil']).toMatchObject({ estado: 'confirmado', mostrarCliente: true });
    expect(Object.keys(h.mutate.mock.calls[0][0].revisao)).toEqual(['perfil_d:pelve-perfil']);
  });
});
