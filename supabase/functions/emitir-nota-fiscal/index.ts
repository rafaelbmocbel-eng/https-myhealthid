// Emite, consulta e cancela a NFS-e de uma venda paga. Só age sobre venda que quem chama consegue ler (RLS); a nota
// sai no CNPJ do administrador da clínica (venda da clínica) ou do profissional que atende sozinho.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import {
  cancelarNfse, consultarNfse, emitirNfse, IntegracaoPendente, type PedidoNfse, type RespostaNfse,
} from "../_shared/emissor-nfse.ts";

interface Venda {
  id: string; numero: number | null; servico: string; valor_total: number | string; status: string;
  paciente_id: string | null; cliente_nome: string | null; terapeuta_id: string; clinica_id: string | null; data_venda: string;
}
interface Config {
  owner_user_id: string; cnpj: string | null; inscricao_municipal: string | null; codigo_municipio: string; regime: string;
  ambiente: "homologacao" | "producao"; ativo: boolean; servicos: Record<string, { codigo?: string; descricao?: string }>;
  emissor_token: string | null;
}
interface Nota { id: string; venda_id: string; ref: string; ambiente: "homologacao" | "producao"; status: string; emissor_user_id: string }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function competencia(dataVenda: string): string {
  return new Date(dataVenda).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  let userId: string, token: string;
  try { ({ userId, token } = await requireUser(req)); } catch (r) { return r as Response; }

  const comoUsuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const carregarConfig = async (emissor: string): Promise<Config | null> => {
    const { data } = await admin.from("nota_fiscal_config").select("*").eq("owner_user_id", emissor).maybeSingle();
    return data as Config | null;
  };
  const gravar = async (id: string, r: RespostaNfse, extra: Record<string, unknown> = {}) => {
    await admin.from("notas_fiscais").update({
      status: r.status, numero: r.numero ?? null, codigo_verificacao: r.codigo_verificacao ?? null,
      url_pdf: r.url_pdf ?? null, url_xml: r.url_xml ?? null, mensagem: r.mensagem ?? null,
      resposta: r.bruto ?? null, updated_at: new Date().toISOString(), ...extra,
    }).eq("id", id);
  };

  try {
    const body = await req.json() as {
      acao?: "emitir" | "consultar" | "cancelar"; venda_id?: string; nota_id?: string;
      documento?: string; email?: string; justificativa?: string;
    };

    if (body.acao === "emitir") {
      if (!body.venda_id) return json({ error: "venda_id obrigatório" }, 400);
      const { data: v } = await comoUsuario.from("vendas")
        .select("id, numero, servico, valor_total, status, paciente_id, cliente_nome, terapeuta_id, clinica_id, data_venda")
        .eq("id", body.venda_id).maybeSingle();
      const venda = v as Venda | null;
      if (!venda) return json({ error: "sem_acesso" }, 403);
      if (venda.status !== "confirmado") return json({ error: "venda_nao_paga" }, 409);

      const { data: viva } = await admin.from("notas_fiscais").select("id")
        .eq("venda_id", venda.id).in("status", ["processando", "autorizada", "cancelamento_pendente"]).maybeSingle();
      if (viva) return json({ error: "nota_ja_emitida" }, 409);

      let emissor = venda.terapeuta_id;
      if (venda.clinica_id) {
        const { data: c } = await admin.from("clinicas").select("dono_user_id").eq("id", venda.clinica_id).maybeSingle();
        emissor = (c as { dono_user_id?: string } | null)?.dono_user_id ?? emissor;
      }
      const cfg = await carregarConfig(emissor);
      if (!cfg?.ativo || !cfg.cnpj || !cfg.inscricao_municipal) return json({ error: "cadastro_fiscal_incompleto" }, 422);
      if (!cfg.emissor_token) return json({ error: "emissor_sem_chave" }, 422);

      const { data: perfil } = await admin.from("profiles").select("perfil_profissional").eq("user_id", venda.terapeuta_id).maybeSingle();
      const area = (perfil as { perfil_profissional?: string } | null)?.perfil_profissional ?? "";
      const servicoCfg = cfg.servicos?.[area] ?? cfg.servicos?.padrao;
      if (!servicoCfg?.codigo) return json({ error: "servico_sem_codigo" }, 422);

      const documento = String(body.documento || "").replace(/\D/g, "") || null;
      if (documento && documento.length !== 11 && documento.length !== 14) return json({ error: "documento_invalido" }, 400);

      const valor = Number(venda.valor_total) || 0;
      const pedido: PedidoNfse = {
        ref: `mhid-${venda.numero ?? venda.id.slice(0, 8)}-${Date.now()}`,
        ambiente: cfg.ambiente, token: cfg.emissor_token, competencia: competencia(venda.data_venda),
        prestador: { cnpj: cfg.cnpj, inscricao_municipal: cfg.inscricao_municipal, codigo_municipio: cfg.codigo_municipio, regime: cfg.regime },
        tomador: { nome: venda.cliente_nome, documento, email: body.email?.trim() || null },
        servico: {
          codigo: servicoCfg.codigo,
          descricao: [servicoCfg.descricao, venda.servico].filter(Boolean).join(" — "),
          valor,
        },
      };

      // Primeiro tenta; só grava a nota se o emissor aceitou receber o pedido.
      let resposta: RespostaNfse;
      try {
        resposta = await emitirNfse(pedido);
      } catch (e) {
        if (e instanceof IntegracaoPendente) return json({ error: "integracao_pendente" }, 409);
        throw e;
      }
      const { data: nova, error } = await admin.from("notas_fiscais").insert({
        venda_id: venda.id, emissor_user_id: emissor, ref: pedido.ref, ambiente: cfg.ambiente, valor,
        tomador_nome: venda.cliente_nome, tomador_documento: documento, tomador_email: pedido.tomador.email,
        pedido_por: userId, status: resposta.status, numero: resposta.numero ?? null,
        codigo_verificacao: resposta.codigo_verificacao ?? null, url_pdf: resposta.url_pdf ?? null,
        url_xml: resposta.url_xml ?? null, mensagem: resposta.mensagem ?? null, resposta: resposta.bruto ?? null,
      }).select("id, status, numero, url_pdf, mensagem").single();
      if (error) throw error;
      return json({ nota: nova });
    }

    if (body.acao === "consultar" || body.acao === "cancelar") {
      if (!body.nota_id) return json({ error: "nota_id obrigatório" }, 400);
      const { data: n } = await comoUsuario.from("notas_fiscais")
        .select("id, venda_id, ref, ambiente, status, emissor_user_id").eq("id", body.nota_id).maybeSingle();
      const nota = n as Nota | null;
      if (!nota) return json({ error: "sem_acesso" }, 403);
      const cfg = await carregarConfig(nota.emissor_user_id);
      if (!cfg?.emissor_token) return json({ error: "emissor_sem_chave" }, 422);

      try {
        if (body.acao === "consultar") {
          const r = await consultarNfse(nota.ref, nota.ambiente, cfg.emissor_token);
          await gravar(nota.id, r);
          return json({ status: r.status, mensagem: r.mensagem ?? null });
        }
        // Cancelar nota é do administrador (ou de quem emite no próprio CNPJ).
        if (nota.emissor_user_id !== userId) return json({ error: "so_o_administrador" }, 403);
        const justificativa = String(body.justificativa || "").trim();
        if (justificativa.length < 15) return json({ error: "justificativa_curta" }, 400);
        if (nota.status !== "autorizada") return json({ error: "nota_nao_autorizada" }, 409);
        const r = await cancelarNfse(nota.ref, nota.ambiente, cfg.emissor_token, justificativa);
        const status = r.status === "cancelada" ? "cancelada" : r.status === "erro" ? "autorizada" : "cancelamento_pendente";
        await gravar(nota.id, { ...r, status }, { cancelada_por: userId, justificativa_cancelamento: justificativa });
        return json({ status, mensagem: r.mensagem ?? null });
      } catch (e) {
        if (e instanceof IntegracaoPendente) return json({ error: "integracao_pendente" }, 409);
        throw e;
      }
    }

    return json({ error: "acao_invalida" }, 400);
  } catch (e) {
    console.error("[emitir-nota-fiscal]", e);
    return json({ error: "falha_no_emissor" }, 500);
  }
});
