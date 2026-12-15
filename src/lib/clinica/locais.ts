/** No banco e no código é "local"; para a pessoa é "setor": uma divisão dentro do endereço único da clínica. */
export interface LocalClinica {
  id: string;
  clinica_id: string;
  nome: string;
  endereco: string | null;
  ativo: boolean;
}

export interface VinculoLocal {
  membro_id: string;
  local_id: string;
}

/**
 * Locais que o profissional escolhe ao agendar: os ativos a que o administrador o ligou. Se ele ainda não foi ligado a
 * nenhum, vale qualquer local ativo da clínica (não trava a agenda por falta de configuração).
 */
export function locaisParaAgendar(locais: LocalClinica[], vinculos: VinculoLocal[], meuMembroId: string | null | undefined): LocalClinica[] {
  const ativos = locais.filter((l) => l.ativo);
  if (!meuMembroId) return ativos;
  const meus = new Set(vinculos.filter((v) => v.membro_id === meuMembroId).map((v) => v.local_id));
  const ligados = ativos.filter((l) => meus.has(l.id));
  return ligados.length > 0 ? ligados : ativos;
}

/** Local já escolhido num agendamento novo: só quando existe uma única opção. Com várias, a pessoa escolhe. */
export function localInicial(disponiveis: LocalClinica[]): string {
  return disponiveis.length === 1 ? disponiveis[0].id : '';
}

/** Com mais de um local possível, um horário de atendimento precisa dizer onde acontece. Bloqueio de agenda não precisa. */
export function precisaEscolherLocal(disponiveis: LocalClinica[], tipoAtendimento: string, localId: string): boolean {
  return disponiveis.length > 1 && tipoAtendimento !== 'bloqueio' && !localId;
}

/** Locais em que um horário livre pode ser marcado: os que o servidor listou para o horário, só os ativos. */
export function locaisDoHorario(locais: LocalClinica[], idsDoHorario: string[] | null | undefined): LocalClinica[] {
  const ids = new Set(idsDoHorario ?? []);
  return locais.filter((l) => l.ativo && ids.has(l.id));
}

/** Nomes dos locais com esses ids, em ordem alfabética. Ids desconhecidos ficam de fora. */
export function nomesDosLocais(locais: LocalClinica[], ids: Array<string | null | undefined>): string[] {
  const procurados = new Set(ids.filter(Boolean));
  return locais.filter((l) => procurados.has(l.id)).map((l) => l.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Ids dos locais a que um membro está ligado. */
export function locaisDoMembro(vinculos: VinculoLocal[], membroId: string): string[] {
  return vinculos.filter((v) => v.membro_id === membroId).map((v) => v.local_id);
}

export function nomeDoLocal(locais: LocalClinica[], id: string | null | undefined): string | null {
  if (!id) return null;
  return locais.find((l) => l.id === id)?.nome ?? null;
}

/**
 * Campo local_id do agendamento só entra no envio quando há o que dizer: escolher um local, ou limpar o de um agendamento
 * que tinha local. Quem atende sozinho nunca envia o campo (nada muda para ele).
 */
export function campoLocal(localId: string, localAnterior: string | null | undefined): { local_id?: string | null } {
  if (localId) return { local_id: localId };
  if (localAnterior) return { local_id: null };
  return {};
}

/** Como campoLocal, mas remarcar dia e hora não mexe no local de quem continua no mesmo (a clínica pode já nem ter esse local ativo). */
export function campoLocalSeMudou(localId: string, localAnterior: string | null | undefined): { local_id?: string | null } {
  if (localId === (localAnterior ?? '')) return {};
  return campoLocal(localId, localAnterior);
}
