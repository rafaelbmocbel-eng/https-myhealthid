import { describe, it, expect, vi } from 'vitest';

// O link de contato lê o e-mail de suporte de um arquivo que importa o cliente do Supabase.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { MODULOS_FREE } from '@/lib/modulosPlano';
import {
  assinaturaVigente,
  dataCurta,
  descreverModulos,
  diasAte,
  ehPlanoDeClinica,
  extensaoDoComprovante,
  FECHADO_NA_BASE_GRATIS,
  LIBERADO_NA_BASE_GRATIS,
  mensagemErroAssinatura,
  PLANO_DESCONHECIDO,
  problemaDoComprovante,
  quandoAvisou,
  reaisCompleto,
  resolverSituacao,
  valorDoPeriodo,
  type AssinaturaDoUsuario,
  type PlanoDaAssinatura,
} from '@/lib/assinatura/planoProfissional';
import { linkFalarSobrePlanoClinica } from '@/lib/assinatura/contato';
import { codigoPixDoPlano, parametrosDoPix, semAcento } from '@/lib/assinatura/pix';

const DIA = 86_400_000;
const AGORA = new Date('2026-12-23T15:00:00Z');
const emDias = (n: number) => new Date(AGORA.getTime() + n * DIA).toISOString();

const ESSENCIAL: PlanoDaAssinatura = {
  id: 'p-ess', nome: 'Essencial', preco_mensal: 197, limite_ia_mensal: 60, profissionais_inclusos: null,
  modulos: ['agenda', 'pacientes', 'myid', 'portal_paciente', 'prontuario', 'eventos', 'aplicacoes'],
};
const PROFISSIONAL: PlanoDaAssinatura = {
  id: 'p-pro', nome: 'Profissional', preco_mensal: 347, limite_ia_mensal: 200, profissionais_inclusos: null,
  modulos: ['agenda', 'pacientes', 'myid', 'portal_paciente', 'prontuario', 'eventos', 'crm', 'funil_vendas', 'pacotes_sessoes', 'financeiro_avancado', 'relatorios', 'aplicacoes'],
};
const CLINICA: PlanoDaAssinatura = {
  id: 'p-cli', nome: 'Clínica', preco_mensal: 397, limite_ia_mensal: 200, profissionais_inclusos: 20, preco_profissional_extra: 197,
  modulos: [...PROFISSIONAL.modulos, 'multi_profissional', 'painel_dono', 'comissoes'],
};

const assinatura = (parcial: Partial<AssinaturaDoUsuario>): AssinaturaDoUsuario => ({
  id: 'a1', plano_id: PROFISSIONAL.id, status: 'ativa', origem: 'pix_manual', data_inicio: null, data_fim: emDias(20), plano: PROFISSIONAL, ...parcial,
});

describe('assinaturaVigente: a mesma regra da função do banco', () => {
  it('plano pago por Pix ganha 3 dias de carência depois de vencer', () => {
    expect(assinaturaVigente({ status: 'ativa', origem: 'pix_manual', data_fim: emDias(-2) }, AGORA)).toBe(true);
    expect(assinaturaVigente({ status: 'ativa', origem: 'pix_manual', data_fim: emDias(-4) }, AGORA)).toBe(false);
  });

  it('cortesia, fundador e teste vencidos não ganham carência', () => {
    expect(assinaturaVigente({ status: 'ativa', origem: 'cortesia', data_fim: emDias(-1) }, AGORA)).toBe(false);
    expect(assinaturaVigente({ status: 'ativa', origem: null, data_fim: emDias(-1) }, AGORA)).toBe(false);
    expect(assinaturaVigente({ status: 'trial', origem: 'trial_signup', data_fim: emDias(-1) }, AGORA)).toBe(false);
  });

  it('sem data de fim vale para sempre; cancelada nunca vale', () => {
    expect(assinaturaVigente({ status: 'ativa', origem: 'fundador', data_fim: null }, AGORA)).toBe(true);
    expect(assinaturaVigente({ status: 'cancelada', origem: 'pix_manual', data_fim: emDias(30) }, AGORA)).toBe(false);
  });
});

describe('resolverSituacao', () => {
  it('durante o teste: diz quantos dias faltam', () => {
    const s = resolverSituacao([assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(3) })], AGORA);
    expect(s.tipo).toBe('teste');
    if (s.tipo === 'teste') expect(s.diasRestantes).toBe(3);
  });

  it('teste vencido sem plano pago: base grátis, lembrando que foi o teste que acabou', () => {
    const s = resolverSituacao([assinatura({ status: 'trial', origem: 'trial_signup', data_fim: emDias(-13) })], AGORA);
    expect(s).toMatchObject({ tipo: 'base_gratis', eraTeste: true });
    if (s.tipo === 'base_gratis') expect(s.acabouEm?.toISOString()).toBe(emDias(-13));
  });

  it('plano pago vencido há mais da carência: base grátis, dizendo que foi o plano', () => {
    const s = resolverSituacao([assinatura({ data_fim: emDias(-5) })], AGORA);
    expect(s).toMatchObject({ tipo: 'base_gratis', eraTeste: false });
  });

  it('sem nenhuma assinatura: base grátis sem data', () => {
    expect(resolverSituacao([], AGORA)).toEqual({ tipo: 'base_gratis', acabouEm: null, eraTeste: false });
  });

  it('plano ativo longe do fim: renovar ainda não libera', () => {
    const s = resolverSituacao([assinatura({ data_fim: emDias(20) })], AGORA);
    expect(s).toMatchObject({ tipo: 'ativo', vencendo: false, renovacaoLiberada: false, comCarencia: true });
  });

  it('a 5 dias do fim: avisa e libera a renovação', () => {
    expect(resolverSituacao([assinatura({ data_fim: emDias(5) })], AGORA)).toMatchObject({ tipo: 'ativo', vencendo: true, renovacaoLiberada: true, diasRestantes: 5 });
    expect(resolverSituacao([assinatura({ data_fim: emDias(6) })], AGORA)).toMatchObject({ tipo: 'ativo', vencendo: false, renovacaoLiberada: false });
  });

  it('a carência termina 3 dias depois do vencimento', () => {
    const fim = emDias(3);
    const s = resolverSituacao([assinatura({ data_fim: fim })], AGORA);
    if (s.tipo !== 'ativo') throw new Error('esperava ativo');
    expect(s.carenciaAte.getTime()).toBe(new Date(fim).getTime() + 3 * DIA);
  });

  it('vencido dentro da carência: situação própria, com a data limite', () => {
    const s = resolverSituacao([assinatura({ data_fim: emDias(-1) })], AGORA);
    expect(s.tipo).toBe('carencia');
    if (s.tipo === 'carencia') expect(s.carenciaAte.getTime()).toBe(new Date(emDias(-1)).getTime() + 3 * DIA);
  });

  it('cortesia com data de fim: ativa, sem carência', () => {
    const s = resolverSituacao([assinatura({ origem: 'cortesia', data_fim: emDias(2) })], AGORA);
    expect(s).toMatchObject({ tipo: 'ativo', comCarencia: false });
    expect(resolverSituacao([assinatura({ origem: 'cortesia', data_fim: emDias(-1) })], AGORA).tipo).toBe('base_gratis');
  });

  it('plano sem data de fim (fundador): sem renovação', () => {
    expect(resolverSituacao([assinatura({ origem: 'fundador', data_fim: null })], AGORA).tipo).toBe('sem_fim');
  });

  it('plano antigo que o banco não deixa ler continua valendo, com nome genérico', () => {
    const s = resolverSituacao([assinatura({ origem: 'fundador', data_fim: null, plano: null })], AGORA);
    expect(s).toMatchObject({ tipo: 'sem_fim', plano: PLANO_DESCONHECIDO });
  });

  it('paga vale mais que teste; entre duas pagas, a mais cara', () => {
    const teste = assinatura({ id: 't', status: 'trial', origem: 'trial_signup', data_fim: emDias(5), plano: PROFISSIONAL });
    const paga = assinatura({ id: 'p', plano_id: ESSENCIAL.id, plano: ESSENCIAL, data_fim: emDias(30) });
    const s1 = resolverSituacao([teste, paga], AGORA);
    expect(s1.tipo === 'ativo' && s1.plano.nome).toBe('Essencial');
    const maisCara = assinatura({ id: 'c', plano_id: PROFISSIONAL.id, plano: PROFISSIONAL, data_fim: emDias(30) });
    const s2 = resolverSituacao([paga, maisCara], AGORA);
    expect(s2.tipo === 'ativo' && s2.plano.nome).toBe('Profissional');
  });
});

describe('valores e textos', () => {
  it('anual cobra 10 meses', () => {
    expect(valorDoPeriodo(197, 'mensal')).toBe(197);
    expect(valorDoPeriodo(197, 'anual')).toBe(1970);
    expect(valorDoPeriodo(347, 'anual')).toBe(3470);
    expect(valorDoPeriodo(99.9, 'anual')).toBe(999);
  });

  it('o valor do pagamento sempre aparece com centavos', () => {
    expect(reaisCompleto(347)).toMatch(/^R\$\s347,00$/);
    expect(reaisCompleto(1970)).toMatch(/^R\$\s1\.970,00$/);
  });

  it('plano de clínica é o que tem vagas ou o módulo multi-profissional', () => {
    expect(ehPlanoDeClinica(CLINICA)).toBe(true);
    expect(ehPlanoDeClinica({ modulos: ['multi_profissional'], profissionais_inclusos: null })).toBe(true);
    expect(ehPlanoDeClinica(PROFISSIONAL)).toBe(false);
  });

  it('descreve o que cada plano traz, como no desenho aprovado', () => {
    expect(descreverModulos(ESSENCIAL, null)).toBe('Agenda, pacientes, MyID, portal do paciente, eventos, prontuário e aplicações clínicas');
    expect(descreverModulos(PROFISSIONAL, ESSENCIAL)).toBe('Tudo do Essencial, mais CRM, funil de vendas, pacotes de sessões, financeiro avançado e relatórios');
    expect(descreverModulos(CLINICA, PROFISSIONAL)).toBe('Tudo do Profissional, mais vários profissionais na mesma clínica, painel do dono e comissões');
    expect(descreverModulos(ESSENCIAL, ESSENCIAL)).toBe('Tudo do Essencial');
  });

  it('a lista da base grátis na tela bate com o que o app libera de verdade', () => {
    expect([...MODULOS_FREE].sort()).toEqual(['agenda', 'myid', 'pacientes', 'prontuario']);
    expect(LIBERADO_NA_BASE_GRATIS).toEqual(['Agenda e pacientes', 'Avaliação MyID', 'Prontuário eletrônico']);
    const fechado = FECHADO_NA_BASE_GRATIS.join(' ').toLowerCase();
    for (const palavra of ['agenda', 'prontuário', 'myid']) expect(fechado).not.toContain(palavra);
  });

  it('o link de "Falar com a gente" abre um e-mail já escrito', () => {
    const link = linkFalarSobrePlanoClinica('Clínica');
    expect(link.startsWith('mailto:')).toBe(true);
    expect(decodeURIComponent(link)).toContain('Plano Clínica');
  });

  it('dias até uma data: arredonda para cima e nunca fica negativo', () => {
    expect(diasAte(new Date(AGORA.getTime() + 2.2 * DIA), AGORA)).toBe(3);
    expect(diasAte(new Date(AGORA.getTime() - DIA), AGORA)).toBe(0);
  });
});

describe('datas no horário de Brasília', () => {
  const avisou = new Date('2026-12-23T17:32:00Z'); // 14:32 em Brasília

  it('hoje, ontem e dias antigos', () => {
    expect(quandoAvisou(avisou, new Date('2026-12-23T20:00:00Z'))).toBe('hoje às 14:32');
    expect(quandoAvisou(avisou, new Date('2026-12-24T12:00:00Z'))).toBe('ontem às 14:32');
    expect(quandoAvisou(avisou, new Date('2026-12-30T12:00:00Z'))).toBe('23/12 às 14:32');
  });

  it('uma hora da madrugada de Brasília não vira o dia seguinte', () => {
    expect(dataCurta(new Date('2026-12-24T01:30:00Z'))).toBe('23/12');
  });
});

describe('comprovante', () => {
  it('aceita foto e PDF até 5 MB', () => {
    expect(problemaDoComprovante({ type: 'image/png', size: 1000 })).toBeNull();
    expect(problemaDoComprovante({ type: 'application/pdf', size: 5 * 1024 * 1024 })).toBeNull();
  });

  it('recusa tipo estranho, arquivo grande e vazio, em português simples', () => {
    expect(problemaDoComprovante({ type: 'application/zip', size: 10 })).toMatch(/JPG, PNG ou WebP/);
    expect(problemaDoComprovante({ type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
    expect(problemaDoComprovante({ type: 'image/jpeg', size: 0 })).toMatch(/vazio/);
  });

  it('extensão do arquivo guardado segue o tipo', () => {
    expect(extensaoDoComprovante('image/png')).toBe('png');
    expect(extensaoDoComprovante('image/webp')).toBe('webp');
    expect(extensaoDoComprovante('application/pdf')).toBe('pdf');
    expect(extensaoDoComprovante('image/jpeg')).toBe('jpg');
  });
});

describe('mensagens de erro do banco em português simples', () => {
  it.each([
    ['ja_ha_pagamento_aguardando', /já tem um pagamento aguardando/],
    ['pix_nao_configurado', /ainda não está disponível/],
    ['termos_nao_aceitos', /aceita os termos/],
    ['plano_de_clinica', /Falar com a gente/],
    ['comprovante_invalido', /comprovante/],
    ['pedido_ja_decidido', /já foi decidido/],
    ['assinatura_sem_data_de_fim', /sem data de fim/],
    ['motivo_invalido', /motivo/],
  ])('%s', (codigo, esperado) => {
    expect(mensagemErroAssinatura(codigo)).toMatch(esperado);
  });

  it('erro desconhecido não vaza texto técnico', () => {
    expect(mensagemErroAssinatura('duplicate key value violates unique constraint "x"')).toBe('Não deu certo agora. Tente de novo em instantes.');
    expect(mensagemErroAssinatura('')).toBe('Não deu certo agora. Tente de novo em instantes.');
  });
});

function crc16(texto: string): string {
  let crc = 0xffff;
  for (const c of texto) {
    crc ^= c.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

describe('código Pix copia e cola', () => {
  const config = { chave: ' chave-de-teste-123 ', recebedor: 'Empresa Teste Ltda', cidade: 'São Paulo' };

  it('tira acento e símbolos dos campos de nome e cidade', () => {
    expect(semAcento('São Paulo – Ação')).toBe('Sao Paulo  Acao');
    expect(parametrosDoPix(config, 347)).toMatchObject({ chave: 'chave-de-teste-123', nome: 'Empresa Teste Ltda', cidade: 'Sao Paulo', valor: 347 });
  });

  it('o código leva a chave, o valor e termina com a soma de conferência certa', () => {
    const codigo = codigoPixDoPlano(config, 347);
    expect(codigo).toContain('BR.GOV.BCB.PIX');
    expect(codigo).toContain('chave-de-teste-123');
    expect(codigo).toContain('5406347.00');
    expect(codigo).toContain('5802BR');
    expect(codigo).toContain('EMPRESA TESTE LTDA');
    expect(codigo).toContain('SAO PAULO');
    const semCrc = codigo.slice(0, -4);
    expect(semCrc.endsWith('6304')).toBe(true);
    expect(codigo.slice(-4)).toBe(crc16(semCrc));
  });

  it('o valor anual vai inteiro no código', () => {
    expect(codigoPixDoPlano(config, valorDoPeriodo(347, 'anual'))).toContain('54073470.00');
  });
});
