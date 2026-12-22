import { Sparkles } from 'lucide-react';
import type { CartaoDeQuestionario } from '@/lib/proximoPassoQuestionario';

interface Props {
  cartao: CartaoDeQuestionario;
  onAbrir: () => void;
  onAdiar: () => void;
}

/** "Seu próximo passo" quando o passo é um questionário: um botão que abre e outro que adia por alguns dias. */
export default function CartaoQuestionarioDoInicio({ cartao, onAbrir, onAdiar }: Props) {
  return (
    <section aria-label="Seu próximo passo" className="w-full rounded-2xl bg-primary text-primary-foreground p-4 space-y-2.5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-foreground/15 flex items-center justify-center shrink-0">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">Seu próximo passo</p>
          <p className="text-sm font-bold leading-tight text-balance">{cartao.titulo}</p>
          <p className="text-xs opacity-90 leading-snug mt-0.5">{cartao.sub}</p>
          {cartao.fila && <p className="text-[11px] opacity-75 mt-0.5">{cartao.fila}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onAbrir}
          className="min-h-[44px] rounded-xl bg-primary-foreground px-[18px] text-sm font-bold text-primary active:scale-[0.98]"
        >
          {cartao.cta} →
        </button>
        <button
          type="button"
          onClick={onAdiar}
          className="min-h-[44px] px-3 text-[13px] font-semibold underline underline-offset-4 opacity-90"
        >
          Agora não
        </button>
      </div>
    </section>
  );
}
