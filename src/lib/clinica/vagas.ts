import { EMAIL_SUPORTE } from '@/lib/contaCliente';

export interface RetratoDeVagas {
  limite: number;
  vagas_em_uso?: number;
  vagas_reservadas?: number;
  plano_ativo?: boolean | null;
  /** Só o administrador recebe: quantas vagas o plano incluía quando a clínica foi criada. */
  vagas_incluidas?: number | null;
  /** Só o administrador recebe: valor mensal de cada profissional além das vagas incluídas. */
  preco_vaga_extra?: number | null;
  /** Falso quando o administrador tem conta só administrativa (não atende e não ocupa vaga). Ausente = atende. */
  dono_atende?: boolean;
}

export interface ResumoDeVagas {
  contratadas: number;
  emUso: number;
  reservadas: number;
  livres: number;
  cheias: boolean;
  incluidas: number | null;
  extras: number | null;
  precoExtra: number | null;
}

/**
 * Vagas de profissional da clínica. Ocupam vaga os profissionais (ativos ou com convite pendente) e o administrador quando
 * também atende; a recepção e a conta só administrativa não. Quando o servidor ainda não manda a contagem, conta pelos membros da equipe.
 */
export function resumoDeVagas(clinica: RetratoDeVagas, membros: { papel: string }[]): ResumoDeVagas {
  const contratadas = clinica.limite;
  const donoOcupaVaga = clinica.dono_atende !== false;
  const emUso = clinica.vagas_em_uso ?? membros.filter((m) => m.papel === 'profissional' || (m.papel === 'dono' && donoOcupaVaga)).length;
  const reservadas = clinica.vagas_reservadas ?? 0;
  const livres = Math.max(0, contratadas - emUso - reservadas);
  const incluidas = clinica.vagas_incluidas ?? null;
  return {
    contratadas, emUso, reservadas, livres, cheias: livres === 0,
    incluidas,
    extras: incluidas === null ? null : Math.max(0, contratadas - incluidas),
    precoExtra: clinica.preco_vaga_extra ?? null,
  };
}

/** Valor em reais; some com os centavos quando são zero (R$ 450) e mostra quando existem (R$ 99,50). */
export function formatarReais(valor: number): string {
  const casas = Number.isInteger(valor) ? 0 : 2;
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/** De onde vêm as vagas: as que o plano inclui e as extras pagas à parte. Vazio quando o servidor não informa. */
export function textoDeComposicao(r: ResumoDeVagas): string {
  if (r.incluidas === null) return '';
  const extras = r.extras ?? 0;
  const base = `O plano inclui ${r.incluidas} ${r.incluidas === 1 ? 'profissional' : 'profissionais'}`;
  return extras > 0 ? `${base} + ${extras} ${extras === 1 ? 'vaga extra' : 'vagas extras'}` : base;
}

/** Aviso do administrador quando as vagas acabam; cita o valor do profissional extra quando o plano define. */
export function avisoSemVagas(r: ResumoDeVagas): string {
  const base = `Todas as ${r.contratadas} ${r.contratadas === 1 ? 'vaga' : 'vagas'} de profissional contratadas estão em uso.`;
  return r.precoExtra !== null
    ? `${base} Cada profissional a mais custa ${formatarReais(r.precoExtra)} por mês.`
    : `${base} Para adicionar mais profissionais, contrate vagas adicionais.`;
}

/** Quanto cobrar da clínica por mês: valor fixo do plano mais as vagas extras. Nulo quando o plano da clínica não é conhecido. */
export function cobrancaMensal(c: { plano_preco: number | null; extras: number; preco_extra: number | null }): string | null {
  if (c.plano_preco === null) return null;
  if (c.extras === 0) return `Cobrança mensal: ${formatarReais(c.plano_preco)}`;
  const extras = `${c.extras} ${c.extras === 1 ? 'vaga extra' : 'vagas extras'}`;
  if (c.preco_extra === null) return `Cobrança mensal: ${formatarReais(c.plano_preco)} + ${extras} (defina o valor do extra no plano)`;
  const total = Math.round((c.plano_preco + c.extras * c.preco_extra) * 100) / 100;
  return `Cobrança mensal: ${formatarReais(c.plano_preco)} + ${c.extras} × ${formatarReais(c.preco_extra)} = ${formatarReais(total)}`;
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

/** Resposta da página de preços sobre como o plano Clínica é cobrado. Os valores vêm do plano cadastrado, nunca escritos à mão. */
export function respostaFaqPlanoClinica(plano: { preco: number | null; inclusos: number | null; extra: number | null }): string {
  const fixo = plano.preco !== null ? `um valor fixo de ${formatarReais(plano.preco)} por mês` : 'um valor fixo por mês';
  const inclusos = plano.inclusos !== null ? `até ${plano.inclusos} profissionais` : 'um número de profissionais';
  const extra = plano.extra !== null
    ? `Cada profissional a mais custa ${formatarReais(plano.extra)} por mês.`
    : 'Cada profissional a mais é cobrado à parte.';
  return `A clínica paga ${fixo}, que inclui ${inclusos}. ${extra} O administrador só conta como um profissional quando também atende; a conta apenas administrativa não ocupa vaga. Ele recebe painel consolidado e gestão de comissões.`;
}

/** Erros da tela do administrador do sistema ao definir a regra do plano Clínica. */
export function mensagemErroRegra(mensagem: string): string {
  const m = mensagem || '';
  if (/inclusos_invalidos/.test(m)) return 'Informe de 1 a 500 profissionais incluídos.';
  if (/valor_invalido/.test(m)) return 'Informe o valor do profissional extra, de R$ 0 a R$ 100.000.';
  if (/plano_invalido/.test(m)) return 'Esse plano não inclui clínica.';
  if (/so_o_administrador_do_sistema/.test(m)) return 'Só o administrador do sistema define a regra do plano.';
  return m || 'Não foi possível salvar.';
}

/** Erros da tela do administrador ao ligar ou desligar o próprio atendimento. */
export function mensagemErroAtende(mensagem: string): string {
  const m = mensagem || '';
  if (/administrador_tem_clientes/.test(m)) return 'Você ainda é responsável por clientes. Passe os clientes a outro profissional (em "Passar clientes", nesta tela) antes de deixar de atender.';
  if (/administrador_tem_agenda/.test(m)) return 'Você tem consultas futuras com clientes. Passe os clientes a outro profissional (as consultas vão junto) ou cancele as consultas antes de deixar de atender.';
  if (/limite_atingido/.test(m)) return 'Todas as vagas de profissional estão em uso. Libere uma vaga ou contrate vagas adicionais para voltar a atender.';
  if (/sem_clinica/.test(m)) return 'Só o administrador da clínica muda isso.';
  return m || 'Não foi possível salvar.';
}

/** Linha que diz, para o administrador, se a conta dele atende ou é só administrativa. */
export function textoDoAtendimentoDoAdministrador(atende: boolean): string {
  return atende
    ? 'Você também atende como profissional: ocupa uma vaga e vê o histórico clínico dos clientes da clínica.'
    : 'Conta administrativa: você cuida do financeiro, da agenda e da equipe, mas não vê o histórico clínico dos clientes e não ocupa vaga.';
}
