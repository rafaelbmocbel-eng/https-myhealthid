import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const respostaInvalida = { valido: false };

// Página pública do convite: quem recebe o link ainda não tem conta. Devolve só o primeiro nome de quem convidou,
// o profissional dono do cadastro e quanto a pessoa convidada ganha. Nunca sobrenome, telefone nem e-mail.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const { codigo } = await req.json();
    if (typeof codigo !== "string" || codigo.length < 4 || codigo.length > 12) {
      return json(respostaInvalida);
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data, error } = await supabaseAdmin.rpc("bonus_convite_resolver", { p_codigo: codigo });
    if (error || !data || data.valido !== true) return json(respostaInvalida);

    return json({
      valido: true,
      primeiro_nome: data.primeiro_nome,
      slug: data.slug,
      bonus_convidado: data.bonus_convidado,
    });
  } catch {
    return json(respostaInvalida);
  }
});
