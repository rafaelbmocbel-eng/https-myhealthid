import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ superAdmin: false, plano: { modulos: ['agenda'] } as unknown }));
vi.mock('@/hooks/usePlanoAtivo', () => ({
  usePlanoAtivo: () => ({ data: h.plano, isLoading: false }),
  temAcessoModulo: (p: { modulos: string[] } | null, m: string) => !!p?.modulos.includes(m),
}));
vi.mock('@/hooks/useIsSuperAdmin', () => ({
  useIsSuperAdmin: () => h.superAdmin,
  useDonoDoApp: () => ({ ehDono: h.superAdmin, carregando: false }),
}));

import { PlanoGate } from '@/components/planos/PlanoGate';

const montar = (liberar?: boolean) => render(
  <MemoryRouter><PlanoGate feature="multi_profissional" title="Plano Clínica" liberar={liberar}><p>conteúdo</p></PlanoGate></MemoryRouter>,
);

afterEach(() => { cleanup(); h.superAdmin = false; h.plano = { modulos: ['agenda'] }; });

describe('PlanoGate', () => {
  it('bloqueia quem não tem o módulo no plano', () => {
    montar();
    expect(screen.queryByText('conteúdo')).toBeNull();
    expect(screen.getByText('Plano Clínica')).toBeInTheDocument();
  });

  it('libera o dono do produto, como o servidor', () => {
    h.superAdmin = true;
    montar();
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
  });

  it('libera quem já é da equipe de uma clínica', () => {
    montar(true);
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
  });

  it('libera quem tem o módulo', () => {
    h.plano = { modulos: ['multi_profissional'] };
    montar();
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
  });
});
