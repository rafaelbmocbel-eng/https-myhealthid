// Lembretes automáticos de agenda via WhatsApp (cron a cada 10min).
// 3 janelas: 24h antes (confirmação) | 2h antes (lembrete) | 1h depois (pós-sessão).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireInternal } from "../_shared/auth.ts";
import { registrarMensagemSaida } from "../_shared/registrar-saida.ts";
import { enviarWhatsapp } from "../_shared/enviar-whatsapp.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type AdminClient = ReturnType<typeof createClient>;

interface WhatsappAutomacaoConfig {
  auto_confirmacao_24h?: boolean;
  mensagem_confirmacao?: string | null;
  mensagem_lembrete_2h?: string | null;
  mensagem_pos_sessao?: string | null;
  mensagem_no_show?: string | null;
  gatilhos_ativos?: {
    confirmacao_24h?: boolean;
    lembrete_2h?: boolean;
    pos_sessao?: boolean;
    no_show_automatico?: boolean;
  } | null;
  no_show_perdoar_primeira?: boolean;
  no_show_so_com_pacote?: boolean;
}

interface PacienteInfo {
  pac: { nome: string | null; telefone: string };
  nome: string;
  hora: string;
  data: string;
}

interface AgendamentoBase {
  id: string;
  terapeuta_id: string;
  paciente_id: string;
  data_inicio: string;
}

function aplicar(template: string, nome: string, hora: string, data: string) {
  return (template || "")
    .replaceAll("{nome}", nome)
    .replaceAll("{horario}", hora)
    .replaceAll("{data}", data);
}

async function registrarEnvio(admin: AdminClient, terapeuta_id: string, paciente_id: string | null, telefone: string, mensagem: string) {
  // Cria a conversa se não existir, para o lembrete aparecer no chat e o
  // paciente entrar na lista do Zap mesmo sem ter respondido antes.
  await registrarMensagemSaida(admin, {
    terapeuta_id, paciente_id, telefone, conteudo: mensagem, origem: "auto_reminder",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try { requireInternal(req); } catch (r) { return r as Response; }
  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const now = Date.now();
    let enviados24 = 0, enviados2h = 0, enviadosPos = 0, noShows = 0;

    // Cache de configurações por terapeuta
    const cfgCache = new Map<string, WhatsappAutomacaoConfig | null>();
    async function getCfg(tid: string): Promise<WhatsappAutomacaoConfig | null> {
      if (cfgCache.has(tid)) return cfgCache.get(tid) ?? null;
      const { data } = await admin.from("whatsapp_automacoes")
        .select("auto_confirmacao_24h, mensagem_confirmacao, mensagem_lembrete_2h, mensagem_pos_sessao, mensagem_no_show, gatilhos_ativos, no_show_perdoar_primeira, no_show_so_com_pacote")
        .eq("terapeuta_id", tid).maybeSingle();
      let cfg = data as WhatsappAutomacaoConfig | null;
      // Profissional de clínica sem automação própria segue a configuração do administrador da clínica.
      if (!cfg) {
        const { data: membro } = await admin.from("clinica_membros").select("clinica_id")
          .eq("user_id", tid).eq("status", "ativo").limit(1).maybeSingle();
        const clinicaId = (membro as { clinica_id?: string } | null)?.clinica_id;
        if (clinicaId) {
          const { data: clinica } = await admin.from("clinicas").select("dono_user_id").eq("id", clinicaId).maybeSingle();
          const dono = (clinica as { dono_user_id?: string } | null)?.dono_user_id;
          if (dono && dono !== tid) {
            const { data: doDono } = await admin.from("whatsapp_automacoes")
              .select("auto_confirmacao_24h, mensagem_confirmacao, mensagem_lembrete_2h, mensagem_pos_sessao, mensagem_no_show, gatilhos_ativos, no_show_perdoar_primeira, no_show_so_com_pacote")
              .eq("terapeuta_id", dono).maybeSingle();
            cfg = doDono as WhatsappAutomacaoConfig | null;
          }
        }
      }
      cfgCache.set(tid, cfg);
      return cfg;
    }

    async function processarPaciente(ag: AgendamentoBase): Promise<PacienteInfo | null> {
      const { data: pac } = await admin
        .from("pacientes")
        .select("nome, telefone, ativo")
        .eq("id", ag.paciente_id).maybeSingle();
      // Sem telefone, ou removido/inativado dos clientes → não envia automática.
      if (!pac?.telefone || (pac as { ativo?: boolean }).ativo === false) return null;
      const dt = new Date(ag.data_inicio);
      return {
        pac,
        nome: pac.nome?.split(" ")[0] || "",
        hora: dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }),
        data: dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }),
      };
    }

    // ── JANELA 1: 24h ± 30min — confirmação
    {
      const start = new Date(now + 23.5 * 3600000).toISOString();
      const end   = new Date(now + 24.5 * 3600000).toISOString();
      const { data: ags } = await admin.from("agendamentos")
        .select("id, terapeuta_id, paciente_id, data_inicio, confirmacao_enviada_em, status")
        .gte("data_inicio", start).lte("data_inicio", end)
        .in("status", ["confirmado", "pendente", "agendado", "confirmacao_pendente"])
        .is("confirmacao_enviada_em", null);
      for (const ag of ags || []) {
        const cfg = await getCfg(ag.terapeuta_id);
        // O interruptor da tela ("Confirmação 24h") manda: desligado = não envia.
        // Antes a coluna legada auto_confirmacao_24h (sempre true) mantinha o
        // envio ligado mesmo com o interruptor desligado.
        if (cfg?.gatilhos_ativos?.confirmacao_24h === false) continue;
        const info = await processarPaciente(ag);
        if (!info) continue;
        const msg = aplicar(cfg?.mensagem_confirmacao || "Olá {nome}! Confirmando sua sessão amanhã às {horario}. Responda SIM para confirmar ou diga se prefere reagendar.", info.nome, info.hora, info.data);
        const ok = await enviarWhatsapp(admin, ag.terapeuta_id, info.pac.telefone, msg,
          { modelo: { chave: "confirmacao_24h", params: [info.nome, info.data, info.hora] } });
        if (ok) {
          await admin.from("agendamentos").update({
            confirmacao_enviada_em: new Date().toISOString(),
            status: ag.status === "agendado" ? "confirmacao_pendente" : ag.status,
          }).eq("id", ag.id);
          await registrarEnvio(admin, ag.terapeuta_id, ag.paciente_id, info.pac.telefone, msg);
          enviados24++;
        }
      }
    }

    // ── JANELA 2: 2h ± 30min — lembrete final
    {
      const start = new Date(now + 1.5 * 3600000).toISOString();
      const end   = new Date(now + 2.5 * 3600000).toISOString();
      const { data: ags } = await admin.from("agendamentos")
        .select("id, terapeuta_id, paciente_id, data_inicio, lembrete_2h_enviado_em, status")
        .gte("data_inicio", start).lte("data_inicio", end)
        .in("status", ["confirmado", "pendente", "agendado", "confirmacao_pendente"])
        .is("lembrete_2h_enviado_em", null);
      for (const ag of ags || []) {
        const cfg = await getCfg(ag.terapeuta_id);
        // Mesma regra da tela: só desliga se o interruptor estiver desligado.
        if (cfg?.gatilhos_ativos?.lembrete_2h === false) continue;
        const info = await processarPaciente(ag);
        if (!info) continue;
        const msg = aplicar(cfg?.mensagem_lembrete_2h || "Oi {nome}! Lembrete: sua sessão é hoje às {horario}. Te espero!", info.nome, info.hora, info.data);
        const ok = await enviarWhatsapp(admin, ag.terapeuta_id, info.pac.telefone, msg,
          { modelo: { chave: "lembrete_2h", params: [info.nome, info.hora] } });
        if (ok) {
          await admin.from("agendamentos").update({ lembrete_2h_enviado_em: new Date().toISOString() }).eq("id", ag.id);
          await registrarEnvio(admin, ag.terapeuta_id, ag.paciente_id, info.pac.telefone, msg);
          enviados2h++;
        }
      }
    }

    // ── JANELA 3: 1h depois — pós-sessão
    {
      const start = new Date(now - 2 * 3600000).toISOString();
      const end   = new Date(now - 1 * 3600000).toISOString();
      const { data: ags } = await admin.from("agendamentos")
        .select("id, terapeuta_id, paciente_id, data_fim, pos_sessao_enviado_em, status")
        .gte("data_fim", start).lte("data_fim", end)
        .in("status", ["confirmado", "concluido", "realizado"])
        .is("pos_sessao_enviado_em", null);
      for (const ag of ags || []) {
        const cfg = await getCfg(ag.terapeuta_id);
        if (!(cfg?.gatilhos_ativos?.pos_sessao)) continue;
        const info = await processarPaciente({ ...ag, data_inicio: ag.data_fim });
        if (!info) continue;
        const msg = aplicar(cfg?.mensagem_pos_sessao || "Oi {nome}! Como você está se sentindo após nossa sessão?", info.nome, info.hora, info.data);
        const ok = await enviarWhatsapp(admin, ag.terapeuta_id, info.pac.telefone, msg);
        if (ok) {
          await admin.from("agendamentos").update({ pos_sessao_enviado_em: new Date().toISOString() }).eq("id", ag.id);
          await registrarEnvio(admin, ag.terapeuta_id, ag.paciente_id, info.pac.telefone, msg);
          enviadosPos++;
        }
      }
    }

    // ── JANELA 4: T+10min a T+30min — no-show automático
    // Se o paciente não confirmou nem cancelou, marca como 'falta',
    // incrementa o pacote (sessão contabilizada) e avisa pelo WhatsApp.
    {
      const start = new Date(now - 30 * 60000).toISOString();
      const end   = new Date(now - 10 * 60000).toISOString();
      const { data: ags } = await admin.from("agendamentos")
        .select("id, terapeuta_id, paciente_id, data_inicio, status, no_show_processado_em, confirmado_pelo_paciente_em")
        .gte("data_inicio", start).lte("data_inicio", end)
        .in("status", ["agendado", "confirmacao_pendente"])
        .is("no_show_processado_em", null)
        .is("confirmado_pelo_paciente_em", null);
      for (const ag of ags || []) {
        const cfg = await getCfg(ag.terapeuta_id);
        if (!(cfg?.gatilhos_ativos?.no_show_automatico)) continue;
        const info = await processarPaciente(ag);
        if (!info) continue;

        // Exceção 1: só com pacote ativo
        const { data: pac } = await admin.from("pacotes_sessoes")
          .select("id, sessoes_utilizadas, total_sessoes")
          .eq("paciente_id", ag.paciente_id)
          .eq("terapeuta_id", ag.terapeuta_id)
          .eq("status", "ativo")
          .order("created_at", { ascending: true })
          .limit(1).maybeSingle();
        if (cfg.no_show_so_com_pacote && !pac) continue;

        // Exceção 2: perdoar primeira falta do paciente
        let perdoada = false;
        if (cfg.no_show_perdoar_primeira) {
          const { count } = await admin.from("agendamentos")
            .select("id", { count: "exact", head: true })
            .eq("paciente_id", ag.paciente_id)
            .eq("terapeuta_id", ag.terapeuta_id)
            .eq("status", "faltou")
            .not("no_show_processado_em", "is", null);
          if ((count || 0) === 0) perdoada = true;
        }

        const obsTxt = perdoada
          ? "No-show automático: primeira falta — perdoada (não contabilizada)."
          : "No-show automático: paciente não confirmou nem cancelou em até 2h.";

        await admin.from("agendamentos").update({
          status: "faltou",
          no_show_processado_em: new Date().toISOString(),
          observacoes: obsTxt,
        }).eq("id", ag.id);

        if (!perdoada && pac && pac.sessoes_utilizadas < pac.total_sessoes) {
          await admin.from("pacotes_sessoes").update({
            sessoes_utilizadas: pac.sessoes_utilizadas + 1,
            updated_at: new Date().toISOString(),
          }).eq("id", pac.id);
        }

        const msgBase = perdoada
          ? "Oi {nome}, notamos que você não compareceu à sessão de hoje às {horario}. Como é sua primeira ausência, não vamos contabilizar — mas combinamos avisar com pelo menos 2h de antecedência, ok? 💙"
          : (cfg.mensagem_no_show || "Oi {nome}, notamos que você não compareceu nem avisou sobre a sessão de hoje às {horario}. Conforme combinado, sessões não canceladas com 2h de antecedência são contabilizadas. Se houve algum imprevisto, fale com a gente. 💙");
        const msg = aplicar(msgBase, info.nome, info.hora, info.data);
        const ok = await enviarWhatsapp(admin, ag.terapeuta_id, info.pac.telefone, msg);
        if (ok) {
          await registrarEnvio(admin, ag.terapeuta_id, ag.paciente_id, info.pac.telefone, msg);
        }

        await admin.from("notificacoes").insert({
          terapeuta_id: ag.terapeuta_id,
          tipo: "no_show_automatico",
          titulo: perdoada ? "🟡 Falta perdoada (primeira)" : "⚠️ Falta registrada automaticamente",
          descricao: `${info.pac.nome || "Paciente"} não compareceu à sessão de ${info.data} ${info.hora}. ${perdoada ? "Não contabilizada (primeira falta)." : "Sessão contabilizada."}`,
          rota: `/agenda`,
          metadata: { agendamento_id: ag.id, paciente_id: ag.paciente_id, perdoada },
        });
        noShows++;
      }
    }

    // ── JANELA 5: 24h depois — NPS (0–10). OPT-IN explícito (=== true) e no
    // máximo 1 pergunta por cliente a cada 30 dias. A nota respondida no Zap
    // é capturada pelo webhook em nps_respostas.
    let enviadosNps = 0;
    {
      const start = new Date(now - 25 * 3600000).toISOString();
      const end   = new Date(now - 24 * 3600000).toISOString();
      const { data: ags } = await admin.from("agendamentos")
        .select("id, terapeuta_id, paciente_id, data_fim, status")
        .gte("data_fim", start).lte("data_fim", end)
        .in("status", ["confirmado", "concluido", "realizado"]);
      for (const ag of ags || []) {
        const cfg = await getCfg(ag.terapeuta_id);
        if (cfg?.gatilhos_ativos?.nps_pos_sessao !== true) continue;
        const { count: jaPerguntou } = await admin.from("agente_disparos")
          .select("id", { count: "exact", head: true })
          .eq("paciente_id", ag.paciente_id)
          .eq("gatilho", "nps_pos_sessao")
          .gte("created_at", new Date(now - 30 * 86400000).toISOString());
        if ((jaPerguntou || 0) > 0) continue;
        const info = await processarPaciente({ ...ag, data_inicio: ag.data_fim });
        if (!info) continue;
        const msg = aplicar(
          "Oi {nome}! De 0 a 10, o quanto você recomendaria meu atendimento para um amigo ou familiar? É só responder com o número 🙏",
          info.nome, info.hora, info.data,
        );
        const ok = await enviarWhatsapp(admin, ag.terapeuta_id, info.pac.telefone, msg);
        if (ok) {
          await registrarEnvio(admin, ag.terapeuta_id, ag.paciente_id, info.pac.telefone, msg);
          enviadosNps++;
        }
        await admin.from("agente_disparos").insert({
          terapeuta_id: ag.terapeuta_id, paciente_id: ag.paciente_id,
          gatilho: "nps_pos_sessao", ref_id: ag.id, conteudo: msg,
          status: ok ? "enviado" : "erro",
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, enviados24, enviados2h, enviadosPos, noShows, enviadosNps }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[auto-confirm] erro:", e);
    const message = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
