import { useEffect, useMemo, useState } from 'react';
import { Camera, Check, ClipboardPlus, Loader2, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { MedidaSalva } from '@/lib/angular/comparar';
import { ROTULO_VISTA_SESSAO, type PosicaoPostural } from '@/lib/angular/tiposSessao';
import {
  AVISO_AVALIACAO_TEXTO, AVISO_AVALIACAO_TITULO, ERRO_DO_METODO_GRAUS, ROTULO_CRITERIO, ROTULO_FONTES, ROTULO_NIVEL, ROTULO_PESQUISA, agruparItensPorRegiao, linhaParaAvaliacao, linhasDoBloco, montarItens, montarLaudoLiberado,
  resumoDaRevisao, type ItemDoLaudo, type NivelDoLaudo, type RevisaoDoItem, type RevisaoDoLaudo,
} from '@/lib/angular/laudoPostural';
import { FONTES, ROTULO_EVIDENCIA, linkDaFonte, type Evidencia } from '@/lib/angular/laudoMusculos';
import { levarParaAvaliacao, useFotosDoLaudo, useLaudoDaSessao, type ErroAoLevar, type FotosDaSessao } from '@/hooks/useLaudoDaSessao';

const MSG_AO_LEVAR: Record<ErroAoLevar, string> = {
  sem_avaliacao: 'Este cliente ainda não tem avaliação presencial. Faça a avaliação e depois leve o achado.',
  avaliacao_de_outro: 'A avaliação presencial mais recente é de outro profissional; só ele pode acrescentar nela.',
  falhou: 'Não consegui levar para a avaliação. Tente de novo.',
};

export interface PosicaoDoLaudo {
  posicao: PosicaoPostural;
  medidas: MedidaSalva[];
  /** Foto com as marcações do módulo; null quando a foto já não está na memória. */
  foto: string | null;
}

const COR_NIVEL: Record<NivelDoLaudo, string> = {
  dentro_do_erro: 'bg-muted text-foreground/80',
  leve: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  acentuado: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
  sem_classificacao: 'bg-muted text-muted-foreground',
};

const COR_EVIDENCIA: Record<Evidencia, string> = {
  consistente: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  limitada: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  conflitante: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  clinica: 'bg-muted text-foreground/80',
};

const f1 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function valorDoItem(i: ItemDoLaudo): string {
  if (i.medida.unidade) return '';
  return `${f1(i.medida.graus)}°`;
}

function Edicao({ item, aoSalvar, aoCancelar }: { item: ItemDoLaudo; aoSalvar: (r: Partial<RevisaoDoItem>) => void; aoCancelar: () => void }) {
  const [achado, setAchado] = useState(item.revisao.achado ?? item.sugestao.achado);
  const [causa, setCausa] = useState(item.revisao.causa ?? '');
  const [conduta, setConduta] = useState(item.revisao.conduta ?? item.sugestao.conduta);
  return (
    <div className="space-y-2 rounded-xl border-2 border-primary/60 p-2.5">
      <p className="text-xs font-semibold text-primary">Editando o texto</p>
      <label className="block space-y-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Achado (o que o cliente lê)
        <Textarea value={achado} onChange={(e) => setAchado(e.target.value)} rows={3} className="text-sm font-normal normal-case tracking-normal text-foreground" />
      </label>
      <label className="block space-y-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Causa confirmada no exame
        <Textarea value={causa} onChange={(e) => setCausa(e.target.value)} rows={2} placeholder="Ex.: Trendelenburg positivo à esquerda" className="text-sm font-normal normal-case tracking-normal text-foreground" />
      </label>
      <label className="block space-y-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        O que fazer
        <Textarea value={conduta} onChange={(e) => setConduta(e.target.value)} rows={2} className="text-sm font-normal normal-case tracking-normal text-foreground" />
      </label>
      <div className="flex gap-2">
        <Button type="button" className="min-h-11 flex-1" onClick={() => aoSalvar({ achado: achado.trim(), causa: causa.trim(), conduta: conduta.trim() })}>Salvar texto</Button>
        <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={aoCancelar}>Cancelar</Button>
      </div>
      <Button type="button" variant="ghost" size="sm" className="h-10 w-full text-xs" onClick={() => aoSalvar({ achado: undefined, causa: undefined, conduta: undefined })}>
        Voltar ao texto sugerido
      </Button>
    </div>
  );
}

function MusculosDaRegiao({ item }: { item: ItemDoLaudo }) {
  const d = item.musculos;
  if (d.tipo === 'sem_hipotese') {
    return <p className="text-[11px] text-muted-foreground" data-testid={`musculos-${item.chave}`}>Grupos musculares e incômodos: sem hipótese com apoio em estudo ({d.motivo}).</p>;
  }
  if (d.tipo !== 'hipotese') return null;
  const h = d.hipotese;
  const linhas = linhasDoBloco({ hipotese: h, nota: d.nota }).filter((l) => l.rotulo !== ROTULO_FONTES && l.rotulo !== ROTULO_PESQUISA);
  return (
    <div className="space-y-1.5 rounded-xl border border-border/60 bg-muted/30 p-2.5" data-testid={`musculos-${item.chave}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Grupos musculares e incômodos (hipóteses)</p>
      {d.condicional && <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{d.condicional}</p>}
      <dl className="space-y-1 text-[13px]">
        {linhas.map((l) => (
          <div key={l.rotulo}>
            <dt className="inline font-semibold text-primary">{l.rotulo}: </dt>
            <dd className="inline">{l.texto}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
        {h.tensos.length + h.fracos.length > 0 && <span className={cn('rounded-full px-2 py-0.5', COR_EVIDENCIA[h.evidenciaMusculos])}>Músculos: {ROTULO_EVIDENCIA[h.evidenciaMusculos]}</span>}
        {h.incomodos.length > 0 && <span className={cn('rounded-full px-2 py-0.5', COR_EVIDENCIA[h.evidenciaIncomodos])}>Incômodos: {ROTULO_EVIDENCIA[h.evidenciaIncomodos]}</span>}
      </div>
      <p className="text-[12px] text-muted-foreground">{d.nota}</p>
      {h.fontes.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Fontes:{' '}
          {h.fontes.map((id, n) => {
            const link = linkDaFonte(FONTES[id]);
            return (
              <span key={id}>
                {n > 0 && '; '}
                {link ? <a href={link} target="_blank" rel="noreferrer" className="underline">{FONTES[id].rotulo}</a> : FONTES[id].rotulo}
              </span>
            );
          })}
        </p>
      )}
    </div>
  );
}

function CartaoDaRegiao({ item, ocupado, aoMudar, aoLevar, aoVerFoto }: {
  item: ItemDoLaudo; ocupado: boolean; aoMudar: (r: Partial<RevisaoDoItem>) => void; aoLevar?: () => Promise<void>;
  /** Abre a foto de onde o achado veio; sem ela (foto fora da memória do aparelho), a posição aparece só como texto. */
  aoVerFoto?: () => void;
}) {
  const [levando, setLevando] = useState(false);
  const [editando, setEditando] = useState(false);
  const { revisao: r, sugestao: s, classificacao: c } = item;
  const valor = valorDoItem(item);
  const editado = !!(r.achado || r.causa || r.conduta);
  return (
    <article className="space-y-2 rounded-2xl border border-border/60 bg-card p-3" data-testid={`laudo-${item.chave}`}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[15px] font-semibold">{item.regiao}</h4>
        <span className="flex items-center gap-2">
          {valor && <strong className="text-lg tabular-nums">{valor}</strong>}
          <span className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', COR_NIVEL[c.nivel])}>{ROTULO_NIVEL[c.nivel]}</span>
        </span>
      </div>
      <div>
        {aoVerFoto
          ? (
            <button type="button" onClick={aoVerFoto} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary" aria-label={`${ROTULO_VISTA_SESSAO[item.posicao]}: ver foto`}>
              <Camera className="h-3 w-3" /> {ROTULO_VISTA_SESSAO[item.posicao]} · ver foto
            </button>
          )
          : <span className="inline-block rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-foreground/80">{ROTULO_VISTA_SESSAO[item.posicao]}</span>}
      </div>
      <p className="text-[11px] text-muted-foreground">{c.explicacao}{c.criterio && ` (${ROTULO_CRITERIO[c.criterio]})`}</p>

      {editando ? (
        <Edicao item={item} aoCancelar={() => setEditando(false)} aoSalvar={(x) => { aoMudar(x); setEditando(false); }} />
      ) : (
        <>
          <p className="text-sm"><span className="text-muted-foreground">Na foto: </span>{r.achado || s.achado}</p>
          {r.causa && <p className="text-sm"><span className="text-muted-foreground">Causa confirmada: </span>{r.causa}</p>}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Possíveis causas (hipóteses)</p>
            <ul className="mt-1 space-y-1 text-[13px]">
              {s.causas.map((x) => (
                <li key={x.texto} className="flex items-baseline gap-1.5">
                  <span className={cn('shrink-0 rounded px-1.5 text-[10px] font-semibold', x.tipo === 'investigar' ? 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200' : 'bg-muted text-foreground/80')}>{x.tipo}</span>
                  <span>{x.texto}</span>
                </li>
              ))}
            </ul>
          </div>
          <MusculosDaRegiao item={item} />
          <p className="rounded-r-lg border-l-[3px] border-primary bg-primary/5 px-2 py-1.5 text-[13px]"><strong className="text-primary">Confirmar no exame físico:</strong> {s.testes}</p>
          <p className="text-[13px]"><strong className="text-primary">Se confirmar:</strong> {r.conduta || s.conduta}</p>
        </>
      )}

      {!editando && (
        <div className="space-y-2 border-t border-border/50 pt-2">
          {r.estado === 'pendente' && (
            <>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Aguardando sua revisão · não vai para o cliente</p>
              <div className="flex gap-2">
                <Button type="button" className="min-h-11 flex-1 gap-1" disabled={ocupado} onClick={() => aoMudar({ estado: 'confirmado', mostrarCliente: true })}><Check className="h-4 w-4" /> Confirmado</Button>
                <Button type="button" variant="outline" className="min-h-11 flex-1 gap-1" disabled={ocupado} onClick={() => aoMudar({ estado: 'descartado', mostrarCliente: false })}><X className="h-4 w-4" /> Não confirmado</Button>
              </div>
            </>
          )}
          {r.estado === 'confirmado' && (
            <>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">✓ Confirmado no exame físico{editado && <span className="font-normal text-muted-foreground"> · texto editado por você</span>}</p>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={r.mostrarCliente} disabled={ocupado} onChange={(e) => aoMudar({ mostrarCliente: e.target.checked })} />
                No laudo do cliente
              </label>
              {r.naAvaliacao ? (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">✓ Na avaliação presencial ({new Date(r.naAvaliacao.em).toLocaleDateString('pt-BR')})</p>
              ) : aoLevar && (
                <Button type="button" variant="outline" className="min-h-11 w-full gap-1.5" disabled={ocupado || levando}
                  onClick={async () => { setLevando(true); try { await aoLevar(); } finally { setLevando(false); } }}>
                  {levando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardPlus className="h-4 w-4" />} Levar para a avaliação
                </Button>
              )}
            </>
          )}
          {r.estado === 'descartado' && (
            <p className="rounded-lg bg-muted px-2 py-1.5 text-xs text-muted-foreground">Não confirmado no exame · fica só no seu registro</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" className="h-10 px-2 text-xs" disabled={ocupado} onClick={() => setEditando(true)}>Editar texto</Button>
            {r.estado !== 'pendente' && (
              <Button type="button" variant="ghost" size="sm" className="h-10 px-2 text-xs" disabled={ocupado} onClick={() => aoMudar({ estado: 'pendente', mostrarCliente: false })}>Desfazer revisão</Button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * Laudo por região da sessão. As fotos com as marcações aparecem uma vez, no alto, e os achados vêm da cabeça aos pés, agrupados por
 * região do corpo; cada achado diz de qual foto veio e abre essa foto. O profissional confirma ou descarta cada achado no exame
 * físico e pode reescrever o texto; o cliente só vê o que foi confirmado e marcado, depois de "Liberar" (também da cabeça aos pés).
 */
export default function LaudoPorRegiao({ posicoes, idadeAnos, pacienteId, sessaoId, userId }: {
  posicoes: PosicaoDoLaudo[];
  idadeAnos: number | null;
  pacienteId: string | null;
  sessaoId: string;
  userId: string | undefined;
}) {
  const fotosLocais = useMemo<FotosDaSessao>(() => Object.fromEntries(posicoes.map((p) => [p.posicao, p.foto])), [posicoes]);
  const { nota, carregando, erroAoCarregar, salvar } = useLaudoDaSessao({ pacienteId, sessaoId, userId, fotosLocais });
  const { data: fotosGuardadas } = useFotosDoLaudo(nota?.dados.fotos);
  const [revisao, setRevisao] = useState<RevisaoDoLaudo>({});
  const [carregou, setCarregou] = useState(false);
  const [fotoAberta, setFotoAberta] = useState<PosicaoPostural | null>(null);

  useEffect(() => {
    if (carregou || carregando) return;
    setRevisao(nota?.dados.revisao ?? {});
    setCarregou(true);
  }, [nota, carregando, carregou]);

  const itens = useMemo(() => montarItens(posicoes, idadeAnos, revisao), [posicoes, idadeAnos, revisao]);
  const grupos = useMemo(() => agruparItensPorRegiao(itens), [itens]);
  const fotosDaTela = useMemo(
    () => posicoes.filter((p) => itens.some((i) => i.posicao === p.posicao)).map((p) => ({ posicao: p.posicao, url: p.foto ?? fotosGuardadas?.[p.posicao] ?? null })),
    [posicoes, itens, fotosGuardadas],
  );
  const urlDaFoto = (posicao: PosicaoPostural) => fotosDaTela.find((f) => f.posicao === posicao)?.url ?? null;
  const resumo = resumoDaRevisao(itens);
  const liberadoEm = nota?.dados.liberado?.liberadoEm;
  const semPaciente = !pacienteId;

  const mudar = (item: ItemDoLaudo, parte: Partial<RevisaoDoItem>) => {
    const nova: RevisaoDoLaudo = {
      ...revisao,
      [item.chave]: { ...item.revisao, ...parte, revisadoEm: new Date().toISOString() },
    };
    setRevisao(nova);
    if (semPaciente) return;
    salvar.mutate({ revisao: nova }, { onError: () => toast.error('Não consegui salvar a revisão. Tente de novo.') });
  };

  const levar = async (item: ItemDoLaudo) => {
    if (!pacienteId || !userId) return;
    const res = await levarParaAvaliacao(pacienteId, userId, linhaParaAvaliacao(item, new Date(nota?.criadaEm ?? Date.now())));
    if ('erro' in res) {
      toast.error(MSG_AO_LEVAR[res.erro]);
      return;
    }
    mudar(item, { naAvaliacao: { avaliacaoId: res.avaliacaoId, em: new Date().toISOString() } });
    toast.success('Achado levado para a avaliação presencial (Achados de exames).');
  };

  const liberar = () => {
    const liberado = montarLaudoLiberado(itens);
    salvar.mutate({ revisao, liberado }, {
      onSuccess: () => toast.success(liberado.itens.length === 1 ? '1 achado liberado para o cliente.' : `${liberado.itens.length} achados liberados para o cliente.`),
      onError: () => toast.error('Não consegui liberar o laudo. Tente de novo.'),
    });
  };

  if (itens.length === 0) {
    return <p className="rounded-2xl border border-border/60 bg-card p-3 text-xs text-muted-foreground">Ainda não há medida com texto de laudo nesta sessão.</p>;
  }

  return (
    <div className="space-y-3" data-testid="laudo-por-regiao">
      <section className="space-y-1 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
        <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Tudo aqui são possibilidades</p>
        <p className="text-[13px] text-amber-900/90 dark:text-amber-100/90">Os achados, as causas, os grupos musculares e os incômodos vêm só da foto. Cada um precisa ser confirmado com os testes físicos indicados antes de virar conclusão ou conduta.</p>
        <p className="text-[13px] font-semibold text-amber-900 dark:text-amber-100" data-testid="aviso-avaliacao">{AVISO_AVALIACAO_TITULO}.</p>
        <p className="text-[12px] text-amber-900/90 dark:text-amber-100/90">{AVISO_AVALIACAO_TEXTO}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-semibold">Sua revisão</p>
          <span className="text-[13px] font-semibold text-primary">{resumo.revisados} de {resumo.total} achados</span>
        </div>
        <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-primary" style={{ width: `${resumo.total ? (100 * resumo.revisados) / resumo.total : 0}%` }} /></div>
        <p className="text-[12px] text-muted-foreground">O cliente só vê o que você confirmar no exame físico e marcar para ele. Classificação: até {ERRO_DO_METODO_GRAUS}° é erro do método da foto; leve vai até o dobro; acima disso, acentuado (critério da clínica). Onde há corte publicado, ele é usado e aparece como referência.</p>
        {semPaciente && <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Escolha o paciente para salvar e liberar o laudo.</p>}
        {erroAoCarregar && <p className="text-xs text-destructive">Não consegui carregar a revisão salva desta sessão.</p>}
      </section>

      <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3" data-testid="fotos-do-laudo">
        <p className="text-sm font-semibold">Fotos com as marcações</p>
        <div className="grid grid-cols-2 gap-2">
          {fotosDaTela.map((f) => (
            <button key={f.posicao} type="button" disabled={!f.url} onClick={() => setFotoAberta(f.posicao)} className="space-y-1 text-left disabled:cursor-default" aria-label={f.url ? `Ampliar a foto ${ROTULO_VISTA_SESSAO[f.posicao].toLowerCase()}` : `Foto ${ROTULO_VISTA_SESSAO[f.posicao].toLowerCase()} fora da memória do aparelho`}>
              {f.url
                ? <img src={f.url} alt={`Foto ${ROTULO_VISTA_SESSAO[f.posicao].toLowerCase()} com as marcações`} className="aspect-[3/4] w-full rounded-xl border border-border/60 object-cover" />
                : <div className="flex aspect-[3/4] w-full items-center justify-center rounded-xl bg-muted/50 p-2 text-center text-[11px] text-muted-foreground">Foto fora da memória do aparelho</div>}
              <span className="block text-[12px] font-semibold">{ROTULO_VISTA_SESSAO[f.posicao]}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Toque numa foto para ampliar. Cada achado abaixo diz de qual foto veio.
          {fotosDaTela.some((f) => !f.url) && ' A foto que não está mais na memória do aparelho não abre; os valores continuam aqui.'}
        </p>
      </section>

      {grupos.map((g) => (
        <section key={g.id} className="space-y-2" aria-label={g.nome}>
          <div className="flex items-baseline justify-between gap-2 border-b border-border/60 pb-1 pt-2">
            <h3 className="text-base font-semibold">{g.nome}</h3>
            <span className="text-[12px] text-muted-foreground">{g.itens.filter((i) => i.revisao.estado !== 'pendente').length} de {g.itens.length} revisados</span>
          </div>
          {g.itens.map((i) => (
            <CartaoDaRegiao
              key={i.chave} item={i} ocupado={salvar.isPending} aoMudar={(x) => mudar(i, x)} aoLevar={semPaciente ? undefined : () => levar(i)}
              aoVerFoto={urlDaFoto(i.posicao) ? () => setFotoAberta(i.posicao) : undefined}
            />
          ))}
        </section>
      ))}

      <Dialog open={fotoAberta !== null} onOpenChange={(aberto) => { if (!aberto) setFotoAberta(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{fotoAberta ? ROTULO_VISTA_SESSAO[fotoAberta] : ''}</DialogTitle>
            <DialogDescription>Foto com as marcações da avaliação.</DialogDescription>
          </DialogHeader>
          {fotoAberta && urlDaFoto(fotoAberta) && (
            <img src={urlDaFoto(fotoAberta) ?? ''} alt={`Foto ${ROTULO_VISTA_SESSAO[fotoAberta].toLowerCase()} ampliada, com as marcações`} className="max-h-[70vh] w-full rounded-xl object-contain" />
          )}
        </DialogContent>
      </Dialog>

      <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
        <p className="text-sm font-semibold">Liberar para o cliente</p>
        <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-muted-foreground">
          <li>{resumo.vaoParaOCliente} {resumo.vaoParaOCliente === 1 ? 'achado confirmado vai' : 'achados confirmados vão'} para o cliente</li>
          <li>{resumo.pendentes} {resumo.pendentes === 1 ? 'aguarda' : 'aguardam'} sua revisão e {resumo.pendentes === 1 ? 'fica' : 'ficam'} só com você</li>
          <li>{resumo.descartados} não {resumo.descartados === 1 ? 'confirmado fica' : 'confirmados ficam'} só no seu registro</li>
        </ul>
        {liberadoEm && <p className="text-[11px] text-muted-foreground">Última liberação: {new Date(liberadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. Liberar de novo substitui o que o cliente vê.</p>}
        <Button type="button" className="min-h-11 w-full gap-1.5" disabled={semPaciente || salvar.isPending || (resumo.vaoParaOCliente === 0 && !liberadoEm)} onClick={liberar}>
          {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Liberar laudo revisado
        </Button>
      </section>
    </div>
  );
}
