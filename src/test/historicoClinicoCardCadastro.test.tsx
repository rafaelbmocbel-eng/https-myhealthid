import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

// O formulário do cliente salva sozinho. O que ele pode e não pode escrever no cadastro (condições, medicamentos,
// alergias) é o que este arquivo confere, montando o formulário de verdade.

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const h = vi.hoisted(() => ({ falso: null as unknown as BancoFalso, usuario: { id: 'user-1' } }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), functions: { invoke: vi.fn() } },
}));
// O mesmo objeto a cada renderização: a tela recarrega quando o usuário muda de identidade.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario }) }));

import HistoricoClinicoCard from '@/components/paciente/HistoricoClinicoCard';

const historicoDaCliente = {
  doencas_cronicas: { condicoes: ['Diabetes tipo 2'], detalhes: '' },
  cirurgias: { items: [] },
  medicamentos: { items: [] },
  alergias: { medicamentos: '', alimentos: '', outros: '' },
  saude_mental: { condicoes: [], diagnostico_formal: false, detalhes: '' },
  historico_familiar: { condicoes: [], detalhes: '' },
};

function paciente(extra: Linha = {}): Linha {
  return {
    id: 'pac-1', user_id: 'user-1', terapeuta_id: 'prof-1', historico_clinico: historicoDaCliente,
    condicoes_preexistentes: null, medicamentos_uso: null, alergias: null, ...extra,
  };
}

async function abrirEEsperarOSalvamento() {
  render(<HistoricoClinicoCard />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}

async function passarOTempoDoSalvamento() {
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
}

const gravacoesNoPaciente = () => h.falso.escritas().filter((o) => o.tabela === 'pacientes' && o.tipo === 'update');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Formulário do histórico clínico: o que ele escreve no cadastro', () => {
  it('cadastro vazio: recebe o resumo do formulário, como sempre', async () => {
    h.falso = criarBancoFalso({ pacientes: [paciente()] });
    await abrirEEsperarOSalvamento();
    await passarOTempoDoSalvamento();

    const [gravacao] = gravacoesNoPaciente();
    expect(gravacao.payload).toMatchObject({ condicoes_preexistentes: 'Diabetes tipo 2' });
    expect(h.falso.tabelas.pacientes[0].condicoes_preexistentes).toBe('Diabetes tipo 2');
  });

  it('o que a equipe digitou no cadastro não é trocado pelo resumo do cliente', async () => {
    h.falso = criarBancoFalso({ pacientes: [paciente({ condicoes_preexistentes: 'Hipertensão' })] });
    await abrirEEsperarOSalvamento();
    await passarOTempoDoSalvamento();

    const [gravacao] = gravacoesNoPaciente();
    expect(gravacao.payload).toHaveProperty('historico_clinico');
    expect(gravacao.payload).not.toHaveProperty('condicoes_preexistentes');
    expect(h.falso.tabelas.pacientes[0].condicoes_preexistentes).toBe('Hipertensão');
  });

  it('resumo que o próprio formulário escreveu antes é atualizado quando o cliente muda a resposta', async () => {
    h.falso = criarBancoFalso({
      pacientes: [paciente({
        historico_clinico: { ...historicoDaCliente, alergias: { medicamentos: 'dipirona', alimentos: '', outros: '' } },
        alergias: 'dipirona',
      })],
    });
    await abrirEEsperarOSalvamento();
    await passarOTempoDoSalvamento();
    expect(h.falso.tabelas.pacientes[0].alergias).toBe('dipirona');

    fireEvent.click(screen.getByRole('button', { name: /Alergias/ }));
    fireEvent.change(screen.getByPlaceholderText(/dipirona, penicilina/), { target: { value: 'dipirona, penicilina' } });
    await passarOTempoDoSalvamento();

    expect(h.falso.tabelas.pacientes[0].alergias).toBe('dipirona, penicilina');
  });

  it('cliente que apaga as alergias leva embora o resumo antigo dele, e não deixa o valor velho no cadastro', async () => {
    h.falso = criarBancoFalso({
      pacientes: [paciente({
        historico_clinico: { ...historicoDaCliente, alergias: { medicamentos: 'dipirona', alimentos: '', outros: '' } },
        alergias: 'dipirona',
      })],
    });
    await abrirEEsperarOSalvamento();
    await passarOTempoDoSalvamento();

    fireEvent.click(screen.getByRole('button', { name: /Alergias/ }));
    fireEvent.change(screen.getByPlaceholderText(/dipirona, penicilina/), { target: { value: '' } });
    await passarOTempoDoSalvamento();

    expect(h.falso.tabelas.pacientes[0].alergias).toBeNull();
  });

  it('apagar as alergias não mexe no texto de alergias que a equipe tinha digitado', async () => {
    h.falso = criarBancoFalso({
      pacientes: [paciente({
        historico_clinico: { ...historicoDaCliente, alergias: { medicamentos: 'dipirona', alimentos: '', outros: '' } },
        alergias: 'látex (anotado na consulta)',
      })],
    });
    await abrirEEsperarOSalvamento();
    await passarOTempoDoSalvamento();

    fireEvent.click(screen.getByRole('button', { name: /Alergias/ }));
    fireEvent.change(screen.getByPlaceholderText(/dipirona, penicilina/), { target: { value: '' } });
    await passarOTempoDoSalvamento();

    expect(h.falso.tabelas.pacientes[0].alergias).toBe('látex (anotado na consulta)');
  });

  it('se não conseguir ler o cadastro, guarda só o histórico e não escreve nas colunas do cadastro', async () => {
    h.falso = criarBancoFalso({ pacientes: [paciente({ condicoes_preexistentes: 'Hipertensão' })] });
    await abrirEEsperarOSalvamento();
    // A leitura do cadastro acontece dentro do salvamento: depois do carregamento inicial, ela passa a falhar.
    const original = h.falso.from;
    h.falso.from = (tabela: string) => {
      const consulta = original(tabela) as { select: (c: string) => unknown };
      const selecionar = consulta.select.bind(consulta);
      consulta.select = (colunas: string) => {
        if (colunas.includes('condicoes_preexistentes')) {
          return { eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: { message: 'sem rede' } }) }) };
        }
        return selecionar(colunas);
      };
      return consulta;
    };
    await passarOTempoDoSalvamento();

    const [gravacao] = gravacoesNoPaciente();
    expect(gravacao.payload).toHaveProperty('historico_clinico');
    expect(gravacao.payload).not.toHaveProperty('condicoes_preexistentes');
  });
});
