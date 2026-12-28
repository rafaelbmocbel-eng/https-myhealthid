import { describe, it, expect } from 'vitest';
import {
  compararMeses, ehDiaDoCalendario, formatarData, formatarDia, lerMesDaUrl, mesPorExtenso, mesParaUrl, nomeDoMes,
  mesDaVenda, mesPorExtensoComMaiuscula, primeiroDiaDoMes, rotuloDoMes, somarMeses,
} from '@/lib/notasFiscais/meses';
import {
  ABAS_DAS_NOTAS, MOTIVOS_SEM_NOTA, agruparPorSituacao, contarPorAba, emCentavos, enderecoDasNotas, filtrarPorProfissional,
  formularioDaNota, itensDaAba, detalheDoGrupo, lembreteDeNotas, nomeDoCliente, ordenarCobrancas, ordenarDasMaisRecentes, pluralizar,
  precisaDeNota, profissionaisDoMes, resumirNotas, rodapeDasCobrancasAReceber, rotuloDoMotivo, rotuloDoTotal, situacaoDaVenda,
  validarFormularioDaNota, validarMotivo,
} from '@/lib/notasFiscais/regras';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import { MENSAGEM_PARA_A_CONTABILIDADE, textoDaMensagemParaACopiar } from '@/lib/notasFiscais/contabilidade';
import {
  colunasDaPlanilha, formatarCpf, linhaDaPlanilha, montarPlanilha, nomeDoArquivo, resumoDaPlanilha, rotuloDaForma,
} from '@/lib/notasFiscais/planilha';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import { cobranca, dadosDeDezembro, dezembro } from './helpers/notasFiscaisFixture';

// Espaço de "R$ 1.500,00" é o inseparável do Intl: nos testes vira espaço comum para ler melhor.
const normal = (texto: string) => texto.replace(/\u00a0/g, ' ');

describe('meses e datas (texto, sem depender do fuso do aparelho)', () => {
  it('acha o primeiro dia do mês e soma meses atravessando o ano', () => {
    expect(primeiroDiaDoMes('2026-12-27')).toBe('2026-12-01');
    expect(somarMeses('2026-12-01', 1)).toBe('2027-01-01');
    expect(somarMeses('2027-01-01', -1)).toBe('2026-12-01');
    expect(somarMeses('2026-03-01', -3)).toBe('2025-12-01');
    expect(somarMeses('2026-01-01', 0)).toBe('2026-01-01');
    expect(somarMeses('2026-12-01', 25)).toBe('2029-01-01');
  });

  it('a venda cai no mês do Brasil, mesmo vista de outro fuso: 23h30 de 30/11 em Brasília ainda é novembro', () => {
    expect(mesDaVenda('2026-12-01T02:30:00Z')).toBe('2026-11-01');
    expect(mesDaVenda('2026-12-01T03:00:00Z')).toBe('2026-12-01');
    expect(mesDaVenda('2026-12-27T15:00:00-03:00')).toBe('2026-12-01');
    expect(mesDaVenda('2027-01-01T01:00:00+00:00')).toBe('2026-12-01');
    expect(mesDaVenda('2026-12-10T12:00:00.123456+00:00')).toBe('2026-12-01');
    expect(mesDaVenda('não é data')).toBeNull();
    expect(mesDaVenda('')).toBeNull();
  });

  it('recusa um mês que não é uma data', () => {
    expect(() => primeiroDiaDoMes('dezembro')).toThrow();
    expect(() => somarMeses('2026-12', 1)).toThrow();
  });

  it('compara meses', () => {
    expect(compararMeses('2026-11-01', '2026-12-01')).toBe(-1);
    expect(compararMeses('2026-12-01', '2026-11-01')).toBe(1);
    expect(compararMeses('2026-12-01', '2026-12-01')).toBe(0);
    expect(compararMeses('2025-12-01', '2026-01-01')).toBe(-1);
  });

  it('escreve o mês em português', () => {
    expect(nomeDoMes('2026-01-01')).toBe('janeiro');
    expect(nomeDoMes('2026-03-01')).toBe('março');
    expect(nomeDoMes('2026-12-01')).toBe('dezembro');
    expect(rotuloDoMes('2026-12-01')).toBe('Dezembro 2026');
    expect(mesPorExtenso('2026-02-01')).toBe('fevereiro de 2026');
    expect(mesPorExtensoComMaiuscula('2026-02-01')).toBe('Fevereiro de 2026');
    expect(mesParaUrl('2026-12-01')).toBe('2026-12');
  });

  it('lê o mês do endereço: vazio, estranho ou futuro vale o mês de hoje', () => {
    const hoje = '2026-12-27';
    expect(lerMesDaUrl('2026-11', hoje)).toBe('2026-11-01');
    expect(lerMesDaUrl('2026-12', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl(null, hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('2027-01', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('2026-13', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('2026-00', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('dezembro', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('1999-05', hoje)).toBe('2026-12-01');
    expect(lerMesDaUrl('2000-01', hoje)).toBe('2000-01-01');
    expect(lerMesDaUrl('2026-11-01', hoje)).toBe('2026-12-01');
  });

  it('escreve o dia sem passar pelo fuso horário', () => {
    expect(formatarDia('2026-12-05')).toBe('05/12');
    expect(formatarData('2026-12-05')).toBe('05/12/2026');
    expect(formatarData('2026-01-01')).toBe('01/01/2026');
    expect(formatarData('texto')).toBe('texto');
  });

  it('só aceita dia que existe no calendário', () => {
    expect(ehDiaDoCalendario('2026-12-31')).toBe(true);
    expect(ehDiaDoCalendario('2028-02-29')).toBe(true);
    expect(ehDiaDoCalendario('2026-02-29')).toBe(false);
    expect(ehDiaDoCalendario('2026-04-31')).toBe(false);
    expect(ehDiaDoCalendario('2026-13-01')).toBe(false);
    expect(ehDiaDoCalendario('2026-00-10')).toBe(false);
    expect(ehDiaDoCalendario('2026-12-00')).toBe(false);
    expect(ehDiaDoCalendario('27/12/2026')).toBe(false);
    expect(ehDiaDoCalendario('')).toBe(false);
  });
});

describe('textos pequenos', () => {
  it('põe no plural só quando não é um', () => {
    expect(pluralizar(0, 'nota', 'notas')).toBe('0 notas');
    expect(pluralizar(1, 'nota', 'notas')).toBe('1 nota');
    expect(pluralizar(2, 'nota', 'notas')).toBe('2 notas');
  });

  it('o endereço da tela leva o mês quando há', () => {
    expect(enderecoDasNotas()).toBe('/notas-fiscais');
    expect(enderecoDasNotas('2026-11-01')).toBe('/notas-fiscais?mes=2026-11');
  });

  it('diz de qual mês é o total', () => {
    expect(rotuloDoTotal('2026-12-01')).toBe('Cobrado e pago em dezembro');
  });

  it('o rodapé explica as cobranças a receber, no singular e no plural', () => {
    expect(rodapeDasCobrancasAReceber(0)).toBe('Só aparecem cobranças já pagas.');
    expect(rodapeDasCobrancasAReceber(1)).toBe('Só aparecem cobranças já pagas. A 1 que está em “A receber” entra aqui quando o pagamento for confirmado.');
    expect(rodapeDasCobrancasAReceber(2)).toBe('Só aparecem cobranças já pagas. As 2 que estão em “A receber” entram aqui quando o pagamento for confirmado.');
  });

  it('cobrança sem nome de cliente não fica em branco', () => {
    expect(nomeDoCliente({ cliente: 'Ana Souza' })).toBe('Ana Souza');
    expect(nomeDoCliente({ cliente: '  Ana  ' })).toBe('Ana');
    expect(nomeDoCliente({ cliente: undefined })).toBe('Sem nome do cliente');
    expect(nomeDoCliente({ cliente: '   ' })).toBe('Sem nome do cliente');
  });

  it('os motivos são os quatro do desenho, na ordem', () => {
    expect(MOTIVOS_SEM_NOTA.map((m) => m.rotulo)).toEqual([
      'Já coberta por outra nota', 'Combinado com a contabilidade', 'Valor devolvido ao cliente', 'Outro motivo',
    ]);
    expect(rotuloDoMotivo('valor_devolvido')).toBe('Valor devolvido ao cliente');
    expect(rotuloDoMotivo(null)).toBe('');
    expect(rotuloDoMotivo(undefined)).toBe('');
    expect(rotuloDoMotivo('desconhecido')).toBe('desconhecido');
  });

  it('as abas são as quatro do desenho, na ordem', () => {
    expect(ABAS_DAS_NOTAS.map((a) => a.rotulo)).toEqual(['Todas', 'Falta nota', 'Com nota', 'Não precisa']);
  });
});

describe('dinheiro em centavos', () => {
  it('arredonda para o centavo', () => {
    expect(emCentavos(150)).toBe(15000);
    expect(emCentavos(0.1 + 0.2)).toBe(30);
    expect(emCentavos(0.29)).toBe(29);
    expect(emCentavos(19.99)).toBe(1999);
  });

  it('soma sem erro de ponto flutuante', () => {
    const itens = [cobranca({ valor: 0.1 }), cobranca({ valor: 0.2 }), cobranca({ valor: 0.7 })];
    expect(resumirNotas(itens).valor).toBe(1);
  });
});

describe('resumo do mês', () => {
  it('conta e soma cada situação e o total (dados do desenho)', () => {
    const r = resumirNotas(dezembro());
    expect(r.quantidade).toBe(8);
    expect(r.valor).toBe(4850);
    expect(r.porSituacao.falta).toEqual({ qtd: 3, valor: 1500 });
    expect(r.porSituacao.emitida).toEqual({ qtd: 4, valor: 3200 });
    expect(r.porSituacao.nao_precisa).toEqual({ qtd: 1, valor: 150 });
  });

  it('mês vazio zera tudo', () => {
    const r = resumirNotas([]);
    expect(r.quantidade).toBe(0);
    expect(r.valor).toBe(0);
    expect(r.porSituacao.falta).toEqual({ qtd: 0, valor: 0 });
    expect(r.porSituacao.emitida).toEqual({ qtd: 0, valor: 0 });
    expect(r.porSituacao.nao_precisa).toEqual({ qtd: 0, valor: 0 });
  });
});

describe('abas, profissional e grupos', () => {
  it('conta cada aba', () => {
    expect(contarPorAba(dezembro())).toEqual({ todas: 8, falta: 3, emitida: 4, nao_precisa: 1 });
    expect(contarPorAba([])).toEqual({ todas: 0, falta: 0, emitida: 0, nao_precisa: 0 });
  });

  it('cada aba traz só a sua situação; "Todas" traz tudo', () => {
    const itens = dezembro();
    expect(itensDaAba(itens, 'todas')).toHaveLength(8);
    expect(itensDaAba(itens, 'falta').map((c) => c.numero)).toEqual([240, 245, 247]);
    expect(itensDaAba(itens, 'emitida').map((c) => c.numero)).toEqual([231, 232, 238, 243]);
    expect(itensDaAba(itens, 'nao_precisa').map((c) => c.numero)).toEqual([235]);
  });

  it('o filtro por profissional separa as cobranças dele; sem escolha vêm todas', () => {
    const itens = dezembro();
    expect(filtrarPorProfissional(itens, null)).toHaveLength(8);
    expect(filtrarPorProfissional(itens, 'p2').map((c) => c.numero)).toEqual([232, 238, 243]);
    expect(filtrarPorProfissional(itens, 'p1')).toHaveLength(5);
    expect(filtrarPorProfissional(itens, 'quem')).toEqual([]);
  });

  it('lista os profissionais do mês em ordem alfabética, uma vez cada', () => {
    expect(profissionaisDoMes(dezembro())).toEqual([
      { id: 'p1', nome: 'Helena Prado' },
      { id: 'p2', nome: 'Marcos Vidal' },
    ]);
    expect(profissionaisDoMes([
      cobranca({ profissional_id: 'b', profissional: 'Zélia' }),
      cobranca({ profissional_id: 'a', profissional: 'Álvaro' }),
      cobranca({ profissional_id: 'c', profissional: 'Ana' }),
    ]).map((p) => p.nome)).toEqual(['Álvaro', 'Ana', 'Zélia']);
    expect(profissionaisDoMes([])).toEqual([]);
  });

  it('ordena pela data mais antiga e, no mesmo dia, pelo número da venda', () => {
    const embaralhado = [
      cobranca({ numero: 5, data: '2026-12-20' }),
      cobranca({ numero: 9, data: '2026-12-02' }),
      cobranca({ numero: 7, data: '2026-12-20' }),
      cobranca({ numero: 3, data: '2026-12-20' }),
    ];
    expect(ordenarCobrancas(embaralhado).map((c) => c.numero)).toEqual([9, 3, 5, 7]);
    expect(embaralhado.map((c) => c.numero)).toEqual([5, 9, 7, 3]);
  });

  it('a sessão avulsa não tem número: no mesmo dia vem depois das vendas e mantém a ordem do servidor', () => {
    const embaralhado = [
      cobranca({ venda_id: 's2', numero: undefined, origem: 'sessao', data: '2026-12-20' }),
      cobranca({ venda_id: 'v7', numero: 7, data: '2026-12-20' }),
      cobranca({ venda_id: 's1', numero: undefined, origem: 'sessao', data: '2026-12-20' }),
      cobranca({ venda_id: 'v3', numero: 3, data: '2026-12-20' }),
      cobranca({ venda_id: 's0', numero: undefined, origem: 'sessao', data: '2026-12-02' }),
    ];
    expect(ordenarCobrancas(embaralhado).map((c) => c.venda_id)).toEqual(['s0', 'v3', 'v7', 's2', 's1']);
    expect(ordenarDasMaisRecentes(embaralhado).map((c) => c.venda_id)).toEqual(['s1', 's2', 'v7', 'v3', 's0']);
  });

  it('nas listas da tela a mais recente vem primeiro e, no mesmo dia, a última registrada', () => {
    const embaralhado = [
      cobranca({ numero: 5, data: '2026-12-20' }),
      cobranca({ numero: 9, data: '2026-12-02' }),
      cobranca({ numero: 7, data: '2026-12-20' }),
      cobranca({ numero: 3, data: '2026-12-20' }),
    ];
    expect(ordenarDasMaisRecentes(embaralhado).map((c) => c.numero)).toEqual([7, 5, 3, 9]);
    expect(embaralhado.map((c) => c.numero)).toEqual([5, 9, 7, 3]);
  });

  it('agrupa por situação com "Falta nota" primeiro e sem grupo vazio', () => {
    const grupos = agruparPorSituacao(dezembro());
    expect(grupos.map((g) => [g.situacao, g.rotulo, g.qtd, g.valor])).toEqual([
      ['falta', 'Falta nota', 3, 1500],
      ['emitida', 'Com nota', 4, 3200],
      ['nao_precisa', 'Não precisa', 1, 150],
    ]);
    expect(grupos[0].itens.map((c) => c.numero)).toEqual([247, 245, 240]);
    expect(grupos[1].itens.map((c) => c.numero)).toEqual([243, 238, 232, 231]);
    expect(agruparPorSituacao(itensDaAba(dezembro(), 'falta')).map((g) => g.situacao)).toEqual(['falta']);
    expect(agruparPorSituacao(itensDaAba(dezembro(), 'emitida')).map((g) => g.situacao)).toEqual(['emitida']);
    expect(agruparPorSituacao([])).toEqual([]);
  });

  it('dentro do grupo, a mais recente vem primeiro (como no desenho)', () => {
    const itens = [
      cobranca({ numero: 3, data: '2026-12-26' }),
      cobranca({ numero: 1, data: '2026-12-05' }),
      cobranca({ numero: 2, data: '2026-12-19' }),
    ];
    expect(agruparPorSituacao(itens)[0].itens.map((c) => c.numero)).toEqual([3, 2, 1]);
  });

  it('o título do grupo diz quantas cobranças e quanto', () => {
    const [falta, emitida] = agruparPorSituacao(dezembro());
    expect(normal(detalheDoGrupo(falta))).toBe('3 cobranças · R$ 1.500,00');
    expect(normal(detalheDoGrupo(emitida))).toBe('4 cobranças · R$ 3.200,00');
    expect(normal(detalheDoGrupo({ qtd: 1, valor: 150 }))).toBe('1 cobrança · R$ 150,00');
  });

  it('o valor do grupo soma em centavos: 0,10 + 0,20 é 0,30', () => {
    const itens = [cobranca({ valor: 0.1 }), cobranca({ valor: 0.2 })];
    expect(agruparPorSituacao(itens)[0].valor).toBe(0.3);
  });

  it('venda sem anotação está em "falta"', () => {
    expect(situacaoDaVenda(undefined)).toBe('falta');
    expect(situacaoDaVenda(null)).toBe('falta');
    expect(situacaoDaVenda({ situacao: 'emitida' })).toBe('emitida');
    expect(situacaoDaVenda({ situacao: 'nao_precisa' })).toBe('nao_precisa');
  });

  it('só cobrança paga e com valor precisa de nota (o valor pode vir como texto do banco)', () => {
    expect(precisaDeNota({ status: 'confirmado', valor_total: 150 })).toBe(true);
    expect(precisaDeNota({ status: 'confirmado', valor_total: '150.00' })).toBe(true);
    expect(precisaDeNota({ status: 'confirmado', valor_total: 0.01 })).toBe(true);
    expect(precisaDeNota({ status: 'confirmado', valor_total: 0 })).toBe(false);
    expect(precisaDeNota({ status: 'confirmado', valor_total: '0.00' })).toBe(false);
    expect(precisaDeNota({ status: 'confirmado', valor_total: -20 })).toBe(false);
    expect(precisaDeNota({ status: 'confirmado', valor_total: 'abc' })).toBe(false);
    expect(precisaDeNota({ status: 'pendente', valor_total: 150 })).toBe(false);
    expect(precisaDeNota({ status: 'cancelado', valor_total: 150 })).toBe(false);
    expect(precisaDeNota({ status: 'recusado', valor_total: 150 })).toBe(false);
  });
});

describe('formulário "Anotar nota emitida"', () => {
  const hoje = '2026-12-27';
  const ok = { numero: '1043', data: '2026-12-27', observacao: '' };

  it('nota nova começa com a data de hoje', () => {
    expect(formularioDaNota(null, hoje)).toEqual({ numero: '', data: '2026-12-27', observacao: '' });
    expect(formularioDaNota(cobranca({ situacao: 'falta' }), hoje)).toEqual({ numero: '', data: '2026-12-27', observacao: '' });
    expect(formularioDaNota(cobranca({ situacao: 'nao_precisa', motivo: 'outro' }), hoje)).toEqual({ numero: '', data: '2026-12-27', observacao: '' });
  });

  it('corrigir uma nota começa com o que já estava guardado', () => {
    const c = cobranca({ situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-23', observacao: 'Pela contabilidade' });
    expect(formularioDaNota(c, hoje)).toEqual({ numero: '1042', data: '2026-12-23', observacao: 'Pela contabilidade' });
    expect(formularioDaNota(cobranca({ situacao: 'emitida', numero_nota: '7' }), hoje)).toEqual({ numero: '7', data: '2026-12-27', observacao: '' });
  });

  it('aceita número, data e observação certos e tira os espaços das pontas', () => {
    expect(validarFormularioDaNota(ok, hoje)).toEqual({ ok: true, valores: { numero: '1043', data: '2026-12-27', observacao: null } });
    expect(validarFormularioDaNota({ numero: '  A-1043 ', data: '2026-12-01', observacao: '  Pela contabilidade ' }, hoje)).toEqual({
      ok: true, valores: { numero: 'A-1043', data: '2026-12-01', observacao: 'Pela contabilidade' },
    });
  });

  it('pede o número', () => {
    for (const numero of ['', '   ']) {
      expect(validarFormularioDaNota({ ...ok, numero }, hoje)).toEqual({ ok: false, erros: { numero: 'Digite o número da nota.' } });
    }
  });

  it('o número vai até 40 letras', () => {
    expect(validarFormularioDaNota({ ...ok, numero: '1'.repeat(40) }, hoje).ok).toBe(true);
    const longo = validarFormularioDaNota({ ...ok, numero: '1'.repeat(41) }, hoje);
    expect(longo).toEqual({ ok: false, erros: { numero: 'O número da nota pode ter até 40 letras e números.' } });
  });

  it('conta letra e não pedaço de texto: 40 emojis cabem, 41 não', () => {
    expect(validarFormularioDaNota({ ...ok, numero: '😀'.repeat(40) }, hoje).ok).toBe(true);
    expect(validarFormularioDaNota({ ...ok, numero: '😀'.repeat(41) }, hoje).ok).toBe(false);
  });

  it('pede a data e confere se existe, se não é futura e se não é absurda', () => {
    expect(validarFormularioDaNota({ ...ok, data: '' }, hoje)).toEqual({ ok: false, erros: { data: 'Escolha a data em que a nota foi emitida.' } });
    expect(validarFormularioDaNota({ ...ok, data: '2026-02-30' }, hoje)).toEqual({ ok: false, erros: { data: 'Essa data não existe no calendário.' } });
    expect(validarFormularioDaNota({ ...ok, data: '27/12/2026' }, hoje)).toEqual({ ok: false, erros: { data: 'Essa data não existe no calendário.' } });
    expect(validarFormularioDaNota({ ...ok, data: '2026-12-28' }, hoje)).toEqual({ ok: false, erros: { data: 'A data da nota não pode ser depois de hoje.' } });
    expect(validarFormularioDaNota({ ...ok, data: '1999-12-31' }, hoje)).toEqual({ ok: false, erros: { data: 'Essa data está muito antiga. Confira o ano.' } });
    expect(validarFormularioDaNota({ ...ok, data: '2000-01-01' }, hoje).ok).toBe(true);
    expect(validarFormularioDaNota({ ...ok, data: '2026-12-27' }, hoje).ok).toBe(true);
  });

  it('a observação vai até 300 letras e vazia vira nada', () => {
    expect(validarFormularioDaNota({ ...ok, observacao: 'a'.repeat(300) }, hoje).ok).toBe(true);
    expect(validarFormularioDaNota({ ...ok, observacao: 'a'.repeat(301) }, hoje)).toEqual({
      ok: false, erros: { observacao: 'A observação pode ter até 300 letras.' },
    });
    expect(validarFormularioDaNota({ ...ok, observacao: '   ' }, hoje)).toEqual({ ok: true, valores: { numero: '1043', data: '2026-12-27', observacao: null } });
  });

  it('mostra todos os erros de uma vez', () => {
    const r = validarFormularioDaNota({ numero: '', data: '', observacao: 'a'.repeat(301) }, hoje);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(Object.keys(r.erros).sort()).toEqual(['data', 'numero', 'observacao']);
  });
});

describe('motivo de "Não precisa de nota"', () => {
  it('aceita só os quatro motivos', () => {
    for (const m of MOTIVOS_SEM_NOTA) expect(validarMotivo(m.id)).toEqual({ ok: true, motivo: m.id });
  });

  it('pede para escolher quando não há motivo ou é um que não existe', () => {
    for (const m of [null, undefined, '', 'qualquer']) {
      expect(validarMotivo(m)).toEqual({ ok: false, erro: 'Escolha o motivo.' });
    }
  });
});

describe('lembrete na tela Hoje', () => {
  it('sem ter começado a usar o controle, não lembra', () => {
    expect(lembreteDeNotas(null)).toBeNull();
    expect(lembreteDeNotas(undefined)).toBeNull();
    expect(lembreteDeNotas({ iniciou: false, meses: [] })).toBeNull();
    expect(lembreteDeNotas({ iniciou: false, meses: [{ mes: '2026-12-01', qtd: 3, valor: 1500 }] })).toBeNull();
  });

  it('sem nota faltando, não há cartão', () => {
    expect(lembreteDeNotas({ iniciou: true, meses: [] })).toBeNull();
    expect(lembreteDeNotas({ iniciou: true, meses: [{ mes: '2026-12-01', qtd: 0, valor: 0 }] })).toBeNull();
  });

  it('um mês: título com o mês e quantas faltam (como no desenho)', () => {
    const l = lembreteDeNotas({ iniciou: true, meses: [{ mes: '2026-12-01', qtd: 3, valor: 1500 }] });
    expect(l).not.toBeNull();
    expect(l?.titulo).toBe('Notas fiscais de dezembro');
    expect(normal(l?.subtitulo ?? '')).toBe('Faltam 3 notas · R$ 1.500,00');
    expect(l?.mes).toBe('2026-12-01');
    expect(l?.qtd).toBe(3);
    expect(l?.valor).toBe(1500);
  });

  it('uma nota só: "Falta 1 nota"', () => {
    const l = lembreteDeNotas({ iniciou: true, meses: [{ mes: '2026-12-01', qtd: 1, valor: 150 }] });
    expect(normal(l?.subtitulo ?? '')).toBe('Falta 1 nota · R$ 150,00');
  });

  it('dois meses: soma e leva ao mais antigo, mesmo que venham fora de ordem', () => {
    const l = lembreteDeNotas({
      iniciou: true,
      meses: [{ mes: '2026-12-01', qtd: 3, valor: 1500.1 }, { mes: '2026-11-01', qtd: 2, valor: 300.2 }, { mes: '2026-10-01', qtd: 0, valor: 0 }],
    });
    expect(l?.mes).toBe('2026-11-01');
    expect(l?.titulo).toBe('Notas fiscais de novembro e dezembro');
    expect(l?.qtd).toBe(5);
    expect(l?.valor).toBe(1800.3);
    expect(normal(l?.subtitulo ?? '')).toBe('Faltam 5 notas · R$ 1.800,30');
  });
});

describe('mensagem para a contabilidade', () => {
  it('tem a abertura, as cinco perguntas e o fechamento do desenho', () => {
    expect(MENSAGEM_PARA_A_CONTABILIDADE.perguntas).toHaveLength(5);
    expect(textoDaMensagemParaACopiar()).toBe([
      'Oi! Quero controlar e emitir nota fiscal de serviço da minha clínica. Pode me ajudar com estas dúvidas?',
      '',
      '1. Na minha cidade, a nota sai pelo emissor nacional ou pelo site da prefeitura?',
      '2. Qual código de serviço e qual ISS valem para o que eu faço?',
      '3. A nota sai no CNPJ da clínica ou de cada profissional?',
      '4. Emite por sessão ou na venda do pacote? E como fica o convênio?',
      '5. Preciso de certificado digital (e-CNPJ) para emitir?',
      '',
      'Posso te mandar todo mês uma planilha das cobranças para você conferir?',
    ].join('\n'));
  });

  it('não leva dado de ninguém', () => {
    const texto = textoDaMensagemParaACopiar();
    expect(texto).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}|@|R\$/);
  });
});

describe('planilha para a contabilidade', () => {
  const dados = dadosDeDezembro;
  const opcoes = { incluirCpf: false, somenteFaltando: false, geradaEm: '2026-12-27' };

  it('o arquivo tem o nome do mês', () => {
    expect(nomeDoArquivo('2026-12-01')).toBe('controle-de-notas-2026-12.xlsx');
    expect(nomeDoArquivo('2027-01-01')).toBe('controle-de-notas-2027-01.xlsx');
  });

  it('CPF com 11 números vira 000.000.000-00; o resto sai como está', () => {
    expect(formatarCpf('52998224725')).toBe('529.982.247-25');
    expect(formatarCpf('529.982.247-25')).toBe('529.982.247-25');
    expect(formatarCpf(' 529 982 247 25 ')).toBe('529.982.247-25');
    expect(formatarCpf('12345')).toBe('12345');
    expect(formatarCpf('1234567890')).toBe('1234567890');
    expect(formatarCpf('123456789012')).toBe('123456789012');
    expect(formatarCpf('')).toBe('');
    expect(formatarCpf(undefined)).toBe('');
    expect(formatarCpf(null)).toBe('');
  });

  it('a forma de pagamento sai com o nome do app e, se for desconhecida, como veio', () => {
    expect(rotuloDaForma('pix')).toBe('Pix');
    expect(rotuloDaForma('cartao')).toBe('Cartão');
    expect(rotuloDaForma('link')).toBe('Link de pagamento');
    expect(rotuloDaForma('cheque')).toBe('cheque');
  });

  it('as formas que só a sessão paga traz também têm nome (convênio, outro, não informada)', () => {
    expect(rotuloDaForma('convenio')).toBe('Convênio');
    expect(rotuloDaForma('outro')).toBe('Outro');
    expect(rotuloDaForma('nao_informada')).toBe('Não informada');
    expect(rotuloDaForma('transferencia')).toBe('Transferência');
  });

  it('as colunas são as do desenho, na ordem, sem CPF por padrão', () => {
    expect(colunasDaPlanilha(false).map((c) => c.titulo)).toEqual([
      'Data da cobrança', 'Venda nº', 'Cliente', 'Serviço', 'Valor (R$)', 'Forma de pagamento', 'Profissional',
      'Situação da nota', 'Nº da nota', 'Data da nota', 'Observação',
    ]);
  });

  it('ligando o CPF, a coluna entra logo depois do cliente', () => {
    const titulos = colunasDaPlanilha(true).map((c) => c.titulo);
    expect(titulos).toHaveLength(12);
    expect(titulos.slice(0, 5)).toEqual(['Data da cobrança', 'Venda nº', 'Cliente', 'CPF', 'Serviço']);
  });

  it('cada linha traz a situação com o nome da planilha e as datas como texto de dia', () => {
    const [heitor, , fabio, , diego] = montarPlanilha(dados(), opcoes).linhas;
    expect(heitor).toMatchObject({
      data: '2026-12-02', venda: 231, cliente: 'Heitor Matos', servico: 'Pacote de 10 sessões', valor: 1200, forma: 'Pix',
      profissional: 'Helena Prado', situacao: 'Nota emitida', situacaoId: 'emitida', numeroDaNota: '1037', dataDaNota: '2026-12-03', observacao: '',
    });
    expect(fabio).toMatchObject({ situacao: 'Não precisa', numeroDaNota: '', dataDaNota: '', observacao: 'Já coberta por outra nota' });
    expect(diego).toMatchObject({ situacao: 'Falta nota', numeroDaNota: '', dataDaNota: '', observacao: '', forma: 'Dinheiro' });
  });

  it('a sessão avulsa paga vai para a planilha com "Venda nº" em branco', () => {
    const sessao = cobranca({ numero: undefined, origem: 'sessao', servico: 'Sessão avulsa', valor: 180, forma: 'pix' });
    expect(linhaDaPlanilha(sessao)).toMatchObject({ venda: null, servico: 'Sessão avulsa', valor: 180, forma: 'Pix' });
    expect(linhaDaPlanilha(cobranca({ numero: 231 })).venda).toBe(231);
  });

  it('a planilha mistura vendas e sessões: vendas primeiro no dia, e o total e o resumo contam as duas', () => {
    const itens = [
      cobranca({ venda_id: 's1', numero: undefined, origem: 'sessao', data: '2026-12-10', cliente: 'Sessão Um', valor: 180, forma: 'cartao' }),
      cobranca({ venda_id: 'v1', numero: 12, data: '2026-12-10', cliente: 'Venda Um', valor: 1200, forma: 'pix' }),
      cobranca({ venda_id: 's2', numero: undefined, origem: 'sessao', data: '2026-12-09', cliente: 'Sessão Dois', valor: 140, forma: 'convenio', servico: 'Sessão (convênio)' }),
    ];
    const modelo = montarPlanilha(dados(itens), opcoes);
    expect(modelo.linhas.map((l) => [l.cliente, l.venda])).toEqual([['Sessão Dois', null], ['Venda Um', 12], ['Sessão Um', null]]);
    expect(modelo.total).toBe(1520);
    expect(modelo.resumo.formas.map((f) => [f.rotulo, f.qtd, f.valor])).toEqual([['Pix', 1, 1200], ['Cartão', 1, 180], ['Convênio', 1, 140]]);
    expect(modelo.resumo.total).toEqual({ qtd: 3, valor: 1520 });
  });

  it('em "Não precisa" o motivo ocupa a observação; em "Nota emitida" vale a observação digitada', () => {
    expect(linhaDaPlanilha(cobranca({ situacao: 'nao_precisa', motivo: 'combinado_contabilidade' })).observacao).toBe('Combinado com a contabilidade');
    expect(linhaDaPlanilha(cobranca({ situacao: 'emitida', numero_nota: '9', data_emissao: '2026-12-01', observacao: 'Pela contabilidade' })).observacao).toBe('Pela contabilidade');
    expect(linhaDaPlanilha(cobranca({ situacao: 'falta' })).observacao).toBe('');
  });

  it('cliente sem nome sai em branco (a planilha não inventa nome)', () => {
    expect(linhaDaPlanilha(cobranca({ cliente: undefined })).cliente).toBe('');
  });

  it('as linhas vêm da mais antiga para a mais nova e o total confere', () => {
    const modelo = montarPlanilha(dados([...dezembro()].reverse()), opcoes);
    expect(modelo.linhas.map((l) => l.venda)).toEqual([231, 232, 235, 238, 240, 243, 245, 247]);
    expect(modelo.total).toBe(4850);
  });

  it('título, subtítulo e nome do arquivo seguem o desenho', () => {
    const modelo = montarPlanilha(dados(), opcoes);
    expect(modelo.arquivo).toBe('controle-de-notas-2026-12.xlsx');
    expect(modelo.titulo).toBe('Clínica Exemplo · Controle de notas fiscais');
    expect(modelo.subtitulo).toBe('Dezembro de 2026 · cobranças pagas · gerada em 27/12/2026');
    expect(modelo.tituloDoResumo).toBe('Resumo de dezembro de 2026');
  });

  it('sem nome da clínica nem da pessoa, o título não começa com um traço solto', () => {
    expect(montarPlanilha({ ...dados(), nome: '' }, opcoes).titulo).toBe('Controle de notas fiscais');
    expect(montarPlanilha({ ...dados(), nome: '   ' }, opcoes).titulo).toBe('Controle de notas fiscais');
  });

  it('o subtítulo diz o recorte quando a pessoa filtrou', () => {
    const modelo = montarPlanilha(dados(), { ...opcoes, somenteFaltando: true, profissional: 'Helena Prado' });
    expect(modelo.subtitulo).toBe('Dezembro de 2026 · cobranças pagas · só as que faltam nota · Helena Prado · gerada em 27/12/2026');
  });

  it('sem ligar a opção, o CPF não entra nas linhas nem que o servidor o mande', () => {
    const itens = [cobranca({ cliente: 'Com CPF', cpf: '52998224725' })];
    const modelo = montarPlanilha(dados(itens), opcoes);
    expect(modelo.colunas.some((c) => c.chave === 'cpf')).toBe(false);
    expect(modelo.linhas[0].cpf).toBe('');
    expect(JSON.stringify(modelo)).not.toMatch(/529\.?982/);
  });

  it('ligando a opção, o CPF vai formatado e quem não tem fica em branco', () => {
    const itens = [cobranca({ numero: 1, cliente: 'Com CPF', cpf: '52998224725' }), cobranca({ numero: 2, cliente: 'Sem CPF' })];
    const modelo = montarPlanilha(dados(itens), { ...opcoes, incluirCpf: true });
    expect(modelo.colunas.some((c) => c.chave === 'cpf')).toBe(true);
    expect(modelo.linhas.map((l) => l.cpf)).toEqual(['529.982.247-25', '']);
  });

  it('a aba Resumo soma por situação, forma de pagamento e profissional (dados do desenho)', () => {
    const r = resumoDaPlanilha(dezembro());
    expect(r.total).toEqual({ qtd: 8, valor: 4850 });
    expect(r.situacoes.map((s) => [s.rotulo, s.qtd, s.valor])).toEqual([
      ['Nota emitida', 4, 3200], ['Falta nota', 3, 1500], ['Não precisa', 1, 150],
    ]);
    expect(r.formas.map((f) => [f.rotulo, f.qtd, f.valor])).toEqual([
      ['Pix', 5, 3350], ['Cartão', 2, 1350], ['Dinheiro', 1, 150],
    ]);
    expect(r.profissionais.map((p) => [p.rotulo, p.qtd, p.valor])).toEqual([
      ['Helena Prado', 5, 2850], ['Marcos Vidal', 3, 2000],
    ]);
  });

  it('cada tabela do resumo fecha com o mesmo total', () => {
    const r = resumoDaPlanilha(dezembro());
    for (const tabela of [r.situacoes, r.formas, r.profissionais]) {
      expect(tabela.reduce((s, l) => s + l.qtd, 0)).toBe(r.total.qtd);
      expect(tabela.reduce((s, l) => s + emCentavos(l.valor), 0)).toBe(emCentavos(r.total.valor));
    }
  });

  it('no resumo as três situações aparecem sempre, mesmo sem cobrança', () => {
    const r = resumoDaPlanilha([]);
    expect(r.situacoes.map((s) => [s.rotulo, s.qtd, s.valor])).toEqual([['Nota emitida', 0, 0], ['Falta nota', 0, 0], ['Não precisa', 0, 0]]);
    expect(r.formas).toEqual([]);
    expect(r.profissionais).toEqual([]);
    expect(r.total).toEqual({ qtd: 0, valor: 0 });
  });

  it('dois profissionais com o mesmo nome continuam separados', () => {
    const itens = [
      cobranca({ profissional_id: 'a', profissional: 'Profissional', valor: 100 }),
      cobranca({ profissional_id: 'b', profissional: 'Profissional', valor: 50 }),
    ];
    expect(resumoDaPlanilha(itens).profissionais.map((p) => [p.qtd, p.valor])).toEqual([[1, 100], [1, 50]]);
  });

  it('empate no valor desempata pelo nome', () => {
    const itens = [
      cobranca({ forma: 'pix', valor: 100 }),
      cobranca({ forma: 'boleto', valor: 100 }),
      cobranca({ forma: 'cartao', valor: 100 }),
    ];
    expect(resumoDaPlanilha(itens).formas.map((f) => f.rotulo)).toEqual(['Boleto', 'Cartão', 'Pix']);
  });
});

describe('mensagens de erro das notas', () => {
  it.each([
    ['so_o_administrador', 'Só o administrador pode fazer isso.'],
    ['venda_nao_encontrada', 'Não encontrei essa cobrança. Atualize a página e tente de novo.'],
    ['venda_nao_paga', 'Só cobranças pagas entram no controle de notas. Esta cobrança não está mais paga.'],
    ['numero_nota_invalido', 'Digite o número da nota (até 40 letras e números).'],
    ['data_nota_invalida', 'A data da nota precisa existir e não pode ser depois de hoje.'],
    ['observacao_longa', 'A observação pode ter até 300 letras.'],
    ['motivo_invalido', 'Escolha um dos motivos da lista.'],
    ['mes_invalido', 'Esse mês não é válido.'],
    ['lista_grande_demais', 'A lista ficou grande demais. Tente de novo em partes.'],
    ['nada_para_baixar', 'Não há cobranças para baixar com essa escolha.'],
  ])('%s vira texto em português', (codigo, texto) => {
    expect(mensagemDeErro(new Error(codigo))).toBe(texto);
    expect(mensagemDeErro({ message: codigo })).toBe(texto);
  });

  it('apagar uma venda que tem a nota anotada explica o que fazer', () => {
    const erro = { message: 'update or delete on table "vendas" violates foreign key constraint "vendas_nota_venda_id_fkey" on table "vendas_nota"' };
    expect(mensagemDeErro(erro)).toBe('Esta venda tem a situação da nota anotada. Desfaça isso em Notas fiscais antes de excluir a venda.');
  });

  it('os códigos novos não escondem os antigos', () => {
    expect(mensagemDeErro(new Error('valor_invalido'))).toBe('Informe um valor maior que zero.');
    expect(mensagemDeErro(new Error('venda_nao_pendente'))).toBe('Esta venda não está mais a receber.');
  });
});
