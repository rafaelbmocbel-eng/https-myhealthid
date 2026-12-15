import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, CircleHelp, ImagePlus, Loader2, SkipForward, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EscolherDaGaleria } from '@/components/angular/EntradaDeFoto';
import { cn } from '@/lib/utils';
import { useInclinometro } from '@/hooks/useInclinometro';
import { detectarPose } from '@/lib/angular/detector';
import { SEM_SUPORTE_DE_CAMERA, mensagemDaCamera } from '@/lib/angular/erroDaCamera';
import { LADO_MAX_FOTO, landmarksParaGuia } from '@/lib/angular/fotoSessao';
import { avaliarGuiaDeCaptura, type ItemDoGuia } from '@/lib/angular/guiaDeCaptura';
import type { Landmark } from '@/lib/angular/pose';
import { NivelDaCamera } from '@/components/angular/NivelDaCamera';

const DICAS = 'A 2 a 3 m do paciente, celular em pé e na altura do quadril. Um tripé ajuda.';

const DEGRAU_DA_LEITURA = 5;
/** Leituras do sensor em passos de 0,2°: o texto não fica tremendo a cada 1/60 de segundo. */
const arredondar = (v: number | null) => (v === null ? null : Math.round(v * DEGRAU_DA_LEITURA) / DEGRAU_DA_LEITURA);

function LinhaDoGuia({ rotulo, item, children }: { rotulo: string; item: ItemDoGuia; children?: React.ReactNode }) {
  const Icone = item.estado === 'ok' ? CheckCircle2 : item.estado === 'ajustar' ? TriangleAlert : CircleHelp;
  return (
    <li className={cn('flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs', item.estado === 'ok' ? 'border-emerald-500/50 bg-emerald-500/10' : item.estado === 'ajustar' ? 'border-amber-500/60 bg-amber-500/10' : 'border-border/60')}>
      <Icone className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', item.estado === 'ok' ? 'text-emerald-600' : item.estado === 'ajustar' ? 'text-amber-600' : 'text-muted-foreground')} aria-hidden />
      <span className="min-w-0 flex-1"><span className="font-semibold">{rotulo}:</span> {item.mensagem}</span>
      {children}
    </li>
  );
}

interface Props {
  /** Foto tirada. A câmera continua aberta: quem usa decide se fecha (uma foto só) ou segue para a próxima posição. */
  onCapturar: (arquivo: File, inclinacao: number | null) => void;
  onFechar: () => void;
  /** Sequência da sessão: "Foto 2 de 4", o nome da posição e o que pedir ao paciente. Sem isso, é uma foto avulsa. */
  progresso?: string;
  posicao?: string;
  instrucao?: string;
  /** Confirmação da última foto guardada ("Frente guardada"). */
  ultima?: string;
  /** Pula a posição atual sem fotografar. */
  onPular?: () => void;
  /** A foto acabou de ser entregue e está sendo preparada: captura, galeria e pular ficam desligados até quem usa responder. */
  ocupado?: boolean;
}

// Câmera dentro do app que guia o nível (de lado e para cima ou para baixo), a distância e a altura da câmera. A inclinação de lado
// na hora da foto também é gravada e usada depois pela função Nível. Na sessão, depois de cada foto a mesma câmera segue
// para a próxima posição, sem reabrir.
export default function CameraNivel({ onCapturar, onFechar, progresso, posicao, instrucao, ultima, onPular, ocupado = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [pronta, setPronta] = useState(false);
  const [erro, setErro] = useState('');
  // undefined = o modelo do corpo não respondeu (sem internet); null = respondeu e não achou ninguém.
  const [corpo, setCorpo] = useState<Landmark[] | null | undefined>(undefined);
  const { estado: estadoDoSensor, graus, elevacao = null, ativar } = useInclinometro();
  const grausRef = useRef<number | null>(null);
  grausRef.current = graus;
  const guia = useMemo(
    () => avaliarGuiaDeCaptura({ lm: corpo, lado: arredondar(graus), elevacao: arredondar(elevacao), sensor: estadoDoSensor }),
    [corpo, graus, elevacao, estadoDoSensor],
  );

  useEffect(() => {
    let fluxo: MediaStream | null = null;
    let vivo = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('sem getUserMedia'), { name: SEM_SUPORTE_DE_CAMERA });
        fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!vivo) { fluxo.getTracks().forEach((t) => t.stop()); return; }
        if (videoRef.current) { videoRef.current.srcObject = fluxo; await videoRef.current.play(); }
        setPronta(true);
      } catch (e) {
        // Permissão negada, sem câmera, câmera em uso ou navegador sem suporte: a frase diz a causa e o botão da galeria (abaixo) é a saída.
        setErro(mensagemDaCamera(e));
      }
    })();
    void ativar();
    return () => { vivo = false; fluxo?.getTracks().forEach((t) => t.stop()); };
  }, [ativar]);

  // Confere o enquadramento umas duas vezes por segundo; sem o modelo (offline), fica só a moldura.
  useEffect(() => {
    if (!pronta) return;
    let vivo = true;
    let ocupado = false;
    const id = window.setInterval(async () => {
      const v = videoRef.current;
      if (ocupado || !v || !v.videoWidth) return;
      ocupado = true;
      try {
        const lm = await detectarPose(v);
        if (vivo) setCorpo(landmarksParaGuia(lm));
      } catch {
        // Modelo indisponível (sem internet): segue só com a moldura e as dicas.
        if (vivo) setCorpo(undefined);
      } finally {
        ocupado = false;
      }
    }, 600);
    return () => { vivo = false; window.clearInterval(id); };
  }, [pronta]);

  const capturar = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    // A foto já nasce reduzida (no máximo LADO_MAX_FOTO no maior lado): quatro fotos de uma sessão precisam caber na memória do celular.
    const k = Math.min(1, LADO_MAX_FOTO / Math.max(v.videoWidth, v.videoHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
    cv.getContext('2d')?.drawImage(v, 0, 0, cv.width, cv.height);
    cv.toBlob((b) => {
      if (!b) { toast.error('Não consegui capturar a foto.'); return; }
      onCapturar(new File([b], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' }), grausRef.current);
    }, 'image/jpeg', 0.92);
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="max-w-md gap-3 p-3" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="text-base">{posicao ? `${progresso ?? 'Tirar a foto'}: ${posicao}` : 'Tirar a foto'}</DialogTitle>
        </DialogHeader>
        {instrucao && <p className="text-sm font-medium" data-testid="instrucao-camera">{instrucao}</p>}
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} playsInline muted className={cn("block w-full object-contain", instrucao ? "max-h-[42dvh]" : "max-h-[56dvh]")} />
          {pronta && (
            <svg viewBox="0 0 100 160" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
              <rect x="22" y="6" width="56" height="148" rx="6" fill="none" stroke={guia.distancia.estado === 'ok' ? '#22c55e' : '#fff'} strokeOpacity={guia.distancia.estado === 'ok' ? 0.9 : 0.6} strokeWidth="0.8" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
              <line x1="50" x2="50" y1="6" y2="154" stroke="#fff" strokeOpacity="0.25" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          {pronta && <NivelDaCamera lado={arredondar(graus)} elevacao={arredondar(elevacao)} nivel={guia.nivel.estado} altura={guia.altura.estado} quadrilY={guia.quadrilY} />}
          {erro && <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white">{erro}</p>}
        </div>
        {!erro && (
        <ul className="grid gap-1" aria-label="Conferência antes da foto">
          <LinhaDoGuia rotulo="Nível" item={guia.nivel}>
            {estadoDoSensor === 'negado' && <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" onClick={() => { void ativar(); }}>Ativar o nível</Button>}
          </LinhaDoGuia>
          <LinhaDoGuia rotulo="Distância" item={guia.distancia} />
          <LinhaDoGuia rotulo="Altura" item={guia.altura} />
        </ul>
        )}
        {guia.pronto && <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden /> Tudo certo. Pode fotografar.</p>}
        {ocupado && <p className="flex items-center gap-1.5 text-xs font-medium" role="status"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Preparando a foto…</p>}
        {ultima && !ocupado && <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {ultima}</p>}
        {erro && (
          <EscolherDaGaleria rotuloAria={posicao ? `Escolher da galeria: ${posicao}` : 'Escolher da galeria'} aoEscolher={(arquivo) => onCapturar(arquivo, null)} desabilitado={ocupado} className="w-full gap-1.5">
            <ImagePlus className="h-4 w-4" aria-hidden /> Escolher da galeria
          </EscolherDaGaleria>
        )}
        <div className="flex gap-2">
          <Button className="flex-1 gap-1.5" onClick={capturar} disabled={!pronta || ocupado}><Camera className="h-4 w-4" /> Tirar foto</Button>
          {onPular && <Button variant="outline" className="gap-1.5" onClick={onPular} disabled={ocupado}><SkipForward className="h-4 w-4" /> Pular</Button>}
          <Button variant="outline" onClick={onFechar} aria-label={progresso ? 'Terminar as fotos' : 'Fechar'}><X className="h-4 w-4" /></Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{DICAS}</p>
      </DialogContent>
    </Dialog>
  );
}
