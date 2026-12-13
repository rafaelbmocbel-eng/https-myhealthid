import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { linkPedirVagas, mensagemErroClinica, mensagemErroVagas, resumoDeVagas, respostaFaqPlanoClinica, textoDeVagas } from '@/lib/clinica/vagas';

describe('resumoDeVagas', () => {
  it('usa a contagem do servidor', () => {
    const r = resumoDeVagas({ limite: 4, vagas_em_uso: 2, vagas_reservadas: 1 }, []);
    expect(r).toEqual({ contratadas: 4, emUso: 2, reservadas: 1, livres: 1, cheias: false });
  });

  it('sem a contagem do servidor, conta administrador e profissionais — a recepção não ocupa vaga', () => {
    const membros = [{ papel: 'dono' }, { papel: 'profissional' }, { papel: 'recepcao' }, { papel: 'recepcao' }];
    const r = resumoDeVagas({ limite: 2 }, membros);
    expect(r.emUso).toBe(2);
    expect(r.cheias).toBe(true);
  });

  it('convite pendente de profissional também segura a vaga', () => {
    const r = resumoDeVagas({ limite: 2, vagas_em_uso: 1, vagas_reservadas: 1 }, []);
    expect(r.livres).toBe(0);
    expect(r.cheias).toBe(true);
  });

  it('nunca fica com vagas livres negativas', () => {
    const r = resumoDeVagas({ limite: 2, vagas_em_uso: 3, vagas_reservadas: 1 }, []);
    expect(r.livres).toBe(0);
  });
});

describe('textoDeVagas', () => {
  it('mostra em uso de contratadas, no plural e no singular', () => {
    expect(textoDeVagas({ contratadas: 3, emUso: 2, reservadas: 0, livres: 1, cheias: false })).toBe('2 de 3 vagas de profissional em uso');
    expect(textoDeVagas({ contratadas: 1, emUso: 1, reservadas: 0, livres: 0, cheias: true })).toBe('1 de 1 vaga de profissional em uso');
  });

  it('acrescenta as reservadas por convite', () => {
    expect(textoDeVagas({ contratadas: 3, emUso: 1, reservadas: 1, livres: 1, cheias: false })).toBe('1 de 3 vagas de profissional em uso · 1 reservada por convite');
    expect(textoDeVagas({ contratadas: 5, emUso: 1, reservadas: 2, livres: 2, cheias: false })).toBe('1 de 5 vagas de profissional em uso · 2 reservadas por convite');
  });
});

describe('mensagemErroClinica', () => {
  it.each([
    ['ja_em_outra_clinica', 'administrador', 'Você já faz parte de outra clínica. Cada profissional atende em uma clínica só.'],
    ['ja_em_outra_clinica', 'convidado', 'Você já faz parte de outra clínica. Cada profissional atende em uma clínica só.'],
    ['plano_sem_clinica', 'administrador', 'Seu plano não inclui clínica com vários profissionais. Contrate o plano Clínica para criar a sua.'],
    ['plano_clinica_inativo', 'administrador', 'O plano Clínica não está em dia. Renove o plano para convidar novos profissionais.'],
    ['plano_clinica_inativo', 'convidado', 'O plano desta clínica não está em dia no momento. Fale com o administrador da clínica.'],
    ['limite_atingido: a clínica contratou 2 vaga(s) de profissional e todas estão em uso', 'administrador', 'Todas as vagas de profissional contratadas já estão em uso. Para adicionar mais profissionais, contrate vagas adicionais.'],
    ['limite_atingido', 'convidado', 'A clínica atingiu o limite de profissionais.'],
    ['vagas_so_pelo_administrador_do_sistema', 'administrador', 'As vagas da clínica são liberadas pelo suporte depois da contratação. Fale com o suporte para ampliar.'],
    ['clinica_so_pela_funcao', 'administrador', 'As vagas da clínica são liberadas pelo suporte depois da contratação. Fale com o suporte para ampliar.'],
    ['convite_expirado', 'convidado', 'Este convite expirou ou já foi usado.'],
    ['convite_invalido', 'convidado', 'Convite inválido.'],
    ['clinica_indisponivel', 'convidado', 'Esta clínica não está disponível.'],
  ] as const)('%s para %s', (codigo, para, texto) => {
    expect(mensagemErroClinica(codigo, para)).toBe(texto);
  });

  it('erro desconhecido: o administrador vê a mensagem, o convidado vê um texto geral', () => {
    expect(mensagemErroClinica('sem_clinica: crie a clínica antes de convidar', 'administrador')).toBe('sem_clinica: crie a clínica antes de convidar');
    expect(mensagemErroClinica('qualquer coisa', 'convidado')).toBe('Não foi possível aceitar o convite.');
  });

  it('mensagem vazia não quebra', () => {
    expect(mensagemErroClinica('', 'convidado')).toBe('Não foi possível aceitar o convite.');
    expect(mensagemErroClinica('', 'administrador')).toBe('');
  });
});

describe('mensagemErroVagas', () => {
  it.each([
    ['vagas_menor_que_em_uso', 'Há mais profissionais na clínica do que essa quantidade de vagas. Remova profissionais antes de reduzir.'],
    ['vagas_invalidas', 'Informe uma quantidade de 1 a 500 vagas.'],
    ['clinica_invalida', 'Clínica não encontrada.'],
    ['so_o_administrador_do_sistema', 'Só o administrador do sistema define as vagas.'],
    ['', 'Não foi possível salvar.'],
  ])('%s', (codigo, texto) => {
    expect(mensagemErroVagas(codigo)).toBe(texto);
  });
});

describe('linkPedirVagas', () => {
  it('abre um e-mail para o suporte com a clínica e as vagas atuais', () => {
    const link = linkPedirVagas('Clínica Sol & Mar', 2);
    expect(link.startsWith('mailto:contato@myhealthid.com.br?')).toBe(true);
    const params = new URLSearchParams(link.split('?')[1]);
    expect(params.get('subject')).toBe('Mais vagas de profissional — Clínica Sol & Mar');
    expect(params.get('body')).toContain('"Clínica Sol & Mar" tem 2 vagas de profissional');
  });
});

describe('respostaFaqPlanoClinica', () => {
  it('usa o valor do plano quando ele existe', () => {
    const r = respostaFaqPlanoClinica('R$ 450');
    expect(r).toContain('R$ 450 por profissional ativo, com mínimo de 2');
    expect(r).toContain('vagas adicionais');
  });

  it('sem o plano carregado, não inventa valor', () => {
    const r = respostaFaqPlanoClinica(null);
    expect(r).toContain('O valor é por profissional ativo, com mínimo de 2');
    expect(r).not.toMatch(/R\$/);
  });
});
