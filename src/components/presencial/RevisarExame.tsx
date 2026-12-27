import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ExternalLink, Loader2, Lock, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  dataCurta, frasesDoResumo, lerRevisao, linhasEmRevisaoDaNotaDeVideo, linhasEmRevisaoDoExame, resumoDaRevisao,
  type ExamePresencialDoHub, type ItemDoHub, type LinhaEmRevisao, type NotaDeVideoDoHub,
} from '@/lib/examesHub';
import { useSalvarRevisaoDoExame } from '@/hooks/useSalvarRevisaoDoExame';
import type { ErroAoLevar } from '@/hooks/useLaudoDaSessao';
import { IconeDoExame, SeloDoExame } from './examesVisual';

const MSG_AO_LEVAR: Record<ErroAoLevar, string> = {
  sem_avaliacao: 'Este cliente ainda não tem avaliação presencial. Faça a avaliação e confirme de novo para levar as linhas ao histórico clínico.',
  avaliacao_de_outro: 'A avaliação presencial mais recente é de outro profissional; só ele pode acrescentar nela.',
  falhou: 'Não consegui acrescentar na avaliação agora. Confirme de novo para tentar outra vez.',
};

function Destino({ ativo, travado, aoAlternar, children }: { ativo: boolean; travado?: boolean; aoAlternar: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      disabled={travado}
      onClick={aoAlternar}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors disabled:cursor-default',
        ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted',
      )}
    >
      {ativo ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
      {children}
    </button>
  );
}

interface ConteudoProps {
  item: ItemDoHub;
  presencial?: ExamePresencialDoHub;
  notaDeVideo?: NotaDeVideoDoHub;
  pacienteId: string;
  aoFechar: () => void;
}

function Conteudo({ item, presencial, notaDeVideo, pacienteId, aoFechar }: ConteudoProps) {
  const salvar = useSalvarRevisaoDoExame(pacienteId);
  const [linhas, setLinhas] = useState<LinhaEmRevisao[]>(() => {
    if (presencial) return linhasEmRevisaoDoExame(presencial);
    return notaDeVideo ? linhasEmRevisaoDaNotaDeVideo(notaDeVideo) : [];
  });
  const [editando, setEditando] = useState<string | null>(null);

  const mudar = (chave: string, parte: Partial<LinhaEmRevisao>) => setLinhas((atuais) => atuais.map((l) => (l.chave === chave ? { ...l, ...parte } : l)));
  // Ligar "Pode usar" numa linha sem destino já a manda para os dois; assim o botão não parece não fazer nada.
  const usar = (l: LinhaEmRevisao, ligado: boolean) => mudar(l.chave, ligado && !l.laudo && !l.historico ? { usar: true, laudo: true, historico: true } : { usar: ligado });

  const resumo = resumoDaRevisao(linhas);
  const frases = frasesDoResumo(resumo);
  const liberadoInteiro = !!presencial && presencial.visivel_paciente && !lerRevisao(presencial.revisao);
  const rotuloDeAbrir = presencial?.tipo === 'dinamometria' ? 'Abrir a análise completa da dinamometria' : presencial?.tipo === 'eletromiografia' ? 'Abrir a eletromiografia' : null;
  const caminhoDeAbrir = presencial?.tipo === 'dinamometria' ? `/pacientes/${pacienteId}/dinamometria` : `/eletromiografia?paciente=${pacienteId}`;

  const confirmar = () => {
    salvar.mutate({ item, notaDeVideo, linhas }, {
      onSuccess: (r) => {
        if (r.erroAoLevar) {
          toast.warning(`Revisão salva. ${MSG_AO_LEVAR[r.erroAoLevar]}`);
        } else if (r.levadas > 0) {
          toast.success(r.levadas === 1 ? 'Revisão salva. 1 linha entrou no histórico clínico.' : `Revisão salva. ${r.levadas} linhas entraram no histórico clínico.`);
        } else {
          toast.success('Revisão salva.');
        }
        aoFechar();
      },
      onError: (e) => toast.error(e instanceof Error && e.message ? e.message : 'Não consegui salvar a revisão. Tente de novo.'),
    });
  };

  return (
    <>
      <div data-fechar-reserva="" className="flex items-center">
        <button type="button" onClick={aoFechar} className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-[15px] font-semibold text-primary">
          <ChevronLeft className="h-5 w-5" aria-hidden /> Exames e testes
        </button>
      </div>

      <div className="flex items-start gap-3">
        <IconeDoExame categoria={item.categoria} />
        <div className="min-w-0 space-y-1.5">
          <SheetTitle className="text-left text-lg font-bold leading-tight">{item.titulo}</SheetTitle>
          <p className="text-[13px] text-muted-foreground">{dataCurta(item.data)}</p>
          <div className="flex flex-wrap gap-1.5">{item.selos.map((s) => <SeloDoExame key={s.id} selo={s} />)}</div>
        </div>
      </div>

      <SheetDescription className="rounded-xl bg-muted/60 p-3 text-left text-[14px] leading-snug text-foreground">
        Ligue <strong>Pode usar</strong> nas linhas que você confirma e escolha para onde cada uma vai. <strong>Só o que você confirmar sai desta tela</strong>: para o laudo que o cliente vê e/ou para o histórico clínico.
      </SheetDescription>

      {liberadoInteiro && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="aviso-liberado-inteiro">
          Hoje o cliente vê este exame inteiro (ele foi liberado antes da revisão por linha). Ao confirmar, o cliente passa a ver só as linhas que você levar para o laudo.
        </p>
      )}

      {linhas.length === 0 ? (
        <p className="rounded-xl border border-border/60 p-3 text-[14px] text-muted-foreground">Este exame não tem linhas para revisar.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {linhas.map((l) => (
            <li key={l.chave} data-testid="linha-do-exame" className={cn('rounded-2xl border p-3.5', l.usar ? 'border-border bg-card' : 'border-border/60 bg-card/60')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold leading-tight">{l.titulo}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-[14px] leading-snug">{l.texto}</p>
                  {l.texto.trim() !== l.original.trim() && <p className="mt-1 text-[12px] text-muted-foreground">Texto editado por você</p>}
                </div>
                <label className="flex flex-none flex-col items-center gap-1 text-[12px] font-medium text-muted-foreground">
                  <Switch checked={l.usar} onCheckedChange={(ligado) => usar(l, ligado)} aria-label={`Pode usar: ${l.titulo}`} />
                  Pode usar
                </label>
              </div>

              {l.usar ? (
                <>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Destino ativo={l.laudo} aoAlternar={() => mudar(l.chave, { laudo: !l.laudo })}>Laudo do cliente</Destino>
                    <Destino ativo={l.historico} travado={!!l.levadoEm} aoAlternar={() => mudar(l.chave, { historico: !l.historico })}>Histórico clínico</Destino>
                  </div>
                  {l.levadoEm && <p className="mt-2 text-[12px] text-muted-foreground">Já entrou no histórico clínico em {dataCurta(l.levadoEm)}. O texto que já entrou lá não muda.</p>}
                  {editando === l.chave ? (
                    <div className="mt-3 space-y-2">
                      <Textarea rows={3} value={l.texto} onChange={(e) => mudar(l.chave, { texto: e.target.value })} aria-label={`Texto de ${l.titulo}`} />
                      <div className="flex flex-wrap gap-4 text-[13px] font-semibold">
                        <button type="button" className="text-primary" onClick={() => setEditando(null)}>Pronto</button>
                        {l.texto !== l.original && <button type="button" className="text-muted-foreground underline" onClick={() => mudar(l.chave, { texto: l.original })}>Voltar ao texto do exame</button>}
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[14px] font-semibold text-primary" onClick={() => setEditando(l.chave)}>
                      <Pencil className="h-4 w-4" aria-hidden /> Editar o texto
                    </button>
                  )}
                </>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden /> Fica só no seu registro</p>
              )}

              {l.mudou && l.proposto !== null && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[12px] leading-snug text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-testid="exame-mudou">
                  O exame foi recalculado depois da sua revisão e hoje diz: “{l.proposto}”.{' '}
                  <button type="button" className="font-semibold underline" onClick={() => mudar(l.chave, { texto: l.proposto ?? l.texto, original: l.proposto ?? l.original, mudou: false })}>Usar o texto atual</button>
                </p>
              )}
              {l.ausente && <p className="mt-2 text-[12px] text-muted-foreground">O exame não traz mais esta linha; ela continua como você confirmou.</p>}
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-2xl border-2 border-border bg-muted/40 p-4" aria-label="Levar o que foi confirmado">
        <p className="text-[16px] font-bold">Levar o que foi confirmado</p>
        <ul className="mb-4 mt-2 list-disc space-y-1 pl-5 text-[14px]" data-testid="resumo-da-revisao">
          <li>{frases.laudo}</li>
          <li>{frases.historico}</li>
          <li>{frases.soRegistro}</li>
        </ul>
        <div className="flex flex-col gap-1">
          <Button type="button" className="min-h-12 w-full rounded-xl text-[16px] font-semibold" disabled={salvar.isPending || linhas.length === 0} onClick={confirmar}>
            {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : 'Confirmar e levar'}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11 w-full text-muted-foreground" disabled={salvar.isPending} onClick={aoFechar}>Deixar para depois</Button>
        </div>
      </section>

      {rotuloDeAbrir && (
        <Link to={caminhoDeAbrir} className="inline-flex min-h-11 items-center justify-center gap-1.5 text-[15px] font-semibold text-primary">
          <ExternalLink className="h-4 w-4" aria-hidden /> {rotuloDeAbrir}
        </Link>
      )}
    </>
  );
}

interface Props {
  aberto: boolean;
  /** O item revisado. Fica preenchido enquanto a folha fecha, para o conteúdo não sumir no meio da animação. */
  item: ItemDoHub | null;
  presencial?: ExamePresencialDoHub;
  notaDeVideo?: NotaDeVideoDoHub;
  pacienteId: string;
  aoFechar: () => void;
}

/** A tela de revisão: o profissional confirma cada linha do exame e escolhe se vai para o laudo do cliente, o histórico clínico ou só o registro. */
export default function RevisarExame({ aberto, item, presencial, notaDeVideo, pacienteId, aoFechar }: Props) {
  return (
    <Sheet open={aberto && item !== null} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[94dvh] max-w-xl flex-col gap-4 overflow-y-auto rounded-t-[22px] p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        {item && <Conteudo key={item.chave} item={item} presencial={presencial} notaDeVideo={notaDeVideo} pacienteId={pacienteId} aoFechar={aoFechar} />}
      </SheetContent>
    </Sheet>
  );
}
