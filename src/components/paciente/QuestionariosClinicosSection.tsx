import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { ClipboardCheck, ChevronRight, CheckCircle2, Loader2, Lock, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useWellnessAccess } from '@/hooks/useWellnessAccess';
import {
  INSTRUMENTOS, CLASSIFICACAO_LABEL, MOTIVO_RECOMENDACAO,
  dividirFunil, instrumentosRecomendados, perguntasVisiveis, valoresDasRespostas, type InstrumentoId,
} from '@/lib/instrumentosClinicos';
import { precisaAcolhimento } from '@/lib/acolhimentoItem9';
import { scoresDoResultado } from '@/utils/myid/scores';
import AnamneseNutricionalCard from '@/components/paciente/AnamneseNutricionalCard';
import AcolhimentoItem9 from '@/components/paciente/AcolhimentoItem9';

interface Props {
  pacienteId: string;
  /** 'funil' (tela "Seu mapa"): até 3 por vez, o resto em "Para depois". 'plano' lista todos. */
  variante?: 'funil' | 'plano';
}

// Questionários clínicos ADAPTATIVOS: o MyID decide quais aparecem, para todos os clientes.
// PAR-Q+ e PSFS sempre; os demais só quando a dimensão indica. Só o que monta plano
// (anamnese nutricional e o convite) continua no Premium.
export default function QuestionariosClinicosSection({ pacienteId, variante = 'plano' }: Props) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isFree, isInTrial, isLoading: tierCarregando, isError: tierErro } = useWellnessAccess();
  const semPlano = isFree && !isInTrial;
  const tierConhecido = !tierCarregando && !tierErro;
  const funil = variante === 'funil';

  const [aberto, setAberto] = useState<InstrumentoId | null>(null);
  const [histAberto, setHistAberto] = useState(false);
  const [depoisAberto, setDepoisAberto] = useState(false);
  const [respostas, setRespostas] = useState<Record<string, number>>({});
  const [acolhimento, setAcolhimento] = useState<{ item9: number; classificacao: string } | null>(null);
  const [atividades, setAtividades] = useState<{ nome: string; nota: number }[]>([
    { nome: '', nota: 5 }, { nome: '', nota: 5 }, { nome: '', nota: 5 },
  ]);

  const { data } = useQuery({
    queryKey: ['questionarios-clinicos', pacienteId],
    queryFn: async () => {
      const sb = supabase as any;
      const [myid, resp, identidade] = await Promise.all([
        sb.from('myid_avaliacoes').select('resultado_processado')
          .eq('paciente_id', pacienteId).eq('status', 'concluido')
          .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
        sb.from('questionarios_clinicos').select('instrumento, escore, classificacao, respostas, created_at')
          .eq('paciente_id', pacienteId).order('created_at', { ascending: false }),
        // Fallback: MyID importado do app antigo pode estar só em avaliacoes_identidade.
        sb.from('avaliacoes_identidade').select('myid_score, myid_analysis')
          .eq('paciente_id', pacienteId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      // scores para recomendar instrumentos: do myid_avaliacoes, senão do myid_analysis.
      const scores = scoresDoResultado(myid.data?.resultado_processado) || scoresDoResultado(identidade.data?.myid_analysis);
      const ultimos = new Map<string, any>();
      (resp.data || []).forEach((r: any) => { if (!ultimos.has(r.instrumento)) ultimos.set(r.instrumento, r); });
      // Tem MyID se qualquer das tabelas tem — desbloqueia os questionários do plano.
      const temMyid = !!scores || !!identidade.data || !!myid.data?.resultado_processado;
      return { scores, ultimos, temMyid };
    },
  });

  const salvar = useMutation({
    mutationFn: async (instrumento: InstrumentoId) => {
      const inst = INSTRUMENTOS[instrumento];
      let resp: Record<string, unknown>;
      let notas: Record<string, number>;
      if (inst.atividadesLivres) {
        if (atividades.some(a => !a.nome.trim())) throw new Error('Preencha as 3 atividades');
        notas = { a1: atividades[0].nota, a2: atividades[1].nota, a3: atividades[2].nota };
        resp = { atividades };
      } else {
        // respostas guarda o ÍNDICE da opção; só as perguntas visíveis valem (as condicionais somem quando a condição não vale)
        const visiveis = perguntasVisiveis(inst, valoresDasRespostas(inst, respostas));
        const faltam = visiveis.filter(p => respostas[p.id] === undefined);
        if (faltam.length > 0) throw new Error('Responda todas as perguntas');
        notas = {};
        const rotulos: Record<string, string> = {};
        visiveis.forEach(p => {
          const op = p.opcoes[respostas[p.id]];
          notas[p.id] = op.valor;
          rotulos[p.id] = op.rotulo;
        });
        resp = { valores: notas, rotulos };
      }
      const { escore, classificacao } = inst.pontuar(notas);
      const { error } = await (supabase as any).from('questionarios_clinicos').insert({
        paciente_id: pacienteId, instrumento, respostas: resp, escore, classificacao,
      });
      if (error) throw error;
      return { escore, classificacao, item9: instrumento === 'phq9' ? notas.q9 : undefined };
    },
    onSuccess: (r) => {
      if (precisaAcolhimento(r.item9)) {
        setAcolhimento({ item9: r.item9 as number, classificacao: r.classificacao });
      } else {
        toast.success(`Respondido! ${CLASSIFICACAO_LABEL[r.classificacao] || ''}`);
      }
      setAberto(null);
      setRespostas({});
      setAtividades([{ nome: '', nota: 5 }, { nome: '', nota: 5 }, { nome: '', nota: 5 }]);
      qc.invalidateQueries({ queryKey: ['questionarios-clinicos', pacienteId] });
      qc.invalidateQueries({ queryKey: ['mapa-cliente', pacienteId] });
    },
    onError: (e: any) => toast.error(e.message || 'Erro ao salvar'),
  });

  if (!data) return null;

  const recomendados = instrumentosRecomendados(data.scores, {
    phq4: data.ultimos.get('phq4'),
    respondidos: new Set<string>(data.ultimos.keys()),
  });
  const feitos = new Set<string>(recomendados.filter((id) => data.ultimos.get(id)));
  const grupos = dividirFunil(recomendados, feitos, data.scores);
  const agora = funil ? grupos.agora : [...grupos.agora, ...grupos.depois];
  const depois = funil ? grupos.depois : [];
  const respondidos = grupos.respondidos;
  const inst = aberto ? INSTRUMENTOS[aberto] : null;

  const abrir = (id: InstrumentoId) => { setAberto(id); setRespostas({}); };
  const perguntasDaTela = inst && !inst.atividadesLivres
    ? perguntasVisiveis(inst, valoresDasRespostas(inst, respostas))
    : [];

  const fecharAcolhimento = () => {
    if (acolhimento) toast.success(`Respondido! ${CLASSIFICACAO_LABEL[acolhimento.classificacao] || ''}`);
    setAcolhimento(null);
  };

  const cartaoPendente = (id: InstrumentoId) => {
    const i = INSTRUMENTOS[id];
    return (
      <button key={id} onClick={() => abrir(id)}
        className="w-full flex items-center gap-3 p-3 rounded-xl border border-border/40 hover:bg-muted/40 text-left transition-colors">
        <Sparkles className="h-5 w-5 text-violet-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">{i.nome} <span className="text-muted-foreground font-normal">({i.sigla})</span></p>
          <p className="text-[11px] text-muted-foreground">{MOTIVO_RECOMENDACAO[id]} · {i.tempoEstimado}</p>
        </div>
        <Badge variant="outline" className="text-[10px] shrink-0">Responder</Badge>
      </button>
    );
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-violet-500/10 text-violet-600 flex items-center justify-center shrink-0">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold">{funil ? 'Questionários do seu mapa' : 'Questionários do plano'}</p>
            <p className="text-[11px] text-muted-foreground">
              {funil
                ? 'Escolhidos pelo seu MyID. Uma coisa de cada vez.'
                : 'Baseados em evidência — calibram seu plano nutricional e treino personalizados'}
            </p>
          </div>
        </div>

        {!data.temMyid ? (
          <p className="text-xs text-muted-foreground p-2">
            Complete primeiro o Questionário MyID — ele define quais destes você precisa responder.
          </p>
        ) : (
          <div className="space-y-2">
            {agora.length === 0 && respondidos.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-3 py-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <p className="text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                  {funil ? 'Você respondeu todos os questionários do seu mapa.' : 'Você respondeu todos os questionários do seu plano.'}
                </p>
              </div>
            )}

            {agora.map(cartaoPendente)}

            {depois.length > 0 && (
              <div className="rounded-xl border border-border/40 overflow-hidden">
                <button onClick={() => setDepoisAberto(v => !v)} aria-expanded={depoisAberto}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-muted/30 text-left">
                  <span className="text-xs font-semibold flex-1">Para depois ({depois.length})</span>
                  <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${depoisAberto ? 'rotate-90' : ''}`} />
                </button>
                {depoisAberto && <div className="p-2 space-y-2">{depois.map(cartaoPendente)}</div>}
              </div>
            )}

            {respondidos.length > 0 && (
              <div className="rounded-xl border border-border/40 overflow-hidden">
                <button onClick={() => setHistAberto(v => !v)} aria-expanded={histAberto}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-muted/30 text-left">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="text-xs font-semibold flex-1">Respondidos ({respondidos.length})</span>
                  <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${histAberto ? 'rotate-90' : ''}`} />
                </button>
                {histAberto && (
                  <div className="divide-y divide-border/40">
                    {respondidos.map((id) => {
                      const i = INSTRUMENTOS[id];
                      const feito = data.ultimos.get(id);
                      return (
                        <button key={id} onClick={() => abrir(id)}
                          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-muted/30 text-left">
                          <div className="flex-1 min-w-0">
                            <p className="text-[12px] font-medium truncate">{i.sigla} <span className="text-muted-foreground font-normal">· {CLASSIFICACAO_LABEL[feito.classificacao] || feito.classificacao}</span></p>
                          </div>
                          <span className="text-[10px] text-primary shrink-0">Refazer</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Só o que monta plano (convite Premium e anamnese nutricional) fica fora do funil. */}
        {!funil && data.temMyid && tierConhecido && semPlano && (
          <button onClick={() => navigate('/paciente/plano')}
            className="w-full flex items-center gap-2 p-3 rounded-xl bg-muted/50 border border-border/50 text-left">
            <Lock className="h-4 w-4 text-muted-foreground shrink-0" />
            <p className="text-xs text-muted-foreground flex-1">
              Com as respostas, o <strong>Premium</strong> monta seu treino, fisioterapia e nutrição personalizados. Toque para conhecer.
            </p>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          </button>
        )}

        {!funil && data.temMyid && tierConhecido && !semPlano && (
          <div className="pt-1">
            <AnamneseNutricionalCard pacienteId={pacienteId} />
          </div>
        )}
      </CardContent>

      <Dialog open={!!aberto} onOpenChange={(o) => { if (!o) setAberto(null); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          {inst && (
            <>
              <DialogHeader><DialogTitle>{inst.nome} ({inst.sigla})</DialogTitle></DialogHeader>
              <p className="text-xs text-muted-foreground">{inst.descricao}</p>
              {inst.instrucao && <p className="text-sm font-medium">{inst.instrucao}</p>}
              <div className="space-y-4">
                {inst.atividadesLivres ? (
                  atividades.map((a, i) => (
                    <div key={i} className="space-y-2 rounded-xl border border-border/40 p-3">
                      <Input placeholder={`Atividade ${i + 1} — ex: subir escadas, pegar meu filho no colo…`}
                        value={a.nome}
                        onChange={e => setAtividades(prev => prev.map((x, xi) => xi === i ? { ...x, nome: e.target.value } : x))} />
                      <div className="flex items-center gap-3">
                        <Slider min={0} max={10} step={1} value={[a.nota]}
                          onValueChange={([v]) => setAtividades(prev => prev.map((x, xi) => xi === i ? { ...x, nota: v } : x))}
                          className="flex-1" />
                        <span className="text-sm font-bold w-8 text-right tabular-nums">{a.nota}</span>
                      </div>
                      <p className="text-[10px] text-muted-foreground">0 = incapaz de realizar · 10 = consigo como antes</p>
                    </div>
                  ))
                ) : (
                  perguntasDaTela.map((p, idx) => (
                    <div key={p.id} className="space-y-1.5">
                      <p className="text-sm font-medium">{idx + 1}. {p.texto}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {p.opcoes.map((o, oi) => (
                          <button key={oi}
                            onClick={() => setRespostas(prev => ({ ...prev, [p.id]: oi }))}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              respostas[p.id] === oi
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'border-border/60 hover:bg-muted'
                            }`}>
                            {o.rotulo}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
                <Button className="w-full" onClick={() => aberto && salvar.mutate(aberto)} disabled={salvar.isPending}>
                  {salvar.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                  Enviar respostas
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!acolhimento} onOpenChange={(o) => { if (!o) fecharAcolhimento(); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only">Uma palavra de cuidado</DialogTitle>
          <DialogDescription className="sr-only">Apoio e telefones de ajuda depois da sua resposta.</DialogDescription>
          <AcolhimentoItem9 resposta={acolhimento?.item9} onContinuar={fecharAcolhimento} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
