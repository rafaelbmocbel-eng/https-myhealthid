import { describe, expect, it } from 'vitest';
import {
  LIMITE_POR_VEZ, TAMANHO_DA_PAGINA, lerResultado, mensagemErroPassar, mensagemErroRemover, nomeDaPessoa, nomeDoCliente,
  pessoasQueRecebem, textoDaCarga, textoDoResultado, textoDoResumo,
} from '@/lib/clinica/passarClientes';

const equipe = [
  { user_id: 'u-admin', papel: 'dono', status: 'ativo', nome: 'Rafael', email: 'r@teste.invalid' },
  { user_id: 'u-b', papel: 'profissional', status: 'ativo', nome: 'Beatriz', email: 'b@teste.invalid' },
  { user_id: 'u-c', papel: 'profissional', status: 'ativo', nome: null, email: 'c@teste.invalid' },
  { user_id: 'u-d', papel: 'profissional', status: 'ativo', nome: null, email: null },
  { user_id: 'u-r', papel: 'recepcao', status: 'ativo', nome: 'Rita', email: null },
  { user_id: 'u-h', papel: 'profissional', status: 'convidado', nome: 'Helena', email: null },
  { user_id: 'u-z', papel: 'profissional', status: 'removido', nome: 'Zeca', email: null },
];

describe('passar clientes: valores fixos', () => {
  it('uma passagem escolhida à mão vai até 1000 clientes, em páginas de 50', () => {
    expect(LIMITE_POR_VEZ).toBe(1000);
    expect(TAMANHO_DA_PAGINA).toBe(50);
  });
});

describe('textoDaCarga', () => {
  it('conta clientes e consultas futuras no singular e no plural', () => {
    expect(textoDaCarga(3, 2)).toBe('3 clientes · 2 consultas futuras');
    expect(textoDaCarga(1, 1)).toBe('1 cliente · 1 consulta futura');
  });
  it('sem consultas, só os clientes; sem nada, "Sem clientes"', () => {
    expect(textoDaCarga(2, 0)).toBe('2 clientes');
    expect(textoDaCarga(0, 0)).toBe('Sem clientes');
  });
  it('consulta sem cliente na carga ainda é mostrada', () => {
    expect(textoDaCarga(0, 2)).toBe('0 clientes · 2 consultas futuras');
  });
});

describe('nomeDaPessoa', () => {
  const ids = ['u-admin', 'u-b'];
  it('usa o nome, depois o e-mail, depois "Profissional"', () => {
    expect(nomeDaPessoa('u-b', equipe, ids)).toBe('Beatriz');
    expect(nomeDaPessoa('u-c', equipe, ids)).toBe('c@teste.invalid');
    expect(nomeDaPessoa('u-d', equipe, ids)).toBe('Profissional');
  });
  it('marca o próprio administrador com "(você)"', () => {
    expect(nomeDaPessoa('u-admin', equipe, ids, 'u-admin')).toBe('Rafael (você)');
    expect(nomeDaPessoa('u-admin', equipe, ids, 'u-b')).toBe('Rafael');
    expect(nomeDaPessoa('u-admin', equipe, ids)).toBe('Rafael');
  });
  it('quem não está mais na equipe é ex-profissional', () => {
    expect(nomeDaPessoa('u-x', equipe, [...ids, 'u-x'])).toBe('Ex-profissional da clínica');
  });
  it('com mais de um ex-profissional, numera na ordem da carga', () => {
    const todos = ['u-x', 'u-b', 'u-y'];
    expect(nomeDaPessoa('u-x', equipe, todos)).toBe('Ex-profissional da clínica 1');
    expect(nomeDaPessoa('u-y', equipe, todos)).toBe('Ex-profissional da clínica 2');
    expect(nomeDaPessoa('u-b', equipe, todos)).toBe('Beatriz');
  });
});

describe('pessoasQueRecebem', () => {
  const ids = (donoAtende: boolean, excluir = '') => pessoasQueRecebem(equipe, donoAtende, excluir).map((m) => m.user_id);
  it('só profissionais ativos, sem recepção, convidado nem removido', () => {
    expect(ids(false)).toEqual(['u-b', 'u-c', 'u-d']);
  });
  it('o administrador entra quando atende', () => {
    expect(ids(true)).toEqual(['u-admin', 'u-b', 'u-c', 'u-d']);
  });
  it('quem passa não recebe de si mesmo', () => {
    expect(ids(true, 'u-b')).toEqual(['u-admin', 'u-c', 'u-d']);
  });
});

describe('nomeDoCliente', () => {
  it('junta nome e sobrenome, tolerando um deles faltar', () => {
    expect(nomeDoCliente({ nome: 'ANA', sobrenome: 'LIMA' })).toBe('ANA LIMA');
    expect(nomeDoCliente({ nome: 'ANA', sobrenome: null })).toBe('ANA');
    expect(nomeDoCliente({ nome: null, sobrenome: 'LIMA' })).toBe('LIMA');
    expect(nomeDoCliente({ nome: null, sobrenome: null })).toBe('Cliente sem nome');
    expect(nomeDoCliente({ nome: '', sobrenome: '' })).toBe('Cliente sem nome');
  });
});

describe('textoDoResumo e textoDoResultado', () => {
  it('o resumo diz quantos clientes, de quem, para quem e as consultas que vão junto', () => {
    expect(textoDoResumo(3, 2, 'Beatriz', 'Carlos')).toBe('Vão passar 3 clientes de Beatriz para Carlos, com 2 consultas futuras.');
    expect(textoDoResumo(1, 1, 'Beatriz', 'Carlos')).toBe('Vão passar 1 cliente de Beatriz para Carlos, com 1 consulta futura.');
    expect(textoDoResumo(2, 0, 'Beatriz', 'Carlos')).toBe('Vão passar 2 clientes de Beatriz para Carlos.');
  });
  it('o resultado concorda no singular e no plural', () => {
    expect(textoDoResultado({ clientes: 1, consultas: 0 }, 'Carlos')).toBe('1 cliente passou para Carlos.');
    expect(textoDoResultado({ clientes: 3, consultas: 1 }, 'Carlos')).toBe('3 clientes passaram para Carlos, com 1 consulta futura.');
    expect(textoDoResultado({ clientes: 2, consultas: 5 }, 'Carlos')).toBe('2 clientes passaram para Carlos, com 5 consultas futuras.');
  });
  it('sem clientes, avisa que não havia o que passar', () => {
    expect(textoDoResultado({ clientes: 0, consultas: 0 }, 'Carlos')).toBe('Não havia clientes para passar.');
  });
});

describe('lerResultado', () => {
  it('lê o que o servidor devolve e trata o que faltar como zero', () => {
    expect(lerResultado({ clientes: 4, consultas: 2 })).toEqual({ clientes: 4, consultas: 2 });
    expect(lerResultado(null)).toEqual({ clientes: 0, consultas: 0 });
    expect(lerResultado({})).toEqual({ clientes: 0, consultas: 0 });
    expect(lerResultado({ clientes: 'x', consultas: undefined })).toEqual({ clientes: 0, consultas: 0 });
  });
});

describe('mensagemErroPassar', () => {
  it('traduz cada erro do servidor', () => {
    expect(mensagemErroPassar('so_o_administrador')).toBe('Só o administrador da clínica passa clientes.');
    expect(mensagemErroPassar('destino_invalido')).toBe('Quem recebe precisa ser um profissional ativo da clínica (ou você, se também atende).');
    expect(mensagemErroPassar('clientes_invalidos')).toBe('Algum cliente escolhido já não é de quem está passando. Atualize a lista e tente de novo.');
    expect(mensagemErroPassar('valor_invalido')).toBe('Escolha quem passa, quem recebe e, se for escolher clientes, até 1000 por vez.');
  });
  it('erro desconhecido mostra o texto dele; sem texto, uma frase geral', () => {
    expect(mensagemErroPassar('Failed to fetch')).toBe('Failed to fetch');
    expect(mensagemErroPassar('')).toBe('Não foi possível passar os clientes.');
  });
});

describe('mensagemErroRemover', () => {
  it('para o administrador, manda passar os clientes antes de remover', () => {
    expect(mensagemErroRemover('profissional_tem_clientes', 'administrador')).toBe('Essa pessoa ainda é responsável por clientes da clínica. Passe os clientes dela a outro profissional (em "Passar clientes", nesta tela) antes de remover.');
    expect(mensagemErroRemover('profissional_tem_agenda', 'administrador')).toBe('Essa pessoa tem consultas futuras com clientes. Passe os clientes dela (as consultas vão junto) ou cancele as consultas antes de remover.');
  });
  it('para quem está saindo, manda falar com o administrador', () => {
    expect(mensagemErroRemover('profissional_tem_clientes', 'membro')).toBe('Você ainda é responsável por clientes da clínica. Peça ao administrador para passar seus clientes a outro profissional antes de sair.');
    expect(mensagemErroRemover('profissional_tem_agenda', 'membro')).toBe('Você tem consultas futuras com clientes. Peça ao administrador para passar seus clientes, ou cancele as consultas, antes de sair.');
  });
  it('o administrador não é removido e só o dono ou a própria pessoa remove', () => {
    expect(mensagemErroRemover('nao_remove_dono', 'administrador')).toBe('O administrador não pode ser removido da clínica.');
    expect(mensagemErroRemover('sem_permissao', 'membro')).toBe('Você não pode remover essa pessoa.');
  });
  it('erro desconhecido mostra o texto dele; sem texto, uma frase de cada lado', () => {
    expect(mensagemErroRemover('Failed to fetch', 'membro')).toBe('Failed to fetch');
    expect(mensagemErroRemover('', 'administrador')).toBe('Não foi possível remover.');
    expect(mensagemErroRemover('', 'membro')).toBe('Não foi possível sair da clínica.');
  });
});
