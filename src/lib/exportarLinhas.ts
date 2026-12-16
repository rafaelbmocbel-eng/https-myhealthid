// Linha 'simulado' de agente_disparos é ensaio do motor de mensagens: nenhuma mensagem saiu, então não vai para o backup.
export function linhasParaExportar<T extends Record<string, unknown>>(tabela: string, linhas: T[]): T[] {
  if (tabela !== "agente_disparos") return linhas;
  return linhas.filter((linha) => linha.status !== "simulado");
}

// O backup do profissional leva só o que é dele: os clientes que ele atende e o que ele mesmo escreveu. O histórico de clientes
// de colegas da clínica (que a equipe pode ler dentro do aplicativo, depois do aceite do cliente) não sai neste arquivo.
export function soDoProfissional<T extends Record<string, unknown>>(
  tabela: string,
  linhas: T[],
  meuId: string,
  meusClientes: ReadonlySet<string>,
): T[] {
  if (tabela === 'pacientes') return linhas.filter((linha) => linha.terapeuta_id === meuId);
  return linhas.filter((linha) => {
    const cliente = linha.paciente_id;
    if (typeof cliente !== "string") return true;
    return meusClientes.has(cliente) || linha.terapeuta_id === meuId;
  });
}
