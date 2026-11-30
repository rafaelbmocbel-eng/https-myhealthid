import AnaliseVideo, { type AnaliseVideoProps } from '@/components/angular/video/AnaliseVideo';

// Entrada "Corrida": a mesma análise de vídeo, já no modelo da corrida (vista lateral) e com a tela de envio explicando o que a corrida pede
// e entrega. Dá para trocar de gesto no passo seguinte, como nas outras entradas. Todo o fluxo mora em `AnaliseVideo`.
export default function CorridaVideo({ paciente, estilo, aoMudarEstilo }: Pick<AnaliseVideoProps, 'paciente' | 'estilo' | 'aoMudarEstilo'>) {
  return <AnaliseVideo paciente={paciente} entrada="corrida" modeloInicial="corrida" estilo={estilo} aoMudarEstilo={aoMudarEstilo} />;
}
