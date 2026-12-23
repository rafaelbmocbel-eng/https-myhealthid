import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// Configurações › Meu plano: as quatro situações do plano, a escolha, o Pix com "Já paguei" e o aviso de espera.
// O banco é falso e escrito à mão aqui porque a tela lê planos, assinaturas e pedidos por consultas encadeadas.

const DIA = 86_400_000;

const h = vi.hoisted(() => ({
  planos: [] as unknown[],
  assinaturas: [] as unknown[],
  pedidos: [] as Array<Record<string, unknown>>,
  pix: null as unknown,
  planoDoBanco: null as unknown,
  erroNosPlanos: false,
  rpc: vi.fn(),
  upload: vi.fn(),
  toast: vi.fn(),
  usuario: { id: 'user-1' },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabela: string) => {
      if (tabela === 'planos') {
        return { select: () => Promise.resolve(h.erroNosPlanos ? { data: null, error: { message: 'falhou' } } : { data: h.planos, error: null }) };
      }
      if (tabela === 'assinaturas') return { select: () => ({ eq: () => Promise.resolve({ data: h.assinaturas, error: null }) }) };
      if (tabela === 'pedidos_pagamento_plano') {
        return { select: () => ({ eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: h.pedidos, error: null }) }) }) }) };
      }
      throw new Error(`tabela inesperada: ${tabela}`);
    },
    rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args),
    storage: { from: (balde: string) => ({ upload: (...args: unknown[]) => h.upload(balde, ...args) }) },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: h.planoDoBanco }) }));
vi.mock('@/utils/pixQrCode', async (original) => ({
  ...(await original<typeof import('@/utils/pixQrCode')>()),
  gerarPixQrCodeDataUrl: vi.fn().mockResolvedValue('data:image/png;base64,AAAA'),
}));

import MeuPlano from '@/components/assinatura/MeuPlano';

const ESSENCIAL = {
  id: 'p-ess', nome: 'Essencial', descricao: null, preco_mensal: 197, limite_ia_mensal: 60, destaque: false, ordem: 1,
  profissionais_inclusos: null, preco_profissional_extra: null,
  modulos: ['agenda', 'pacientes', 'myid', 'portal_paciente', 'prontuario', 'eventos', 'aplicacoes'],
};
const PROFISSIONAL = {
  id: 'p-pro', nome: 'Profissional', descricao: null, preco_mensal: 347, limite_ia_mensal: 200, destaque: true, ordem: 2,
  profissionais_inclusos: null, preco_profissional_extra: null,
  modulos: ['agenda', 'pacientes', 'myid', 'portal_paciente', 'prontuario', 'eventos', 'crm', 'funil_vendas', 'pacotes_sessoes', 'financeiro_avancado', 'relatorios', 'aplicacoes'],
};
const CLINICA = {
  id: 'p-cli', nome: 'Clínica', descricao: null, preco_mensal: 397, limite_ia_mensal: 200, destaque: false, ordem: 3,
  profissionais_inclusos: 20, preco_profissional_extra: 197,
  modulos: [...PROFISSIONAL.modulos, 'multi_profissional', 'painel_dono', 'comissoes'],
};
const CONFIG_PIX = { chave: 'chave-de-teste-123', recebedor: 'EMPRESA TESTE', cidade: 'SAO PAULO' };

const emDias = (n: number) => new Date(Date.now() + n * DIA).toISOString();

const assinatura = (parcial: Record<string, unknown>) => ({
  id: 'a1', plano_id: 'p-pro', status: 'ativa', origem: 'pix_manual', data_inicio: emDias(-10), data_fim: emDias(20), ...parcial,
});

const pedido = (parcial: Record<string, unknown>) => ({
  id: 'ped-1', plano_id: 'p-pro', periodo: 'mensal', valor: 347, status: 'confirmado', avisado_em: emDias(-10), decidido_em: emDias(-9),
  motivo_recusa: null, comprovante_path: null, ...parcial,
});

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter>
        <MeuPlano />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const botaoDe = (nome: string | RegExp) => screen.findByRole('button', { name: nome });

beforeEach(() => {
  h.planos = [ESSENCIAL, PROFISSIONAL, CLINICA];
  h.assinaturas = [];
  h.pedidos = [];
  h.pix = CONFIG_PIX;
  h.planoDoBanco = null;
  h.erroNosPlanos = false;
  h.toast.mockReset();
  h.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  h.rpc.mockReset().mockImplementation((nome: string) => {
    if (nome === 'pix_para_assinatura') return Promise.resolve({ data: h.pix, error: null });
    return Promise.resolve({ data: 'ped-novo', error: null });
  });
});

describe('Situação 1: durante o teste grátis', () => {
  it('mostra os dias que faltam, o que acontece depois e o uso de IA', async () => {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(2.9) })];
    h.planoDoBanco = { uso_ia_atual: 12, limite_ia_mensal: 200 };
    montar();
    expect(await screen.findByText('Em teste')).toBeTruthy();
    expect(screen.getByText('Profissional · teste grátis')).toBeTruthy();
    expect(screen.getByText('Faltam 3 dias')).toBeTruthy();
    expect(screen.getByText(/continua com a base grátis: agenda, pacientes, MyID e prontuário/)).toBeTruthy();
    expect(screen.getByText('Análises 12 de 200')).toBeTruthy();
    expect(await botaoDe('Escolher meu plano')).toBeTruthy();
  });

  it('no último dia fala no singular', async () => {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(0.5) })];
    montar();
    expect(await screen.findByText('Falta 1 dia')).toBeTruthy();
  });
});

describe('Situação 2: depois que o teste acabou', () => {
  it('diz o que continua liberado e o que precisa de plano, sem apagar nada', async () => {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(-13) })];
    montar();
    expect(await screen.findByText('Base grátis')).toBeTruthy();
    expect(screen.getByText(/Seu teste acabou em \d{2}\/\d{2}/)).toBeTruthy();
    expect(screen.getByText('Seus pacientes e prontuários continuam aqui. Nada foi apagado.')).toBeTruthy();
    expect(screen.getByText('Agenda e pacientes')).toBeTruthy();
    expect(screen.getByText('Avaliação MyID')).toBeTruthy();
    expect(screen.getByText('Prontuário eletrônico')).toBeTruthy();
    expect(screen.getByText('Portal do paciente')).toBeTruthy();
    expect(screen.getByText('Aplicações clínicas')).toBeTruthy();
    expect(screen.getByText('CRM, funil e financeiro avançado')).toBeTruthy();
    expect(await botaoDe('Escolher meu plano')).toBeTruthy();
  });

  it('plano pago que acabou diz "plano", não "teste"', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(-10) })];
    montar();
    expect(await screen.findByText(/Seu plano acabou em \d{2}\/\d{2}/)).toBeTruthy();
  });
});

describe('Situação 3: plano ativo', () => {
  it('mostra o vencimento, o valor para renovar e o histórico, com a renovação ainda travada', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(20) })];
    h.pedidos = [pedido({})];
    montar();
    expect(await screen.findByText('Ativo')).toBeTruthy();
    expect(screen.getByText('Profissional · mensal')).toBeTruthy();
    expect(screen.getByText(/^Ativo até \d{2}\/\d{2}\/\d{4}$/)).toBeTruthy();
    expect(screen.getByText(/R\$\s347,00/, { selector: 'span.font-medium' })).toBeTruthy();
    const renovar = (await botaoDe('Renovar por Pix')) as HTMLButtonElement;
    expect(renovar.disabled).toBe(true);
    expect(screen.getByText(/libera 5 dias antes do vencimento/)).toBeTruthy();
    expect(screen.getByText(/mais 3 dias de carência/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar de plano' })).toBeTruthy();
    expect(screen.getByText('Pagamentos')).toBeTruthy();
    expect(screen.getByText('Confirmado')).toBeTruthy();
  });

  it('não existe botão de cancelar: cancelar é não renovar', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(20) })];
    montar();
    await screen.findByText('Ativo');
    expect(screen.queryByRole('button', { name: /cancelar/i })).toBeNull();
  });

  it('plano anual mostra o valor de 10 meses para renovar', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(20) })];
    h.pedidos = [pedido({ periodo: 'anual', valor: 3470 })];
    montar();
    expect(await screen.findByText('Profissional · anual')).toBeTruthy();
    expect(screen.getByText(/R\$\s3\.470,00/, { selector: 'span.font-medium' })).toBeTruthy();
  });

  it('plano da clínica não renova por Pix: leva a "Falar com a gente"', async () => {
    h.assinaturas = [assinatura({ plano_id: 'p-cli', data_fim: emDias(2) })];
    montar();
    await screen.findByText('Ativo');
    expect(screen.queryByRole('button', { name: 'Renovar por Pix' })).toBeNull();
    const link = screen.getByRole('link', { name: 'Falar com a gente' }) as HTMLAnchorElement;
    expect(link.href.startsWith('mailto:')).toBe(true);
  });
});

describe('Situação 4: plano vencendo e vencido', () => {
  it('a 3 dias do fim: avisa, libera a renovação e conta a carência', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(2.9) })];
    montar();
    const alerta = await screen.findByRole('alert');
    expect(within(alerta).getByText('Seu plano vence em 3 dias')).toBeTruthy();
    expect(within(alerta).getByText(/Este aviso também aparece no topo do app/)).toBeTruthy();
    expect(screen.getByText(/^Vence em \d{2}\/\d{2}\/\d{4}$/)).toBeTruthy();
    const renovar = (await botaoDe('Renovar por Pix')) as HTMLButtonElement;
    expect(renovar.disabled).toBe(false);
    expect(screen.getByText('Se vencer sem renovar')).toBeTruthy();
    expect(screen.getByText(/Você tem 3 dias de carência, até \d{2}\/\d{2}\. Depois disso, o app volta à base grátis\./)).toBeTruthy();
    expect(screen.getByText(/Seus pacientes e prontuários não são apagados/)).toBeTruthy();
  });

  it('vencido dentro da carência: mostra até quando dá para renovar', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(-1) })];
    montar();
    expect(await screen.findByText('Vencido')).toBeTruthy();
    expect(screen.getByText(/Seu plano venceu em \d{2}\/\d{2}/)).toBeTruthy();
    expect(screen.getByText(/Você tem até \d{2}\/\d{2}\/\d{4} para renovar/)).toBeTruthy();
    expect(((await botaoDe('Renovar por Pix')) as HTMLButtonElement).disabled).toBe(false);
  });

  it('vencido há mais que a carência: volta para a base grátis', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(-4) })];
    montar();
    expect(await screen.findByText('Base grátis')).toBeTruthy();
  });
});

describe('Escolher o plano', () => {
  async function abrirEscolha() {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(2) })];
    montar();
    fireEvent.click(await botaoDe('Escolher meu plano'));
    await screen.findByText('Escolher o plano');
  }

  it('mostra os três planos, o mais escolhido e a clínica sem pagamento direto', async () => {
    await abrirEscolha();
    expect(screen.getByRole('article', { name: 'Plano Essencial' })).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Plano Profissional' })).toBeTruthy();
    expect(screen.getByText('Mais escolhido')).toBeTruthy();
    expect(screen.getByText('60 análises de IA por mês')).toBeTruthy();
    expect(screen.getByText('200 análises de IA por mês', { selector: 'article[aria-label="Plano Profissional"] p' })).toBeTruthy();
    expect(screen.getByText(/Tudo do Essencial, mais CRM, funil de vendas, pacotes de sessões, financeiro avançado e relatórios/)).toBeTruthy();
    expect(screen.getByText(/Valor fixo com até 20 profissionais\. Cada profissional a mais: R\$\s197 por mês\./)).toBeTruthy();
    const falar = screen.getByRole('link', { name: 'Falar com a gente' }) as HTMLAnchorElement;
    expect(falar.href.startsWith('mailto:')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Escolher Clínica' })).toBeNull();
  });

  it('o alternador troca para o anual: 10 meses de preço', async () => {
    await abrirEscolha();
    expect(screen.getByText(/R\$\s197/, { selector: 'article[aria-label="Plano Essencial"] span.text-2xl' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Anual · 2 meses grátis' }));
    expect(screen.getByText(/R\$\s1\.970/, { selector: 'article[aria-label="Plano Essencial"] span.text-2xl' })).toBeTruthy();
    expect(screen.getByText(/R\$\s3\.470/, { selector: 'article[aria-label="Plano Profissional"] span.text-2xl' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mensal' }));
    expect(screen.getByText(/R\$\s347/, { selector: 'article[aria-label="Plano Profissional"] span.text-2xl' })).toBeTruthy();
  });

  it('voltar leva ao resumo', async () => {
    await abrirEscolha();
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }));
    expect(await screen.findByText('Em teste')).toBeTruthy();
  });
});

describe('Pagar com Pix e "Já paguei"', () => {
  async function irParaOPix(periodo: 'mensal' | 'anual' = 'mensal') {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(2) })];
    montar();
    fireEvent.click(await botaoDe('Escolher meu plano'));
    await screen.findByText('Escolher o plano');
    if (periodo === 'anual') fireEvent.click(screen.getByRole('button', { name: 'Anual · 2 meses grátis' }));
    fireEvent.click(screen.getByRole('button', { name: 'Escolher Profissional' }));
    await screen.findByText('Pagar com Pix');
  }

  it('mostra o resumo, o QR, o código com o valor e o recebedor', async () => {
    await irParaOPix();
    const resumo = screen.getByText('Plano').closest('dl') as HTMLElement;
    expect(within(resumo).getByText('Profissional')).toBeTruthy();
    expect(within(resumo).getByText('Mensal')).toBeTruthy();
    expect(within(resumo).getByText(/R\$\s347,00/)).toBeTruthy();
    expect((await screen.findByTestId('codigo-pix')).textContent).toContain('chave-de-teste-123');
    expect((await screen.findByTestId('codigo-pix')).textContent).toContain('5406347.00');
    expect(await screen.findByAltText('QR Code do Pix')).toBeTruthy();
    expect(screen.getByText('EMPRESA TESTE')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Copiar código Pix/ })).toBeTruthy();
  });

  it('no anual o total e o código levam 10 meses', async () => {
    await irParaOPix('anual');
    expect(screen.getByText('Anual (12 meses)')).toBeTruthy();
    expect(screen.getByText(/R\$\s3\.470,00/)).toBeTruthy();
    expect((await screen.findByTestId('codigo-pix')).textContent).toContain('54073470.00');
  });

  it('"Já paguei" só libera depois de aceitar os termos, e o texto jurídico fica como pendência', async () => {
    await irParaOPix();
    await screen.findByTestId('codigo-pix');
    const jaPaguei = screen.getByRole('button', { name: 'Já paguei' }) as HTMLButtonElement;
    expect(jaPaguei.disabled).toBe(true);
    expect(screen.getByText('[texto a definir com o jurídico]')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(jaPaguei.disabled).toBe(false));
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(jaPaguei.disabled).toBe(true));
  });

  it('avisa o pagamento com o plano, o período e o aceite, e passa a mostrar o aviso de espera', async () => {
    await irParaOPix();
    h.rpc.mockImplementation((nome: string) => {
      if (nome === 'pix_para_assinatura') return Promise.resolve({ data: h.pix, error: null });
      h.pedidos = [pedido({ id: 'ped-novo', status: 'aguardando', decidido_em: null, avisado_em: new Date().toISOString() })];
      return Promise.resolve({ data: 'ped-novo', error: null });
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Já paguei' }));

    expect(await screen.findByText('Recebemos o seu aviso de pagamento')).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('avisar_pagamento_plano', {
      p_plano_id: 'p-pro', p_periodo: 'mensal', p_aceitou_termos: true, p_comprovante_path: null,
    });
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Aviso enviado' }));
    expect(screen.getByText(/Confirmamos em até 1 dia útil/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao app' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Escolher meu plano' })).toBeNull();
  });

  it('com comprovante: envia para a pasta da própria pessoa e passa o caminho', async () => {
    await irParaOPix();
    const arquivo = new File(['x'], 'pix.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Anexar comprovante'), { target: { files: [arquivo] } });
    expect(await screen.findByText('Comprovante: pix.png')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Já paguei' }));

    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    const [balde, caminho, enviado, opcoes] = h.upload.mock.calls[0];
    expect(balde).toBe('comprovantes-assinatura');
    expect(caminho).toMatch(/^user-1\/[0-9a-f-]{36}\.png$/);
    expect(enviado).toBe(arquivo);
    expect(opcoes).toEqual({ contentType: 'image/png', upsert: false });
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('avisar_pagamento_plano', expect.objectContaining({ p_comprovante_path: caminho })));
  });

  it('arquivo grande demais é recusado na hora, sem enviar nada', async () => {
    await irParaOPix();
    const grande = new File(['x'], 'enorme.pdf', { type: 'application/pdf' });
    Object.defineProperty(grande, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText('Anexar comprovante'), { target: { files: [grande] } });
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Esse arquivo não serve', variant: 'destructive' })));
    expect(screen.queryByText(/Comprovante: enorme.pdf/)).toBeNull();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it('se o banco recusar, mostra o motivo em português e continua na tela do Pix', async () => {
    await irParaOPix();
    h.rpc.mockImplementation((nome: string) => {
      if (nome === 'pix_para_assinatura') return Promise.resolve({ data: h.pix, error: null });
      return Promise.resolve({ data: null, error: { message: 'ja_ha_pagamento_aguardando' } });
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Já paguei' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Não foi possível avisar', description: 'Você já tem um pagamento aguardando confirmação.', variant: 'destructive',
    })));
    expect(screen.getByText('Pagar com Pix')).toBeTruthy();
  });

  it('sem chave Pix configurada: avisa e não deixa pagar', async () => {
    h.pix = null;
    await irParaOPix();
    expect(await screen.findByText('O pagamento por Pix ainda não está disponível.')).toBeTruthy();
    expect(screen.queryByTestId('codigo-pix')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    expect((screen.getByRole('button', { name: 'Já paguei' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Renovar por Pix', () => {
  it('vai direto para o pagamento do mesmo plano e do mesmo período', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(2) })];
    h.pedidos = [pedido({ periodo: 'anual', valor: 3470 })];
    montar();
    fireEvent.click(await botaoDe('Renovar por Pix'));
    await screen.findByText('Pagar com Pix');
    const resumo = screen.getByText('Plano').closest('dl') as HTMLElement;
    expect(within(resumo).getByText('Profissional')).toBeTruthy();
    expect(within(resumo).getByText('Anual (12 meses)')).toBeTruthy();
    expect(within(resumo).getByText(/R\$\s3\.470,00/)).toBeTruthy();
  });
});

describe('Pagamento aguardando e histórico', () => {
  it('com um aviso aguardando: mostra o cartão de espera e esconde os botões de pagar', async () => {
    h.assinaturas = [assinatura({ data_fim: emDias(2) })];
    h.pedidos = [pedido({ id: 'ped-9', status: 'aguardando', decidido_em: null, avisado_em: new Date().toISOString() })];
    montar();
    expect(await screen.findByText('Aguardando confirmação')).toBeTruthy();
    expect(screen.getByText('Recebemos o seu aviso de pagamento')).toBeTruthy();
    expect(screen.getByText('Profissional · mensal')).toBeTruthy();
    expect(screen.getByText(/Pagou errado ou quer desfazer este aviso\?/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Renovar por Pix' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar de plano' })).toBeNull();
    expect(screen.getByText('Aguardando', { selector: 'span' })).toBeTruthy();
  });

  it('pagamento recusado aparece no histórico com o motivo', async () => {
    h.assinaturas = [assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(2) })];
    h.pedidos = [pedido({ status: 'recusado', motivo_recusa: 'Não encontramos o Pix na conta.' })];
    montar();
    expect(await screen.findByText('Recusado')).toBeTruthy();
    expect(screen.getByText('Motivo: Não encontramos o Pix na conta.')).toBeTruthy();
    expect(await botaoDe('Escolher meu plano')).toBeTruthy();
  });
});

describe('quando algo falha', () => {
  it('erro ao carregar: mostra o aviso e deixa tentar de novo', async () => {
    h.erroNosPlanos = true;
    montar();
    expect(await screen.findByText('Não consegui carregar o seu plano agora.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});
