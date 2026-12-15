import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ mutate: vi.fn(), nota: null as unknown, levar: vi.fn() }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({
  useLaudoDaSessao: () => ({ nota: h.nota, carregando: false, erroAoCarregar: false, salvar: { mutate: h.mutate, isPending: false } }),
  useFotosDoLaudo: () => ({ data: undefined }),
  levarParaAvaliacao: h.levar,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import LaudoPorRegiao from '@/components/angular/LaudoPorRegiao';

const posicoes = [{ posicao: 'frente' as const, foto: 'data:image/png;base64,AAAA', medidas: [{ id: 'cabeca', graus: 3.4, texto: 'Cabeça a 3,4° da horizontal, lado direito mais baixo.' }] }];

afterEach(() => { cleanup(); h.mutate.mockReset(); h.levar.mockReset(); h.nota = null; });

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
