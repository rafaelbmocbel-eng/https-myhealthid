import { Link } from 'react-router-dom';
import EtiquetaDaNota from '@/components/notas/EtiquetaDaNota';
import { mesDaVenda } from '@/lib/notasFiscais/meses';
import { ROTULO_DA_SITUACAO, enderecoDasNotas } from '@/lib/notasFiscais/regras';
import type { SituacaoDaNota } from '@/lib/notasFiscais/tipos';

/** A situação da nota de uma venda numa lista; toca nela para abrir o mês dessa venda em Notas fiscais. */
export default function EtiquetaDaNotaDaVenda({ dataVenda, situacao }: { dataVenda: string; situacao: SituacaoDaNota }) {
  const mes = mesDaVenda(dataVenda);
  const etiqueta = <EtiquetaDaNota situacao={situacao} />;
  if (!mes) return etiqueta;
  return (
    <Link to={enderecoDasNotas(mes)} className="-m-1 rounded-full p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label={`Nota fiscal: ${ROTULO_DA_SITUACAO[situacao]}. Abrir Notas fiscais do mês`}>
      {etiqueta}
    </Link>
  );
}
