// Visão da equipe: junta a avaliação atual de cada área (fisio, nutri, psico...) de um cliente numa síntese única.
// Lê as notas com o token de quem pediu, então a regra de acesso do banco (equipe que cuida do cliente) vale aqui.
// Só devolve o rascunho: quem salva no prontuário é o profissional, depois de revisar.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { logUsoIA } from "../_shared/log-ia.ts";

const MAX_AVALIACOES = 12;
const MAX_CHARS_POR_AVALIACAO = 6_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const listaTexto = { type: "array", items: { type: "string" } };

const TOOL = {
  type: "function",
  function: {
    name: "visao_da_equipe",
    description: "Síntese interdisciplinar das avaliações atuais de cada área sobre o mesmo cliente.",
    parameters: {
      type: "object",
      properties: {
        resumo_integrado: { type: "string", description: "3 a 6 frases: quem é o cliente e o quadro visto pela equipe inteira." },
        problemas_em_comum: {
          type: "array",
          description: "Problemas que aparecem em mais de uma área (ou que ligam as áreas: ex. sono ruim na psico e dor que piora à noite na fisio).",
          items: { type: "object", properties: { problema: { type: "string" }, areas: listaTexto }, required: ["problema", "areas"] },
        },
        achados_exclusivos: {
          type: "array",
          description: "O que só uma área viu e as outras precisam saber.",
          items: { type: "object", properties: { area: { type: "string" }, achado: { type: "string" } }, required: ["area", "achado"] },
        },
        conflitos: {
          type: "array",
          description: "Condutas ou orientações que se contradizem ou competem entre áreas (ex. carga de treino x restrição calórica). Vazio se não houver.",
          items: { type: "object", properties: { descricao: { type: "string" }, areas: listaTexto, sugestao: { type: "string" } }, required: ["descricao", "areas"] },
        },
        prioridades: {
          type: "array",
          description: "Até 5 prioridades da equipe, em ordem, com a área que conduz cada uma.",
          items: { type: "object", properties: { prioridade: { type: "string" }, area_responsavel: { type: "string" }, justificativa: { type: "string" } }, required: ["prioridade", "area_responsavel"] },
        },
        alertas: { ...listaTexto, description: "Red flags de qualquer área que a equipe toda precisa ver." },
        areas_a_considerar: {
          type: "array",
          description: "Áreas que ainda NÃO avaliaram e poderiam ajudar, com o motivo tirado das avaliações. Só sugestão para a equipe decidir.",
          items: { type: "object", properties: { area: { type: "string" }, motivo: { type: "string" } }, required: ["area", "motivo"] },
        },
      },
      required: ["resumo_integrado", "problemas_em_comum", "achados_exclusivos", "conflitos", "prioridades", "alertas"],
    },
  },
};

const SISTEMA = `Você apoia uma equipe de saúde interdisciplinar. Recebe a avaliação ATUAL de cada área sobre o mesmo cliente e escreve a visão da equipe, em PT-BR.
Regras:
- Use só o que está nas avaliações. Não invente achados, exames, diagnósticos ou condutas.
- Cite a área de origem de cada informação.
- Não decida pela equipe: aponte convergências, lacunas, conflitos e prioridades para os profissionais revisarem.
- Respeite o escopo de cada profissão; não atribua a uma área conduta que não é dela.
- Se só uma área avaliou, diga isso no resumo e deixe vazio o que depende de comparar áreas.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    let token: string;
    try { ({ token } = await requireUser(req)); } catch (r) { return r as Response; }

    const { pacienteId, fontes } = await req.json();
    if (typeof pacienteId !== "string" || !Array.isArray(fontes) || fontes.length === 0) {
      return json({ error: "Informe o cliente e as avaliações." }, 400);
    }
    const areaPorNota = new Map<string, string>();
    for (const f of fontes.slice(0, MAX_AVALIACOES)) {
      if (f && typeof f.notaId === "string") areaPorNota.set(f.notaId, String(f.area ?? "Profissional").slice(0, 60));
    }
    if (areaPorNota.size === 0) return json({ error: "Nenhuma avaliação válida." }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: notas, error } = await db
      .from("notas_prontuario")
      .select("id, paciente_id, titulo, descricao, created_at")
      .in("id", [...areaPorNota.keys()])
      .eq("paciente_id", pacienteId);
    if (error) throw error;
    if (!notas?.length) return json({ error: "Avaliações não encontradas ou sem acesso." }, 404);

    const blocos = notas
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((n) => {
        const data = new Date(n.created_at).toLocaleDateString("pt-BR");
        const texto = String(n.descricao ?? "").slice(0, MAX_CHARS_POR_AVALIACAO);
        return `### ÁREA: ${areaPorNota.get(n.id)} — ${n.titulo} (${data})\n${texto}`;
      })
      .join("\n\n");

    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) return json({ error: "IA indisponível no momento." }, 503);

    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(110_000),
      headers: { Authorization: `Bearer ${geminiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemini-2.5-flash",
        temperature: 0,
        reasoning_effort: "low",
        messages: [
          { role: "system", content: SISTEMA },
          { role: "user", content: `AVALIAÇÕES ATUAIS DE CADA ÁREA (${notas.length}):\n\n${blocos}` },
        ],
        tools: [TOOL],
        tool_choice: { type: "function", function: { name: "visao_da_equipe" } },
      }),
    });
    if (!res.ok) {
      console.warn(`[visao-equipe] Gemini ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
      return json({ error: res.status === 429 ? "A IA está ocupada. Tente de novo em 1 minuto." : "A IA não respondeu. Tente de novo." }, 502);
    }
    const data = await res.json();
    await logUsoIA("visao-equipe", "gemini-2.5-flash", data?.usage);
    const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    if (!args) return json({ error: "A IA não devolveu a síntese. Tente de novo." }, 502);
    return json({ visao: JSON.parse(args), fontes: notas.map((n) => ({ notaId: n.id, area: areaPorNota.get(n.id) })) });
  } catch (err) {
    if (err instanceof Response) return err;
    console.error("[visao-equipe]", err);
    return json({ error: "Erro ao gerar a visão da equipe." }, 500);
  }
});
