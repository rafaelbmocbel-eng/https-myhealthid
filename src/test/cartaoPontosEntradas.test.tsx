import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Por onde a equipe chega ao cartão: item "Cartões" no menu (menos para a recepção) e botão no perfil do cliente.

const h = vi.hoisted(() => ({ papel: 'dono' as string | null }));

vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.papel ? { papel: h.papel } : null }) }));
vi.mock('@/hooks/useIsSuperAdmin', () => ({ useIsSuperAdmin: () => true }));
vi.mock('@/hooks/useServicosAtivos', () => ({ useServicosAtivos: () => ({ servicos: { eventos: true } }) }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: null }), temAcessoModulo: () => true }));

import { useItensDoMenu } from '@/hooks/useItensDoMenu';

const rotulos = () => renderHook(() => useItensDoMenu()).result.current.map(i => i.label);

describe('menu: item "Cartões"', () => {
  beforeEach(() => { h.papel = 'dono'; });

  it.each(['dono', 'profissional'])('aparece para %s, logo depois de Pacientes', papel => {
    h.papel = papel;
    const itens = rotulos();
    expect(itens[itens.indexOf('Pacientes') + 1]).toBe('Cartões');
  });

  it('aparece para quem atende sozinho, sem clínica', () => {
    h.papel = null;
    expect(rotulos()).toContain('Cartões');
  });

  it('a recepção não vê o item, mas continua vendo o resto do menu', () => {
    h.papel = 'recepcao';
    const itens = rotulos();
    expect(itens).not.toContain('Cartões');
    expect(itens).toEqual(expect.arrayContaining(['Hoje', 'Agenda', 'Pacientes']));
  });

  it('o item leva à página dos cartões', () => {
    const item = renderHook(() => useItensDoMenu()).result.current.find(i => i.label === 'Cartões');
    expect(item?.href).toBe('/cartoes-dos-clientes');
  });
});

describe('perfil do cliente: botão do cartão', () => {
  const perfil = readFileSync(join(__dirname, '..', 'pages', 'PacientePerfil.tsx'), 'utf8');

  it('tem o botão na barra de resumo (sempre visível) e na grade, os dois abrindo a mesma gaveta', () => {
    expect(perfil).toMatch(/<BotaoDoCartao variante="barra"[^>]*aoAbrir=\{\(\) => setCartaoAberto\(true\)\}/);
    expect(perfil).toMatch(/<BotaoDoCartao variante="caixinha"[^>]*aoAbrir=\{\(\) => setCartaoAberto\(true\)\}/);
    expect(perfil).toMatch(/<GavetaDoCartao[\s\S]*?pacienteId=\{cartaoAberto \? paciente\.id : null\}/);
  });

  it('o cartão deixou de ficar no meio da Visão Geral', () => {
    expect(perfil).not.toMatch(/<CartaoNoPerfil/);
  });

  it('o botão da barra fica fora do painel que abre e fecha (não precisa expandir para achar o cartão)', () => {
    const barra = perfil.indexOf('<BotaoDoCartao variante="barra"');
    const painel = perfil.indexOf('{statsExpanded && (');
    expect(barra).toBeGreaterThan(-1);
    expect(barra).toBeLessThan(painel);
  });
});
