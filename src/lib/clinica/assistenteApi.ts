import { supabase } from '@/integrations/supabase/client';
import { bancoDaClinica } from '@/lib/clinica/banco';
import { erroDaFuncao } from '@/lib/fnError';
import { erroDeConfirmacaoConhecido, mensagemDaConfirmacao, type EscopoDoAssistente, type PropostaDoAssistente, type RespostaDoAssistente } from '@/lib/clinica/assistente';

/** Pergunta ao assistente. Quem responde é a função do servidor, que usa o login de quem pediu; ela só prepara propostas. */
export async function perguntarAoAssistente(
  mensagem: string,
  historico: { role: 'user' | 'assistant'; content: string }[],
  escopo?: EscopoDoAssistente,
): Promise<RespostaDoAssistente> {
  // O escopo só vai quando a pessoa pode escolher (administrador que atende); para os demais o banco decide pelo papel.
  const { data, error } = await supabase.functions.invoke('assistente-clinica', { body: { mensagem, historico, ...(escopo ? { escopo } : {}) } });
  if (error) throw await erroDaFuncao(error);
  const r = (data ?? {}) as Partial<RespostaDoAssistente>;
  const acoes = Array.isArray(r.acoes)
    ? r.acoes.filter((a): a is PropostaDoAssistente => !!a && typeof a.id === 'string' && !!a.resumo && typeof a.resumo === 'object')
    : [];
  return { resposta: typeof r.resposta === 'string' ? r.resposta : '', acoes, falhou: r.falhou === true };
}

/** ok = decidido; recusada = o banco disse não (não adianta repetir); erro = falha de rede ou parecida, pode tentar de novo. */
export interface ResultadoDaDecisao { resultado: 'ok' | 'recusada' | 'erro'; aviso: string }

interface RespostaDoBanco { ok?: boolean; erro?: string; status?: string }

/** A única porta para a consulta nascer: o banco confere tudo de novo (horário, setor, cliente, papel) antes de marcar. */
export async function confirmarProposta(id: string): Promise<ResultadoDaDecisao> {
  try {
    const { data, error } = await bancoDaClinica().rpc('assistente_confirmar_acao', { p_acao: id });
    if (error) throw error;
    const r = (data ?? {}) as RespostaDoBanco;
    if (r.ok || (r.erro === 'acao_ja_decidida' && r.status === 'executada')) return { resultado: 'ok', aviso: '' };
    return { resultado: 'recusada', aviso: mensagemDaConfirmacao(r.erro) };
  } catch (e) {
    return { resultado: erroDeConfirmacaoConhecido(e) ? 'recusada' : 'erro', aviso: mensagemDaConfirmacao(e) };
  }
}

export async function descartarProposta(id: string): Promise<ResultadoDaDecisao> {
  try {
    const { data, error } = await bancoDaClinica().rpc('assistente_cancelar_acao', { p_acao: id });
    if (error) throw error;
    const r = (data ?? {}) as RespostaDoBanco;
    if (r.ok) return { resultado: 'ok', aviso: '' };
    return { resultado: 'recusada', aviso: mensagemDaConfirmacao(r.erro) };
  } catch (e) {
    return { resultado: erroDeConfirmacaoConhecido(e) ? 'recusada' : 'erro', aviso: mensagemDaConfirmacao(e) };
  }
}
