import { ChevronDown, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  aberto: boolean;
  onAlternar: () => void;
  onEntendi: () => void;
  onNaoSei: () => void;
}

export default function ComoFunciona({ aberto, onAlternar, onEntendi, onNaoSei }: Props) {
  if (!aberto) {
    return (
      <button
        type="button" aria-expanded="false" onClick={onAlternar}
        className="flex h-12 w-full items-center justify-between rounded-xl border bg-card px-3.5 text-sm font-semibold"
      >
        <span className="flex items-center gap-2.5"><Info className="h-[18px] w-[18px] text-primary" aria-hidden="true" />Como funciona</span>
        <ChevronDown className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    );
  }
  return (
    <section aria-label="Como funciona" className="space-y-3 rounded-xl border bg-card p-3.5">
      <h2 className="flex items-center gap-2.5 text-[15px] font-bold">
        <Info className="h-[18px] w-[18px] text-primary" aria-hidden="true" />Como funciona
      </h2>
      <ul className="list-disc space-y-2 pl-5 text-sm leading-snug">
        <li>O app não emite a nota. Ele mostra o que foi cobrado e o que ainda está sem nota.</li>
        <li>Emitiu a nota, pelo site da prefeitura ou pela contabilidade? Toque em <b>Anotar nota</b> e digite o número.</li>
        <li>Cobrança que não precisa de nota? Toque em <b>Não precisa</b> e diga o motivo.</li>
      </ul>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onNaoSei} className="min-h-11 text-left text-sm font-semibold text-primary underline-offset-4 hover:underline">
          Não sei se preciso de nota
        </button>
        <Button type="button" variant="outline" className="h-11" onClick={onEntendi}>Entendi</Button>
      </div>
    </section>
  );
}
