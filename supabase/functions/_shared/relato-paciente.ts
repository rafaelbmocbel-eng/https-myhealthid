// O que o cliente conta em "Contar minha história" (função historia-paciente) vira UM relato no Avatar Clínico, que o
// profissional revisa antes de qualquer outra coisa. Sem profissional vinculado o relato fica guardado sem dono
// (terapeuta_id nulo) e o gatilho herdar_eventos_anatomicos_sem_terapeuta o entrega ao profissional quando o cliente se conecta.

export interface RespostaDoRelato {
  pergunta: string;
  resposta: string;
}

// Só o que o relato precisa do banco: um cliente de leitura/escrita da tabela de achados.
type ResultadoDaEscrita = PromiseLike<{ error: { message: string } | null }>;
interface BuscaDeAchados {
  eq(coluna: string, valor: string): BuscaDeAchados;
  maybeSingle(): PromiseLike<{ data: { id: string } | null }>;
}
interface TabelaDeAchados {
  select(colunas: string): BuscaDeAchados;
  insert(linha: Record<string, unknown>): ResultadoDaEscrita;
  update(linha: Record<string, unknown>): { eq(coluna: string, valor: string): ResultadoDaEscrita };
}
export interface BancoDoRelato {
  from(tabela: string): TabelaDeAchados;
}

export function montarEventoDoRelato(entrada: {
  pacienteId: string;
  terapeutaId: string | null;
  respostas: RespostaDoRelato[];
  avaliacaoVozId?: string;
}): Record<string, unknown> {
  const texto = entrada.respostas.map((a) => `${a.pergunta}\n${a.resposta}`).join("\n\n");
  return {
    paciente_id: entrada.pacienteId,
    terapeuta_id: entrada.terapeutaId,
    // Relato livre (pode ser ombro, joelho...): sem região presumida; o profissional classifica.
    regiao_id: "geral",
    sistema: "musculoesqueletico",
    tipo_diagnostico: "relato_paciente",
    origem: "autocadastro_paciente",
    tipo_achado: texto,
    severidade: 1,
    status: "ativo",
    // Relato não revisado não aparece para o cliente (regra: profissional revisa antes).
    visivel_paciente: false,
    metadata: {
      ...(entrada.avaliacaoVozId ? { avaliacao_voz_id: entrada.avaliacaoVozId } : {}),
      respostas: entrada.respostas,
    },
  };
}

// Um relato por cliente: reenviar atualiza o mesmo registro.
export async function gravarRelatoNoAvatar(
  banco: BancoDoRelato,
  entrada: { pacienteId: string; terapeutaId: string | null; respostas: RespostaDoRelato[]; avaliacaoVozId?: string },
): Promise<void> {
  const { data: existente } = await banco
    .from("eventos_clinicos_anatomicos")
    .select("id")
    .eq("paciente_id", entrada.pacienteId)
    .eq("tipo_diagnostico", "relato_paciente")
    .eq("origem", "autocadastro_paciente")
    .maybeSingle();
  const evento = montarEventoDoRelato(entrada);
  if (existente) {
    const { error } = await banco.from("eventos_clinicos_anatomicos").update(evento).eq("id", existente.id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await banco.from("eventos_clinicos_anatomicos").insert(evento);
  if (error) throw new Error(error.message);
}

export function queixaDoRelato(respostas: RespostaDoRelato[], queixaDaIA?: string | null): string | null {
  return queixaDaIA || respostas.find((a) => a.pergunta.toLowerCase().includes("queixa"))?.resposta || null;
}
