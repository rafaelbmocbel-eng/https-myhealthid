import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useExamesQueOClienteVe } from '@/hooks/useExamesDoHub';
import { useExamesLiberadosDoCliente } from '@/hooks/useExamesLiberadosDoCliente';
import { dataCurta, frasesDosResultados, type ExameLiberadoDoCliente } from '@/lib/examesHub';

function UmExameConfirmado({ item, abertoAoInicio }: { item: ExameLiberadoDoCliente; abertoAoInicio: boolean }) {
  const [aberto, setAberto] = useState(abertoAoInicio);
  const data = dataCurta(item.data);

  return (
    <li className="rounded-2xl border border-border/60 bg-card" data-testid="exame-confirmado">
      <button type="button" aria-expanded={aberto} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setAberto((a) => !a)}>
        <span className="min-w-0">
          <span className="block text-[16px] font-bold leading-tight">{data ? `${item.titulo} · ${data}` : item.titulo}</span>
          <span className="mt-0.5 block text-[13px] text-muted-foreground">{frasesDosResultados(item.linhas.length)}</span>
        </span>
        <ChevronDown className={cn('h-5 w-5 flex-none text-muted-foreground transition-transform', aberto && 'rotate-180')} aria-hidden />
      </button>
      {aberto && (
        <div className="space-y-2 border-t border-border/50 p-3">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {item.linhas.map((l, i) => (
              <li key={`${item.chave}-${i}`} className="rounded-xl border border-border/60 bg-background p-3.5" data-testid="resultado-confirmado">
                {l.titulo && <p className="text-[15px] font-semibold leading-tight">{l.titulo}</p>}
                <p className={cn('whitespace-pre-line break-words text-[15px] leading-snug', l.titulo && 'mt-1')}>{l.texto}</p>
              </li>
            ))}
          </ul>
          <p className="px-1 pt-1 text-[13px] text-muted-foreground">Em caso de dor ou piora, fale com o seu profissional.</p>
        </div>
      )}
    </li>
  );
}

/** Os resultados que o profissional confirmou para o laudo do cliente, um cartão por exame; o mais recente já vem aberto. */
export function ExamesConfirmadosLista({ itens }: { itens: ExameLiberadoDoCliente[] }) {
  if (itens.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="exames-confirmados">
      {itens.map((item, i) => <UmExameConfirmado key={item.chave} item={item} abertoAoInicio={i === 0} />)}
    </ul>
  );
}

/** Na tela do cliente: o que o banco entrega, só as linhas confirmadas. */
export function ExamesConfirmadosDoCliente({ pacienteId }: { pacienteId: string }) {
  const { data, isLoading, isError } = useExamesLiberadosDoCliente(pacienteId);
  if (isError) return <p className="text-xs text-destructive">Não consegui carregar os resultados confirmados. Tente de novo em instantes.</p>;
  if (isLoading) return <p className="text-xs text-muted-foreground">Carregando…</p>;
  return <ExamesConfirmadosLista itens={data ?? []} />;
}

/** No espelho do portal, para o profissional: a mesma lista que o cliente lê, calculada pelas mesmas regras. */
export function ExamesConfirmadosEspelho({ pacienteId }: { pacienteId: string }) {
  const { itens, carregando, erro } = useExamesQueOClienteVe(pacienteId);
  if (erro) return <p className="text-xs text-destructive">Não consegui carregar os resultados confirmados.</p>;
  if (carregando) return <p className="text-xs text-muted-foreground">Carregando…</p>;
  return <ExamesConfirmadosLista itens={itens} />;
}
