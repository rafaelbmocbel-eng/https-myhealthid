// deploy trigger 2026-07-04
import { requireUser } from "../_shared/auth.ts";
import { logUsoIA } from "../_shared/log-ia.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ──────────────────────────────────────────────────────────────────
// TRANSCRIÇÃO VIA GROQ (Whisper) — caminho infalível de formato
// ──────────────────────────────────────────────────────────────────
// O Gemini recusa o webm/opus (Android) e é instável com o mp4/AAC (iOS). O
// Whisper do Groq aceita TODOS esses containers direto (webm, mp4, m4a, ogg,
// wav, mp3), então transcreve o áudio do jeito que o celular gravou — sem exigir
// conversão frágil no aparelho. Recebe o áudio em base64 (como já trafega hoje),
// remonta o arquivo e envia como multipart. Retorna a transcrição ou null (para
// o chamador cair no fallback do Gemini). Tier gratuito do Groq cobre este uso.
// Limite de tamanho do Whisper no Groq (25 MB). Acima disso a API recusa —
// então nem tentamos (evita gastar memória/tempo à toa).
const GROQ_MAX_BYTES = 25 * 1024 * 1024;

// Núcleo da transcrição: recebe os BYTES já prontos (Uint8Array). Preferido para
// áudio vindo do storage (signedUrl), pois evita o ciclo base64→string→bytes que
// duplicava o arquivo na memória e derrubava o worker (erro 546) em áudios longos.
async function transcreverComGroqBytes(
  bytes: Uint8Array,
  mime: string,
  apiKey: string,
): Promise<string | null> {
  try {
    if (bytes.length > GROQ_MAX_BYTES) {
      console.warn(`[voice-assessment] Áudio ${(bytes.length / 1048576).toFixed(1)}MB acima do limite do Groq (25MB) — pulando.`);
      return null;
    }
    const cleanMime = (mime || "audio/webm").split(";")[0].toLowerCase().trim();
    const ext = cleanMime.includes("mp4") || cleanMime.includes("m4a") || cleanMime.includes("aac") ? "m4a"
      : cleanMime.includes("mpeg") || cleanMime.includes("mp3") ? "mp3"
      : cleanMime.includes("wav") ? "wav"
      : cleanMime.includes("ogg") ? "ogg"
      : "webm";

    const form = new FormData();
    form.append("file", new File([bytes], `audio.${ext}`, { type: cleanMime }));
    // whisper-large-v3-turbo: rápido, ótimo em PT-BR e disponível no tier grátis.
    form.append("model", "whisper-large-v3-turbo");
    form.append("language", "pt");
    form.append("response_format", "text");

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120_000);
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const t = await res.text().catch(() => "");
      console.warn(`[voice-assessment] Groq falhou (${res.status}): ${t.slice(0, 200)}`);
      return null;
    }
    const txt = (await res.text()).trim();
    return txt.length > 0 ? txt : null;
  } catch (err) {
    console.warn("[voice-assessment] Groq erro:", err);
    return null;
  }
}

// Converte bytes → base64 em blocos (sem estourar a pilha). Usado só quando o
// Gemini (fallback) precisa do áudio inline e o arquivo é pequeno.
function bytesParaBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(binary);
}

// Wrapper que aceita base64 (caminho antigo: áudio curto enviado inline).
// Decodifica para bytes e delega ao núcleo.
async function transcreverComGroq(
  base64: string,
  mime: string,
  apiKey: string,
): Promise<string | null> {
  try {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return await transcreverComGroqBytes(bytes, mime, apiKey);
  } catch (err) {
    console.warn("[voice-assessment] Groq (base64) erro:", err);
    return null;
  }
}

// ──────────────────────────────────────────────────────────────────
// PERSONA CLÍNICA UNIFICADA — multidisciplinar baseada em evidência
// ──────────────────────────────────────────────────────────────────
const MULTIDISCIPLINARY_SYSTEM_PROMPT = `Você é o motor clínico do MY HEALTH ID. Integra raciocínio de fisioterapia musculoesquelética, neurociência da dor (IASP 2020), reabilitação esportiva, osteopatia, posturologia e medicina baseada em evidência.

REGRAS CLÍNICAS:
- Classifique dor: Nociceptiva (mecânica, EVA proporcional), Neuropática (queimação/choque/dermátomo), Nociplástica (difusa, desproporcional, central), ou Mista.
- Psicossociais (yellow flags): catastrofização, medo-evitação, ansiedade/depressão, baixa autoeficácia.
- Red flags obrigatórios: dor noturna progressiva, perda de peso inexplicada, déficit neurológico, trauma significativo, febre, incontinência esfincteriana.

DIRETRIZ DE TRATAMENTO — 3 fases:
1. Alívio/Proteção — modulação da dor, educação, mobilidade indolor.
2. Carga Progressiva — força, controle motor, capacidade tecidual.
3. Retorno Funcional — gestos específicos, critérios de alta.
Cada técnica DEVE ter: dosagem clínica concreta (séries×reps, intensidade, frequência), nível de evidência (A/B/C), e citar [n] do BANCO DE EVIDÊNCIA injetado quando aplicável.
Respeite janelas de cicatrização: muscular 3-8sem, tendão 6-26sem, ligamento 6-12sem.

COMPLETUDE (decisão do Rafael): a avaliação é o registro clínico do profissional — PRESERVE TODAS AS MINÚCIAS ditas na sessão. Não resuma o que foi relatado ou examinado: mantenha datas, lado (D/E), localização exata, intensidades (EVA), horários e padrões, gatilhos e alívios, medicamentos e doses, exames, cirurgias, testes especiais com resultado (+/−), graus de ADM, graus de força, medidas, hábitos, trabalho, esporte e objetivos do paciente. Prefira texto completo e organizado (tópicos) a frases genéricas.

EDIÇÃO DO PROFISSIONAL: a seção "CONDUTAS DO PROFISSIONAL" e os blocos "--- Edição do profissional (...) ---" foram escritos pelo próprio profissional e têm PRIORIDADE sobre o restante da transcrição. Incorpore-os no resumo, no quadro e nas hipóteses. As condutas ali escritas ("avaliar…", "tratar…", mobilização articular/neural, músculos, nervos, níveis vertebrais, disfunções) são o EIXO do plano — a diretriz SOMA o que o profissional indicou + a EVOLUÇÃO disso + o que a literatura acrescenta:
  1. Nenhuma conduta pode faltar — use os mesmos termos (ex.: "iliopsoas", "nervo femoral", "L1, L2 e L5"). Avaliações a fazer ("avaliar escoliose") entram na Fase 1 como técnica de avaliação com o teste/medida a usar (ex.: Adams, escoliômetro, radiografia se indicado) e dizem como o resultado muda o plano.
  2. Cada conduta EVOLUI pelas 3 fases, não fica só na Fase 1. Ex.: mobilização neural do femoral — Fase 1 deslizamento (slider) indolor; Fase 2 tensionamento (tensioner) + fortalecimento na amplitude ganha; Fase 3 integração no gesto esportivo. Músculo tratado manualmente na Fase 1 (ex.: iliopsoas, diafragma) vira alongamento ativo, controle motor e força na Fase 2, e é integrado ao gesto na Fase 3. Segmento vertebral mobilizado na Fase 1 vira estabilização segmentar/controle lombopélvico na Fase 2 e tolerância a carga/impacto na Fase 3.
  3. Nas técnicas derivadas, deixe explícita a ligação no nome ou na justificativa (ex.: "Progressão da mobilização neural do femoral — tensionamento"). Depois disso, COMPLETE com o que a literatura injetada recomenda para o caso, com dosagem e [n].
  4. Com as condutas do profissional, cada fase terá mais técnicas (4-8 por fase) — não corte técnicas para caber em um número pequeno. Os objetivos e critérios de progressão de cada fase também devem citar essas estruturas.

RESPONDA usando a função estruturada. Seja CLÍNICO e FIEL — não invente achados; marque como "Inferido" quando incerto. Todos os campos em Português Brasileiro (PT-BR). Códigos CID-10/CIF permanecem no formato original.`;

// ──────────────────────────────────────────────────────────────────
// SCHEMA DE SAÍDA
// ──────────────────────────────────────────────────────────────────
const TOOL_SCHEMA = {
  type: "function",
  function: {
    name: "generate_clinical_assessment",
    description: "Gera avaliação clínica multidisciplinar (SOAP + hipóteses diagnósticas + diretriz de tratamento em 3 fases)",
    parameters: {
      type: "object",
      properties: {
        transcricao: { type: "string", description: "Transcrição fiel do áudio em PT-BR (ou a transcrição original recebida)." },

        // ─── SOAP ───
        soap: {
          type: "object",
          description: "Estrutura SOAP padrão do prontuário",
          properties: {
            subjetivo: { type: "string", description: "Relato COMPLETO do paciente, sem resumir: queixa, início e mecanismo, evolução, localização e irradiação, intensidade (EVA atual/pior/melhor), padrão ao longo do dia, fatores de piora e melhora, tratamentos e medicamentos já feitos, exames, histórico relevante, rotina/trabalho/esporte, sono, emocional e objetivos. Mantenha todos os detalhes e números ditos, organizados em tópicos." },
            objetivo: { type: "string", description: "TODOS os achados objetivos mencionados, com os valores exatos: inspeção/postura, palpação (estrutura e lado), ADM em graus, força (0-5), testes especiais com resultado (+/−) e lado, testes funcionais, neurológico, medidas. Não omita nenhum achado dito. Se nada foi avaliado objetivamente, indicar." },
            avaliacao: { type: "string", description: "Raciocínio clínico da avaliação (até 6-8 linhas): síntese do quadro, tipo de dor, fatores contribuintes (físicos e psicossociais), severidade, irritabilidade e prognóstico. NÃO incluir hipóteses diagnósticas (vão em campo próprio) e NÃO copiar o subjetivo/objetivo — interprete-os." },
            plano: { type: "string", description: "Conduta proposta completa: o que foi feito na sessão, orientações dadas ao paciente, exercícios/tarefas para casa, frequência das sessões, reavaliação e encaminhamentos. Mantenha tudo o que foi dito." },
          },
          required: ["subjetivo", "objetivo", "avaliacao", "plano"],
        },

        resumo_clinico: { type: "string", description: "Síntese narrativa unificada (5-8 frases) integrando todas as lentes clínicas, citando os dados mais relevantes (números, lados, testes). SEMPRE em PT-BR." },
        queixa_principal: { type: "string", description: "Queixa principal do paciente em PT-BR. Ex: 'Dor cervical crônica com irradiação para membro superior direito'." },
        tempo_evolucao: { type: "string", description: "Tempo de evolução em PT-BR. Ex: '6 meses', '2 anos'." },
        mecanismo_lesao: { type: "string", description: "Mecanismo de lesão em PT-BR." },

        dor: {
          type: "object",
          properties: {
            localizacao: { type: "string" },
            intensidade_eva: { type: "number", description: "0-10" },
            tipo: { type: "string", description: "Nociceptiva, Neuropática, Nociplástica ou Mista (IASP 2020)" },
            fatores_agravantes: { type: "array", items: { type: "string" } },
            fatores_atenuantes: { type: "array", items: { type: "string" } },
            padrao_temporal: { type: "string" },
          },
          required: ["localizacao", "intensidade_eva", "tipo"],
        },

        funcionalidade: {
          type: "object",
          properties: {
            limitacoes_avds: { type: "array", items: { type: "string" } },
            limitacoes_trabalho: { type: "string" },
            limitacoes_esporte: { type: "string" },
            nivel_impacto: { type: "string", enum: ["Leve", "Moderado", "Severo", "Incapacitante"] },
          },
          required: ["nivel_impacto"],
        },

        fatores_psicossociais: {
          type: "object",
          properties: {
            catastrofizacao: { type: "string", enum: ["Ausente", "Leve", "Moderada", "Alta"] },
            medo_evitacao: { type: "string", enum: ["Ausente", "Leve", "Moderado", "Alto"] },
            qualidade_sono: { type: "string", enum: ["Boa", "Regular", "Ruim", "Muito Ruim"] },
            estresse: { type: "string", enum: ["Baixo", "Moderado", "Alto", "Muito Alto"] },
            observacoes: { type: "string" },
          },
          required: ["catastrofizacao", "medo_evitacao"],
        },

        red_flags: { type: "array", items: { type: "string" }, description: "Bandeiras vermelhas absolutas que exigem encaminhamento." },

        hipoteses_diagnosticas: {
          type: "array",
          items: {
            type: "object",
            properties: {
              diagnostico: { type: "string", description: "Nome do diagnóstico/hipótese em PT-BR. Ex: 'Radiculopatia cervical C6', 'Síndrome de dor miofascial'." },
              probabilidade: { type: "string", enum: ["Alta", "Moderada", "Baixa"] },
              evidencia: { type: "string", description: "Justificativa clínica + referência (autor/ano/diretriz). SEMPRE em PT-BR." },
              lente_clinica: {
                type: "string",
                enum: ["Fisioterapia", "Neurociência da Dor", "Reabilitação Esportiva", "Osteopatia", "Quiropraxia", "Posturologia", "Integrada"],
                description: "Qual abordagem sustenta principalmente esta hipótese."
              },
              cid_sugerido: { type: "string", description: "Código CID-10 mais provável. Ex: M54.2, G54.2, M47.8. Deixe vazio se incerto." },
            },
            required: ["diagnostico", "probabilidade", "evidencia", "lente_clinica"],
          },
        },

        // ─── CIF ───
        cif_codes: {
          type: "array",
          description: "Classificação Internacional de Funcionalidade (CIF/ICF). Categoria b/s/d/e + qualificador 0-4.",
          items: {
            type: "object",
            properties: {
              codigo: { type: "string", description: "Ex: b28013 (dor nas costas)" },
              categoria: { type: "string", enum: ["b", "s", "d", "e"], description: "b=função, s=estrutura, d=atividade, e=ambiental" },
              descricao: { type: "string" },
              qualificador: { type: "number", description: "0=sem problema, 4=problema completo" },
            },
            required: ["codigo", "categoria", "descricao", "qualificador"],
          },
        },

        // ─── DIRETRIZ DE TRATAMENTO ───
        diretriz_tratamento: {
          type: "object",
          description: "Diretriz em 3 fases, baseada na LITERATURA INJETADA. Cada técnica DEVE citar [n] do banco de evidências quando aplicável, com dosagem clínica concreta (séries x reps, tempo, intensidade) e critérios objetivos de progressão.",
          properties: {
            fase_1_alivio: {
              type: "object",
              description: "Fase 1 — Alívio / Proteção / Modulação da dor. Foco: down-regulation, controle inflamatório, educação em dor, mobilidade indolor.",
              properties: {
                duracao_semanas: { type: "string", description: "Ex: '1-2 semanas' ou '7-14 dias'." },
                objetivos: { type: "array", items: { type: "string" }, description: "3-5 metas mensuráveis (ex: EVA ≤ 3, sono ≥ 6h, retomar AVDs leves)." },
                tecnicas: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      tecnica: { type: "string", description: "Nome da intervenção (ex: 'Terapia manual oscilatória grau I-II em segmento sintomático')." },
                      dosagem: { type: "string", description: "Dosagem CLÍNICA explícita: séries x reps, tempo, intensidade, frequência semanal. Ex: '3x10, 30s isometria, 2x/sem'." },
                      justificativa: { type: "string", description: "Por que esta técnica nesta fase. SEMPRE cite [n] das referências injetadas quando aplicável (ex: 'reduz sensibilização central [3,7]')." },
                      nivel_evidencia: { type: "string", enum: ["A", "B", "C"] },
                      lente_clinica: { type: "string", description: "Fisioterapia | Neurociência da Dor | Osteopatia | Quiropraxia | Posturologia | Reabilitação Esportiva | Integrada." },
                      conduta_profissional: { type: "boolean", description: "true se a técnica é uma conduta escrita pelo profissional em CONDUTAS DO PROFISSIONAL / Edição do profissional, ou a evolução direta de uma delas nesta fase. false para o que veio só da literatura." },
                    },
                    required: ["tecnica", "dosagem", "justificativa", "nivel_evidencia", "lente_clinica"],
                  },
                },
                criterios_progressao: { type: "array", items: { type: "string" }, description: "Critérios OBJETIVOS para passar à Fase 2 (ex: EVA ≤ 3 sustentado por 5 dias, ADM funcional, ausência de sintomas neurológicos)." },
              },
              required: ["objetivos", "tecnicas", "criterios_progressao"],
            },
            fase_2_carga: {
              type: "object",
              description: "Fase 2 — Carga progressiva / Recondicionamento. Foco: força, controle motor, capacidade de carga tecidual progressiva.",
              properties: {
                duracao_semanas: { type: "string", description: "Ex: '3-6 semanas'." },
                objetivos: { type: "array", items: { type: "string" } },
                tecnicas: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      tecnica: { type: "string" },
                      dosagem: { type: "string", description: "Ex: '4x6-8 a 70-80% 1RM, 3x/sem'." },
                      justificativa: { type: "string", description: "Cite [n] do banco quando aplicável." },
                      nivel_evidencia: { type: "string", enum: ["A", "B", "C"] },
                      lente_clinica: { type: "string" },
                      conduta_profissional: { type: "boolean", description: "true se a técnica é uma conduta escrita pelo profissional em CONDUTAS DO PROFISSIONAL / Edição do profissional, ou a evolução direta de uma delas nesta fase. false para o que veio só da literatura." },
                    },
                    required: ["tecnica", "dosagem", "justificativa", "nivel_evidencia", "lente_clinica"],
                  },
                },
                criterios_progressao: { type: "array", items: { type: "string" }, description: "Critérios para passar à Fase 3 (ex: força ≥ 80% do lado contralateral, testes funcionais ≥ 90%, ausência de dor com carga máxima)." },
              },
              required: ["objetivos", "tecnicas", "criterios_progressao"],
            },
            fase_3_retorno: {
              type: "object",
              description: "Fase 3 — Retorno funcional / esportivo. Foco: gestos específicos, plyometria, retorno gradual à atividade-alvo, prevenção de recidiva.",
              properties: {
                duracao_semanas: { type: "string" },
                objetivos: { type: "array", items: { type: "string" } },
                tecnicas: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      tecnica: { type: "string" },
                      dosagem: { type: "string" },
                      justificativa: { type: "string" },
                      nivel_evidencia: { type: "string", enum: ["A", "B", "C"] },
                      lente_clinica: { type: "string" },
                      conduta_profissional: { type: "boolean", description: "true se a técnica é uma conduta escrita pelo profissional em CONDUTAS DO PROFISSIONAL / Edição do profissional, ou a evolução direta de uma delas nesta fase. false para o que veio só da literatura." },
                    },
                    required: ["tecnica", "dosagem", "justificativa", "nivel_evidencia", "lente_clinica"],
                  },
                },
                criterios_progressao: { type: "array", items: { type: "string" }, description: "Critérios de alta (ex: retorno pleno à atividade-alvo sem sintomas por 2 semanas, escala de confiança ≥ 8/10)." },
              },
              required: ["objetivos", "tecnicas", "criterios_progressao"],
            },
            frequencia_sugerida: { type: "string", description: "Ex: '2-3 sessões/semana por 6-8 semanas, com home-exercise diário'." },
            prognostico: { type: "string", description: "Expectativa realista com janela temporal e qualificadores (favorável/reservado), citando literatura quando possível." },
            criterios_alta: { type: "array", items: { type: "string" }, description: "Critérios finais de alta clínica." },
            manutencao: {
              type: "object",
              description: "Plano de MANUTENÇÃO pós-alta. Enfatiza para o paciente que o ganho clínico exige continuidade: rotina mínima de exercícios, controle de carga, reavaliações periódicas e hábitos para prevenir recidiva.",
              properties: {
                mensagem_paciente: { type: "string", description: "Mensagem curta e empática reforçando que o trabalho não termina na alta — explica por que manter a rotina protege o resultado e previne recidiva (1-3 frases)." },
                rotina_minima: { type: "array", items: { type: "string" }, description: "3-6 itens da rotina mínima de manutenção (ex: 'mobilidade torácica 5min/dia', 'agachamento 3x10 2x/sem', 'caminhada 30min 4x/sem')." },
                frequencia_reavaliacao: { type: "string", description: "Quando retornar para reavaliação clínica (ex: 'reavaliar a cada 8-12 semanas no 1º ano; depois trimestral')." },
                sinais_para_retornar: { type: "array", items: { type: "string" }, description: "Sinais/sintomas que indicam retorno imediato ao profissional (ex: 'dor > 3 dias após carga habitual', 'perda de força', 'rigidez matinal > 30min')." },
                habitos_chave: { type: "array", items: { type: "string" }, description: "2-4 hábitos de vida que sustentam o resultado (sono, hidratação, gestão de carga, regulação de estresse, controle de peso)." },
              },
              required: ["mensagem_paciente", "rotina_minima", "frequencia_reavaliacao"],
            },
            referencias_chave: { type: "array", items: { type: "string" }, description: "Lista das referências [n] do banco injetado que sustentam esta diretriz (ex: '[3] Cook 2018 — tendinopathy loading')." },
          },
          required: ["fase_1_alivio", "fase_2_carga", "fase_3_retorno", "prognostico"],
        },



        classificacao_severidade: {
          type: "string",
          enum: ["Favorável", "Atenção", "Moderado", "Severo", "Risco de Cronificação"],
        },
        comparacao_avaliacao_anterior: {
          type: "object",
          description: "SÓ em REAVALIAÇÃO (quando a mensagem traz a AVALIAÇÃO ANTERIOR): o que mudou desde ela. Cada item cita o dado concreto (ex: 'EVA 7 → 4', 'flexão do ombro 90° → 140°'). Omitir quando não houver avaliação anterior.",
          properties: {
            resumo: { type: "string", description: "1 a 3 frases sobre a evolução desde a avaliação anterior." },
            melhorou: { type: "array", items: { type: "string" } },
            piorou: { type: "array", items: { type: "string" } },
            novos: { type: "array", items: { type: "string" }, description: "Queixas, achados ou red flags que não existiam na anterior." },
            sem_mudanca: { type: "array", items: { type: "string" } },
          },
          required: ["resumo"],
        },
      },
      required: [
        "transcricao", "soap", "resumo_clinico", "queixa_principal", "dor",
        "funcionalidade", "fatores_psicossociais", "red_flags",
        "hipoteses_diagnosticas", "diretriz_tratamento", "classificacao_severidade",
      ],
      additionalProperties: false,
    },
  },
};

// ──────────────────────────────────────────────────────────────────
// RED FLAGS DETERMINÍSTICAS — rede de segurança independente do LLM.
// Nunca remove o que o modelo já identificou; só adiciona o que faltar.
// ──────────────────────────────────────────────────────────────────
const RED_FLAG_KEYWORDS: { pattern: RegExp; flag: string }[] = [
  { pattern: /perda de peso (inexplic|sem motivo|sem causa)/i, flag: "Perda de peso inexplicada relatada" },
  { pattern: /dor noturna|dor (que )?piora (a )?(de )?noite|acorda (com|de) dor/i, flag: "Dor noturna progressiva relatada" },
  { pattern: /febre/i, flag: "Febre relatada" },
  { pattern: /c[âa]ncer|neoplasia|tumor|oncol[óo]gic/i, flag: "História oncológica relatada" },
  { pattern: /incontin[êe]ncia (urin[áa]ria|fecal)|perda de controle (da )?(urina|fezes|esf[íi]ncter)/i, flag: "Incontinência esfincteriana relatada — possível síndrome de cauda equina" },
  { pattern: /anestesia (em )?sela|dormência na regi[ãa]o genital|anestesia perineal/i, flag: "Anestesia em sela relatada — possível síndrome de cauda equina" },
  { pattern: /perda de força s[úu]bita|fraqueza s[úu]bita|paralisia/i, flag: "Déficit motor súbito/progressivo relatado" },
  { pattern: /trauma (significativo|grave|de alta energia)|acidente (de carro|grave)|queda de altura/i, flag: "Trauma significativo relatado" },
  { pattern: /corticoide.*(prolongado|longo prazo|cr[ôo]nico)|imunossupress/i, flag: "Uso prolongado de corticoide ou imunossupressão relatado" },
];

function detectDeterministicRedFlags(text: string): string[] {
  if (!text) return [];
  return RED_FLAG_KEYWORDS.filter(({ pattern }) => pattern.test(text)).map(({ flag }) => flag);
}

// ──────────────────────────────────────────────────────────────────
// VALIDAÇÃO DE CITAÇÕES — remove números [n] que não correspondem a
// nenhuma evidência realmente injetada no prompt (evita alucinação).
// ──────────────────────────────────────────────────────────────────
function sanitizeCitations(text: string, maxRef: number): string {
  return text.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (match, nums) => {
    const valid = nums.split(",").map((n: string) => n.trim()).filter((n: string) => {
      const num = parseInt(n, 10);
      return num >= 1 && num <= maxRef;
    });
    return valid.length > 0 ? `[${valid.join(",")}]` : "";
  });
}

function sanitizeCitationsDeep(value: any, maxRef: number): any {
  if (typeof value === "string") return sanitizeCitations(value, maxRef);
  if (Array.isArray(value)) return value.map((v) => sanitizeCitationsDeep(v, maxRef));
  if (value && typeof value === "object") {
    const out: any = {};
    for (const k of Object.keys(value)) out[k] = sanitizeCitationsDeep(value[k], maxRef);
    return out;
  }
  return value;
}

// ──────────────────────────────────────────────────────────────────
// VALIDAÇÃO CID-10 / CIF — descarta códigos com formato inválido para
// não exibir codificação clínica que pareça oficial mas é inventada.
// ──────────────────────────────────────────────────────────────────
const CID10_REGEX = /^[A-Z]\d{2}(\.\d{1,2})?$/;
const CIF_REGEX: Record<string, RegExp> = {
  b: /^b\d{3,6}$/i,
  s: /^s\d{3,6}$/i,
  d: /^d\d{3,6}$/i,
  e: /^e\d{3,6}$/i,
};

function validarHipotesesDiagnosticas(hipoteses: any): any {
  if (!Array.isArray(hipoteses)) return hipoteses;
  return hipoteses.map((h) => {
    const cid = typeof h?.cid_sugerido === "string" ? h.cid_sugerido.trim() : "";
    if (cid && !CID10_REGEX.test(cid)) return { ...h, cid_sugerido: "" };
    return h;
  });
}

function validarCifCodes(cifCodes: any): any {
  if (!Array.isArray(cifCodes)) return cifCodes;
  return cifCodes.filter((c) => {
    const codigo = String(c?.codigo ?? "").trim();
    const categoria = String(c?.categoria ?? "").trim().toLowerCase();
    const regex = CIF_REGEX[categoria];
    return !!regex && regex.test(codigo);
  });
}

// ──────────────────────────────────────────────────────────────────
// JOB-QUEUE HELPERS — saves result to voice_assessment_jobs so the
// browser can recover the result even when the tab was closed mid-way.
// ──────────────────────────────────────────────────────────────────
async function updateVoiceAssessmentJob(
  supabaseUrl: string,
  serviceKey: string,
  jobId: string | null | undefined,
  update: Record<string, unknown>,
): Promise<void> {
  if (!jobId || !supabaseUrl || !serviceKey) return;
  try {
    await fetch(`${supabaseUrl}/rest/v1/voice_assessment_jobs?id=eq.${encodeURIComponent(jobId)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "apikey": serviceKey,
        "Authorization": `Bearer ${serviceKey}`,
        "Prefer": "return=minimal",
      },
      body: JSON.stringify({ ...update, updated_at: new Date().toISOString() }),
    });
  } catch (e) {
    console.warn("[voice-assessment] updateJob failed (non-blocking):", e);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Read env vars once at the top — reused for job-queue updates throughout.
  const SUPABASE_URL_J = Deno.env.get("SUPABASE_URL") ?? "";
  const SERVICE_KEY_J  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  // Modo health-check do Guardião de Áudio: exercita a função de ponta a ponta
  // sem usuário logado. Só é aceito com o header x-healthcheck === CRON_SECRET
  // (segredo do servidor), e nunca toca dados de paciente (sem pacienteId/jobId).
  const cronSecret = Deno.env.get("CRON_SECRET");
  const isHealthcheck = !!cronSecret && req.headers.get("x-healthcheck") === cronSecret;

  try {
    if (!isHealthcheck) {
      try { await requireUser(req); } catch (r) { return r as Response; }
    }
    const { transcript, audioBase64, audioMimeType, serviceType, patientName, patientAge, patientSex, signedUrl, perfilProfissional, patientContext, jobId, appendAudio, condutasProfissional, avaliacaoAnterior } = await req.json();
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");

    // ── Carrega lente profissional (se fornecida) para trocar o system prompt ──
    let activeSystemPrompt = MULTIDISCIPLINARY_SYSTEM_PROMPT;
    if (perfilProfissional && perfilProfissional !== 'fisioterapeuta') {
      try {
        const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
        const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (SUPABASE_URL && SERVICE_KEY) {
          const r = await fetch(
            `${SUPABASE_URL}/rest/v1/perfis_profissionais?id=eq.${perfilProfissional}&select=prompt_sistema`,
            { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } }
          );
          if (r.ok) {
            const rows = await r.json();
            const lentePrompt = rows?.[0]?.prompt_sistema;
            if (lentePrompt && lentePrompt !== 'LENTE_FISIO') {
              // Mantém a definição estrutural do schema (SOAP, CIF, diretriz) mas troca o foco clínico.
              activeSystemPrompt = `${lentePrompt}\n\nMantenha a estrutura SOAP, classifique severidade, sinalize red flags, e popule a função estruturada (campos não pertinentes à sua profissão podem ficar vazios ou genéricos, mas NUNCA invente dados, códigos CID-10/CIF ou referências bibliográficas/citações [n]).`;
              console.log(`[voice-assessment] Lente ativa: ${perfilProfissional}`);
            }
          }
        }
      } catch (e) {
        console.warn("[voice-assessment] Falha ao carregar lente, usando default:", e);
      }
    }

    let audioBase64ToUse = audioBase64;
    let audioMimeTypeToUse = audioMimeType;
    // Bytes do áudio quando vem do storage (signedUrl). Mantidos como Uint8Array
    // e enviados DIRETO ao Groq — NÃO convertemos para base64 aqui, porque isso
    // duplicava o arquivo em memória (arrayBuffer + string binária + base64) e
    // matava o worker (erro 546) em gravações longas (ex.: 24 min).
    let audioBytesToUse: Uint8Array | null = null;

    // Se recebemos signedUrl, baixamos o áudio e guardamos os BYTES
    if (signedUrl && !audioBase64ToUse) {
      try {
        const audioRes = await fetch(signedUrl);
        if (!audioRes.ok) throw new Error(`Storage download failed: ${audioRes.status}`);
        const audioBuffer = await audioRes.arrayBuffer();
        audioBytesToUse = new Uint8Array(audioBuffer);
        // infer mime from signedUrl or default
        const urlLower = signedUrl.toLowerCase();
        if (urlLower.includes('.webm')) audioMimeTypeToUse = 'audio/webm';
        else if (urlLower.includes('.m4a') || urlLower.includes('.mp4')) audioMimeTypeToUse = 'audio/mp4';
        else if (urlLower.includes('.ogg')) audioMimeTypeToUse = 'audio/ogg';
        else if (urlLower.includes('.wav')) audioMimeTypeToUse = 'audio/wav';
        else audioMimeTypeToUse = audioMimeType || 'audio/webm';
        console.log(`[voice-assessment] Downloaded audio from signedUrl: ${(audioBytesToUse.length / 1048576).toFixed(1)}MB`);
      } catch (err) {
        console.error("[voice-assessment] Failed to download audio from signedUrl:", err);
        return new Response(JSON.stringify({ error: "Não foi possível baixar o áudio do storage. Tente novamente." }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const hasText = transcript && transcript.trim().length >= 20;
    const hasAudio = (audioBase64ToUse && audioBase64ToUse.length > 100) || (audioBytesToUse && audioBytesToUse.length > 100);

    if (!hasText && !hasAudio) {
      await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { status: "failed", error_message: "Sem áudio ou transcrição válida." });
      return new Response(JSON.stringify({ error: "Envie áudio ou transcrição com pelo menos algumas frases." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Mark job as processing — the function continues server-side even if the
    // browser tab closes, so the result will be persisted to the job row.
    await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { status: "processing" });

    const serviceLabel = serviceType === 'identidade' ? 'Método Identidade' :
      serviceType === 'cobzero' ? 'COB° ZERO' :
      serviceType === 'studio' ? 'Studio Personal ID' : 'Avaliação Clínica';

    const contextInfo = `SERVIÇO: ${serviceLabel}\nPACIENTE: ${patientName || 'Não informado'}, ${patientAge || '?'} anos, Sexo: ${patientSex || '?'}${patientContext ? `\n\n${patientContext}` : ''}`;

    // Formatos candidatos para o Gemini, em ordem de tentativa. O iOS grava
    // audio/mp4 (AAC), que o Gemini REJEITA rotulado como "mp4" — mas aceita
    // "aac". Como a dupla container/codec varia por aparelho, tentamos vários.
    let audioFormats: string[] = ["webm"];
    if (hasAudio) {
      const cleanMime = (audioMimeTypeToUse || "audio/webm").split(";")[0].toLowerCase().trim();
      if (cleanMime.includes("webm")) audioFormats = ["webm", "ogg", "aac"];
      else if (cleanMime.includes("mp4") || cleanMime.includes("m4a") || cleanMime.includes("aac")) audioFormats = ["aac", "mp3", "mp4", "webm"];
      else if (cleanMime.includes("mpeg") || cleanMime.includes("mp3")) audioFormats = ["mp3", "aac"];
      else if (cleanMime.includes("wav")) audioFormats = ["wav", "mp3"];
      else if (cleanMime.includes("ogg")) audioFormats = ["ogg", "webm"];
      else audioFormats = ["aac", "mp3", "webm", "ogg", "wav"];
      const tamanho = audioBytesToUse ? `${(audioBytesToUse.length / 1048576).toFixed(1)}MB (bytes)` : `${audioBase64ToUse.length} chars base64`;
      console.log(`[voice-assessment] Audio: mime=${cleanMime} -> candidatos=[${audioFormats.join(",")}], ${tamanho}`);
    }
    const audioFormat = audioFormats[0]; // usado no Pass 2 (fallback quando anexa áudio)

    // ───────────────────────────────────────────────────────────────
    // PASS 1 — Transcrição literal (preserva fala completa, sem resumir)
    // Executa quando há áudio E (não há texto prévio) OU (é um COMPLEMENTO:
    // appendAudio=true — o áudio é conteúdo NOVO a somar ao texto existente).
    // Sem isto, ao "Complementar com áudio" a transcrição vinha com o texto
    // antigo + "(áudio anexado)", o áudio novo era descartado e os achados
    // não mudavam.
    // ───────────────────────────────────────────────────────────────
    let faithfulTranscript = hasText ? String(transcript).trim() : "";
    let audioTranscrito = false;

    if (hasAudio && (!hasText || appendAudio)) {
      // 1) PREFERÊNCIA: Groq/Whisper — aceita webm (Android) e mp4/AAC (iOS)
      //    direto, resolvendo de vez o "Formato de áudio não aceito". Só cai no
      //    Gemini se o Groq não estiver configurado (sem GROQ_API_KEY) ou falhar.
      const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");
      if (GROQ_API_KEY) {
        // Preferimos os bytes (do storage) — sem inflar base64 na memória.
        const groqTxt = audioBytesToUse
          ? await transcreverComGroqBytes(audioBytesToUse, audioMimeTypeToUse, GROQ_API_KEY)
          : await transcreverComGroq(audioBase64ToUse, audioMimeTypeToUse, GROQ_API_KEY);
        if (groqTxt) {
          faithfulTranscript = (hasText && appendAudio) ? `${faithfulTranscript}\n\n${groqTxt}` : groqTxt;
          audioTranscrito = true;
          console.log(`[voice-assessment] Transcrição via Groq/Whisper ok (${faithfulTranscript.length} chars)`);
        } else {
          console.warn("[voice-assessment] Groq não transcreveu — fallback para Gemini input_audio");
        }
      }

      // Gemini precisa do áudio inline em base64. Só construímos AGORA (e só se
      // o Groq não resolveu) e apenas para arquivos pequenos — áudio grande já
      // não caberia inline no Gemini e construir a base64 estouraria a memória.
      if (!audioTranscrito && !audioBase64ToUse && audioBytesToUse) {
        const GEMINI_INLINE_MAX = 18 * 1024 * 1024;
        if (audioBytesToUse.length <= GEMINI_INLINE_MAX) {
          audioBase64ToUse = bytesParaBase64(audioBytesToUse);
        } else {
          console.warn(`[voice-assessment] Áudio ${(audioBytesToUse.length / 1048576).toFixed(1)}MB grande e Groq indisponível — pulando fallback Gemini para não estourar memória.`);
        }
      }

      // 2) FALLBACK: Gemini input_audio (comportamento anterior). Tenta cada
      //    formato candidato; um 400 (formato rejeitado) passa para o próximo.
      //    Assim o áudio do iOS (mp4/AAC) é aceito como "aac".
      for (const fmt of ((audioTranscrito || !audioBase64ToUse) ? [] : audioFormats)) {
        try {
          const pass1Ctrl = new AbortController();
          const pass1Timer = setTimeout(() => pass1Ctrl.abort(), 270_000);
          const transcribeRes = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
            method: "POST",
            signal: pass1Ctrl.signal,
            headers: { Authorization: `Bearer ${GEMINI_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "gemini-2.5-flash",
              messages: [
                {
                  role: "system",
                  content: `Você é um transcritor clínico fiel. Transcreva o áudio em PT-BR mantendo CADA fala, na íntegra, sem resumir, sem omitir muletas, sem reordenar. Use parágrafos curtos para mudanças de fala. NÃO adicione comentários, títulos ou interpretações — apenas a transcrição literal completa.\n\nContexto da sessão (apenas para referência — NÃO inclua na transcrição):\n${contextInfo}`,
                },
                {
                  role: "user",
                  content: [
                    { type: "input_audio", input_audio: { data: audioBase64ToUse, format: fmt } },
                    { type: "text", text: "Transcreva o áudio inteiro fielmente, palavra por palavra, em PT-BR." },
                  ],
                },
              ],
            }),
          });
          clearTimeout(pass1Timer);

          if (transcribeRes.ok) {
            const tData = await transcribeRes.json();
            const txt = tData?.choices?.[0]?.message?.content;
            if (typeof txt === "string" && txt.trim().length > 0) {
              const novo = txt.trim();
              // Complemento: soma a transcrição do áudio novo ao texto existente
              // (sem perder o que já havia). Fluxo normal só-áudio: substitui.
              faithfulTranscript = (hasText && appendAudio) ? `${faithfulTranscript}\n\n${novo}` : novo;
              audioTranscrito = true;
              console.log(`[voice-assessment] Pass 1 ok com formato "${fmt}" (${faithfulTranscript.length} chars)`);
            } else {
              console.warn(`[voice-assessment] Pass 1 (${fmt}) sem conteúdo de texto`);
            }
            break; // deu certo (mesmo sem texto) — não tenta outros formatos
          } else if (transcribeRes.status === 400) {
            const errTxt = await transcribeRes.text().catch(() => "");
            console.warn(`[voice-assessment] Pass 1 formato "${fmt}" rejeitado (400): ${errTxt.slice(0, 160)} — tentando próximo`);
            continue; // formato não aceito → tenta o próximo candidato
          } else {
            console.warn(`[voice-assessment] Pass 1 falhou (${transcribeRes.status}); fallback single-pass`);
            break;
          }
        } catch (err) {
          console.warn("[voice-assessment] Pass 1 threw; fallback:", err);
          break;
        }
      }

      // Grava a transcrição no job já agora: se a análise (Pass 2) estourar o
      // tempo ou o worker cair, o app ainda recupera o texto sem re-transcrever.
      if (audioTranscrito) {
        await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { transcricao: faithfulTranscript });
      }
    }

    // ───────────────────────────────────────────────────────────────
    // EVIDÊNCIA CIENTÍFICA — busca top 5 revisões/metanálises relacionadas
    // à transcrição e injeta no system prompt para citação na avaliação.
    // ───────────────────────────────────────────────────────────────
    let evidencias: any[] = [];
    let evidenciaContext = "";
    if (faithfulTranscript && faithfulTranscript.length > 50) {
      try {
        const SUPABASE_URL_E = Deno.env.get("SUPABASE_URL");
        const SERVICE_KEY_E = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (SUPABASE_URL_E && SERVICE_KEY_E) {
          const embRes = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/embeddings", {
            method: "POST",
            headers: { Authorization: `Bearer ${GEMINI_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "gemini-embedding-001",
              input: faithfulTranscript.slice(0, 6000),
              dimensions: 1536,
            }),
          });
          if (embRes.ok) {
            const embJson = await embRes.json();
            const queryEmb = embJson.data?.[0]?.embedding;
            const areaMap: Record<string, string> = {
              fisioterapeuta: "fisioterapia", medico: "medicina", psicologo: "psicologia",
              nutricionista: "nutricao", educador_fisico: "educacao_fisica", terapeuta_ocupacional: "terapia_ocupacional",
            };
            const lenteArea = perfilProfissional && areaMap[perfilProfissional] ? areaMap[perfilProfissional] : null;

            // Busca AMPLA: varre todo o banco científico (sem filtro de área nem de ano)
            // e re-ranqueia priorizando a lente profissional ativa.
            const rpcRes = await fetch(`${SUPABASE_URL_E}/rest/v1/rpc/match_evidence`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: SERVICE_KEY_E, Authorization: `Bearer ${SERVICE_KEY_E}` },
              body: JSON.stringify({
                query_embedding: queryEmb,
                match_count: 25,
                filter_areas: null,
                min_year: null,
              }),
            });
            if (rpcRes.ok) {
              const todas: any[] = await rpcRes.json();
              if (Array.isArray(todas) && todas.length > 0) {
                const ranked = [...todas].sort((a, b) => {
                  const aLente = lenteArea && Array.isArray(a.health_areas) && a.health_areas.includes(lenteArea) ? 1 : 0;
                  const bLente = lenteArea && Array.isArray(b.health_areas) && b.health_areas.includes(lenteArea) ? 1 : 0;
                  if (aLente !== bLente) return bLente - aLente;
                  return (b.similarity ?? 0) - (a.similarity ?? 0);
                });
                evidencias = ranked.slice(0, 12);
                evidenciaContext = `\n\nEVIDÊNCIA CIENTÍFICA DO BANCO INTERNO (${evidencias.length} de ${todas.length} artigos relevantes${lenteArea ? `, priorizando lente "${lenteArea}"` : ""}). Use TODAS estas referências para sustentar hipóteses, técnicas, condutas e citações no campo "insights_baseados_evidencia". Sempre cite autor/ano/journal e o número entre colchetes:\n\n` +
                  evidencias.map((e: any, i: number) =>
                    `[${i + 1}] ${e.title}\n  ${(e.authors ?? []).slice(0, 3).join(", ")}${(e.authors ?? []).length > 3 ? " et al." : ""}. ${e.journal ?? ""} (${e.year ?? "—"}). ${e.study_type ?? ""}, evidência ${e.evidence_level ?? "—"}.\n  Áreas: ${(e.health_areas ?? []).join(", ")}\n  ${e.abstract ? e.abstract.slice(0, 500) + "..." : ""}\n  ${e.url ?? ""}`
                  ).join("\n\n");
                console.log(`[voice-assessment] Injetou ${evidencias.length} evidências no prompt`);
                fetch(`${SUPABASE_URL_E}/rest/v1/rpc/increment_evidence_citation`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", apikey: SERVICE_KEY_E, Authorization: `Bearer ${SERVICE_KEY_E}` },
                  body: JSON.stringify({ p_ids: evidencias.map((e: any) => e.id) }),
                }).catch(() => {});
              }
            } else {
              console.warn(`[voice-assessment] match_evidence falhou: ${rpcRes.status}`);
            }
          }
        }
      } catch (e) {
        console.warn("[voice-assessment] evidence search non-blocking error:", e);
      }
    }

    // Se a busca de evidência falhou ou não retornou nada, avisa o modelo
    // explicitamente — sem isso, ele tende a citar [n] como se houvesse
    // base científica injetada (essas citações seriam removidas depois,
    // deixando o texto truncado).
    if (evidencias.length === 0) {
      evidenciaContext = "\n\nATENÇÃO: nenhuma evidência científica foi recuperada do banco interno para este caso. NÃO cite números entre colchetes (ex: [1], [3,7]) em nenhum campo — eles serão removidos automaticamente e quebrarão a leitura do texto. Se quiser referenciar literatura, cite autor e ano por extenso (ex: 'Cook 2018') em vez de números.";
    }

    // ───────────────────────────────────────────────────────────────
    // PASS 2 — Avaliação clínica estruturada
    // ───────────────────────────────────────────────────────────────
    const userContent: any[] = [];
    // Anexa o áudio à análise quando não há transcrição OU quando é um complemento
    // cujo áudio não pôde ser transcrito (fallback: o modelo ao menos ouve o áudio novo).
    // Só anexa o áudio ao Pass 2 se tivermos a base64 (o Gemini exige inline).
    // Com o caminho de bytes+Groq, a base64 pode nunca ter sido construída.
    const attachAudioToPass2 = hasAudio && !!audioBase64ToUse && (!faithfulTranscript || (appendAudio && !audioTranscrito));

    // Campo próprio da avaliação: o que o profissional decidiu tratar/avaliar.
    const condutasTxt = typeof condutasProfissional === "string" ? condutasProfissional.trim().slice(0, 4000) : "";
    const blocoCondutas = condutasTxt
      ? `\n\nCONDUTAS DO PROFISSIONAL (decisão clínica de quem atende — EIXO OBRIGATÓRIO do plano "diretriz_tratamento"; cada item entra com os mesmos termos, EVOLUI pelas 3 fases e é marcado com conduta_profissional=true; depois a literatura complementa):\n${condutasTxt}`
      : "";

    // Reavaliação "atualizar a partir da anterior": a avaliação anterior da mesma área entra como base. O texto vem
    // do app já cortado; o corte aqui só protege contra um cliente antigo ou adulterado.
    const anteriorResumo = typeof avaliacaoAnterior?.resumo === "string" ? avaliacaoAnterior.resumo.slice(0, 10_000) : "";
    const anteriorData = typeof avaliacaoAnterior?.data === "string" && !Number.isNaN(Date.parse(avaliacaoAnterior.data))
      ? new Date(avaliacaoAnterior.data).toLocaleDateString("pt-BR")
      : "data não informada";
    const blocoAnterior = anteriorResumo
      ? `\n\nREAVALIAÇÃO — AVALIAÇÃO ANTERIOR DA MESMA ÁREA${typeof avaliacaoAnterior?.profissao === "string" ? ` (${avaliacaoAnterior.profissao.slice(0, 60)})` : ""} EM ${anteriorData} (JSON):\n${anteriorResumo}\n\nUse a avaliação anterior como BASE e ATUALIZE-A com a consulta de hoje: o que a consulta de hoje traz prevalece; achados da anterior que não foram reexaminados hoje continuam valendo e são marcados "(mantido da avaliação de ${anteriorData})"; nunca invente melhora ou piora que a consulta não mostre. Preencha "comparacao_avaliacao_anterior" com o que melhorou, piorou, é novo e não mudou.`
      : "";

    if (attachAudioToPass2) {
      userContent.push({
        type: "input_audio",
        input_audio: { data: audioBase64ToUse, format: audioFormat },
      });
    }

    if (faithfulTranscript) {
      userContent.push({
        type: "text",
        text: `${contextInfo}\n\nTRANSCRIÇÃO LITERAL DA CONSULTA (preservar integralmente no campo "transcricao", SEM resumir, SEM reescrever):\n\n${faithfulTranscript}${evidenciaContext}${blocoCondutas}${blocoAnterior}\n\nGere a avaliação multidisciplinar estruturada (SOAP + raciocínio por especialidade + CIF + diretriz em 3 fases). IMPORTANTE: o campo "transcricao" deve conter EXATAMENTE o texto acima. TODOS os demais campos de texto DEVEM estar em Português Brasileiro (PT-BR) — diagnósticos, técnicas, hipóteses, resumos, queixa principal, tudo em PT-BR.`,
      });
    } else {
      userContent.push({
        type: "text",
        text: `${contextInfo}${blocoCondutas}${blocoAnterior}\n\nAnalise o áudio da consulta clínica. Transcreva fielmente em PT-BR no campo "transcricao" (íntegra, sem resumir) e gere a avaliação multidisciplinar estruturada (SOAP + raciocínio por especialidade + CIF + diretriz em 3 fases).`,
      });
    }

    // Quando o áudio já foi transcrito (Groq/Whisper), NÃO deixamos a transcrição
    // se perder se a análise falhar (ex.: limite da IA). Devolvemos junto do erro
    // para o app reaproveitar — o profissional não regrava a consulta inteira.
    const transcricaoParcial = faithfulTranscript && faithfulTranscript.trim().length > 0
      ? faithfulTranscript
      : undefined;
    const comTranscricao = (obj: Record<string, unknown>) =>
      transcricaoParcial ? { ...obj, transcricao: transcricaoParcial } : obj;

    // Pass 2 pode receber 429 (limite da IA compartilhada) ou 5xx transitório.
    // Repetimos com backoff — muitos 429 de "requisições por minuto" já passam
    // na 2ª/3ª tentativa (a espera cruza a janela do minuto). Timeout de áudio
    // longo não melhora repetindo, então não é retentado.
    const RETRIVEIS = new Set([429, 500, 502, 503]);
    const MAX_TENTATIVAS = 3;
    let response: Response | null = null;
    let erroRede: unknown = null;
    let timeoutOcorreu = false;

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      const pass2Ctrl = new AbortController();
      const pass2Timer = setTimeout(() => pass2Ctrl.abort(), 120_000);
      try {
        response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
          method: "POST",
          signal: pass2Ctrl.signal,
          headers: {
            Authorization: `Bearer ${GEMINI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gemini-2.5-flash",
            temperature: 0,
            // O "pensamento" padrão do 2.5 Flash, somado à saída estruturada longa,
            // passava dos 120 s em consultas de ~10 mil caracteres (out/2026).
            reasoning_effort: "low",
            messages: [
              { role: "system", content: activeSystemPrompt },
              { role: "user", content: userContent },
            ],
            tools: [TOOL_SCHEMA],
            tool_choice: { type: "function", function: { name: "generate_clinical_assessment" } },
          }),
        });
      } catch (fetchErr) {
        clearTimeout(pass2Timer);
        erroRede = fetchErr;
        response = null;
        timeoutOcorreu = fetchErr instanceof Error && fetchErr.name === "AbortError";
        if (timeoutOcorreu || tentativa === MAX_TENTATIVAS) break;
        await new Promise((r) => setTimeout(r, tentativa === 1 ? 8000 : 20000));
        continue;
      }
      clearTimeout(pass2Timer);
      if (!response || response.ok || !RETRIVEIS.has(response.status) || tentativa === MAX_TENTATIVAS) break;
      console.warn(`[voice-assessment] Pass 2 status ${response.status} — tentativa ${tentativa}/${MAX_TENTATIVAS}, aguardando para repetir`);
      await new Promise((r) => setTimeout(r, tentativa === 1 ? 8000 : 20000));
    }

    if (!response) {
      const msgErro = timeoutOcorreu
        ? "A IA demorou demais para responder. Tente com um áudio mais curto ou cole a transcrição como texto."
        : `Falha de rede ao chamar a IA: ${erroRede instanceof Error ? erroRede.message : String(erroRede)}`;
      await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { status: "failed", error_message: msgErro });
      return new Response(JSON.stringify(comTranscricao({ error: msgErro })), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!response.ok) {
      if (response.status === 429) {
        // Loga o corpo do 429 do Google — diz se é cota por-minuto, por-dia ou
        // billing (RESOURCE_EXHAUSTED / quota metric), essencial para diagnóstico.
        const body429 = await response.text().catch(() => "");
        console.error("[voice-assessment] Gemini 429 body:", body429.slice(0, 800));
        await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { status: "failed", error_message: `Limite de requisições excedido (429). ${body429.slice(0, 240)}` });
        return new Response(JSON.stringify(comTranscricao({ error: "Limite de requisições excedido. Tente novamente em alguns minutos." })), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, { status: "failed", error_message: "Créditos de IA insuficientes (402)." });
        return new Response(JSON.stringify(comTranscricao({ error: "Créditos insuficientes. Adicione créditos ao workspace." })), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("Gemini API error:", response.status, t);

      // Surface a useful error to the client — common causes:
      // - 413: payload too large (audio muito longo)
      // - 400: formato de áudio não suportado
      let userMsg = `Erro do servidor de IA (${response.status}).`;
      if (response.status === 413) userMsg = "Áudio muito longo. Grave trechos de até ~10 minutos ou divida em partes.";
      else if (response.status === 400) userMsg = "Formato de áudio não aceito pelo modelo. Tente novamente ou use a transcrição em texto.";
      else if (response.status >= 500) userMsg = "Servidor de IA temporariamente indisponível. Tente novamente em instantes.";

      await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, {
        status: "failed",
        error_message: `${userMsg} [Gemini ${response.status}] ${t.slice(0, 300)}`,
      });
      return new Response(JSON.stringify(comTranscricao({ error: userMsg, details: t.slice(0, 500) })), {
        status: response.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    await logUsoIA("voice-assessment", "gemini-2.5-flash", data?.usage);
    const msg = data.choices?.[0]?.message;
    const toolCall = msg?.tool_calls?.[0];
    // Robustez: o endpoint OpenAI-compat do Gemini nem sempre honra o
    // tool_choice forçado e pode devolver o JSON no content. Aceitamos os dois.
    let assessment: any;
    if (toolCall?.function?.arguments) {
      assessment = JSON.parse(toolCall.function.arguments);
    } else if (msg?.content) {
      const m = String(msg.content).match(/\{[\s\S]*\}/);
      assessment = JSON.parse(m ? m[0] : String(msg.content));
    } else {
      throw new Error("Resposta da IA sem dados estruturados");
    }

    // ── Sanitiza citações [n] que não correspondem a evidência real injetada ──
    assessment = sanitizeCitationsDeep(assessment, evidencias.length);

    // ── Descarta códigos CID-10/CIF com formato inválido (provável alucinação) ──
    assessment.hipoteses_diagnosticas = validarHipotesesDiagnosticas(assessment.hipoteses_diagnosticas);
    assessment.cif_codes = validarCifCodes(assessment.cif_codes);

    // ── Reforça red flags com a rede de segurança determinística ──
    const deterministicFlags = detectDeterministicRedFlags(faithfulTranscript);
    if (deterministicFlags.length > 0) {
      const existing: string[] = Array.isArray(assessment.red_flags) ? assessment.red_flags : [];
      const missing = deterministicFlags.filter(
        (flag) => !existing.some((e) => e.toLowerCase().includes(flag.toLowerCase().split(" ").slice(0, 3).join(" ")))
      );
      assessment.red_flags = [...existing, ...missing];
      // Transparência: o profissional precisa saber quais flags vieram da
      // varredura por palavras-chave (não do raciocínio do LLM).
      if (missing.length > 0) assessment.red_flags_reforcadas = missing;
    }

    // ── Consistência severidade x red flags: nunca classificar como
    // "Favorável" havendo qualquer red flag (LLM ou determinística) ──
    if (Array.isArray(assessment.red_flags) && assessment.red_flags.length > 0 && assessment.classificacao_severidade === "Favorável") {
      assessment.classificacao_severidade = "Atenção";
    }

    // Prefer the faithful transcript (Pass 1 / user-provided) so that the
    // shown text doesn't shrink after structuring. Fallback to whatever the
    // model returned if Pass 1 wasn't available.
    const transcricao =
      faithfulTranscript ||
      assessment.transcricao ||
      String(transcript || "");
    delete assessment.transcricao;

    // ── Contabiliza uso de IA mensal (não-bloqueante) ──
    try {
      const authHeader = req.headers.get("Authorization");
      const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
      const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (authHeader && SUPABASE_URL && SERVICE_KEY) {
        const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: { Authorization: authHeader, apikey: SERVICE_KEY },
        });
        if (userRes.ok) {
          const u = await userRes.json();
          if (u?.id) {
            await fetch(`${SUPABASE_URL}/rest/v1/rpc/incrementar_uso_ia`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: SERVICE_KEY,
                Authorization: `Bearer ${SERVICE_KEY}`,
              },
              body: JSON.stringify({ p_user_id: u.id, p_tipo: "voice_assessment" }),
            }).catch((e) => console.warn("[voice-assessment] incrementar_uso_ia falhou:", e));
          }
        }
      }
    } catch (e) {
      console.warn("[voice-assessment] uso_ia tracking error (non-blocking):", e);
    }

    // Persist result so the browser can recover it even if the tab was closed
    // during processing.  Non-blocking — the HTTP response is the primary path.
    await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, {
      status: "completed",
      resultado: { assessment, evidencias },
      transcricao,
    });

    return new Response(JSON.stringify({ assessment, transcricao, transcript_length: transcricao.length, evidencias }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("voice-assessment error:", e);
    const errMsg = e instanceof Error ? e.message : "Erro desconhecido";
    await updateVoiceAssessmentJob(SUPABASE_URL_J, SERVICE_KEY_J, jobId, {
      status: "failed",
      error_message: errMsg,
    });
    return new Response(JSON.stringify({ error: errMsg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
