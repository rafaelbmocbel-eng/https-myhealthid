import { describe, expect, it } from 'vitest';
import {
  agruparPorDiaEProfissional, duracaoEmMinutos, erroDoPeriodo, periodoPadrao, type HorarioLivre,
} from '@/lib/clinica/horariosLivres';
import { erroDeHorarioOcupado, mensagemDeErro } from '@/lib/clinica/agendaClinica';

const em = (dia: number, h: number, m = 0) => new Date(2026, 11, dia, h, m).toISOString();
const livre = (prof: string, nome: string | null, ini: string, fim: string, extra: Partial<HorarioLivre> = {}): HorarioLivre => ({
  profissional_id: prof, profissional_nome: nome, inicio: ini, fim, vagas_restantes: 1, ...extra,
});

describe('período da busca de horários livres', () => {
  it('aceita um dia só e até 31 dias depois do inicial', () => {
    expect(erroDoPeriodo('2026-12-15', '2026-12-15')).toBeNull();
    expect(erroDoPeriodo('2026-12-15', '2027-01-15')).toBeNull();
  });

  it('recusa 32 dias, período invertido e data que não existe', () => {
    expect(erroDoPeriodo('2026-12-15', '2027-01-16')).toMatch(/até 31 dias/);
    expect(erroDoPeriodo('2026-12-15', '2026-12-14')).toMatch(/igual ou depois/);
    expect(erroDoPeriodo('2026-02-31', '2026-03-05')).toMatch(/Escolha o dia inicial e o final/);
    expect(erroDoPeriodo('', '2026-12-15')).toMatch(/Escolha o dia inicial e o final/);
    expect(erroDoPeriodo('2026-12-15', '15/12/2026')).toMatch(/Escolha o dia inicial e o final/);
  });

  it('o período padrão é hoje mais 6 dias', () => {
    expect(periodoPadrao(new Date(2026, 11, 15))).toEqual({ de: '2026-12-15', ate: '2026-12-21' });
    expect(periodoPadrao(new Date(2026, 11, 28))).toEqual({ de: '2026-12-28', ate: '2027-01-03' });
  });
});

describe('agrupar horários livres', () => {
  it('separa por dia e por profissional, na ordem do relógio e do alfabeto', () => {
    const grupos = agruparPorDiaEProfissional([
      livre('b', 'Bruno', em(16, 9), em(16, 10)),
      livre('a', 'Álvaro', em(15, 14), em(15, 15)),
      livre('b', 'Bruno', em(15, 8), em(15, 9)),
      livre('b', 'Bruno', em(15, 7), em(15, 8)),
      livre('c', 'Ana', em(15, 10), em(15, 11)),
    ]);
    expect(grupos.map((g) => g.dia)).toEqual(['2026-12-15', '2026-12-16']);
    expect(grupos[0].profissionais.map((p) => p.nome)).toEqual(['Álvaro', 'Ana', 'Bruno']);
    expect(grupos[0].profissionais[2].horarios.map((h) => h.inicio)).toEqual([em(15, 7), em(15, 8)]);
    expect(grupos[1].profissionais).toHaveLength(1);
  });

  it('sem horários, sem grupos; sem nome, chama de Profissional', () => {
    expect(agruparPorDiaEProfissional([])).toEqual([]);
    expect(agruparPorDiaEProfissional([livre('x', null, em(15, 8), em(15, 9))])[0].profissionais[0].nome).toBe('Profissional');
  });

  it('duração em minutos', () => {
    expect(duracaoEmMinutos({ inicio: em(15, 8), fim: em(15, 8, 50) })).toBe(50);
  });
});

describe('erros da marcação em português', () => {
  it('traduz os códigos que o servidor devolve', () => {
    expect(mensagemDeErro(new Error('horario_indisponivel'))).toBe('Esse horário não está mais livre. Escolha outro.');
    expect(mensagemDeErro({ message: 'cliente_ocupado' })).toBe('Esse cliente já tem outra consulta nesse horário.');
    expect(mensagemDeErro(new Error('local_obrigatorio'))).toBe('Esse profissional atende em mais de um setor: escolha o setor do atendimento.');
    expect(mensagemDeErro(new Error('profissional_fora_do_local'))).toBe('Esse profissional não atende nesse setor.');
    expect(mensagemDeErro(new Error('local_inativo'))).toBe('O setor escolhido não vale para esse profissional.');
    expect(mensagemDeErro(new Error('cliente_invalido'))).toBe('Esse cliente não é da clínica.');
    expect(mensagemDeErro(new Error('profissional_invalido'))).toBe('Esse profissional não atende na clínica.');
    expect(mensagemDeErro(new Error('periodo_invalido'))).toMatch(/31 dias/);
  });

  it('quem não é administrador nem recepção recebe um aviso claro, não o texto de permissão genérico', () => {
    expect(mensagemDeErro(new Error('so_administrador_ou_recepcao'))).toBe('Só o administrador e a recepção usam a agenda da clínica.');
    expect(mensagemDeErro(new Error('so_o_administrador'))).toBe('Só o administrador pode fazer isso.');
  });

  it('reconhece só o erro de horário ocupado', () => {
    expect(erroDeHorarioOcupado(new Error('horario_indisponivel'))).toBe(true);
    expect(erroDeHorarioOcupado({ message: 'ERROR: horario_indisponivel' })).toBe(true);
    expect(erroDeHorarioOcupado(new Error('cliente_ocupado'))).toBe(false);
    expect(erroDeHorarioOcupado('outra coisa')).toBe(false);
  });
});
