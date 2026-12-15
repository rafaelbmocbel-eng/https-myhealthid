import type { EstadoDoItem } from '@/lib/angular/guiaDeCaptura';

const VERDE = '#22c55e';
const ALERTA = '#f59e0b';
/** A bolinha da inclinação para cima ou para baixo chega ao fim da régua com 10°. */
const GRAUS_NO_FIM_DA_REGUA = 10;
const CURSO_DA_REGUA = 22;

interface Props {
  /** Inclinação de lado do celular em graus (positivo = sentido horário); null = sem leitura. */
  lado: number | null;
  /** Para onde a câmera aponta em graus (positivo = para cima); null = sem leitura. */
  elevacao: number | null;
  nivel: EstadoDoItem;
  altura: EstadoDoItem;
  /** Onde o quadril aparece no quadro (0 a 1, de cima para baixo). */
  quadrilY: number | null;
}

// Por cima do vídeo: a linha branca é a altura da câmera (o centro do quadro); a linha colorida é o horizonte de verdade e gira
// quando o celular está torto; a régua da direita mostra se a câmera aponta para cima ou para baixo; as marcas nas laterais da moldura
// mostram onde está o quadril. Tudo em escala uniforme (HTML), porque o SVG da moldura estica com o quadro.
export function NivelDaCamera({ lado, elevacao, nivel, altura, quadrilY }: Props) {
  const corDoNivel = nivel === 'ok' ? VERDE : ALERTA;
  const corDaAltura = altura === 'ok' ? VERDE : altura === 'ajustar' ? ALERTA : '#fff';
  const deslocamento = elevacao === null ? 0 : Math.max(-1, Math.min(1, elevacao / GRAUS_NO_FIM_DA_REGUA)) * CURSO_DA_REGUA;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden data-testid="nivel-da-camera">
      <div style={{ position: 'absolute', left: '12%', right: '12%', top: '50%', borderTop: '1px solid rgba(255,255,255,0.75)' }} />
      <span style={{ position: 'absolute', left: '1.5%', top: '50%', transform: 'translateY(-110%)', fontSize: 10, lineHeight: 1, color: 'rgba(255,255,255,0.85)', textShadow: '0 0 2px #000' }}>câmera</span>
      {lado !== null && (
        <div data-testid="horizonte" style={{ position: 'absolute', left: '22%', right: '22%', top: '50%', borderTop: `3px solid ${corDoNivel}`, borderRadius: 2, transform: `translateY(-50%) rotate(${-lado}deg)`, boxShadow: '0 0 2px rgba(0,0,0,0.6)' }} />
      )}
      {elevacao !== null && (
        <>
          <div style={{ position: 'absolute', right: '3%', top: `${50 - CURSO_DA_REGUA}%`, height: `${CURSO_DA_REGUA * 2}%`, borderLeft: '2px solid rgba(255,255,255,0.45)' }} />
          <div style={{ position: 'absolute', right: '2%', top: '50%', width: 10, borderTop: '2px solid #fff', transform: 'translateY(-50%)' }} />
          <div data-testid="bolinha" style={{ position: 'absolute', right: 'calc(3% - 5px)', top: `${50 - deslocamento}%`, width: 12, height: 12, marginTop: -6, borderRadius: 6, background: corDoNivel, boxShadow: '0 0 2px rgba(0,0,0,0.7)' }} />
        </>
      )}
      {quadrilY !== null && (
        <>
          <div data-testid="marca-do-quadril" style={{ position: 'absolute', left: '22%', width: '7%', top: `${quadrilY * 100}%`, borderTop: `3px solid ${corDaAltura}`, boxShadow: '0 0 2px rgba(0,0,0,0.6)' }} />
          <div style={{ position: 'absolute', right: '22%', width: '7%', top: `${quadrilY * 100}%`, borderTop: `3px solid ${corDaAltura}`, boxShadow: '0 0 2px rgba(0,0,0,0.6)' }} />
          <span style={{ position: 'absolute', left: '79%', top: `${quadrilY * 100}%`, transform: 'translateY(-50%)', fontSize: 10, lineHeight: 1, color: corDaAltura, textShadow: '0 0 2px #000' }}>quadril</span>
        </>
      )}
    </div>
  );
}
