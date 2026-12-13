import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import {
  avisoSemVagas, cobrancaMensal, formatarReais, linkPedirVagas, mensagemErroClinica, mensagemErroRegra, mensagemErroVagas,
  mensagemErroAtende, respostaFaqPlanoClinica, resumoDeVagas, textoDeComposicao, textoDeVagas, textoDoAtendimentoDoAdministrador, type ResumoDeVagas,
} from '@/lib/clinica/vagas';

describe('resumoDeVagas', () => {
  it('usa a contagem do servidor', () => {
    const r = resumoDeVagas({ limite: 4, vagas_em_uso: 2, vagas_reservadas: 1 }, []);
    expect(r).toEqual({ contratadas: 4, emUso: 2, reservadas: 1, livres: 1, cheias: false, incluidas: null, extras: null, precoExtra: null });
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

  it('com o que o plano inclui, separa as vagas extras', () => {
    const r = resumoDeVagas({ limite: 18, vagas_em_uso: 10, vagas_incluidas: 15, preco_vaga_extra: 40 }, []);
    expect(r).toMatchObject({ incluidas: 15, extras: 3, precoExtra: 40 });
  });

  it('contratado abaixo do incluído não gera extra negativo', () => {
    expect(resumoDeVagas({ limite: 10, vagas_incluidas: 15 }, []).extras).toBe(0);
  });

  it('nunca fica com vagas livres negativas', () => {
    const r = resumoDeVagas({ limite: 2, vagas_em_uso: 3, vagas_reservadas: 1 }, []);
    expect(r.livres).toBe(0);
  });
});

describe('textoDeVagas', () => {
  const resumo = (p: Omit<ResumoDeVagas, 'incluidas' | 'extras' | 'precoExtra'>): ResumoDeVagas => ({ ...p, incluidas: null, extras: null, precoExtra: null });

  it('mostra em uso de contratadas, no plural e no singular', () => {
    expect(textoDeVagas(resumo({ contratadas: 3, emUso: 2, reservadas: 0, livres: 1, cheias: false }))).toBe('2 de 3 vagas de profissional em uso');
    expect(textoDeVagas(resumo({ contratadas: 1, emUso: 1, reservadas: 0, livres: 0, cheias: true }))).toBe('1 de 1 vaga de profissional em uso');
  });

  it('acrescenta as reservadas por convite', () => {
    expect(textoDeVagas(resumo({ contratadas: 3, emUso: 1, reservadas: 1, livres: 1, cheias: false }))).toBe('1 de 3 vagas de profissional em uso · 1 reservada por convite');
    expect(textoDeVagas(resumo({ contratadas: 5, emUso: 1, reservadas: 2, livres: 2, cheias: false }))).toBe('1 de 5 vagas de profissional em uso · 2 reservadas por convite');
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

describe('formatarReais', () => {
  it('sem centavos quando o valor é inteiro, com centavos quando existem', () => {
    expect(formatarReais(450).replace(/\s/g, ' ')).toBe('R$ 450');
    expect(formatarReais(99.5).replace(/\s/g, ' ')).toBe('R$ 99,50');
    expect(formatarReais(1020).replace(/\s/g, ' ')).toBe('R$ 1.020');
  });
});

describe('textoDeComposicao', () => {
  const base = { contratadas: 15, emUso: 3, reservadas: 0, livres: 12, cheias: false, precoExtra: null };
  it('diz quantos o plano inclui e quantas são extras', () => {
    expect(textoDeComposicao({ ...base, incluidas: 15, extras: 0 })).toBe('O plano inclui 15 profissionais');
    expect(textoDeComposicao({ ...base, incluidas: 15, extras: 1 })).toBe('O plano inclui 15 profissionais + 1 vaga extra');
    expect(textoDeComposicao({ ...base, incluidas: 15, extras: 3 })).toBe('O plano inclui 15 profissionais + 3 vagas extras');
    expect(textoDeComposicao({ ...base, incluidas: 1, extras: 0 })).toBe('O plano inclui 1 profissional');
  });
  it('sem a informação do servidor, não mostra nada', () => {
    expect(textoDeComposicao({ ...base, incluidas: null, extras: null })).toBe('');
  });
});

describe('avisoSemVagas', () => {
  const r = { contratadas: 15, emUso: 15, reservadas: 0, livres: 0, cheias: true, incluidas: 15, extras: 0 };
  it('cita o valor do profissional extra quando o plano define', () => {
    expect(avisoSemVagas({ ...r, precoExtra: 40 }).replace(/\s/g, ' ')).toBe('Todas as 15 vagas de profissional contratadas estão em uso. Cada profissional a mais custa R$ 40 por mês.');
    expect(avisoSemVagas({ ...r, precoExtra: 99.5 }).replace(/\s/g, ' ')).toContain('R$ 99,50 por mês');
    expect(avisoSemVagas({ ...r, precoExtra: 0 }).replace(/\s/g, ' ')).toContain('Cada profissional a mais custa R$ 0 por mês.');
  });
  it('sem valor definido, manda contratar vagas adicionais', () => {
    expect(avisoSemVagas({ ...r, precoExtra: null })).toBe('Todas as 15 vagas de profissional contratadas estão em uso. Para adicionar mais profissionais, contrate vagas adicionais.');
  });
  it('singular', () => {
    expect(avisoSemVagas({ ...r, contratadas: 1, precoExtra: null })).toContain('Todas as 1 vaga de profissional');
  });
});

describe('cobrancaMensal', () => {
  const norm = (t: string | null) => (t ?? '').replace(/\s/g, ' ');
  it('só o valor fixo quando não há extras', () => {
    expect(norm(cobrancaMensal({ plano_preco: 900, extras: 0, preco_extra: 40 }))).toBe('Cobrança mensal: R$ 900');
  });
  it('valor fixo mais extras vezes o valor do extra', () => {
    expect(norm(cobrancaMensal({ plano_preco: 900, extras: 3, preco_extra: 40 }))).toBe('Cobrança mensal: R$ 900 + 3 × R$ 40 = R$ 1.020');
    expect(norm(cobrancaMensal({ plano_preco: 900, extras: 1, preco_extra: 99.5 }))).toBe('Cobrança mensal: R$ 900 + 1 × R$ 99,50 = R$ 999,50');
  });
  it('sem arredondar errado com centavos', () => {
    expect(norm(cobrancaMensal({ plano_preco: 100.1, extras: 3, preco_extra: 0.1 }))).toBe('Cobrança mensal: R$ 100,10 + 3 × R$ 0,10 = R$ 100,40');
    expect(norm(cobrancaMensal({ plano_preco: 100.1, extras: 3, preco_extra: 43.3 }))).toBe('Cobrança mensal: R$ 100,10 + 3 × R$ 43,30 = R$ 230');
  });
  it('extras sem valor definido pedem para definir o valor', () => {
    expect(norm(cobrancaMensal({ plano_preco: 900, extras: 2, preco_extra: null }))).toBe('Cobrança mensal: R$ 900 + 2 vagas extras (defina o valor do extra no plano)');
    expect(norm(cobrancaMensal({ plano_preco: 900, extras: 1, preco_extra: null }))).toBe('Cobrança mensal: R$ 900 + 1 vaga extra (defina o valor do extra no plano)');
  });
  it('sem plano conhecido, não calcula', () => {
    expect(cobrancaMensal({ plano_preco: null, extras: 2, preco_extra: 40 })).toBeNull();
  });
});

describe('mensagemErroRegra', () => {
  it.each([
    ['inclusos_invalidos', 'Informe de 1 a 500 profissionais incluídos.'],
    ['valor_invalido', 'Informe o valor do profissional extra, de R$ 0 a R$ 100.000.'],
    ['plano_invalido', 'Esse plano não inclui clínica.'],
    ['so_o_administrador_do_sistema', 'Só o administrador do sistema define a regra do plano.'],
    ['', 'Não foi possível salvar.'],
  ])('%s', (codigo, texto) => {
    expect(mensagemErroRegra(codigo)).toBe(texto);
  });
});

describe('respostaFaqPlanoClinica', () => {
  it('usa os valores do plano', () => {
    const r = respostaFaqPlanoClinica({ preco: 900, inclusos: 15, extra: 40 }).replace(/\s/g, ' ');
    expect(r).toContain('um valor fixo de R$ 900 por mês, que inclui até 15 profissionais');
    expect(r).toContain('Cada profissional a mais custa R$ 40 por mês.');
    expect(r).toContain('O administrador só conta como um profissional quando também atende; a conta apenas administrativa não ocupa vaga.');
  });

  it('sem os valores, não inventa nenhum', () => {
    const r = respostaFaqPlanoClinica({ preco: null, inclusos: null, extra: null });
    expect(r).toContain('um valor fixo por mês, que inclui um número de profissionais');
    expect(r).toContain('Cada profissional a mais é cobrado à parte.');
    expect(r).not.toMatch(/R\$/);
  });
});

describe('administrador que não atende', () => {
  const membros = [{ papel: 'dono' }, { papel: 'profissional' }, { papel: 'recepcao' }];

  it('sem a contagem do servidor, o administrador só conta como vaga quando atende', () => {
    expect(resumoDeVagas({ limite: 20, dono_atende: true }, membros).emUso).toBe(2);
    expect(resumoDeVagas({ limite: 20, dono_atende: false }, membros).emUso).toBe(1);
  });

  it('servidor antigo, que não manda o marcador, vale como atende', () => {
    expect(resumoDeVagas({ limite: 20 }, membros).emUso).toBe(2);
  });

  it('a contagem do servidor tem prioridade sobre o marcador', () => {
    expect(resumoDeVagas({ limite: 20, vagas_em_uso: 7, dono_atende: false }, membros).emUso).toBe(7);
  });

  it('textoDoAtendimentoDoAdministrador explica cada caso', () => {
    expect(textoDoAtendimentoDoAdministrador(true)).toBe('Você também atende como profissional: ocupa uma vaga e vê o histórico clínico dos clientes da clínica.');
    expect(textoDoAtendimentoDoAdministrador(false)).toBe('Conta administrativa: você cuida do financeiro, da agenda e da equipe, mas não vê o histórico clínico dos clientes e não ocupa vaga.');
  });

  it('mensagemErroAtende traduz os erros do banco', () => {
    expect(mensagemErroAtende('administrador_tem_clientes')).toBe('Você ainda é responsável por clientes. Passe os clientes a outro profissional (em "Passar clientes", nesta tela) antes de deixar de atender.');
    expect(mensagemErroAtende('administrador_tem_agenda')).toBe('Você tem consultas futuras com clientes. Passe os clientes a outro profissional (as consultas vão junto) ou cancele as consultas antes de deixar de atender.');
    expect(mensagemErroAtende('limite_atingido')).toBe('Todas as vagas de profissional estão em uso. Libere uma vaga ou contrate vagas adicionais para voltar a atender.');
    expect(mensagemErroAtende('sem_clinica')).toBe('Só o administrador da clínica muda isso.');
    expect(mensagemErroAtende('algo novo')).toBe('algo novo');
    expect(mensagemErroAtende('')).toBe('Não foi possível salvar.');
  });
});
