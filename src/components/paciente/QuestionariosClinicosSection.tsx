import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { BLOCO_DE_LISTA_NO_CELULAR, CARTAO_SOLTO_NO_CELULAR, LINHA_DE_BLOCO_NO_CELULAR } from '@/lib/cartaoSolto';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Slider } from '@/components/ui/slider';
import { Check, ClipboardCheck, ChevronRight, CheckCircle2, Loader2, Lock, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useWellnessAccess } from '@/hooks/useWellnessAccess';
import {
  INSTRUMENTOS, rotuloParaCliente,
  dividirFunil, instrumentosRecomendados, perguntasVisiveis, valoresDasRespostas, type InstrumentoId,
} from '@/lib/instrumentosClinicos';
import { precisaAcolhimento } from '@/lib/acolhimentoItem9';
import { TEXTO_DO_QUESTIONARIO } from '@/lib/proximoPassoQuestionario';
import {
  apagarRascunho, atividadesVazias, capitalizar, frasesDosRascunhos, guardarRascunho, lerRascunho, temConteudo,
  type AtividadeDoRascunho, type ConteudoDoRascunho,
} from '@/lib/rascunhoQuestionario';
import { dataCurta } from '@/lib/retornoQuestionario';
import { scoresDoResultado } from '@/utils/myid/scores';
import AnamneseNutricionalCard from '@/components/paciente/AnamneseNutricionalCard';
import AcolhimentoItem9 from '@/components/paciente/AcolhimentoItem9';
import QuestionarioPorTela from '@/components/paciente/QuestionarioPorTela';
import FaixaRetomando from '@/components/paciente/FaixaRetomando';
import RetornoQuestionario, { type RetornoDoQuestionario } from '@/components/paciente/RetornoQuestionario';

interface Props {
  pacienteId: string;
  /** 'funil' (tela "Seu mapa"): até 3 por vez, o resto em "Para depois". 'plano' lista todos. */
  variante?: 'funil' | 'plano';
  /** Questionário a abrir assim que os dados chegarem (link do "Seu próximo passo"). Só vale se o MyID indicou esse. */
  abrirInicial?: string | null;
  aoAbrirInicial?: () => void;
}

const conteudoDe = (inst: { atividadesLivres?: boolean }, respostas: Record<string, number>, atividades: AtividadeDoRascunho[]): ConteudoDoRascunho => (
  inst.atividadesLivres ? { respostas: {}, atividades } : { respostas, atividades: null }
);

// Questionários clínicos ADAPTATIVOS: o MyID decide quais aparecem, para todos os clientes.
// PAR-Q+ e PSFS sempre; os demais só quando a dimensão indica. Só o que monta plano
// (anamnese nutricional e o convite) continua no Premium.
export default function QuestionariosClinicosSection({ pacienteId, variante = 'plano', abrirInicial = null, aoAbrirInicial }: Props) {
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
  const [acolhimento, setAcolhimento] = useState<{ item9: number } | null>(null);
  const [retorno, setRetorno] = useState<RetornoDoQuestionario | null>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [atividades, setAtividades] = useState<AtividadeDoRascunho[]>(atividadesVazias);
  // Rascunho: respostas guardadas neste aparelho a cada resposta, para a pessoa fechar e continuar depois.
  const [retomado, setRetomado] = useState(false);
  const [reinicio, setReinicio] = useState(0);
  const [guardandoOk, setGuardandoOk] = useState(true);
  const [versaoRascunho, setVersaoRascunho] = useState(0);
  const ultimaAssinatura = useRef('');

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
      const ultima = data?.ultimos.get(instrumento);
      const anterior = ultima && Number.isFinite(Number(ultima.escore)) && dataCurta(ultima.created_at)
        ? { escore: Number(ultima.escore), data: dataCurta(ultima.created_at) as string }
        : null;
      const { error } = await (supabase as any).from('questionarios_clinicos').insert({
        paciente_id: pacienteId, instrumento, respostas: resp, escore, classificacao,
      });
      if (error) throw error;
      return { instrumento, escore, classificacao, anterior };
    },
    onSuccess: (r) => {
      setRetorno({ instrumento: r.instrumento, escore: r.escore, classificacao: r.classificacao, anterior: r.anterior });
      apagarRascunho(pacienteId, r.instrumento);
      setVersaoRascunho((v) => v + 1);
      setAberto(null);
      setRespostas({});
      setAtividades(atividadesVazias());
      qc.invalidateQueries({ queryKey: ['questionarios-clinicos', pacienteId] });
      qc.invalidateQueries({ queryKey: ['mapa-cliente', pacienteId] });
    },
    onError: (e: any) => toast.error(e.message || 'Erro ao salvar'),
  });

  const abrir = (id: InstrumentoId) => {
    const alvo = INSTRUMENTOS[id];
    const rascunho = lerRascunho(pacienteId, id, new Date());
    const respostasIniciais = rascunho && !alvo.atividadesLivres ? rascunho.respostas : {};
    const atividadesIniciais = rascunho?.atividades ?? atividadesVazias();
    ultimaAssinatura.current = JSON.stringify(conteudoDe(alvo, respostasIniciais, atividadesIniciais));
    setRespostas(respostasIniciais);
    setAtividades(atividadesIniciais);
    setRetomado(!!rascunho);
    setGuardandoOk(true);
    setReinicio((n) => n + 1);
    setAberto(id);
  };
  const abrirRef = useRef(abrir);
  abrirRef.current = abrir;

  // Guarda a cada resposta. Só reescreve quando algo mudou, para abrir um rascunho não renovar a validade dele.
  useEffect(() => {
    if (!aberto) return;
    const conteudo = conteudoDe(INSTRUMENTOS[aberto], respostas, atividades);
    const assinatura = JSON.stringify(conteudo);
    if (assinatura === ultimaAssinatura.current) return;
    ultimaAssinatura.current = assinatura;
    setGuardandoOk(guardarRascunho(pacienteId, aberto, conteudo, new Date()));
    setVersaoRascunho((v) => v + 1);
  }, [aberto, respostas, atividades, pacienteId]);

  // aberto e versaoRascunho mudam quando o rascunho muda (guardar, apagar, enviar).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rascunhos = useMemo(() => frasesDosRascunhos(pacienteId, new Date()), [pacienteId, aberto, versaoRascunho]);

  useEffect(() => {
    if (!abrirInicial || !data) return;
    if (data.temMyid) {
      const indicados: string[] = instrumentosRecomendados(data.scores, {
        phq4: data.ultimos.get('phq4'),
        respondidos: new Set<string>(data.ultimos.keys()),
      });
      if (indicados.includes(abrirInicial)) abrirRef.current(abrirInicial as InstrumentoId);
    }
    aoAbrirInicial?.();
  }, [abrirInicial, data, aoAbrirInicial]);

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
  const mostraAnamnese = !funil && data.temMyid && tierConhecido && !semPlano;
  const temLinhas = agora.length > 0 || depois.length > 0 || respondidos.length > 0 || mostraAnamnese;
  const inst = aberto ? INSTRUMENTOS[aberto] : null;


  // Fechar guarda o que já foi respondido e não pergunta nada. Só se o aparelho não deixar guardar
  // (janela privada, dados bloqueados) vale o aviso de que as respostas vão se perder.
  const tentarSair = () => {
    if (!aberto || !inst || salvar.isPending) { setAberto(null); return; }
    const conteudo = conteudoDe(inst, respostas, atividades);
    if (!temConteudo(inst, conteudo)) { setAberto(null); return; }
    // Sem mudança desde que abriu (ou desde o último guardar): não reescreve, para só abrir e fechar não renovar a validade.
    const jaGuardado = JSON.stringify(conteudo) === ultimaAssinatura.current;
    if (jaGuardado ? guardandoOk : guardarRascunho(pacienteId, aberto, conteudo, new Date())) {
      setAberto(null);
      setVersaoRascunho((v) => v + 1);
      toast.success('Respostas guardadas. Você continua de onde parou.');
    } else {
      setGuardandoOk(false);
      setConfirmarSaida(true);
    }
  };

  const recomecar = () => {
    if (!aberto || !inst) return;
    apagarRascunho(pacienteId, aberto);
    ultimaAssinatura.current = JSON.stringify(conteudoDe(inst, {}, atividadesVazias()));
    setRespostas({});
    setAtividades(atividadesVazias());
    setRetomado(false);
    setReinicio((n) => n + 1);
    setVersaoRascunho((v) => v + 1);
    toast.success('Começando do zero.');
  };

  // O apoio do item 9 do PHQ-9 aparece na hora em que a pessoa responde (não só ao enviar), para quem parar no meio também ver.
  const responder = (perguntaId: string, indice: number) => {
    if (inst?.id === 'phq9' && perguntaId === 'q9') {
      const opcoes = inst.perguntas.find((p) => p.id === 'q9')?.opcoes ?? [];
      const valor = opcoes[indice]?.valor;
      const anterior = respostas.q9 === undefined ? undefined : opcoes[respostas.q9]?.valor;
      if (precisaAcolhimento(valor) && valor !== anterior) setAcolhimento({ item9: valor as number });
    }
    setRespostas((prev) => ({ ...prev, [perguntaId]: indice }));
  };
  const fecharAcolhimento = () => setAcolhimento(null);
  const proximoDaFila = retorno ? agora.find((id) => id !== retorno.instrumento) ?? null : null;

  const cartaoPendente = (id: InstrumentoId) => {
    const i = INSTRUMENTOS[id];
    const frase = rascunhos[id];
    return (
      <button key={id} onClick={() => abrir(id)}
        className={cn('w-full flex items-center gap-3 p-3 rounded-xl border border-border/40 hover:bg-muted/40 text-left transition-colors', LINHA_DE_BLOCO_NO_CELULAR)}>
        <Sparkles className="h-5 w-5 text-violet-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">{TEXTO_DO_QUESTIONARIO[id].titulo}</p>
          <p className="text-[11px] text-muted-foreground">
            {frase ? `${capitalizar(frase)}.` : TEXTO_DO_QUESTIONARIO[id].apoio} · {i.sigla} · {i.tempoEstimado}
          </p>
        </div>
        <Badge variant="outline" className="text-[10px] shrink-0">{frase ? 'Continuar' : 'Responder'}</Badge>
      </button>
    );
  };

  return (
    <Card className={CARTAO_SOLTO_NO_CELULAR}>
      <CardContent className="p-4 space-y-3 max-sm:p-0 max-sm:space-y-3">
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
          <div className={cn('space-y-2', temLinhas && 'max-sm:space-y-0 max-sm:divide-y max-sm:divide-border/40', temLinhas && BLOCO_DE_LISTA_NO_CELULAR)}>
            {agora.length === 0 && respondidos.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-3 py-2 max-sm:rounded-none max-sm:border-0 max-sm:px-4 max-sm:py-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <p className="text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                  {funil ? 'Você respondeu todos os questionários do seu mapa.' : 'Você respondeu todos os questionários do seu plano.'}
                </p>
              </div>
            )}

            {agora.map(cartaoPendente)}

            {depois.length > 0 && (
              <div className="rounded-xl border border-border/40 overflow-hidden max-sm:rounded-none max-sm:border-0">
                <button onClick={() => setDepoisAberto(v => !v)} aria-expanded={depoisAberto}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-muted/30 text-left max-sm:px-4 max-sm:py-3">
                  <span className="text-xs font-semibold flex-1">Para depois ({depois.length})</span>
                  <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${depoisAberto ? 'rotate-90' : ''}`} />
                </button>
                {depoisAberto && <div className="p-2 space-y-2 max-sm:p-0 max-sm:space-y-0 max-sm:divide-y max-sm:divide-border/40">{depois.map(cartaoPendente)}</div>}
              </div>
            )}

            {respondidos.length > 0 && (
              <div className="rounded-xl border border-border/40 overflow-hidden max-sm:rounded-none max-sm:border-0">
                <button onClick={() => setHistAberto(v => !v)} aria-expanded={histAberto}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-muted/30 text-left max-sm:px-4 max-sm:py-3">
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
                            <p className="text-[12px] font-medium truncate">{i.sigla} <span className="text-muted-foreground font-normal">· {rotuloParaCliente(feito.classificacao)}</span></p>
                          </div>
                          <span className="text-[10px] text-primary shrink-0">{rascunhos[id] ? 'Continuar' : 'Refazer'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {mostraAnamnese && (
              <div className="pt-2 max-sm:pt-0">
                <AnamneseNutricionalCard pacienteId={pacienteId} />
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

      </CardContent>

      <Dialog open={!!aberto} onOpenChange={(o) => { if (!o) tentarSair(); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          {inst && (
            <>
              <DialogHeader><DialogTitle>{inst.nome} ({inst.sigla})</DialogTitle></DialogHeader>
              <DialogDescription className="text-xs">{inst.descricao}</DialogDescription>
              {inst.atividadesLivres ? (
                <div className="space-y-4">
                  {retomado && <FaixaRetomando onRecomecar={recomecar} />}
                  {atividades.map((a, i) => (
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
                  ))}
                  {guardandoOk && temConteudo(inst, conteudoDe(inst, respostas, atividades)) && (
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Guardado neste aparelho
                    </p>
                  )}
                  <Button className="w-full" onClick={() => aberto && salvar.mutate(aberto)} disabled={salvar.isPending}>
                    {salvar.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                    Enviar respostas
                  </Button>
                </div>
              ) : (
                <QuestionarioPorTela
                  key={`${inst.id}-${reinicio}`}
                  inst={inst}
                  respostas={respostas}
                  onResponder={responder}
                  onEnviar={() => aberto && salvar.mutate(aberto)}
                  enviando={salvar.isPending}
                  retomado={retomado}
                  onRecomecar={recomecar}
                  guardado={guardandoOk && Object.keys(respostas).length > 0}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmarSaida} onOpenChange={setConfirmarSaida}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair do questionário?</AlertDialogTitle>
            <AlertDialogDescription>Suas respostas ainda não foram enviadas e vão se perder.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction className={`${buttonVariants({ variant: 'outline' })} text-foreground`} onClick={() => { setConfirmarSaida(false); setAberto(null); }}>
              Sair e perder as respostas
            </AlertDialogAction>
            <AlertDialogCancel className={`${buttonVariants()} border-transparent`}>Continuar respondendo</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!acolhimento} onOpenChange={(o) => { if (!o) fecharAcolhimento(); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only">Uma palavra de cuidado</DialogTitle>
          <DialogDescription className="sr-only">Apoio e telefones de ajuda depois da sua resposta.</DialogDescription>
          <AcolhimentoItem9 resposta={acolhimento?.item9} onContinuar={fecharAcolhimento} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!retorno && !acolhimento} onOpenChange={(o) => { if (!o) setRetorno(null); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only">Resultado do questionário</DialogTitle>
          <DialogDescription className="sr-only">Sua nota, o que ela significa e o próximo passo.</DialogDescription>
          {retorno && (
            <RetornoQuestionario
              retorno={retorno}
              proximo={proximoDaFila}
              onProximo={(id) => { setRetorno(null); abrir(id); }}
              onFechar={() => setRetorno(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
