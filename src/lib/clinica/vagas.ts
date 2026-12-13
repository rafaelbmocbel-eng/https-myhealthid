import { EMAIL_SUPORTE } from '@/lib/contaCliente';

export interface RetratoDeVagas {
  limite: number;
  vagas_em_uso?: number;
  vagas_reservadas?: number;
  plano_ativo?: boolean | null;
}

export interface ResumoDeVagas {
  contratadas: number;
  emUso: number;
  reservadas: number;
  livres: number;
  cheias: boolean;
}

/**
 * Vagas de profissional da clínica. Ocupam vaga o administrador e os profissionais (ativos ou com convite pendente);
 * a recepção não. Quando o servidor ainda não manda a contagem, conta pelos membros da equipe.
 */
export function resumoDeVagas(clinica: RetratoDeVagas, membros: { papel: string }[]): ResumoDeVagas {
  const contratadas = clinica.limite;
  const emUso = clinica.vagas_em_uso ?? membros.filter((m) => m.papel === 'dono' || m.papel === 'profissional').length;
  const reservadas = clinica.vagas_reservadas ?? 0;
  const livres = Math.max(0, contratadas - emUso - reservadas);
  return { contratadas, emUso, reservadas, livres, cheias: livres === 0 };
}

export function textoDeVagas(r: ResumoDeVagas): string {
  const base = `${r.emUso} de ${r.contratadas} ${r.contratadas === 1 ? 'vaga' : 'vagas'} de profissional em uso`;
  return r.reservadas > 0 ? `${base} · ${r.reservadas} reservada${r.reservadas === 1 ? '' : 's'} por convite` : base;
}

/** E-mail pré-preenchido para o administrador pedir mais vagas (a cobrança das vagas extras é combinada com o suporte). */
export function linkPedirVagas(nomeClinica: string, contratadas: number): string {
  const assunto = `Mais vagas de profissional — ${nomeClinica}`;
  const corpo = `Olá! Minha clínica "${nomeClinica}" tem ${contratadas} ${contratadas === 1 ? 'vaga' : 'vagas'} de profissional e preciso de mais vagas.`;
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}

/**
 * Mensagem em português simples para os erros das funções da clínica. O administrador (quem cria a clínica e convida)
 * recebe o texto da própria mensagem quando o erro não é conhecido; quem aceita o convite recebe um texto genérico.
 */
export function mensagemErroClinica(mensagem: string, para: 'administrador' | 'convidado'): string {
  const m = mensagem || '';
  if (/ja_em_outra_clinica/.test(m)) return 'Você já faz parte de outra clínica. Cada profissional atende em uma clínica só.';
  if (/plano_sem_clinica/.test(m)) return 'Seu plano não inclui clínica com vários profissionais. Contrate o plano Clínica para criar a sua.';
  if (/plano_clinica_inativo/.test(m)) {
    return para === 'convidado'
      ? 'O plano desta clínica não está em dia no momento. Fale com o administrador da clínica.'
      : 'O plano Clínica não está em dia. Renove o plano para convidar novos profissionais.';
  }
  if (/limite_atingido/.test(m)) {
    return para === 'convidado'
      ? 'A clínica atingiu o limite de profissionais.'
      : 'Todas as vagas de profissional contratadas já estão em uso. Para adicionar mais profissionais, contrate vagas adicionais.';
  }
  if (/vagas_so_pelo_administrador_do_sistema|clinica_so_pela_funcao/.test(m)) {
    return 'As vagas da clínica são liberadas pelo suporte depois da contratação. Fale com o suporte para ampliar.';
  }
  if (para === 'convidado') {
    if (/expirado/.test(m)) return 'Este convite expirou ou já foi usado.';
    if (/invalido/.test(m)) return 'Convite inválido.';
    if (/indisponivel|inativa/.test(m)) return 'Esta clínica não está disponível.';
    return 'Não foi possível aceitar o convite.';
  }
  return m;
}

/** Erros da tela do administrador do sistema ao definir as vagas de uma clínica. */
export function mensagemErroVagas(mensagem: string): string {
  const m = mensagem || '';
  if (/vagas_menor_que_em_uso/.test(m)) return 'Há mais profissionais na clínica do que essa quantidade de vagas. Remova profissionais antes de reduzir.';
  if (/vagas_invalidas/.test(m)) return 'Informe uma quantidade de 1 a 500 vagas.';
  if (/clinica_invalida/.test(m)) return 'Clínica não encontrada.';
  if (/so_o_administrador_do_sistema/.test(m)) return 'Só o administrador do sistema define as vagas.';
  return m || 'Não foi possível salvar.';
}

/** Resposta da página de preços sobre o plano Clínica. O valor vem do plano cadastrado, nunca escrito à mão. */
export function respostaFaqPlanoClinica(precoFormatado: string | null): string {
  const valor = precoFormatado ? `${precoFormatado} por profissional ativo` : 'O valor é por profissional ativo';
  return `Sim. ${valor}, com mínimo de 2. O administrador também conta como um profissional. Para ter mais profissionais, é só contratar vagas adicionais. Ele recebe painel consolidado e gestão de comissões.`;
}
