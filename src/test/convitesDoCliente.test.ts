import { describe, expect, it } from 'vitest';
import {
  AVISO_DO_LIMITE, chegouAoLimite, enderecoDoWhatsapp, linhaDoConvidado, linkDeExibicao, linkDoConvite, mensagemDoConvite,
  porcentagemDoMes, somaDosConvitesGanhos, textoDoConvidar, textoDoMotivo, textoDoQuando, textoDoUsoDoMes,
  type ConvidadoDaLista,
} from '@/lib/convitesDoCliente';
import { formasDeGanharBonus, linhaDoExtrato, type BonusDoCliente } from '@/lib/bonusDoCliente';

function convidado(extra: Partial<ConvidadoDaLista> = {}): ConvidadoDaLista {
  return {
    id: 'c1', nome: 'Paula', tipo: 'amigo', situacao: 'aguardando', entrou_em: '2027-01-10', valido_ate: '2027-03-11',
    concluido_em: null, valor: null, mes_previsto: null, ...extra,
  };
}

describe('link e mensagem do convite', () => {
  it('o link leva o código; só o familiar leva o tipo', () => {
    expect(linkDoConvite('https://www.myhealthid.com.br', 'K7P2M9', 'amigo')).toBe('https://www.myhealthid.com.br/convite/K7P2M9');
    expect(linkDoConvite('https://www.myhealthid.com.br/', 'K7P2M9', 'familiar')).toBe('https://www.myhealthid.com.br/convite/K7P2M9?t=familiar');
  });

  it('o link mostrado na tela não leva o https', () => {
    expect(linkDeExibicao('https://www.myhealthid.com.br', 'K7P2M9')).toBe('www.myhealthid.com.br/convite/K7P2M9');
  });

  it('a mensagem diz quanto a pessoa ganha e muda para familiar', () => {
    const amigo = mensagemDoConvite('amigo', 50, 'https://x/convite/AAAAAA');
    expect(amigo).toContain('queria te convidar');
    expect(amigo).toContain('ganha 50 bônus na sua primeira sessão');
    expect(amigo.endsWith('https://x/convite/AAAAAA')).toBe(true);
    expect(mensagemDoConvite('familiar', 50, 'https://x/convite/AAAAAA')).toContain('que é da família');
  });

  it('sem bônus para a pessoa convidada, a mensagem não promete nada', () => {
    const m = mensagemDoConvite('amigo', 0, 'https://x/convite/AAAAAA');
    expect(m).not.toMatch(/bônus/);
    expect(m).toContain('faz o seu cadastro');
  });

  it('o endereço do WhatsApp leva a mensagem codificada', () => {
    expect(enderecoDoWhatsapp('Oi! Veja: https://x/c?t=familiar')).toBe('https://wa.me/?text=Oi!%20Veja%3A%20https%3A%2F%2Fx%2Fc%3Ft%3Dfamiliar');
  });
});

describe('limite do mês e textos', () => {
  it('conta os convites premiados e a barra nunca passa de 100%', () => {
    expect(textoDoUsoDoMes(2, 5)).toBe('2 de 5 convites premiados');
    expect(textoDoUsoDoMes(0, 1)).toBe('0 de 1 convite premiado');
    expect(porcentagemDoMes(2, 5)).toBe(40);
    expect(porcentagemDoMes(7, 5)).toBe(100);
    expect(porcentagemDoMes(0, 0)).toBe(100);
  });

  it('avisa do limite só quando o mês estourou', () => {
    expect(chegouAoLimite({ usados_no_mes: 4, por_mes: 5 })).toBe(false);
    expect(chegouAoLimite({ usados_no_mes: 5, por_mes: 5 })).toBe(true);
    expect(chegouAoLimite({ usados_no_mes: 0, por_mes: 0 })).toBe(false);
    expect(AVISO_DO_LIMITE).toMatch(/mês seguinte/);
  });

  it('o texto do "quando" depende da regra do administrador', () => {
    expect(textoDoQuando('atendida')).toBe('Quando a pessoa fizer a primeira sessão, vocês dois ganham bônus.');
    expect(textoDoQuando('atendida_paga')).toContain('fizer e pagar');
  });

  it('cada motivo de convite indisponível tem uma frase', () => {
    expect(textoDoMotivo('sem_sessao')).toMatch(/depois da sua primeira sessão/);
    expect(textoDoMotivo('vinculo_encerrado')).toMatch(/acompanhamento/);
    expect(textoDoMotivo('programa_desligado')).toMatch(/desligados/);
    expect(textoDoMotivo('convites_desligados')).toMatch(/desligados/);
    expect(textoDoMotivo(undefined)).toMatch(/não estão disponíveis/);
  });

  it('o atalho do bônus usa o maior valor e some quando os convites estão desligados', () => {
    expect(textoDoConvidar(undefined)).toBeNull();
    expect(textoDoConvidar({ ativo: false, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 })).toBeNull();
    expect(textoDoConvidar({ ativo: true, amigo: 100, familiar: 120, convidado: 50, por_mes: 5 })).toBe('Convide alguém e ganhe +120 também.');
    expect(textoDoConvidar({ ativo: true, amigo: 0, familiar: 0, convidado: 50, por_mes: 5 })).toBe('Convide quem você gosta.');
  });
});

describe('lista de convidados', () => {
  it('quem deixou o nome aparece pelo primeiro nome; quem não deixou é "Convidado"', () => {
    expect(linhaDoConvidado(convidado()).titulo).toBe('Paula');
    const anonimo = linhaDoConvidado(convidado({ nome: null }));
    expect(anonimo.titulo).toBe('Convidado');
    expect(anonimo.inicial).toBe('?');
  });

  it('aguardando: diz que falta a primeira sessão e até quando vale', () => {
    const l = linhaDoConvidado(convidado());
    expect(l.detalhe).toBe('entrou · falta a 1ª sessão · vale até 11/03');
    expect(l.selo).toEqual({ texto: 'aguardando', tom: 'espera' });
  });

  it('concluído: mostra o que a pessoa ganhou', () => {
    const l = linhaDoConvidado(convidado({ situacao: 'concluido', valor: 100 }));
    expect(l.detalhe).toBe('fez a 1ª sessão');
    expect(l.selo).toEqual({ texto: '+100', tom: 'ganho' });
  });

  it('em fila: diz em que mês o bônus entra', () => {
    const l = linhaDoConvidado(convidado({ situacao: 'em_fila', mes_previsto: 'fevereiro' }));
    expect(l.detalhe).toBe('fez a 1ª sessão · conta em fevereiro');
    expect(l.selo).toEqual({ texto: 'em fevereiro', tom: 'fila' });
  });

  it('vencido: não promete mais nada', () => {
    const l = linhaDoConvidado(convidado({ situacao: 'vencido' }));
    expect(l.selo.texto).toBe('venceu');
    expect(l.detalhe).toBe('não fez a 1ª sessão até 11/03');
  });

  it('soma só o que já foi pago', () => {
    expect(somaDosConvitesGanhos([
      convidado({ situacao: 'concluido', valor: 100 }),
      convidado({ id: 'c2', situacao: 'concluido', valor: 120 }),
      convidado({ id: 'c3', situacao: 'em_fila' }),
      convidado({ id: 'c4' }),
    ])).toBe(220);
  });
});

describe('integração com o bônus', () => {
  const base: BonusDoCliente = {
    ativo: true, saldo: 10, meta: 6,
    regras: { carimbo: 5, mes_completo: 0, mes_sem_faltar: 0, pagamento: 0, max_pagamentos_mes: 8, niveis: { bronze: 0, prata: 0, ouro: 0, platina: 0, diamante: 0 } },
  };

  it('"Como ganhar" ganha a linha do convite só com os convites ligados', () => {
    expect(formasDeGanharBonus(base).map(f => f.chave)).toEqual(['carimbo']);
    const ligado = formasDeGanharBonus({ ...base, convites: { ativo: true, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 } });
    expect(ligado.map(f => f.chave)).toEqual(['carimbo', 'convite']);
    expect(ligado[1]).toMatchObject({ titulo: 'Convidar um amigo ou familiar', valor: '+100', detalhe: 'quando a pessoa fizer a 1ª sessão · até 5 por mês' });
    const desligado = formasDeGanharBonus({ ...base, convites: { ativo: false, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 } });
    expect(desligado.map(f => f.chave)).toEqual(['carimbo']);
  });

  it('valores diferentes para amigo e familiar viram uma faixa; zero nos dois some a linha', () => {
    const faixa = formasDeGanharBonus({ ...base, convites: { ativo: true, amigo: 100, familiar: 120, convidado: 50, por_mes: 3 } });
    expect(faixa[1].valor).toBe('+100 a +120');
    const nada = formasDeGanharBonus({ ...base, convites: { ativo: true, amigo: 0, familiar: 0, convidado: 50, por_mes: 3 } });
    expect(nada.map(f => f.chave)).toEqual(['carimbo']);
  });

  it('as linhas novas do extrato entram como ganho', () => {
    const l = linhaDoExtrato({ tipo: 'ganho', regra: 'boas_vindas', valor: 50, descricao: 'Boas-vindas: sua primeira sessão', data: '2027-01-12', anulado: false, situacao: null, motivo: null, feito_por: null });
    expect(l).toMatchObject({ valor: '+50', tom: 'ganho', regra: 'boas_vindas' });
  });
});
