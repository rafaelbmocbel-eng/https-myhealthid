import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ACOLHIMENTO_ITEM9 as T,
  CAMINHO_PSICOLOGIA,
  CVV_TELEFONE,
  SAMU_TELEFONE,
  acolhimentoReforcado,
  precisaAcolhimento,
} from '@/lib/acolhimentoItem9';

interface Props {
  resposta: number | null | undefined;
  onContinuar: () => void;
}

// Aparece na hora em que a pessoa responde o item 9 do PHQ-9 (não só ao enviar, para quem parar no meio também ver o apoio),
// para free e premium. Não guarda nada e não avisa ninguém: o que o profissional vinculado vê é outra decisão (privacidade) e fica fora deste componente.
export default function AcolhimentoItem9({ resposta, onContinuar }: Props) {
  const navigate = useNavigate();
  const titulo = useRef<HTMLHeadingElement>(null);
  const mostrar = precisaAcolhimento(resposta);

  useEffect(() => {
    if (mostrar) titulo.current?.focus();
  }, [mostrar]);

  if (!mostrar) return null;

  return (
    <section
      aria-labelledby="acolhimento-item9-titulo"
      className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5"
    >
      <h2
        id="acolhimento-item9-titulo"
        ref={titulo}
        tabIndex={-1}
        className="text-lg font-bold leading-snug text-primary outline-none"
      >
        {T.titulo}
      </h2>
      <p className="text-sm text-foreground">{T.abertura}</p>
      <p className="text-sm text-foreground">{T.limite}</p>
      {acolhimentoReforcado(resposta) && (
        <p className="rounded-xl bg-accent/10 px-3 py-2 text-sm text-foreground">{T.reforco}</p>
      )}
      <p className="text-sm font-semibold text-foreground">{T.subtitulo}</p>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground">
        <li>{T.confianca}</li>
        <li>
          {T.cvvAntes}
          <strong>{CVV_TELEFONE}</strong>
          {T.cvvDepois}
        </li>
        <li>{T.servico}</li>
      </ul>
      <p className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-3 text-sm text-foreground">
        {T.urgenteAntes}
        <strong>{SAMU_TELEFONE}</strong>
        {T.urgenteDepois}
      </p>
      <div className="flex flex-col gap-2.5">
        <Button asChild className="min-h-[46px] w-full gap-2">
          <a href={`tel:${CVV_TELEFONE}`}>
            <Phone className="h-4 w-4" aria-hidden="true" />
            {T.botaoCvv}
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-[46px] w-full gap-2"
          onClick={() => navigate(CAMINHO_PSICOLOGIA)}
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          {T.botaoProfissional}
        </Button>
        <Button type="button" variant="ghost" className="min-h-[46px] w-full text-muted-foreground" onClick={onContinuar}>
          {T.botaoContinuar}
        </Button>
      </div>
    </section>
  );
}
