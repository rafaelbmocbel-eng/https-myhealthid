import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, authReady: true }) }));

import AceitarConviteClinica from '@/pages/AceitarConviteClinica';

const abrir = () => render(
  <MemoryRouter initialEntries={['/clinica/convite/abc']}>
    <Routes><Route path="/clinica/convite/:token" element={<AceitarConviteClinica />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => h.rpc.mockReset());
afterEach(cleanup);

describe('AceitarConviteClinica — mensagens de erro', () => {
  it.each([
    ['ja_em_outra_clinica', 'Você já faz parte de outra clínica. Cada profissional atende em uma clínica só.'],
    ['plano_clinica_inativo', 'O plano desta clínica não está em dia no momento. Fale com o administrador da clínica.'],
    ['convite_expirado', 'Este convite expirou ou já foi usado.'],
    ['convite_invalido', 'Convite inválido.'],
    ['limite_atingido', 'A clínica atingiu o limite de profissionais.'],
    ['clinica_indisponivel', 'Esta clínica não está disponível.'],
    ['erro_qualquer', 'Não foi possível aceitar o convite.'],
  ])('explica %s em português simples', async (codigo, texto) => {
    h.rpc.mockResolvedValue({ data: null, error: { message: codigo } });
    abrir();
    expect(await screen.findByText(texto)).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('aceitar_convite_clinica', { p_token: 'abc' });
  });

  it('mostra o nome da clínica quando o convite é aceito', async () => {
    h.rpc.mockResolvedValue({ data: { nome: 'Clínica Teste' }, error: null });
    abrir();
    expect(await screen.findByText(/Clínica Teste/)).toBeTruthy();
  });
});
