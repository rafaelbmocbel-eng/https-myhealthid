import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    auth: { signInWithPassword: (...a: unknown[]) => h.signIn(...a) },
  },
}));

import CadastroCliente from '@/pages/CadastroCliente';
import ConvitePublico from '@/pages/ConvitePublico';
import {
  codigoDoLink,
  conviteDaResposta,
  corpoDoConvite,
  textoDoBonus,
  textoDoNomeVisivel,
  tipoDoLink,
} from '@/lib/convitePublico';

const ler = (arquivo: string) => readFileSync(resolve(process.cwd(), arquivo), 'utf-8');

describe('convitePublico (lib)', () => {
  it('o tipo vem do link: só "familiar" vira familiar, o resto é amigo', () => {
    expect(tipoDoLink('?t=familiar')).toBe('familiar');
    expect(tipoDoLink('?t=amigo')).toBe('amigo');
    expect(tipoDoLink('?t=qualquer')).toBe('amigo');
    expect(tipoDoLink('')).toBe('amigo');
  });

  it('o código é limpo, em maiúsculas e limitado', () => {
    expect(codigoDoLink(' ab c23 ')).toBe('AB C23');
    expect(codigoDoLink('abcdef')).toBe('ABCDEF');
    expect(codigoDoLink(undefined)).toBe('');
    expect(codigoDoLink('a'.repeat(40))).toHaveLength(12);
  });

  it('só aceita a resposta do servidor quando vale e traz nome e endereço do profissional', () => {
    expect(conviteDaResposta(null, 'ABCDEF', 'amigo')).toBeNull();
    expect(conviteDaResposta({ valido: false }, 'ABCDEF', 'amigo')).toBeNull();
    expect(conviteDaResposta({ valido: true, slug: 'prof-b' }, 'ABCDEF', 'amigo')).toBeNull();
    expect(conviteDaResposta({ valido: true, primeiro_nome: 'Helena' }, 'ABCDEF', 'amigo')).toBeNull();
    expect(conviteDaResposta({ valido: true, primeiro_nome: 'Helena', slug: 'prof-b', bonus_convidado: 50 }, 'ABCDEF', 'familiar')).toEqual({
      slug: 'prof-b',
      convite: { codigo: 'ABCDEF', tipo: 'familiar', primeiroNome: 'Helena', bonus: 50 },
    });
  });

  it('bônus negativo ou ausente vira zero', () => {
    expect(conviteDaResposta({ valido: true, primeiro_nome: 'Helena', slug: 's', bonus_convidado: -5 }, 'ABCDEF', 'amigo')?.convite.bonus).toBe(0);
    expect(conviteDaResposta({ valido: true, primeiro_nome: 'Helena', slug: 's' }, 'ABCDEF', 'amigo')?.convite.bonus).toBe(0);
  });

  it('os textos dizem o que a pessoa ganha e o que fica visível', () => {
    expect(textoDoBonus(50)).toBe('Você ganha 50 bônus depois da sua primeira sessão.');
    expect(textoDoBonus(0)).not.toMatch(/ganha 0/);
    expect(textoDoNomeVisivel('Helena')).toContain('primeiro nome');
    expect(textoDoNomeVisivel('Helena')).toContain('opcional');
  });

  it('o corpo enviado ao servidor leva só código, tipo e se o nome pode aparecer', () => {
    expect(corpoDoConvite({ codigo: 'ABCDEF', tipo: 'amigo', primeiroNome: 'Helena', bonus: 50 }, true)).toEqual({
      codigo: 'ABCDEF',
      tipo: 'amigo',
      avisar: true,
    });
  });
});

function abrir(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/convite/:codigo" element={<ConvitePublico />} />
        <Route path="/cadastro/:slug" element={<CadastroCliente />} />
        <Route path="/paciente/dashboard" element={<div>Portal</div>} />
        <Route path="/paciente/login" element={<div>Entrar no portal</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function preencher() {
  fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Paula Nunes' } });
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'paula.nunes@teste.invalid' } });
  fireEvent.change(screen.getByLabelText(/WhatsApp/), { target: { value: '(11) 95555-0001' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-forte-1' } });
}

describe('página /convite/:codigo', () => {
  beforeEach(() => {
    h.invoke.mockReset();
    h.signIn.mockReset();
    h.signIn.mockResolvedValue({ error: null });
  });
  afterEach(() => cleanup());

  it('pergunta ao servidor pelo código e mostra quem convidou e quanto a pessoa ganha', async () => {
    h.invoke.mockResolvedValueOnce({ data: { valido: true, primeiro_nome: 'Helena', slug: 'prof-b', bonus_convidado: 50 }, error: null });
    abrir('/convite/abcdef');
    expect(await screen.findByRole('heading', { name: 'Helena convidou você' })).toBeTruthy();
    expect(h.invoke).toHaveBeenCalledWith('convite-publico', { body: { codigo: 'ABCDEF' } });
    expect(screen.getByText('Você ganha 50 bônus depois da sua primeira sessão.')).toBeTruthy();
    expect(screen.getByText('Os bônus entram depois da sua primeira sessão feita.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Criar minha conta' })).toBeTruthy();
  });

  it('o cadastro leva o convite, vai ao profissional de quem convidou e o nome só fica visível se a pessoa marcar', async () => {
    h.invoke.mockResolvedValueOnce({ data: { valido: true, primeiro_nome: 'Helena', slug: 'prof-b', bonus_convidado: 50 }, error: null });
    h.invoke.mockResolvedValueOnce({ data: { success: true, paciente_id: 'x' }, error: null });
    abrir('/convite/ABCDEF?t=familiar');
    await screen.findByRole('heading', { name: 'Helena convidou você' });
    preencher();
    const marcar = screen.getAllByRole('checkbox');
    expect(marcar).toHaveLength(2);
    expect((marcar[1] as HTMLInputElement).checked).toBe(false);
    fireEvent.click(marcar[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(2));
    const [nome, pedido] = h.invoke.mock.calls[1] as [string, { body: Record<string, unknown> }];
    expect(nome).toBe('register-patient');
    expect(pedido.body.slug).toBe('prof-b');
    expect(pedido.body.convite).toEqual({ codigo: 'ABCDEF', tipo: 'familiar', avisar: false });
  });

  it('marcar o campo opcional manda avisar = true', async () => {
    h.invoke.mockResolvedValueOnce({ data: { valido: true, primeiro_nome: 'Helena', slug: 'prof-b', bonus_convidado: 50 }, error: null });
    h.invoke.mockResolvedValueOnce({ data: { success: true }, error: null });
    abrir('/convite/ABCDEF');
    await screen.findByRole('heading', { name: 'Helena convidou você' });
    preencher();
    const marcar = screen.getAllByRole('checkbox');
    fireEvent.click(marcar[0]);
    fireEvent.click(marcar[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(2));
    const pedido = h.invoke.mock.calls[1][1] as { body: { convite: { avisar: boolean; tipo: string } } };
    expect(pedido.body.convite.avisar).toBe(true);
    expect(pedido.body.convite.tipo).toBe('amigo');
  });

  it('link que não vale mostra uma mensagem simples, sem formulário', async () => {
    h.invoke.mockResolvedValueOnce({ data: { valido: false }, error: null });
    abrir('/convite/ABCDEF');
    expect(await screen.findByRole('heading', { name: 'Este convite não vale mais' })).toBeTruthy();
    expect(screen.queryByLabelText('E-mail')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o portal' }));
    expect(await screen.findByText('Entrar no portal')).toBeTruthy();
  });

  it('erro de conexão também cai na mensagem simples', async () => {
    h.invoke.mockRejectedValueOnce(new Error('sem rede'));
    abrir('/convite/ABCDEF');
    expect(await screen.findByRole('heading', { name: 'Este convite não vale mais' })).toBeTruthy();
  });

  it('código curto demais nem chega ao servidor', async () => {
    abrir('/convite/ab');
    expect(await screen.findByRole('heading', { name: 'Este convite não vale mais' })).toBeTruthy();
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('o cadastro comum continua igual: sem campo de convite e sem a chave convite no pedido', async () => {
    h.invoke.mockResolvedValueOnce({ data: { success: true }, error: null });
    abrir('/cadastro/prof-b');
    expect(screen.getByRole('heading', { name: 'Criar sua conta' })).toBeTruthy();
    preencher();
    const marcar = screen.getAllByRole('checkbox');
    expect(marcar).toHaveLength(1);
    fireEvent.click(marcar[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar e acessar portal' }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    const pedido = h.invoke.mock.calls[0][1] as { body: Record<string, unknown> };
    expect(pedido.body.slug).toBe('prof-b');
    expect('convite' in pedido.body).toBe(false);
  });
});

describe('funções de borda do convite (texto-fonte)', () => {
  const registro = ler('supabase/functions/register-patient/index.ts');
  const publico = ler('supabase/functions/convite-publico/index.ts');

  it('o convite só é registrado depois de criar o cadastro NOVO, nunca nos retornos de cadastro que já existia', () => {
    const chamada = registro.indexOf('bonus_convite_registrar_cadastro');
    expect(chamada).toBeGreaterThan(registro.indexOf('.insert({\n        terapeuta_id: terapeutaId'));
    expect(chamada).toBeGreaterThan(registro.indexOf('termos_consentimento'));
    expect(registro.lastIndexOf('already_existed: true')).toBeLessThan(chamada);
  });

  it('um erro no convite nunca bloqueia o cadastro', () => {
    const bloco = registro.slice(registro.indexOf('if (convite &&'), registro.indexOf('o convite nunca bloqueia o cadastro'));
    expect(bloco).toContain('try {');
    expect(bloco).toContain('catch');
    expect(bloco).not.toContain('return new Response');
  });

  it('a resposta do cadastro não conta o motivo da recusa (nada de quem convidou vaza)', () => {
    const resposta = registro.slice(registro.indexOf('success: true, paciente_id: newPaciente.id') - 40);
    expect(resposta).not.toMatch(/motivo|convite/);
  });

  it('a página pública devolve só validade, primeiro nome, profissional e bônus da pessoa convidada', () => {
    expect(publico).toContain('bonus_convite_resolver');
    expect(publico).toContain('primeiro_nome: data.primeiro_nome');
    expect(publico).toContain('slug: data.slug');
    expect(publico).toContain('bonus_convidado: data.bonus_convidado');
    const semComentarios = publico.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(semComentarios).not.toMatch(/sobrenome|telefone|email|e-mail/i);
    expect(publico).toContain('SUPABASE_SERVICE_ROLE_KEY');
  });
});
