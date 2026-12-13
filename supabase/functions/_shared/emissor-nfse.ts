// Ponte com o emissor de NFS-e (Focus NFe, padrão nacional). O resto do app fala só com estas funções, então trocar
// de emissor ou terminar a integração mexe apenas neste arquivo.
//
// PENDENTE: a documentação da Focus NFe ainda não pôde ser lida neste ambiente. Os nomes de campo e caminhos abaixo
// precisam ser conferidos com https://focusnfe.com.br/doc/ (seção NFS-e Nacional) antes de ligar ADAPTADOR_PRONTO.
// Até lá, nenhuma nota é enviada: a função de emissão responde "integracao_pendente".

export const ADAPTADOR_PRONTO = false;

export interface PedidoNfse {
  ref: string;
  ambiente: "homologacao" | "producao";
  token: string;
  competencia: string; // AAAA-MM-DD
  prestador: { cnpj: string; inscricao_municipal: string; codigo_municipio: string; regime: string };
  tomador: { nome: string | null; documento: string | null; email: string | null };
  servico: { codigo: string; descricao: string; valor: number };
}

export type StatusNfse = "processando" | "autorizada" | "erro" | "cancelada" | "cancelamento_pendente";

export interface RespostaNfse {
  status: StatusNfse;
  numero?: string | null;
  codigo_verificacao?: string | null;
  url_pdf?: string | null;
  url_xml?: string | null;
  mensagem?: string | null;
  bruto?: unknown;
}

export class IntegracaoPendente extends Error {
  constructor() { super("integracao_pendente"); }
}

function base(ambiente: PedidoNfse["ambiente"]): string {
  return ambiente === "producao" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br";
}

function autorizacao(token: string): string {
  return "Basic " + btoa(`${token}:`);
}

// A CONFERIR com a documentação: nomes dos campos da NFS-e Nacional na Focus.
export function montarCorpo(p: PedidoNfse): Record<string, unknown> {
  const doc = (p.tomador.documento || "").replace(/\D/g, "");
  return {
    data_emissao: new Date().toISOString(),
    data_competencia: p.competencia,
    codigo_municipio_emissora: p.prestador.codigo_municipio,
    cnpj_prestador: p.prestador.cnpj,
    inscricao_municipal_prestador: p.prestador.inscricao_municipal,
    codigo_opcao_simples_nacional: p.prestador.regime === "simples_nacional" ? 3 : p.prestador.regime === "mei" ? 2 : 1,
    ...(doc.length === 11 ? { cpf_tomador: doc } : {}),
    ...(doc.length === 14 ? { cnpj_tomador: doc } : {}),
    ...(p.tomador.nome ? { razao_social_tomador: p.tomador.nome } : {}),
    ...(p.tomador.email ? { email_tomador: p.tomador.email } : {}),
    codigo_municipio_prestacao: p.prestador.codigo_municipio,
    codigo_tributacao_nacional_iss: p.servico.codigo,
    descricao_servico: p.servico.descricao,
    valor_servico: Number(p.servico.valor.toFixed(2)),
  };
}

// A CONFERIR: valores de status devolvidos pela Focus.
export function lerResposta(json: Record<string, unknown>): RespostaNfse {
  const st = String(json.status || "");
  const mapa: Record<string, StatusNfse> = {
    processando_autorizacao: "processando",
    autorizado: "autorizada",
    erro_autorizacao: "erro",
    cancelado: "cancelada",
  };
  const erros = Array.isArray(json.erros) ? (json.erros as Array<{ mensagem?: string }>).map((e) => e.mensagem).filter(Boolean).join("; ") : null;
  return {
    status: mapa[st] ?? "processando",
    numero: (json.numero as string) ?? null,
    codigo_verificacao: (json.codigo_verificacao as string) ?? null,
    url_pdf: (json.url_danfse as string) ?? (json.url as string) ?? null,
    url_xml: (json.caminho_xml_nota_fiscal as string) ?? null,
    mensagem: erros || (json.mensagem as string) || (json.mensagem_sefaz as string) || null,
    bruto: json,
  };
}

async function chamar(url: string, init: RequestInit): Promise<RespostaNfse> {
  const r = await fetch(url, init);
  let json: Record<string, unknown> = {};
  try {
    json = await r.json();
  } catch {
    // resposta sem corpo JSON: segue com o status HTTP
  }
  if (!r.ok && r.status !== 422) {
    return { status: "erro", mensagem: (json.mensagem as string) || `Emissor respondeu ${r.status}`, bruto: json };
  }
  return lerResposta(json);
}

export async function emitirNfse(p: PedidoNfse): Promise<RespostaNfse> {
  if (!ADAPTADOR_PRONTO) throw new IntegracaoPendente();
  return await chamar(`${base(p.ambiente)}/v2/nfsen?ref=${encodeURIComponent(p.ref)}`, {
    method: "POST",
    headers: { Authorization: autorizacao(p.token), "Content-Type": "application/json" },
    body: JSON.stringify(montarCorpo(p)),
  });
}

export async function consultarNfse(ref: string, ambiente: PedidoNfse["ambiente"], token: string): Promise<RespostaNfse> {
  if (!ADAPTADOR_PRONTO) throw new IntegracaoPendente();
  return await chamar(`${base(ambiente)}/v2/nfsen/${encodeURIComponent(ref)}`, {
    headers: { Authorization: autorizacao(token) },
  });
}

export async function cancelarNfse(ref: string, ambiente: PedidoNfse["ambiente"], token: string, justificativa: string): Promise<RespostaNfse> {
  if (!ADAPTADOR_PRONTO) throw new IntegracaoPendente();
  return await chamar(`${base(ambiente)}/v2/nfsen/${encodeURIComponent(ref)}`, {
    method: "DELETE",
    headers: { Authorization: autorizacao(token), "Content-Type": "application/json" },
    body: JSON.stringify({ justificativa }),
  });
}
