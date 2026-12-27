import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, BarChart3, ChevronDown, ClipboardList, ExternalLink, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { useExamesDoHub } from '@/hooks/useExamesDoHub';
import { useExcluirExamePresencial } from '@/hooks/useExcluirExamePresencial';
import { resumoDaAvaliacao, type Avaliacao } from '@/lib/angular/avaliacoes';
import {
  dataCurta, filtrarItens, filtrosDoHub, lerRevisao, linhasEmRevisaoDaNotaDeVideo, linhasEmRevisaoDoExame, vaiParaOHistorico, vaiParaOLaudo,
  type ExamePresencialDoHub, type FiltroDoHub, type ItemDoHub, type LinhaEmRevisao, type NotaDeVideoDoHub, type Selo,
} from '@/lib/examesHub';
import { CorpoDaAvaliacao } from './ExamesPosturaisCard';
import AdicionarExameFolha from './AdicionarExameFolha';
import RegistrarExameFolha from './RegistrarExameFolha';
import RevisarExame from './RevisarExame';
import { IconeDoExame, SeloDoExame } from './examesVisual';

/** Para onde a linha vai, como o profissional confirmou. */
function selosDaLinha(l: LinhaEmRevisao): Selo[] {
  const selos: Selo[] = [];
  if (vaiParaOLaudo(l)) selos.push({ id: 'laudo', rotulo: 'Laudo do cliente', tom: 'ok' });
  if (vaiParaOHistorico(l)) {
    selos.push(l.levadoEm ? { id: 'historico', rotulo: 'Histórico clínico', tom: 'ok' } : { id: 'historico_pendente', rotulo: 'Histórico: falta levar', tom: 'aviso' });
  }
  if (selos.length === 0) selos.push({ id: 'so_registro', rotulo: 'Só no seu registro', tom: 'neutro' });
  return selos;
}

function ExcluirExame({ pacienteId, id }: { pacienteId: string; id: string }) {
  const excluir = useExcluirExamePresencial(pacienteId);
  const [confirmando, setConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <Button type="button" variant="outline" size="sm" className="min-h-10 gap-1.5 border-destructive/40 text-destructive hover:text-destructive" onClick={() => setConfirmando(true)}>
        <Trash2 className="h-4 w-4" aria-hidden /> Excluir exame
      </Button>
    );
  }
  return (
    <div role="alert" className="w-full space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3" data-testid="confirmar-exclusao-exame">
      <p className="text-sm font-semibold">Excluir este exame?</p>
      <p className="text-xs text-foreground/80">O resultado sai desta lista, do que o cliente vê e dos planos de IA. O que já entrou no histórico clínico da avaliação continua lá. Não dá para desfazer.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="min-h-10 gap-1.5"
          disabled={excluir.isPending}
          onClick={() => excluir.mutate(id, {
            onSuccess: () => toast.success('Exame excluído'),
            onError: (e) => toast.error(e instanceof Error && e.message ? e.message : 'Não consegui excluir o exame. Tente de novo.'),
          })}
        >
          {excluir.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />} Excluir exame
        </Button>
        <Button type="button" variant="outline" size="sm" className="min-h-10" disabled={excluir.isPending} onClick={() => setConfirmando(false)}>Cancelar</Button>
      </div>
    </div>
  );
}

interface CorpoProps {
  item: ItemDoHub;
  presencial?: ExamePresencialDoHub;
  notaDeVideo?: NotaDeVideoDoHub;
  pacienteId: string;
  aoRevisar: () => void;
}

/** O que se abre num exame presencial ou numa análise em vídeo: as linhas, para onde cada uma foi, e as ações do autor. */
function CorpoDoExame({ item, presencial, notaDeVideo, pacienteId, aoRevisar }: CorpoProps) {
  const { user } = useAuth();
  const linhas = useMemo(() => {
    if (presencial) return linhasEmRevisaoDoExame(presencial);
    return notaDeVideo ? linhasEmRevisaoDaNotaDeVideo(notaDeVideo) : [];
  }, [presencial, notaDeVideo]);
  const revisado = !!lerRevisao(presencial ? presencial.revisao : notaDeVideo?.dados_extras?.revisao);
  const liberadoInteiro = !!presencial && presencial.visivel_paciente && !revisado;
  const souAutor = !!user && item.autorId === user.id;
  const deOutro = !!user && item.autorId !== null && item.autorId !== user.id;
  const analise = presencial?.tipo === 'dinamometria' && !!presencial.dados?.analise;

  return (
    <div className="space-y-3 border-t border-border/50 p-3.5" data-testid="corpo-do-exame">
      {liberadoInteiro && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[13px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          O cliente vê este exame inteiro: ele foi liberado antes da revisão por linha. Para escolher só algumas linhas, use “Revisar e levar”.
        </p>
      )}
      {!revisado && !liberadoInteiro && (
        <p className="text-[13px] leading-snug text-muted-foreground">Ainda sem revisão: o cliente não vê nada deste exame e o histórico clínico não recebe nada.</p>
      )}

      {linhas.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {linhas.map((l) => (
            <li key={l.chave} className="rounded-xl bg-muted/40 p-2.5" data-testid="linha-do-resumo">
              <p className="text-[13px] font-semibold leading-tight">{l.titulo}</p>
              <p className="mt-0.5 whitespace-pre-line break-words text-[14px] leading-snug">{l.texto}</p>
              {revisado && <div className="mt-1.5 flex flex-wrap gap-1.5">{selosDaLinha(l).map((s) => <SeloDoExame key={s.id} selo={s} />)}</div>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">Este exame não tem linhas para mostrar.</p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
        {souAutor && (
          <Button type="button" variant={revisado ? 'outline' : 'default'} size="sm" className="min-h-10 gap-1.5" onClick={aoRevisar}>
            <Pencil className="h-4 w-4" aria-hidden /> {revisado ? 'Revisar de novo' : 'Revisar e levar'}
          </Button>
        )}
        {analise && (
          <Button asChild variant="outline" size="sm" className="min-h-10 gap-1.5">
            <Link to={`/pacientes/${pacienteId}/dinamometria`}><ExternalLink className="h-4 w-4" aria-hidden /> Abrir análise</Link>
          </Button>
        )}
        {souAutor && item.origem === 'exame' && <ExcluirExame pacienteId={pacienteId} id={item.id} />}
        {deOutro && <p className="text-[12px] text-muted-foreground">Registrado por outro profissional da equipe: só quem registrou revisa ou exclui.</p>}
      </div>
    </div>
  );
}

interface LinhaProps {
  item: ItemDoHub;
  pacienteId: string;
  presencial?: ExamePresencialDoHub;
  notaDeVideo?: NotaDeVideoDoHub;
  avaliacao?: Avaliacao;
  podeComparar: boolean;
  aoRevisar: () => void;
}

function ItemDaLista({ item, pacienteId, presencial, notaDeVideo, avaliacao, podeComparar, aoRevisar }: LinhaProps) {
  const [aberto, setAberto] = useState(false);
  const data = dataCurta(item.data);

  return (
    <li className="rounded-2xl border border-border/60 bg-card" data-testid="exame-do-hub" data-categoria={item.categoria} data-origem={item.origem}>
      <button type="button" aria-expanded={aberto} className="flex w-full items-start gap-3 p-3.5 text-left" onClick={() => setAberto((a) => !a)}>
        <IconeDoExame categoria={item.categoria} />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-bold leading-tight">{item.titulo}</span>
          <span className="mt-0.5 block text-[13px] text-muted-foreground">{data || 'Data não informada'}</span>
          {item.resumo && <span className="mt-1 line-clamp-3 block text-[14px] leading-snug">{item.resumo}</span>}
          <span className="mt-2 flex flex-wrap gap-1.5">{item.selos.map((s) => <SeloDoExame key={s.id} selo={s} />)}</span>
        </span>
        <ChevronDown className={cn('mt-1 h-5 w-5 flex-none text-muted-foreground transition-transform', aberto && 'rotate-180')} aria-hidden />
      </button>
      {aberto && item.origem === 'postural' && avaliacao && <CorpoDaAvaliacao avaliacao={avaliacao} pacienteId={pacienteId} podeComparar={podeComparar} />}
      {aberto && item.origem !== 'postural' && <CorpoDoExame item={item} presencial={presencial} notaDeVideo={notaDeVideo} pacienteId={pacienteId} aoRevisar={aoRevisar} />}
    </li>
  );
}

function Filtro({ ativo, aguardando, aoEscolher, rotulo, quantos }: { ativo: boolean; aguardando: boolean; aoEscolher: () => void; rotulo: string; quantos: number }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={aoEscolher}
      data-testid="filtro-do-hub"
      className={cn(
        'inline-flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold transition-colors',
        ativo && 'border-primary bg-primary text-primary-foreground',
        !ativo && aguardando && 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
        !ativo && !aguardando && 'border-border bg-background text-foreground hover:bg-muted',
      )}
    >
      {rotulo} <span className={cn('font-bold', !ativo && !aguardando && 'text-muted-foreground')}>{quantos}</span>
    </button>
  );
}

/**
 * Todos os exames e testes do cliente num cartão só: biofotogrametria, vídeo, dinamometria, eletromiografia, bioimpedância, pisada e baropodometria.
 * O resultado fica guardado aqui; o cliente só vê, e o histórico clínico só recebe, o que o profissional confirmar na revisão.
 */
export default function ExamesETestesCard({ pacienteId }: { pacienteId: string }) {
  const hub = useExamesDoHub(pacienteId);
  const [filtro, setFiltro] = useState<FiltroDoHub>('todos');
  const [adicionando, setAdicionando] = useState(false);
  const [formulario, setFormulario] = useState<{ exames: string[]; titulo: string }>({ exames: ['bioimpedancia'], titulo: 'Bioimpedância' });
  const [formularioAberto, setFormularioAberto] = useState(false);
  const [revisando, setRevisando] = useState<string | null>(null);
  const [revisaoAberta, setRevisaoAberta] = useState(false);

  const { itens, posturais } = hub;
  const filtros = useMemo(() => filtrosDoHub(itens), [itens]);
  const filtroAtivo: FiltroDoHub = filtros.some((f) => f.id === filtro) ? filtro : 'todos';
  const visiveis = useMemo(() => filtrarItens(itens, filtroAtivo), [itens, filtroAtivo]);
  const comMedidas = posturais.avaliacoes.filter((a) => (a.sessao ? resumoDaAvaliacao(a).posicoes : 0) > 0).length;
  const vazio = !hub.carregando && !hub.erro && itens.length === 0;
  const itemRevisado = revisando ? itens.find((i) => i.chave === revisando) ?? null : null;

  const abrirFormulario = (exames: string[], titulo: string) => {
    setFormulario({ exames, titulo });
    setAdicionando(false);
    setFormularioAberto(true);
  };

  const revisar = (item: ItemDoHub) => {
    setRevisando(item.chave);
    setRevisaoAberta(true);
  };

  return (
    <Card data-testid="exames-e-testes">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 flex-none text-primary" aria-hidden />
          <h3 className="text-base font-semibold">Exames e testes</h3>
          {itens.length > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-100 px-1.5 text-[11px] font-bold text-teal-700 dark:bg-teal-950 dark:text-teal-300" aria-label={`${itens.length} no total`}>
              {itens.length}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        <Button type="button" className="min-h-12 w-full gap-2 rounded-xl text-[16px] font-semibold" onClick={() => setAdicionando(true)}>
          <Plus className="h-5 w-5" aria-hidden /> Adicionar exame
        </Button>

        {filtros.length > 2 && (
          <div role="group" aria-label="Filtrar a lista" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {filtros.map((f) => (
              <Filtro key={f.id} ativo={f.id === filtroAtivo} aguardando={f.id === 'aguardando'} rotulo={f.rotulo} quantos={f.quantos} aoEscolher={() => setFiltro(f.id)} />
            ))}
          </div>
        )}

        {hub.carregando && itens.length === 0 && <p className="text-xs text-muted-foreground">Carregando…</p>}
        {hub.erro && <p className="text-xs text-destructive">Não consegui carregar todos os exames. Atualize a página para tentar de novo.</p>}
        {vazio && <p className="text-sm text-muted-foreground">Nenhum exame ou teste registrado ainda. Toque em “Adicionar exame” para começar.</p>}

        {visiveis.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {visiveis.map((item) => (
              <ItemDaLista
                key={item.chave}
                item={item}
                pacienteId={pacienteId}
                presencial={item.origem === 'exame' ? hub.presenciais.find((p) => p.id === item.id) : undefined}
                notaDeVideo={item.origem === 'video' ? hub.videos.find((n) => n.id === item.id) : undefined}
                avaliacao={item.origem === 'postural' ? posturais.avaliacoes.find((a) => a.id === item.id) : undefined}
                podeComparar={comMedidas >= 2}
                aoRevisar={() => revisar(item)}
              />
            ))}
          </ul>
        )}

        {posturais.avaliacoes.length + posturais.arquivadas.length > 0 && (
          <Button asChild variant="outline" size="sm" className="min-h-10 gap-1.5">
            <Link to={`/analise-angular?paciente=${pacienteId}&modo=estatistica`}><BarChart3 className="h-4 w-4" aria-hidden /> Evolução e comparação</Link>
          </Button>
        )}
        {!hub.carregando && posturais.arquivadas.length > 0 && (
          <Button asChild variant="ghost" size="sm" className="h-auto min-h-10 w-full justify-start gap-1.5 whitespace-normal px-2 py-2 text-left text-xs text-muted-foreground" data-testid="atalho-das-arquivadas">
            <Link to={`/analise-angular?paciente=${pacienteId}&modo=estatistica`}>
              <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {posturais.arquivadas.length === 1 ? '1 avaliação arquivada. Para ver, abra "Evolução e comparação".' : `${posturais.arquivadas.length} avaliações arquivadas. Para ver, abra "Evolução e comparação".`}
            </Link>
          </Button>
        )}

        <p className="text-[12px] leading-snug text-muted-foreground" data-testid="nota-do-cartao">
          O resultado fica guardado aqui. O cliente só vê, e o histórico clínico só recebe, o que você confirmar. Os planos de IA continuam usando o resultado inteiro.
        </p>
      </CardContent>

      <AdicionarExameFolha aberto={adicionando} pacienteId={pacienteId} aoFechar={() => setAdicionando(false)} aoAbrirFormulario={abrirFormulario} />
      <RegistrarExameFolha aberto={formularioAberto} exames={formulario.exames} titulo={formulario.titulo} pacienteId={pacienteId} aoFechar={() => setFormularioAberto(false)} />
      <RevisarExame
        aberto={revisaoAberta}
        item={itemRevisado}
        presencial={itemRevisado?.origem === 'exame' ? hub.presenciais.find((p) => p.id === itemRevisado.id) : undefined}
        notaDeVideo={itemRevisado?.origem === 'video' ? hub.videos.find((n) => n.id === itemRevisado.id) : undefined}
        pacienteId={pacienteId}
        aoFechar={() => setRevisaoAberta(false)}
      />
    </Card>
  );
}
