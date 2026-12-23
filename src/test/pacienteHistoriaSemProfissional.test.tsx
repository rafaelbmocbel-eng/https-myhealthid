import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

// O que o cliente lê depois de tocar em "Enviar": com profissional, o aviso de sempre; sem profissional, que a história
// ficou guardada.

const h = vi.hoisted(() => ({
  falso: null as unknown as BancoFalso,
  toast: vi.fn(),
  invocar: vi.fn(),
  usuario: { id: 'user-1' },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), functions: { invoke: (...args: unknown[]) => h.invocar(...args) } },
}));
// O mesmo objeto a cada renderização: a tela recarrega quando o usuário muda de identidade.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/hooks/useSpeechToText', () => ({
  useSpeechToText: () => ({
    isListening: false, isTranscribing: false, startListening: vi.fn(), stopListening: vi.fn(), isSupported: false, liveText: '', liveIndisponivel: false,
  }),
}));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import PacienteHistoria from '@/pages/paciente/PacienteHistoria';

async function preencherEEnviar() {
  render(<PacienteHistoria />);
  const campos = await screen.findAllByRole('textbox');
  fireEvent.change(campos[0], { target: { value: 'Dor na lombar ao sentar.' } });
  fireEvent.change(campos[1], { target: { value: 'Três meses, depois que mudei de cadeira.' } });
  fireEvent.click(screen.getByRole('button', { name: /Enviar para meu profissional/ }));
  await vi.waitFor(() => expect(h.toast).toHaveBeenCalled());
}

beforeEach(() => {
  h.toast.mockReset();
  h.invocar.mockReset();
  h.falso = criarBancoFalso({ pacientes: [{ id: 'pac-1', user_id: 'user-1', queixa_principal: null, historia_atual: null }] });
});

describe('Contar minha história: mensagem depois de enviar', () => {
  it('sem profissional: diz que a história ficou guardada e o que acontece quando se conectar', async () => {
    h.invocar.mockResolvedValue({ data: { ok: true, sem_profissional: true }, error: null });
    await preencherEEnviar();

    const [aviso] = h.toast.mock.calls[0];
    expect(aviso.title).toBe('✅ História guardada');
    expect(aviso.description).toContain('Você ainda não tem um profissional conectado');
    expect(aviso.description).toContain('Assim que se conectar');
    expect(aviso.variant).toBeUndefined();
  });

  it('com profissional: o aviso de sempre', async () => {
    h.invocar.mockResolvedValue({ data: { ok: true, id: 'av-1', tipo: 'inicial' }, error: null });
    await preencherEEnviar();

    const [aviso] = h.toast.mock.calls[0];
    expect(aviso.title).toBe('✅ História enviada');
    expect(aviso.description).toBe('Seu profissional foi notificado e vai revisar antes da consulta.');
  });

  it('atualização de quem já enviou antes mantém o título de atualização', async () => {
    h.invocar.mockResolvedValue({ data: { ok: true, id: 'av-2', tipo: 'atualizacao' }, error: null });
    await preencherEEnviar();

    expect(h.toast.mock.calls[0][0].title).toBe('✅ Atualização enviada');
  });
});
