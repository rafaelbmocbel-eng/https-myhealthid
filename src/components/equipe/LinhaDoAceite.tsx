import { Checkbox } from '@/components/ui/checkbox';
import {
  linhaDeApoio, nomeDoCliente, podeSelecionar, situacaoDoCliente, textoDoAceiteFeito, type AbaDoAceite,
} from '@/lib/equipeDaClinica/aceite';
import type { ClienteDoAceite } from '@/lib/equipeDaClinica/tipos';
import { cn } from '@/lib/utils';
import { EtiquetaDaEquipe } from './pecas';

interface Props {
  cliente: ClienteDoAceite;
  aba: AbaDoAceite;
  marcado: boolean;
  agora: Date;
  onAlternar: (pacienteId: string) => void;
}

/** Uma linha da lista do aceite. Em "Faltam aceitar" tem caixa de marcar (desligada sem telefone); em "Já aceitaram" é só leitura. */
export default function LinhaDoAceite({ cliente, aba, marcado, agora, onAlternar }: Props) {
  const nome = nomeDoCliente(cliente) || 'Cliente sem nome';
  const faltam = aba === 'faltam';
  const selecionavel = faltam && podeSelecionar(cliente);
  const situacao = faltam ? situacaoDoCliente(cliente, agora) : null;
  const idDaCaixa = `aceite-${cliente.paciente_id}`;

  const texto = (
    <>
      <span className="block truncate text-sm font-medium">{nome}</span>
      <span className="block text-[11px] leading-snug text-muted-foreground">{linhaDeApoio(cliente)}</span>
    </>
  );

  return (
    <li className="flex min-h-14 items-start gap-3 py-2.5" data-testid="linha-do-aceite">
      {faltam && (
        <Checkbox
          id={idDaCaixa}
          checked={marcado}
          disabled={!selecionavel}
          onCheckedChange={() => onAlternar(cliente.paciente_id)}
          aria-label={selecionavel ? `Marcar ${nome}` : `${nome} (sem telefone, não dá para marcar)`}
          className="mt-0.5 h-5 w-5"
        />
      )}
      {faltam
        ? <label htmlFor={idDaCaixa} className={cn('min-w-0 flex-1', selecionavel ? 'cursor-pointer' : 'cursor-not-allowed opacity-70')}>{texto}</label>
        : <div className="min-w-0 flex-1">{texto}</div>}
      <div className="shrink-0">
        {situacao
          ? <EtiquetaDaEquipe tom={situacao.tom}>{situacao.texto}</EtiquetaDaEquipe>
          : <EtiquetaDaEquipe tom="ok">{textoDoAceiteFeito(cliente)}</EtiquetaDaEquipe>}
      </div>
    </li>
  );
}
