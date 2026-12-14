/** Quantos clientes uma única passagem pode listar à mão (o servidor recusa mais que isso). */
export const LIMITE_POR_VEZ = 1000;
export const TAMANHO_DA_PAGINA = 50;

export interface CargaDaPessoa { user_id: string; clientes: number; consultas_futuras: number }
export interface ClienteDoProfissional {
  id: string; nome: string | null; sobrenome: string | null; telefone: string | null; ativo: boolean | null; consultas_futuras: number;
}
export interface ResultadoDaPassagem { clientes: number; consultas: number }
interface PessoaDaEquipe { user_id: string; papel: string; status: string; nome: string | null; email: string | null }

const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "3 clientes · 2 consultas futuras"; sem nada, "Sem clientes". */
export function textoDaCarga(clientes: number, consultas: number): string {
  if (clientes === 0 && consultas === 0) return 'Sem clientes';
  const base = quantos(clientes, 'cliente', 'clientes');
  return consultas > 0 ? `${base} · ${quantos(consultas, 'consulta futura', 'consultas futuras')}` : base;
}

/**
 * Nome para mostrar de quem aparece na carga. Quem já saiu da clínica mas ainda é responsável por clientes não está mais
 * na equipe; aparece como ex-profissional (numerado quando há mais de um).
 */
export function nomeDaPessoa(userId: string, equipe: PessoaDaEquipe[], todosNaCarga: string[], meuId?: string): string {
  const membro = equipe.find((m) => m.user_id === userId);
  if (membro) {
    const nome = membro.nome || membro.email || 'Profissional';
    return userId === meuId ? `${nome} (você)` : nome;
  }
  const antigos = todosNaCarga.filter((id) => !equipe.some((m) => m.user_id === id));
  return antigos.length > 1 ? `Ex-profissional da clínica ${antigos.indexOf(userId) + 1}` : 'Ex-profissional da clínica';
}

/** Quem pode receber clientes: profissional ativo, e o administrador quando atende. */
export function pessoasQueRecebem(equipe: PessoaDaEquipe[], donoAtende: boolean, excluirUserId: string): PessoaDaEquipe[] {
  return equipe.filter((m) => m.status === 'ativo' && m.user_id !== excluirUserId
    && (m.papel === 'profissional' || (m.papel === 'dono' && donoAtende)));
}

export function nomeDoCliente(c: Pick<ClienteDoProfissional, 'nome' | 'sobrenome'>): string {
  return [c.nome, c.sobrenome].filter(Boolean).join(' ') || 'Cliente sem nome';
}

/** "Vão passar 3 clientes de Ana para Bruno, com 2 consultas futuras." */
export function textoDoResumo(clientes: number, consultas: number, de: string, para: string): string {
  const base = `Vão passar ${quantos(clientes, 'cliente', 'clientes')} de ${de} para ${para}`;
  return consultas > 0 ? `${base}, com ${quantos(consultas, 'consulta futura', 'consultas futuras')}.` : `${base}.`;
}

export function textoDoResultado(r: ResultadoDaPassagem, para: string): string {
  if (r.clientes === 0) return 'Não havia clientes para passar.';
  const verbo = r.clientes === 1 ? 'passou' : 'passaram';
  const base = `${quantos(r.clientes, 'cliente', 'clientes')} ${verbo} para ${para}`;
  return r.consultas > 0 ? `${base}, com ${quantos(r.consultas, 'consulta futura', 'consultas futuras')}.` : `${base}.`;
}

export function lerResultado(dado: unknown): ResultadoDaPassagem {
  const d = (dado ?? {}) as Partial<ResultadoDaPassagem>;
  return { clientes: Number(d.clientes) || 0, consultas: Number(d.consultas) || 0 };
}

/** Erros de clinica_passar_clientes em português simples. */
export function mensagemErroPassar(mensagem: string): string {
  const m = mensagem || '';
  if (/so_o_administrador/.test(m)) return 'Só o administrador da clínica passa clientes.';
  if (/destino_invalido/.test(m)) return 'Quem recebe precisa ser um profissional ativo da clínica (ou você, se também atende).';
  if (/clientes_sem_termo_atual/.test(m)) return 'Algum cliente escolhido ainda não aceitou o termo atualizado de atendimento em equipe. Peça o aceite no perfil dele antes de passar.';
  if (/clientes_invalidos/.test(m)) return 'Algum cliente escolhido já não é de quem está passando. Atualize a lista e tente de novo.';
  if (/valor_invalido/.test(m)) return `Escolha quem passa, quem recebe e, se for escolher clientes, até ${LIMITE_POR_VEZ} por vez.`;
  return m || 'Não foi possível passar os clientes.';
}

/** Erros ao tirar alguém da clínica (o administrador removendo, ou o próprio profissional saindo). */
export function mensagemErroRemover(mensagem: string, quem: 'administrador' | 'membro'): string {
  const m = mensagem || '';
  const adm = quem === 'administrador';
  if (/profissional_tem_clientes/.test(m)) {
    return adm
      ? 'Essa pessoa ainda é responsável por clientes da clínica. Passe os clientes dela a outro profissional (em "Passar clientes", nesta tela) antes de remover.'
      : 'Você ainda é responsável por clientes da clínica. Peça ao administrador para passar seus clientes a outro profissional antes de sair.';
  }
  if (/profissional_tem_agenda/.test(m)) {
    return adm
      ? 'Essa pessoa tem consultas futuras com clientes. Passe os clientes dela (as consultas vão junto) ou cancele as consultas antes de remover.'
      : 'Você tem consultas futuras com clientes. Peça ao administrador para passar seus clientes, ou cancele as consultas, antes de sair.';
  }
  if (/nao_remove_dono/.test(m)) return 'O administrador não pode ser removido da clínica.';
  if (/sem_permissao/.test(m)) return 'Você não pode remover essa pessoa.';
  return m || (adm ? 'Não foi possível remover.' : 'Não foi possível sair da clínica.');
}
