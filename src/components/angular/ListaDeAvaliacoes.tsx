import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  ROTULO_DO_LAUDO, autoriaDaAvaliacao, fotosDaAvaliacao, resumoDaAvaliacao, rotulosDasAvaliacoes, sublinhaDaAvaliacao, type Avaliacao,
} from '@/lib/angular/avaliacoes';
import { dataDaSessao } from '@/lib/angular/sessao';
import { VISTAS_DA_SESSAO } from '@/lib/angular/tiposSessao';
import { useFotosDoLaudo } from '@/hooks/useLaudoDaSessao';
import { useAuth } from '@/contexts/AuthContext';
import DetalheDaAvaliacao from '@/components/angular/DetalheDaAvaliacao';
import { ExcluirAvaliacao } from '@/components/angular/ExcluirAvaliacaoPostural';

/** Quantas avaliações a lista mostra antes de "Mostrar todas": cada uma pede o endereço temporário da sua miniatura. */
const LIMITE_VISIVEL = 8;

/** A primeira foto guardada da avaliação, pequena, para reconhecê-la na lista. Sem foto, um espaço vazio. */
function Miniatura({ avaliacao }: { avaliacao: Avaliacao }) {
  const fotos = useMemo(() => fotosDaAvaliacao(avaliacao), [avaliacao]);
  const primeira = useMemo(() => {
    const posicao = VISTAS_DA_SESSAO.find((p) => fotos[p]);
    return posicao ? { [posicao]: fotos[posicao] } : undefined;
  }, [fotos]);
  const { data: urls } = useFotosDoLaudo(primeira);
  const url = primeira ? urls?.[VISTAS_DA_SESSAO.find((p) => primeira[p]) ?? 'frente'] : undefined;
  return (
    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted" aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
    </div>
  );
}

function Selo({ children, tom = 'neutro' }: { children: string; tom?: 'neutro' | 'ok' | 'aviso' }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', {
      'bg-muted text-muted-foreground': tom === 'neutro',
      'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200': tom === 'ok',
      'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200': tom === 'aviso',
    })}>{children}</span>
  );
}

function UmaDaLista({ avaliacao, rotulo, pacienteId }: { avaliacao: Avaliacao; rotulo: string; pacienteId: string }) {
  const { user } = useAuth();
  const [aberta, setAberta] = useState(false);
  const resumo = resumoDaAvaliacao(avaliacao);
  const autoria = autoriaDaAvaliacao(avaliacao, user?.id);
  return (
    <li className="space-y-3 rounded-xl border border-border/60 p-3" data-testid="avaliacao-da-lista" data-sessao={avaliacao.id}>
      <div className="flex gap-3">
        <Miniatura avaliacao={avaliacao} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-semibold">{rotulo}</p>
          <p className="text-[12px] text-muted-foreground">{sublinhaDaAvaliacao(resumo)}</p>
          <div className="flex flex-wrap gap-1.5">
            <Selo tom={resumo.laudo === 'liberado' ? 'ok' : 'neutro'}>{ROTULO_DO_LAUDO[resumo.laudo]}</Selo>
            {autoria === 'voce' && <Selo>Feita por você</Selo>}
            {autoria === 'outro' && <Selo tom="aviso">Feita por outro profissional da equipe</Selo>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" aria-expanded={aberta} onClick={() => setAberta((a) => !a)}>
          Ver <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', aberta && 'rotate-180')} />
        </Button>
        <ExcluirAvaliacao avaliacao={avaliacao} pacienteId={pacienteId} />
      </div>
      {aberta && <div className="border-t border-border/50 pt-3"><DetalheDaAvaliacao avaliacao={avaliacao} /></div>}
    </li>
  );
}

/** Todas as avaliações por foto do cliente, da mais recente para a mais antiga, com o que cada uma guardou. */
export default function ListaDeAvaliacoes({ avaliacoes, pacienteId, nomeDoPaciente, carregando, erro }: {
  avaliacoes: Avaliacao[];
  pacienteId: string;
  nomeDoPaciente?: string;
  carregando: boolean;
  erro: boolean;
}) {
  const [todas, setTodas] = useState(false);
  const rotulos = useMemo(
    () => rotulosDasAvaliacoes(avaliacoes.map((a) => ({ id: a.id, quando: a.quando, posicoes: resumoDaAvaliacao(a).posicoes }))),
    [avaliacoes],
  );
  const datas = avaliacoes.map((a) => dataDaSessao(a.quando)).filter(Boolean);
  const periodo = datas.length > 1 ? ` · de ${datas[datas.length - 1]} a ${datas[0]}` : datas.length === 1 ? ` · ${datas[0]}` : '';
  const visiveis = todas ? avaliacoes : avaliacoes.slice(0, LIMITE_VISIVEL);

  return (
    <section className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 sm:p-4" aria-labelledby="titulo-lista-avaliacoes" data-testid="lista-de-avaliacoes">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="titulo-lista-avaliacoes" className="text-sm font-semibold">{nomeDoPaciente ? `Avaliações de ${nomeDoPaciente}` : 'Avaliações do cliente'}</h2>
          <p className="text-[12px] text-muted-foreground">
            {avaliacoes.length === 1 ? '1 avaliação' : `${avaliacoes.length} avaliações`}{periodo}
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
          <Link to={`/analise-angular?paciente=${pacienteId}`}><Plus className="h-3.5 w-3.5" /> Nova avaliação</Link>
        </Button>
      </div>
      {carregando && <p className="text-xs text-muted-foreground">Carregando as avaliações…</p>}
      {erro && <p className="text-xs text-destructive">Não consegui carregar as avaliações. Tente de novo em instantes.</p>}
      {!carregando && !erro && avaliacoes.length === 0 && (
        <p className="text-xs text-muted-foreground">Nenhuma avaliação postural por foto salva ainda. Em "Nova avaliação", salve cada posição e ela aparece aqui.</p>
      )}
      {visiveis.length > 0 && (
        <ul className="space-y-2">
          {visiveis.map((a) => <UmaDaLista key={a.id} avaliacao={a} rotulo={rotulos[a.id]} pacienteId={pacienteId} />)}
        </ul>
      )}
      {!todas && avaliacoes.length > LIMITE_VISIVEL && (
        <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setTodas(true)}>Mostrar todas ({avaliacoes.length})</Button>
      )}
    </section>
  );
}
