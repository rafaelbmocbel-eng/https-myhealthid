import { useNavigate } from 'react-router-dom';
import { ChevronRight, FileText } from 'lucide-react';
import { TOM_DA_SITUACAO } from '@/components/notas/tons';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import { useNotasPendentes } from '@/hooks/useNotasFiscais';
import { enderecoDasNotas, lembreteDeNotas } from '@/lib/notasFiscais/regras';
import { cn } from '@/lib/utils';

/** Lembrete de notas fiscais sem anotação: só para quem controla as notas e só quando falta alguma. */
export default function NotasFiscaisNaHoje() {
  const navigate = useNavigate();
  const donoFiscal = useEhDonoFiscal();
  const { data } = useNotasPendentes();
  const lembrete = donoFiscal ? lembreteDeNotas(data) : null;
  if (!lembrete) return null;

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => navigate(enderecoDasNotas(lembrete.mes))}
        aria-label={`${lembrete.titulo}. ${lembrete.subtitulo}. Abrir Notas fiscais do mês`}
        className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-card px-3.5 py-3 text-left shadow-sm transition hover:shadow-md active:scale-[0.99]"
      >
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', TOM_DA_SITUACAO.falta.caixa)} aria-hidden="true">
          <FileText className="h-[22px] w-[22px]" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold leading-tight">{lembrete.titulo}</span>
          <span className="text-[13px] leading-snug text-muted-foreground">{lembrete.subtitulo}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>
  );
}
