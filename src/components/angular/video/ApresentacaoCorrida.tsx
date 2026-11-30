import { Footprints } from 'lucide-react';
import { AVISO_CORRIDA_SEM_PONTO_DE_CORTE } from '@/lib/angular/video/modelos';
import { O_QUE_A_CORRIDA_ENTREGA, PARA_GRAVAR_A_CORRIDA } from './textosCorrida';

// Antes do envio do vídeo: o que a corrida pede na gravação e o que o aplicativo devolve. Quem escolhe "Corrida" vê isto primeiro.
export default function ApresentacaoCorrida() {
  return (
    <section aria-labelledby="titulo-apresentacao-corrida" data-testid="apresentacao-corrida" className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden><Footprints className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 id="titulo-apresentacao-corrida" className="text-base font-semibold leading-tight">Análise de corrida</h2>
          <p className="mt-0.5 text-sm leading-snug text-foreground/75">Grave a corrida de lado e deixe o aplicativo acompanhar o corpo no vídeo.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Para gravar</h3>
          <ul className="mt-1 space-y-1 text-sm leading-snug">{PARA_GRAVAR_A_CORRIDA.map((t) => <li key={t} className="flex gap-2"><span aria-hidden>•</span><span className="min-w-0">{t}</span></li>)}</ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold">O que você recebe</h3>
          <ul className="mt-1 space-y-1 text-sm leading-snug">{O_QUE_A_CORRIDA_ENTREGA.map((t) => <li key={t} className="flex gap-2"><span aria-hidden>•</span><span className="min-w-0">{t}</span></li>)}</ul>
        </div>
      </div>
      <p className="rounded-xl bg-muted/50 p-2.5 text-xs leading-snug text-foreground/75" data-testid="aviso-corrida-descreve">
        <strong className="font-semibold text-foreground">Importante:</strong> {AVISO_CORRIDA_SEM_PONTO_DE_CORTE}
      </p>
    </section>
  );
}
