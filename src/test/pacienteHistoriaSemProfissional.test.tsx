import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

// "Conte o que está acontecendo": o botão, o texto de baixo e o aviso depois de enviar dependem de o cliente ter ou não
// um profissional conectado.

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

const COM_PROFISSIONAL = 'prof-1';
const SEM_PROFISSIONAL = null;

const TEXTO_COM_PROFISSIONAL = 'Seu profissional recebe uma notificação e pode revisar antes da consulta.';
const TEXTO_SEM_PROFISSIONAL = 'Guardamos sua história. Quando você tiver um profissional, ele revisa antes da consulta.';

function banco(terapeutaId: string | null, historiaAtual: Record<string, string> | null = null) {
  h.falso = criarBancoFalso({
    pacientes: [{ id: 'pac-1', user_id: 'user-1', terapeuta_id: terapeutaId, queixa_principal: null, historia_atual: historiaAtual }],
  });
}

const dasDuasRespostas = {
  queixa: 'Dor na lombar ao sentar.', inicio: 'Três meses, depois que mudei de cadeira.', fatores: '', impacto: '',
};

async function abrir() {
  render(<PacienteHistoria />);
  return screen.findAllByRole('textbox');
}

async function preencherEEnviar(rotuloDoBotao: RegExp) {
  const campos = await abrir();
  fireEvent.change(campos[0], { target: { value: dasDuasRespostas.queixa } });
  fireEvent.change(campos[1], { target: { value: dasDuasRespostas.inicio } });
  fireEvent.click(screen.getByRole('button', { name: rotuloDoBotao }));
  await vi.waitFor(() => expect(h.toast).toHaveBeenCalled());
}

beforeEach(() => {
  h.toast.mockReset();
  h.invocar.mockReset();
});

describe('Contar minha história: botão e texto de baixo', () => {
  it('com profissional e 2 campos: continua "Enviar para meu profissional" e o aviso de notificação', async () => {
    banco(COM_PROFISSIONAL, dasDuasRespostas);
    await abrir();
    const botao = screen.getByRole('button', { name: 'Enviar para meu profissional' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(screen.getByText(TEXTO_COM_PROFISSIONAL)).toBeTruthy();
    expect(screen.queryByText(TEXTO_SEM_PROFISSIONAL)).toBeNull();
  });

  it('com profissional e menos de 2 campos: botão desligado e "para enviar"', async () => {
    banco(COM_PROFISSIONAL);
    await abrir();
    expect((screen.getByRole('button', { name: 'Enviar para meu profissional' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Preencha pelo menos 2 campos para enviar.')).toBeTruthy();
  });

  it('sem profissional e 2 campos: "Salvar minha história" e o texto que não promete aviso', async () => {
    banco(SEM_PROFISSIONAL, dasDuasRespostas);
    await abrir();
    const botao = screen.getByRole('button', { name: 'Salvar minha história' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(screen.getByText(TEXTO_SEM_PROFISSIONAL)).toBeTruthy();
    expect(screen.queryByText(TEXTO_COM_PROFISSIONAL)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar para meu profissional' })).toBeNull();
  });

  it('sem profissional e menos de 2 campos: botão desligado e "para salvar"', async () => {
    banco(SEM_PROFISSIONAL);
    await abrir();
    expect((screen.getByRole('button', { name: 'Salvar minha história' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Preencha pelo menos 2 campos para salvar.')).toBeTruthy();
  });
});

describe('Contar minha história: mensagem depois de enviar', () => {
  it('sem profissional: diz que a história ficou guardada e o que acontece quando se conectar', async () => {
    banco(SEM_PROFISSIONAL);
    h.invocar.mockResolvedValue({ data: { ok: true, sem_profissional: true }, error: null });
    await preencherEEnviar(/Salvar minha história/);

    const [aviso] = h.toast.mock.calls[0];
    expect(aviso.title).toBe('✅ História guardada');
    expect(aviso.description).toContain('Você ainda não tem um profissional conectado');
    expect(aviso.description).toContain('Assim que se conectar');
    expect(aviso.variant).toBeUndefined();
  });

  it('com profissional: o aviso de sempre', async () => {
    banco(COM_PROFISSIONAL);
    h.invocar.mockResolvedValue({ data: { ok: true, id: 'av-1', tipo: 'inicial' }, error: null });
    await preencherEEnviar(/Enviar para meu profissional/);

    const [aviso] = h.toast.mock.calls[0];
    expect(aviso.title).toBe('✅ História enviada');
    expect(aviso.description).toBe('Seu profissional foi notificado e vai revisar antes da consulta.');
  });

  it('atualização de quem já enviou antes mantém o título de atualização', async () => {
    banco(COM_PROFISSIONAL);
    h.invocar.mockResolvedValue({ data: { ok: true, id: 'av-2', tipo: 'atualizacao' }, error: null });
    await preencherEEnviar(/Enviar para meu profissional/);

    expect(h.toast.mock.calls[0][0].title).toBe('✅ Atualização enviada');
  });
});
