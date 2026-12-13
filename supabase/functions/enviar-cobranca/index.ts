// Envia ao cliente, pelo WhatsApp, a cobrança de uma venda pendente com o Pix e o link de cartão da clínica
// (ou do profissional, quando ele atende sozinho). Só cobra venda que quem chama consegue ler (RLS).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { enviarWhatsapp, remetenteWhatsapp } from "../_shared/enviar-whatsapp.ts";
import { registrarMensagemSaida } from "../_shared/registrar-saida.ts";

interface Venda {
  id: string; numero: number | null; servico: string; valor_total: number | string; status: string;
  paciente_id: string | null; cliente_nome: string | null; terapeuta_id: string; clinica_id: string | null;
}
interface DadosCobranca { pix_chave: string | null; pix_tipo: string | null; pix_nome: string | null; link_cartao: string | null }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function reais(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function textoDaCobranca(venda: Venda, dados: DadosCobranca): string {
  const primeiroNome = (venda.cliente_nome || "").trim().split(/\s+/)[0];
  const linhas = [
    `Olá${primeiroNome ? ` ${primeiroNome}` : ""}! Segue o pagamento de *${venda.servico}*: *${reais(Number(venda.valor_total) || 0)}*.`,
  ];
  if (dados.pix_chave) {
    linhas.push("", `*Pix*${dados.pix_tipo ? ` (${dados.pix_tipo})` : ""}: ${dados.pix_chave}`);
    if (dados.pix_nome) linhas.push(`Favorecido: ${dados.pix_nome}`);
  }
  if (dados.link_cartao) linhas.push("", `*Cartão*: ${dados.link_cartao}`);
  linhas.push("", `Referência: venda nº ${venda.numero ?? venda.id.slice(0, 8)}. Depois de pagar, é só mandar o comprovante por aqui.`);
  return linhas.join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  let token: string;
  try { ({ token } = await requireUser(req)); } catch (r) { return r as Response; }

  try {
    const { venda_id, telefone: telefoneInformado } = await req.json() as { venda_id?: string; telefone?: string };
    if (!venda_id) return json({ error: "venda_id obrigatório" }, 400);

    const comoUsuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: vendaLida } = await comoUsuario.from("vendas")
      .select("id, numero, servico, valor_total, status, paciente_id, cliente_nome, terapeuta_id, clinica_id")
      .eq("id", venda_id).maybeSingle();
    const venda = vendaLida as Venda | null;
    if (!venda) return json({ error: "sem_acesso" }, 403);
    if (venda.status !== "pendente") return json({ error: "venda_nao_pendente" }, 409);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    let dados: DadosCobranca | null = null;
    if (venda.clinica_id) {
      const { data } = await admin.from("clinicas")
        .select("pix_chave, pix_tipo, pix_nome, link_cartao").eq("id", venda.clinica_id).maybeSingle();
      dados = data as DadosCobranca | null;
    } else {
      const { data } = await admin.from("funil_config")
        .select("pix_chave, pix_tipo, pix_nome, link_cartao").eq("terapeuta_id", venda.terapeuta_id)
        .or("pix_chave.not.is.null,link_cartao.not.is.null").limit(1).maybeSingle();
      dados = data as DadosCobranca | null;
    }
    if (!dados?.pix_chave && !dados?.link_cartao) return json({ error: "sem_dados_cobranca" }, 422);

    let telefone = String(telefoneInformado || "").replace(/\D/g, "");
    if (!telefone && venda.paciente_id) {
      const { data: pac } = await admin.from("pacientes").select("telefone").eq("id", venda.paciente_id).maybeSingle();
      telefone = String((pac as { telefone?: string } | null)?.telefone || "").replace(/\D/g, "");
    }

    const mensagem = textoDaCobranca(venda, dados);
    let enviado = false;
    if (telefone) {
      enviado = await enviarWhatsapp(admin, venda.terapeuta_id, telefone, mensagem, { manual: true });
      if (enviado) {
        const remetente = await remetenteWhatsapp(admin, venda.terapeuta_id);
        await registrarMensagemSaida(admin, {
          terapeuta_id: remetente?.id ?? venda.terapeuta_id, paciente_id: venda.paciente_id,
          telefone, conteudo: mensagem, origem: "cobranca",
        });
        await admin.from("vendas").update({ cobranca_enviada_em: new Date().toISOString() }).eq("id", venda.id);
      }
    }
    return json({ enviado, mensagem, telefone: telefone || null });
  } catch (e) {
    console.error("[enviar-cobranca]", e);
    return json({ error: "falha_ao_enviar" }, 500);
  }
});
