import type { EquipeClinica } from '@/hooks/useMinhaClinica';

export interface ItemAgendaClinica {
  id: string;
  terapeuta_id: string;
  profissional_nome: string | null;
  paciente_id: string | null;
  cliente_nome: string | null;
  cliente_telefone: string | null;
  titulo: string | null;
  data_inicio: string;
  data_fim: string;
  status: string;
  tipo_atendimento: string | null;
  observacoes: string | null;
  local_id: string | null;
  venda_total?: number | null;
  venda_pendente?: boolean | null;
  tem_pacote?: boolean | null;
  confirmacao_enviada_em?: string | null;
  confirmado_pelo_paciente_em?: string | null;
}

/** Situação da confirmação automática do horário, para a Recepção saber quem ainda precisa de ligação. */
export function situacaoDaConfirmacao(a: ItemAgendaClinica): { rotulo: string; tom: 'ok' | 'espera' } | null {
  if (a.confirmado_pelo_paciente_em) return { rotulo: 'Cliente confirmou', tom: 'ok' };
  if (a.confirmacao_enviada_em) return { rotulo: 'Confirmação enviada, sem resposta', tom: 'espera' };
  return null;
}

/** Link do WhatsApp com a mensagem pronta (quando a clínica ainda não ligou um número ao app). */
export function linkWhatsapp(telefone: string | null | undefined, mensagem: string): string {
  let num = String(telefone || '').replace(/\D/g, '');
  if (num && num.length <= 11) num = `55${num}`;
  return `https://wa.me/${num}?text=${encodeURIComponent(mensagem)}`;
}

export interface ProfissionalDaClinica { user_id: string; nome: string; perfil: string | null }

/** Quem recebe marcação: os profissionais ativos e o administrador que também atende. A Recepção não. */
export function profissionaisQueAtendem(equipe: EquipeClinica | null | undefined): ProfissionalDaClinica[] {
  if (!equipe) return [];
  const donoAtende = equipe.clinica.dono_atende !== false;
  return equipe.membros
    .filter((m) => m.status === 'ativo' && (m.papel === 'profissional' || (m.papel === 'dono' && donoAtende)))
    .map((m) => ({ user_id: m.user_id, nome: m.nome || m.email || 'Profissional', perfil: m.perfil }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Data (yyyy-mm-dd) + hora (hh:mm) no fuso do aparelho → início e fim em ISO. */
export function montarHorario(data: string, hora: string, duracaoMin: number): { inicio: string; fim: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  const h = /^(\d{2}):(\d{2})$/.exec(hora);
  if (!m || !h || !(duracaoMin > 0)) return null;
  const inicio = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(h[1]), Number(h[2]));
  if (Number.isNaN(inicio.getTime())) return null;
  const fim = new Date(inicio.getTime() + duracaoMin * 60_000);
  return { inicio: inicio.toISOString(), fim: fim.toISOString() };
}

const STATUS_LIVRES = new Set(['cancelado', 'faltou']);

/** Marcações do mesmo profissional que se sobrepõem ao horário (cancelados e faltas não ocupam a agenda). */
export function conflitos(
  itens: ItemAgendaClinica[], terapeutaId: string, inicio: string, fim: string, ignorarId?: string | null,
): ItemAgendaClinica[] {
  const ini = new Date(inicio).getTime();
  const f = new Date(fim).getTime();
  return itens.filter((a) =>
    a.terapeuta_id === terapeutaId
    && a.id !== ignorarId
    && !STATUS_LIVRES.has(a.status)
    && new Date(a.data_inicio).getTime() < f
    && new Date(a.data_fim).getTime() > ini,
  );
}

export function nomeDoCliente(a: ItemAgendaClinica): string {
  return a.cliente_nome || a.titulo || 'Sem nome';
}

export const ROTULO_STATUS: Record<string, string> = {
  confirmado: 'Confirmado',
  pendente: 'Pendente',
  bloqueado: 'Bloqueado',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
  faltou: 'Faltou',
};

export const TIPOS_ATENDIMENTO: Array<{ id: string; rotulo: string }> = [
  { id: 'primeira_consulta', rotulo: 'Primeira consulta' },
  { id: 'retorno', rotulo: 'Retorno' },
  { id: 'reavaliacao', rotulo: 'Reavaliação' },
  { id: 'outro', rotulo: 'Outro' },
];

export type FormaPagamento = 'pix' | 'cartao' | 'dinheiro' | 'transferencia' | 'boleto' | 'link';

export const FORMAS_PAGAMENTO: Array<{ id: FormaPagamento; rotulo: string }> = [
  { id: 'pix', rotulo: 'Pix' },
  { id: 'cartao', rotulo: 'Cartão' },
  { id: 'dinheiro', rotulo: 'Dinheiro' },
  { id: 'transferencia', rotulo: 'Transferência' },
  { id: 'boleto', rotulo: 'Boleto' },
  { id: 'link', rotulo: 'Link de pagamento' },
];

/** "150", "150,50", "1.250,00" → número; vazio, negativo ou inválido → null. */
export function lerValor(texto: string): number | null {
  const limpo = texto.trim().replace(/\s|R\$/g, '');
  if (!limpo) return null;
  const normal = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return null;
  const n = Number(normal);
  return n > 0 ? n : null;
}

export function reais(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function textoDoErro(err: unknown): string {
  return err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
}

/** O horário escolhido acabou de ser ocupado por outra marcação. */
export function erroDeHorarioOcupado(err: unknown): boolean {
  return /horario_indisponivel/.test(textoDoErro(err));
}

/** Erros do servidor em português para a tela. */
export function mensagemDeErro(err: unknown): string {
  const msg = textoDoErro(err);
  if (/cnpj_invalido/.test(msg)) return 'CNPJ inválido: confira os 14 números.';
  if (/cadastro_fiscal_incompleto/.test(msg)) return 'Para ligar a emissão, preencha CNPJ e inscrição municipal.';
  if (/so_o_administrador/.test(msg)) return 'Só o administrador pode fazer isso.';
  if (/sem_dados_cobranca/.test(msg)) return 'Cadastre a chave Pix ou o link de cartão da clínica em Minha Clínica.';
  if (/venda_nao_pendente/.test(msg)) return 'Esta venda não está mais a receber.';
  if (/sessoes_invalidas/.test(msg)) return 'Informe de 1 a 200 sessões.';
  if (/valor_invalido/.test(msg)) return 'Informe um valor maior que zero.';
  if (/link_invalido/.test(msg)) return 'O link de cartão precisa começar com https://';
  if (/horario_indisponivel/.test(msg)) return 'Esse horário não está mais livre. Escolha outro.';
  if (/cliente_ocupado/.test(msg)) return 'Esse cliente já tem outra consulta nesse horário.';
  if (/local_obrigatorio/.test(msg)) return 'Esse profissional atende em mais de um setor: escolha o setor do atendimento.';
  if (/profissional_fora_do_local/.test(msg)) return 'Esse profissional não atende nesse setor.';
  if (/cliente_invalido/.test(msg)) return 'Esse cliente não é da clínica.';
  if (/profissional_invalido/.test(msg)) return 'Esse profissional não atende na clínica.';
  if (/periodo_invalido/.test(msg)) return 'Período inválido: vá até 31 dias depois do dia inicial.';
  if (/so_administrador_ou_recepcao/.test(msg)) return 'Só o administrador e a recepção usam a agenda da clínica.';
  if (/venda_nao_encontrada/.test(msg)) return 'Não encontrei essa cobrança. Atualize a página e tente de novo.';
  if (/venda_nao_paga/.test(msg)) return 'Só cobranças pagas entram no controle de notas. Esta cobrança não está mais paga.';
  if (/numero_nota_invalido/.test(msg)) return 'Digite o número da nota (até 40 letras e números).';
  if (/data_nota_invalida/.test(msg)) return 'A data da nota precisa existir e não pode ser depois de hoje.';
  if (/observacao_longa/.test(msg)) return 'A observação pode ter até 300 letras.';
  if (/motivo_invalido/.test(msg)) return 'Escolha um dos motivos da lista.';
  if (/mes_invalido/.test(msg)) return 'Esse mês não é válido.';
  if (/lista_grande_demais/.test(msg)) return 'A lista ficou grande demais. Tente de novo em partes.';
  if (/nada_para_baixar/.test(msg)) return 'Não há cobranças para baixar com essa escolha.';
  if (/vendas_nota/.test(msg)) return 'Esta venda tem a situação da nota anotada. Desfaça isso em Notas fiscais antes de excluir a venda.';
  if (/pessoa_invalida/.test(msg)) return 'Essa pessoa não está mais na equipe da clínica. Atualize a página.';
  if (/modelo_invalido/.test(msg)) return 'Escolha porcentagem, aluguel, troca por indicações ou sem combinado.';
  if (/percentual_invalido/.test(msg)) return 'Digite uma porcentagem de 0 a 100.';
  if (/aluguel_invalido/.test(msg)) return 'Digite um valor de aluguel maior que zero.';
  if (/meta_invalida/.test(msg)) return 'A meta precisa ser um número inteiro de 1 a 1.000, ou ficar em branco.';
  if (/periodo_da_equipe_invalido/.test(msg)) return 'Escolha um período de até 93 dias.';
  if (/aba_invalida|filtro_invalido/.test(msg)) return 'Essa lista não existe mais. Atualize a página.';
  if (/lista_invalida/.test(msg)) return 'Escolha de 1 a 100 clientes por vez.';
  if (/row-level security|violates row-level|42501|so_administrador/i.test(msg)) {
    return 'Sem permissão para isso. Confira se o profissional atende na clínica e se o cliente é da clínica.';
  }
  if (/local_invalido|local_inativo/i.test(msg)) return 'O setor escolhido não vale para esse profissional.';
  if (/venda_confirmada_nao_muda/.test(msg)) return 'Venda confirmada não muda de valor, serviço ou forma de pagamento. Cancele com motivo e registre de novo.';
  if (/cancelar_exige_motivo/.test(msg)) return 'Para cancelar, escreva o motivo (pelo menos 5 letras).';
  if (/venda_cancelada_nao_muda/.test(msg)) return 'Venda cancelada não pode ser alterada.';
  if (/venda_da_clinica_so_cancela/.test(msg)) return 'Venda da clínica não se apaga: cancele com motivo.';
  if (/agendamento_de_outro_profissional/.test(msg)) return 'Esse atendimento é de outro profissional.';
  if (/atendimento_ja_cobrado/.test(msg)) return 'Esse atendimento já foi pago na sessão. O valor aparece no Caixa do dia; não registre a venda de novo.';
  return msg || 'Tente de novo.';
}
