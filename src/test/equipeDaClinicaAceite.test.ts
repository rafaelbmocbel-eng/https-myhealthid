import { describe, expect, it } from 'vitest';
import {
  DIAS_SEM_PEDIR_DE_NOVO, MARCAR_DE_UMA_VEZ, andamentoDoAceite, avancarFila, diasDesdeOPedido, filaAcabou, filtroValidoNaAba,
  filtrosDaAba, juntarPaginas, lerAbaDoAceite, lerFiltroDoAceite, lerProfissionalDoAceite, linhaDeApoio, montarFila, nomeDeExibicao,
  nomeDoCliente, opcoesDeProfissional, paramsDoAceite, pedidoRecente, podeSelecionar, primeiroNomeDoCliente, proximoDaFila,
  selecaoInicial, selecaoQueSobrou, situacaoDoCliente, telefoneParaMostrar, textoDaFila, textoDoAceiteFeito, textoDoBotaoDePedir,
  textoDoFimDaFila, textoDoPedido,
} from '@/lib/equipeDaClinica/aceite';
import { ADMIN, MARINA, clienteDoAceite, clientes, resumoDoTermo } from './helpers/equipeDaClinicaFixture';

const AGORA = new Date('2026-12-28T15:00:00Z');
const haDias = (n: number) => new Date(AGORA.getTime() - n * 86_400_000).toISOString();

describe('filtros de cada aba', () => {
  it('quem falta aceitar: quatro filtros, com a contagem do servidor', () => {
    const f = filtrosDaAba('faltam', resumoDoTermo());
    expect(f.map((x) => [x.id, x.rotulo, x.contagem])).toEqual([
      ['todos', 'Todos os ativos', 345],
      ['consulta_marcada', 'Com consulta marcada', 52],
      ['atendidos_60_dias', 'Atendidos nos últimos 60 dias', 188],
      ['sem_telefone', 'Sem telefone', 44],
    ]);
  });

  it('quem já aceitou: sem o filtro "Sem telefone", e só o total tem contagem', () => {
    const f = filtrosDaAba('aceitaram', resumoDoTermo());
    expect(f.map((x) => x.id)).toEqual(['todos', 'consulta_marcada', 'atendidos_60_dias']);
    expect(f.map((x) => x.contagem)).toEqual([73, null, null]);
  });

  it('sem o resumo ainda, as contagens ficam em branco', () => {
    expect(filtrosDaAba('faltam', null).every((x) => x.contagem === null)).toBe(true);
  });

  it('trocar de aba com "Sem telefone" escolhido volta para "Todos"', () => {
    expect(filtroValidoNaAba('aceitaram', 'sem_telefone')).toBe('todos');
    expect(filtroValidoNaAba('faltam', 'sem_telefone')).toBe('sem_telefone');
    expect(filtroValidoNaAba('aceitaram', 'consulta_marcada')).toBe('consulta_marcada');
  });

  it('lê aba e filtro do endereço, e o que for estranho vale o padrão', () => {
    expect(lerAbaDoAceite('aceitaram')).toBe('aceitaram');
    expect(lerAbaDoAceite('faltam')).toBe('faltam');
    expect(lerAbaDoAceite('qualquer')).toBe('faltam');
    expect(lerAbaDoAceite(null)).toBe('faltam');
    expect(lerFiltroDoAceite('sem_telefone')).toBe('sem_telefone');
    expect(lerFiltroDoAceite('atendidos_60_dias')).toBe('atendidos_60_dias');
    expect(lerFiltroDoAceite('consulta_marcada')).toBe('consulta_marcada');
    expect(lerFiltroDoAceite('x')).toBe('todos');
    expect(lerFiltroDoAceite(null)).toBe('todos');
  });

  it('andamento do aceite', () => {
    expect(andamentoDoAceite({ aceitaram: 73, total: 418 })).toEqual({ aceitaram: 73, total: 418, pct: 17, texto: '73 de 418' });
    expect(andamentoDoAceite({ aceitaram: 0, total: 0 })).toEqual({ aceitaram: 0, total: 0, pct: 0, texto: '0 de 0' });
  });
});

describe('pedidos que já foram feitos', () => {
  it('conta dias inteiros desde o último pedido', () => {
    expect(diasDesdeOPedido(null, AGORA)).toBeNull();
    expect(diasDesdeOPedido('lixo', AGORA)).toBeNull();
    expect(diasDesdeOPedido(haDias(0), AGORA)).toBe(0);
    expect(diasDesdeOPedido(new Date(AGORA.getTime() - 23 * 3_600_000).toISOString(), AGORA)).toBe(0);
    expect(diasDesdeOPedido(haDias(1), AGORA)).toBe(1);
    expect(diasDesdeOPedido(haDias(9), AGORA)).toBe(9);
    expect(diasDesdeOPedido(new Date(AGORA.getTime() + 3_600_000).toISOString(), AGORA)).toBe(0);
  });

  it('pedido recente é o de menos de 7 dias; no sétimo dia já pode pedir de novo', () => {
    expect(DIAS_SEM_PEDIR_DE_NOVO).toBe(7);
    expect(pedidoRecente({ ultimo_pedido_em: haDias(0) }, AGORA)).toBe(true);
    expect(pedidoRecente({ ultimo_pedido_em: haDias(6) }, AGORA)).toBe(true);
    expect(pedidoRecente({ ultimo_pedido_em: new Date(AGORA.getTime() - 6.99 * 86_400_000).toISOString() }, AGORA)).toBe(true);
    expect(pedidoRecente({ ultimo_pedido_em: haDias(7) }, AGORA)).toBe(false);
    expect(pedidoRecente({ ultimo_pedido_em: null }, AGORA)).toBe(false);
  });

  it('texto do pedido', () => {
    expect(textoDoPedido(0)).toBe('Pedido hoje');
    expect(textoDoPedido(1)).toBe('Pedido ontem');
    expect(textoDoPedido(12)).toBe('Pedido há 12 dias');
  });

  it('situação de cada cliente na lista', () => {
    expect(situacaoDoCliente(clienteDoAceite({ tem_telefone: false }), AGORA)).toEqual({ id: 'sem_telefone', texto: 'Sem telefone', tom: 'aviso' });
    expect(situacaoDoCliente(clienteDoAceite(), AGORA)).toEqual({ id: 'sem_pedido', texto: 'Sem pedido', tom: 'neutro' });
    expect(situacaoDoCliente(clienteDoAceite({ ultimo_pedido_em: haDias(2) }), AGORA)).toEqual({ id: 'pedido_recente', texto: 'Pedido há 2 dias', tom: 'info' });
    expect(situacaoDoCliente(clienteDoAceite({ ultimo_pedido_em: haDias(20) }), AGORA)).toEqual({ id: 'pedido_antigo', texto: 'Pedido há 20 dias', tom: 'neutro' });
  });

  it('sem telefone vem antes de qualquer pedido na situação', () => {
    expect(situacaoDoCliente(clienteDoAceite({ tem_telefone: false, ultimo_pedido_em: haDias(1) }), AGORA).id).toBe('sem_telefone');
  });
});

describe('quem pode ser marcado', () => {
  it('precisa ter telefone, e o telefone tem que ter vindo (só vem na aba de quem falta aceitar)', () => {
    expect(podeSelecionar(clienteDoAceite())).toBe(true);
    expect(podeSelecionar(clienteDoAceite({ tem_telefone: false }))).toBe(false);
    expect(podeSelecionar(clienteDoAceite({ telefone: null }))).toBe(false);
  });

  it('"Marcar os primeiros" pega 20 com telefone, pulando quem recebeu pedido há pouco', () => {
    const lista = [
      ...clientes(2),
      clienteDoAceite({ paciente_id: 'sem-fone', tem_telefone: false }),
      clienteDoAceite({ paciente_id: 'recente', ultimo_pedido_em: haDias(2) }),
      clienteDoAceite({ paciente_id: 'antigo', ultimo_pedido_em: haDias(30) }),
    ];
    const ids = selecaoInicial(lista, AGORA);
    expect(ids).toEqual([lista[0].paciente_id, lista[1].paciente_id, 'antigo']);
  });

  it('para no limite e respeita a ordem da lista', () => {
    expect(MARCAR_DE_UMA_VEZ).toBe(20);
    const lista = clientes(45);
    const ids = selecaoInicial(lista, AGORA);
    expect(ids).toHaveLength(20);
    expect(ids).toEqual(lista.slice(0, 20).map((c) => c.paciente_id));
    expect(selecaoInicial(lista, AGORA, 3)).toHaveLength(3);
    expect(selecaoInicial([], AGORA)).toEqual([]);
  });

  it('o limite conta só quem entrou: quem foi pulado não gasta vaga', () => {
    const lista = [
      ...Array.from({ length: 5 }, (_, i) => clienteDoAceite({ paciente_id: `r${i}`, ultimo_pedido_em: haDias(1) })),
      ...clientes(3),
    ];
    expect(selecaoInicial(lista, AGORA, 2)).toEqual([lista[5].paciente_id, lista[6].paciente_id]);
  });

  it('ao mudar a lista, sobra só o que ainda está nela e pode ser marcado', () => {
    const lista = clientes(3);
    const marcados = new Set([lista[0].paciente_id, lista[2].paciente_id, 'saiu-da-lista']);
    expect([...selecaoQueSobrou(marcados, lista)]).toEqual([lista[0].paciente_id, lista[2].paciente_id]);
    const semTelefone = [{ ...lista[0], tem_telefone: false }, lista[1], lista[2]];
    expect([...selecaoQueSobrou(marcados, semTelefone)]).toEqual([lista[2].paciente_id]);
    expect(selecaoQueSobrou(new Set(), lista).size).toBe(0);
  });
});

describe('nomes e textos da lista', () => {
  it('nome guardado em MAIÚSCULAS aparece como se escreve um nome', () => {
    expect(nomeDeExibicao('MARIA DA SILVA')).toBe('Maria da Silva');
    expect(nomeDeExibicao('JOAO DOS SANTOS E SOUZA')).toBe('Joao dos Santos e Souza');
    expect(nomeDeExibicao("ANA-MARIA D'AVILA")).toBe("Ana-Maria D'Avila");
    expect(nomeDeExibicao('  alfa   beta ')).toBe('Alfa Beta');
    expect(nomeDeExibicao('DA SILVA')).toBe('Da Silva');
    expect(nomeDeExibicao(null)).toBe('');
    expect(nomeDeExibicao(undefined)).toBe('');
  });

  it('nome do cliente: junta nome e sobrenome; o primeiro nome vai na mensagem', () => {
    const c = clienteDoAceite();
    expect(nomeDoCliente(c)).toBe('Alfa da Silva');
    expect(nomeDoCliente(clienteDoAceite({ sobrenome: null }))).toBe('Alfa');
    expect(primeiroNomeDoCliente(c)).toBe('Alfa');
    expect(primeiroNomeDoCliente(clienteDoAceite({ nome: 'MARIA CLARA' }))).toBe('Maria');
  });

  it('linha de apoio: profissional, última sessão e próxima', () => {
    expect(linhaDeApoio(clienteDoAceite({ proxima_sessao: '2027-01-03' }))).toBe('Marina Souza · última sessão 12/11 · próxima 03/01');
    expect(linhaDeApoio(clienteDoAceite())).toBe('Marina Souza · última sessão 12/11');
    expect(linhaDeApoio(clienteDoAceite({ ultima_sessao: null }))).toBe('Marina Souza · sem sessão registrada');
    expect(linhaDeApoio(clienteDoAceite({ profissional_nome: null, ultima_sessao: '2026-11-12T10:00:00Z' }))).toBe('última sessão 12/11');
  });

  it('telefone para mostrar na fila', () => {
    expect(telefoneParaMostrar('91988887777')).toBe('(91) 98888-7777');
    expect(telefoneParaMostrar('5591988887777')).toBe('(91) 98888-7777');
    expect(telefoneParaMostrar('(91) 3222-1111')).toBe('(91) 3222-1111');
    expect(telefoneParaMostrar('123')).toBe('123');
    expect(telefoneParaMostrar(null)).toBe('');
  });

  it('botão de pedir', () => {
    expect(textoDoBotaoDePedir(1)).toBe('Pedir o aceite (1) pelo WhatsApp');
    expect(textoDoBotaoDePedir(12)).toBe('Pedir o aceite (12) pelo WhatsApp');
  });
});

describe('a fila do WhatsApp', () => {
  it('segue a ordem da lista, só com quem foi marcado e pode receber', () => {
    const lista = clientes(4);
    const fila = montarFila(lista, new Set([lista[2].paciente_id, lista[0].paciente_id]));
    expect(fila.itens.map((c) => c.paciente_id)).toEqual([lista[0].paciente_id, lista[2].paciente_id]);
    expect(fila.posicao).toBe(0);
    const semFone = montarFila([{ ...lista[0], tem_telefone: false }], new Set([lista[0].paciente_id]));
    expect(semFone.itens).toEqual([]);
  });

  it('anda um por vez e termina', () => {
    const lista = clientes(2);
    let fila = montarFila(lista, new Set(lista.map((c) => c.paciente_id)));
    expect(textoDaFila(fila)).toBe('1 de 2');
    expect(proximoDaFila(fila)?.paciente_id).toBe(lista[0].paciente_id);
    expect(filaAcabou(fila)).toBe(false);
    fila = avancarFila(fila);
    expect(textoDaFila(fila)).toBe('2 de 2');
    expect(proximoDaFila(fila)?.paciente_id).toBe(lista[1].paciente_id);
    fila = avancarFila(fila);
    expect(filaAcabou(fila)).toBe(true);
    expect(proximoDaFila(fila)).toBeNull();
    expect(textoDaFila(fila)).toBe('Fila terminada');
    expect(avancarFila(fila).posicao).toBe(2);
  });

  it('fila vazia já nasce terminada', () => {
    const fila = montarFila([], new Set());
    expect(filaAcabou(fila)).toBe(true);
    expect(proximoDaFila(fila)).toBeNull();
  });
});

describe('o que vai no endereço da tela', () => {
  it('só aceita como profissional um id bem formado', () => {
    expect(lerProfissionalDoAceite(MARINA)).toBe(MARINA);
    expect(lerProfissionalDoAceite(MARINA.toUpperCase())).toBe(MARINA);
    expect(lerProfissionalDoAceite('nao-e-id')).toBeNull();
    expect(lerProfissionalDoAceite(`${MARINA}; drop table`)).toBeNull();
    expect(lerProfissionalDoAceite('')).toBeNull();
    expect(lerProfissionalDoAceite(null)).toBeNull();
  });

  it('o endereço leva só o que foge do padrão', () => {
    expect(paramsDoAceite('faltam', 'todos', null)).toEqual({});
    expect(paramsDoAceite('aceitaram', 'todos', null)).toEqual({ aba: 'aceitaram' });
    expect(paramsDoAceite('faltam', 'consulta_marcada', MARINA)).toEqual({ filtro: 'consulta_marcada', prof: MARINA });
  });

  it('"Sem telefone" não existe na aba de quem já aceitou: o endereço volta para "todos"', () => {
    expect(paramsDoAceite('aceitaram', 'sem_telefone', null)).toEqual({ aba: 'aceitaram' });
  });
});

describe('escolha de profissional', () => {
  it('lista todos e cada pessoa com a conta da aba', () => {
    const faltam = opcoesDeProfissional(resumoDoTermo(), 'faltam', ADMIN, null);
    expect(faltam).toEqual([
      { id: null, rotulo: 'Todos os profissionais' },
      { id: ADMIN, rotulo: 'Rafael Teste (você) · faltam 282' },
      { id: MARINA, rotulo: 'Marina Souza · faltam 63' },
    ]);
    const aceitaram = opcoesDeProfissional(resumoDoTermo(), 'aceitaram', 'outra-pessoa', null);
    expect(aceitaram.map((o) => o.rotulo)).toEqual(['Todos os profissionais', 'Rafael Teste · 40 aceitaram', 'Marina Souza · 33 aceitaram']);
  });

  it('quem não tem clientes não entra, a não ser que seja a pessoa escolhida', () => {
    const resumo = resumoDoTermo({
      por_profissional: [
        { user_id: ADMIN, nome: 'Rafael Teste', perfil: null, papel: 'dono', total: 10, aceitaram: 1, faltam: 9 },
        { user_id: MARINA, nome: null, perfil: null, papel: 'profissional', total: 0, aceitaram: 0, faltam: 0 },
      ],
    });
    expect(opcoesDeProfissional(resumo, 'faltam', undefined, null).map((o) => o.id)).toEqual([null, ADMIN]);
    const comEscolhida = opcoesDeProfissional(resumo, 'faltam', undefined, MARINA);
    expect(comEscolhida.map((o) => o.id)).toEqual([null, ADMIN, MARINA]);
    expect(comEscolhida[2].rotulo).toBe('Profissional sem nome · faltam 0');
  });

  it('sem resumo ainda, só "Todos os profissionais"', () => {
    expect(opcoesDeProfissional(null, 'faltam', ADMIN, null)).toEqual([{ id: null, rotulo: 'Todos os profissionais' }]);
  });

  it('1 aceitou, no singular', () => {
    const resumo = resumoDoTermo({
      por_profissional: [{ user_id: ADMIN, nome: 'Rafael Teste', perfil: null, papel: 'dono', total: 5, aceitaram: 1, faltam: 4 }],
    });
    expect(opcoesDeProfissional(resumo, 'aceitaram', undefined, null)[1].rotulo).toBe('Rafael Teste · 1 aceitou');
  });
});

describe('páginas da lista', () => {
  it('juntam as páginas na ordem e ninguém aparece duas vezes', () => {
    const todos = clientes(5);
    const lista = juntarPaginas([
      { total: 5, itens: todos.slice(0, 3) },
      { total: 5, itens: [todos[2], todos[3], todos[4]] },
    ]);
    expect(lista.map((c) => c.nome)).toEqual(['CLIENTE1', 'CLIENTE2', 'CLIENTE3', 'CLIENTE4', 'CLIENTE5']);
    expect(juntarPaginas([])).toEqual([]);
  });
});

describe('textos da aba de quem já aceitou e do fim da fila', () => {
  it('mostra o dia do aceite no fuso do Brasil', () => {
    expect(textoDoAceiteFeito(clienteDoAceite({ aceito_em: '2026-12-02T15:00:00Z' }))).toBe('Aceitou em 02/12/2026');
    expect(textoDoAceiteFeito(clienteDoAceite({ aceito_em: '2026-12-02T01:00:00Z' }))).toBe('Aceitou em 01/12/2026');
    expect(textoDoAceiteFeito(clienteDoAceite({ aceito_em: null }))).toBe('Aceitou o termo');
  });

  it('diz quantos WhatsApp foram abertos', () => {
    expect(textoDoFimDaFila(0)).toBe('Nenhum WhatsApp foi aberto.');
    expect(textoDoFimDaFila(1)).toBe('Você abriu o WhatsApp para 1 cliente.');
    expect(textoDoFimDaFila(12)).toBe('Você abriu o WhatsApp para 12 clientes.');
  });
});
