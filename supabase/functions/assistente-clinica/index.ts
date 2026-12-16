// Assistente virtual da agenda: da equipe da clínica (administrador e recepção) e de cada profissional, que só mexe na própria agenda.
// Tudo roda com o login de quem pediu: o banco confere o papel, a clínica (ou o dono da agenda) e cada horário. A IA (Gemini leve) só entende o pedido,
// chama ferramentas de leitura e PREPARA uma proposta de marcação. A consulta só nasce quando a pessoa confirma no cartão,
// por uma função própria do banco, chamada direto pela tela e que não passa por aqui.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { logUsoIA } from "../_shared/log-ia.ts";
import {
  type ChamarModelo,
  type Contexto,
  type Escopo,
  limparHistorico,
  type MembroDaEquipe,
  MODELO_DO_ASSISTENTE,
  recusaDoPedido,
  rodarAssistente,
  type Rpc,
  type Setor,
} from "../_shared/assistente-clinica.ts";

const MAX_LETRAS_DO_PEDIDO = 2000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const chamarGemini: ChamarModelo = async (mensagens, ferramentas) => {
  const chave = Deno.env.get("GEMINI_API_KEY");
  if (!chave) throw new Error("GEMINI_API_KEY ausente");
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(40_000),
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODELO_DO_ASSISTENTE,
      temperature: 0.2,
      messages: mensagens,
      tools: ferramentas,
      tool_choice: "auto",
    }),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text().catch(() => "")).slice(0, 150)}`);
  const j = await r.json();
  return { mensagem: j?.choices?.[0]?.message, uso: j?.usage };
};

async function carregarContexto(db: ReturnType<typeof createClient>, escopo: Escopo): Promise<Contexto> {
  // O profissional não vê a equipe: só precisa dos nomes dos setores para escrever o que o banco devolve (quem atende sozinho não tem setor).
  if (escopo === "proprio") {
    const { data } = await db.from("clinica_locais").select("id, nome").eq("ativo", true).order("nome");
    const setoresDele: Setor[] = (data ?? []).map((s: { id: string; nome: string }) => ({ id: s.id, nome: s.nome }));
    return { agora: new Date(), equipe: [], setores: setoresDele, escopo };
  }
  const [equipe, setores] = await Promise.all([
    db.rpc("minha_clinica_equipe"),
    db.from("clinica_locais").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const membros = Array.isArray((equipe.data as { membros?: unknown } | null)?.membros)
    ? ((equipe.data as { membros: Record<string, unknown>[] }).membros)
    : [];
  const profissionais: MembroDaEquipe[] = membros
    .filter((m) => (m.papel === "dono" || m.papel === "profissional") && typeof m.user_id === "string")
    .map((m) => ({
      id: String(m.user_id),
      nome: typeof m.nome === "string" && m.nome ? m.nome : "Sem nome",
      papel: String(m.papel),
    }));
  const listaDeSetores: Setor[] = (setores.data ?? []).map((s: { id: string; nome: string }) => ({ id: s.id, nome: s.nome }));
  return { agora: new Date(), equipe: profissionais, setores: listaDeSetores, escopo };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  let token: string;
  try { ({ token } = await requireUser(req)); } catch (r) { return r as Response; }

  let corpo: { mensagem?: unknown; historico?: unknown; escopo?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return json({ error: "Escreva o que você precisa." }, 400);
  }
  const mensagem = typeof corpo.mensagem === "string" ? corpo.mensagem.trim() : "";
  if (!mensagem) return json({ error: "Escreva o que você precisa." }, 400);
  if (mensagem.length > MAX_LETRAS_DO_PEDIDO) return json({ error: `Escreva com até ${MAX_LETRAS_DO_PEDIDO} letras.` }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const rpc: Rpc = async (nome, parametros) => {
    const { data, error } = await db.rpc(nome, parametros);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  };

  // O pedido é aberto antes de qualquer chamada à IA: é ele que confere o papel, aplica o teto da clínica e deixa o registro.
  // Quem pode usar os dois escopos (o administrador que também atende) escolhe na tela; sem escolha vale o padrão do banco.
  const escolhido = corpo.escopo === "clinica" || corpo.escopo === "proprio" ? corpo.escopo : null;
  const aberto = await db.rpc("assistente_iniciar_pedido", { p_mensagem: mensagem, p_escopo: escolhido });
  if (aberto.error) {
    const recusa = recusaDoPedido({ code: aberto.error.code, message: aberto.error.message });
    if (recusa.status >= 500) console.error("[assistente-clinica] abrir pedido:", aberto.error.message);
    return json({ error: recusa.mensagem, codigo: recusa.codigo }, recusa.status);
  }
  const pedidoId = String((aberto.data as { pedido_id?: unknown } | null)?.pedido_id ?? "");
  const escopo: Escopo = (aberto.data as { escopo?: unknown } | null)?.escopo === "proprio" ? "proprio" : "clinica";
  if (!pedidoId) return json({ error: "Não consegui começar agora. Tente de novo." }, 500);

  const fechar = async (status: "respondido" | "erro", ferramentas: string[], entrada: number, saida: number, erro: string | null) => {
    const { error } = await db.rpc("assistente_finalizar_pedido", {
      p_pedido: pedidoId, p_status: status, p_ferramentas: ferramentas, p_tokens_entrada: entrada, p_tokens_saida: saida, p_erro: erro,
    });
    if (error) console.warn("[assistente-clinica] não fechou o pedido:", error.message);
  };

  try {
    const contexto = await carregarContexto(db, escopo);
    const r = await rodarAssistente({
      mensagem,
      historico: limparHistorico(corpo.historico),
      contexto,
      pedidoId,
      chamarModelo: chamarGemini,
      rpc,
    });
    await fechar(r.falhou ? "erro" : "respondido", r.ferramentas, r.tokensEntrada, r.tokensSaida, r.erro);
    await logUsoIA("assistente-clinica", MODELO_DO_ASSISTENTE, { prompt_tokens: r.tokensEntrada, completion_tokens: r.tokensSaida });
    return json({ resposta: r.resposta, acoes: r.propostas, falhou: r.falhou });
  } catch (err) {
    console.error("[assistente-clinica]", err);
    await fechar("erro", [], 0, 0, `interno: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300));
    return json({ error: "O assistente não conseguiu responder agora. Tente de novo." }, 500);
  }
});
